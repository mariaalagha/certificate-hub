import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createSession,
  deleteAllSessionsForUser,
  deleteSession,
  dummyVerifyPassword,
  getUserBySessionToken,
  hashPassword,
  requireAuth,
  requireRole,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.js';
import { recordAudit } from '../audit.js';
import {
  createRateLimiter,
  getClientIp,
  isStrongPassword,
  noStoreCache,
} from '../security.js';
import type { User } from '../../shared/types.js';

export const authRouter = Router();

authRouter.use(noStoreCache);

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 8,
  keyGenerator: (req) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    return `login:${getClientIp(req)}:${email}`;
  },
  messageAr: 'تم تجاوز عدد محاولات تسجيل الدخول المسموحة. يرجى الانتظار 15 دقيقة والمحاولة مرة أخرى',
  messageEn: 'Too many login attempts. Please wait 15 minutes and try again.',
});

const setupLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  messageAr: 'تم تجاوز عدد محاولات الإعداد الأولي. يرجى الانتظار والمحاولة لاحقاً',
  messageEn: 'Too many setup attempts. Please wait and try again.',
});

const passwordChangeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const authReq = req as AuthenticatedRequest;
    return `pwd:${authReq.user?.id || getClientIp(req)}`;
  },
});

const loginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(4).max(128),
});

// Check whether the system needs first-time super_admin setup (safe read-only status)
authRouter.get('/setup-status', (_req, res) => {
  const userCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
  ).cnt;
  res.json({ needsSetup: userCount === 0 });
});

// One-time secure creation of the first super_admin when database has 0 users
authRouter.post('/setup', setupLimiter, (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: z.string().min(10).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !isStrongPassword(parsed.data.password)) {
    res.status(400).json({
      message_ar:
        'يرجى إدخال اسم وبريد صحيحين، وكلمة مرور قوية (10 أحرف على الأقل تتضمن حرفاً كبيراً وصغيراً ورقماً)',
      message_en:
        'Please provide a valid name, email, and strong password (min 10 chars with upper, lower, and digit)',
    });
    return;
  }

  let createdUser: User | null = null;
  db.exec('BEGIN IMMEDIATE');
  try {
    const userCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
    ).cnt;
    if (userCount > 0) {
      db.exec('ROLLBACK');
      res.status(403).json({
        message_ar: 'تم إعداد حساب المدير الأول مسبقاً ولا يمكن تكرار هذه العملية',
        message_en: 'Initial admin account has already been configured',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const info = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(parsed.data.name, email, hashPassword(parsed.data.password), 'super_admin');

    createdUser = db
      .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as User;

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('First-time setup error:', err);
    res.status(500).json({
      message_ar: 'تعذر إتمام الإعداد الأولي',
      message_en: 'Failed to complete initial setup',
    });
    return;
  }

  const { token, expiresAt } = createSession(createdUser.id);
  setSessionCookie(req, res, token, expiresAt);

  recordAudit({
    req,
    userId: createdUser.id,
    actorName: createdUser.name,
    action: 'auth.initial_setup',
    entityType: 'user',
    entityId: createdUser.id,
    summaryAr: `إنشاء حساب المدير العام الأول (${createdUser.email})`,
    summaryEn: `Created initial super_admin account (${createdUser.email})`,
  });

  res.status(201).json({ user: createdUser });
});

authRouter.post('/login', loginLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى إدخال بريد إلكتروني وكلمة مرور صحيحة',
      message_en: 'Please enter a valid email and password',
    });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?')
    .get(normalizedEmail) as (User & { password_hash: string }) | undefined;

  if (!userRow) {
    // Constant-time mitigation against account enumeration
    dummyVerifyPassword(parsed.data.password);
    recordAudit({
      req,
      actorName: 'Anonymous',
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: normalizedEmail,
      summaryAr: `محاولة تسجيل دخول فاشلة للبريد ${normalizedEmail}`,
      summaryEn: `Failed login attempt for ${normalizedEmail}`,
    });
    res.status(401).json({
      message_ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
      message_en: 'Invalid email or password',
    });
    return;
  }

  if (!verifyPassword(parsed.data.password, userRow.password_hash)) {
    recordAudit({
      req,
      userId: userRow.id,
      actorName: userRow.name,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: userRow.id,
      summaryAr: `محاولة تسجيل دخول بكلمة مرور خاطئة للحساب ${userRow.email}`,
      summaryEn: `Failed login attempt (wrong password) for ${userRow.email}`,
    });
    res.status(401).json({
      message_ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
      message_en: 'Invalid email or password',
    });
    return;
  }

  const { token, expiresAt } = createSession(userRow.id);
  setSessionCookie(req, res, token, expiresAt);

  recordAudit({
    req,
    userId: userRow.id,
    actorName: userRow.name,
    action: 'auth.login',
    entityType: 'user',
    entityId: userRow.id,
    summaryAr: `تسجيل دخول المستخدم ${userRow.name}`,
    summaryEn: `User ${userRow.name} signed in`,
  });

  res.json({
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      created_at: userRow.created_at,
    },
  });
});

authRouter.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = getUserBySessionToken(token);
  deleteSession(token);
  clearSessionCookie(req, res);

  if (user) {
    recordAudit({
      req,
      userId: user.id,
      actorName: user.name,
      action: 'auth.logout',
      entityType: 'user',
      entityId: user.id,
      summaryAr: `تسجيل خروج المستخدم ${user.name}`,
      summaryEn: `User ${user.name} signed out`,
    });
  }

  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ user: null });
    return;
  }
  res.json({ user });
});

authRouter.post(
  '/change-password',
  requireAuth,
  passwordChangeLimiter,
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(4).max(128),
      newPassword: z.string().min(10).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isStrongPassword(parsed.data.newPassword)) {
      res.status(400).json({
        message_ar:
          'يجب أن تتكون كلمة المرور الجديدة من 10 أحرف على الأقل وتحتوي على حرف كبير وحرف صغير ورقم',
        message_en:
          'New password must be at least 10 characters and include uppercase, lowercase, and a digit',
      });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.user!.id) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(400).json({
        message_ar: 'كلمة المرور الحالية غير صحيحة',
        message_en: 'Current password is incorrect',
      });
      return;
    }

    // Update password AND revoke all previous sessions on other devices, then issue fresh session
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        hashPassword(parsed.data.newPassword),
        req.user!.id
      );
      deleteAllSessionsForUser(req.user!.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('Change password error:', err);
      res.status(500).json({
        message_ar: 'تعذر تحديث كلمة المرور',
        message_en: 'Failed to update password',
      });
      return;
    }

    const { token, expiresAt } = createSession(req.user!.id);
    setSessionCookie(req, res, token, expiresAt);

    recordAudit({
      req,
      action: 'auth.change_password',
      entityType: 'user',
      entityId: req.user!.id,
      summaryAr: `تغيير كلمة مرور الحساب ${req.user!.email} وإبطال الجلسات السابقة`,
      summaryEn: `Changed password for ${req.user!.email} and invalidated previous sessions`,
    });

    res.json({ ok: true });
  }
);

// ======================== STRICT RBAC: SUPER_ADMIN ONLY FOR USER MANAGEMENT ========================

authRouter.get('/users', requireAuth, requireRole('super_admin'), (_req, res) => {
  const users = db
    .prepare('SELECT id, name, email, role, created_at FROM users ORDER BY id ASC')
    .all();
  res.json({ users });
});

authRouter.post(
  '/users',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      password: z.string().min(10).max(128),
      role: z.enum(['super_admin', 'admin', 'issuer']).default('issuer'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isStrongPassword(parsed.data.password)) {
      res.status(400).json({
        message_ar:
          'يرجى التحقق من البيانات (كلمة المرور 10 أحرف على الأقل تتضمن حرفاً كبيراً وصغيراً ورقماً)',
        message_en:
          'Please verify user details (password must be at least 10 chars with upper, lower, and digit)',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) {
      res.status(409).json({
        message_ar: 'البريد الإلكتروني مستخدم مسبقاً',
        message_en: 'Email is already registered',
      });
      return;
    }

    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(parsed.data.name, email, hashPassword(parsed.data.password), parsed.data.role);

    const created = db
      .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
      .get(Number(result.lastInsertRowid));

    recordAudit({
      req,
      action: 'user.create',
      entityType: 'user',
      entityId: Number(result.lastInsertRowid),
      summaryAr: `إضافة مستخدم جديد: ${parsed.data.name} (الدور: ${parsed.data.role})`,
      summaryEn: `Added new user: ${parsed.data.name} (role: ${parsed.data.role})`,
    });

    res.status(201).json({ user: created });
  }
);

authRouter.delete(
  '/users/:id',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) {
      res.status(400).json({
        message_ar: 'لا يمكن حذف حسابك الحالي',
        message_en: 'Cannot delete your own active account',
      });
      return;
    }

    const target = db.prepare('SELECT id, role, email FROM users WHERE id = ?').get(id) as
      | { id: number; role: string; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ message_ar: 'المستخدم غير موجود', message_en: 'User not found' });
      return;
    }

    if (target.role === 'super_admin') {
      const superCount = (
        db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as {
          cnt: number;
        }
      ).cnt;
      if (superCount <= 1) {
        res.status(400).json({
          message_ar: 'لا يمكن حذف آخر مدير عام في النظام',
          message_en: 'Cannot delete the last super_admin account',
        });
        return;
      }
    }

    deleteAllSessionsForUser(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    recordAudit({
      req,
      action: 'user.delete',
      entityType: 'user',
      entityId: id,
      summaryAr: `حذف حساب المستخدم ${target.email}`,
      summaryEn: `Deleted user account ${target.email}`,
    });
    res.json({ ok: true });
  }
);
