import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';
import type { User } from '../shared/types.js';

export const SESSION_COOKIE_NAME = 'ch_session';
const SESSION_TTL_DAYS = Math.min(
  30,
  Math.max(1, Number(process.env.SESSION_TTL_DAYS || 7))
);

// Dummy hash used to keep login timing constant when an account does not exist
const DUMMY_PASSWORD_HASH =
  '00112233445566778899aabbccddeeff:' + '0'.repeat(128);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedKey = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedKey.length) return false;
  return crypto.timingSafeEqual(derived, storedKey);
}

export function dummyVerifyPassword(password: string): void {
  verifyPassword(password, DUMMY_PASSWORD_HASH);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function purgeExpiredSessions(): void {
  try {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  } catch (err) {
    console.error('Failed to purge expired sessions:', err);
  }
}

export function createSession(userId: number): { token: string; expiresAt: Date } {
  purgeExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
  ).run(tokenHash, userId, expiresAt.toISOString());
  return { token, expiresAt };
}

export function deleteSession(token: string | undefined): void {
  if (!token) return;
  const tokenHash = hashToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function deleteAllSessionsForUser(userId: number): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  expiresAt: Date
): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    expires: expiresAt,
    path: '/',
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
  });
}

export function getUserBySessionToken(token: string | undefined): User | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (User & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    created_at: row.created_at,
  };
}

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({
      error: 'Unauthorized',
      message_ar: 'يرجى تسجيل الدخول أولاً',
      message_en: 'Please sign in first',
    });
    return;
  }
  req.user = user;
  next();
}

export type UserRole = User['role'];

/**
 * Strict Role-Based Access Control (RBAC) middleware.
 * Must be chained after requireAuth (or handles auth automatically).
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const proceed = () => {
      if (!req.user) {
        res.status(401).json({
          error: 'Unauthorized',
          message_ar: 'يرجى تسجيل الدخول أولاً',
          message_en: 'Please sign in first',
        });
        return;
      }

      if (!allowedRoles.includes(req.user.role)) {
        res.status(403).json({
          error: 'Forbidden',
          message_ar: 'ليس لديك الصلاحية اللازمة لتنفيذ هذا الإجراء',
          message_en: 'You do not have permission to perform this action',
        });
        return;
      }

      next();
    };

    if (req.user) {
      proceed();
    } else {
      requireAuth(req, res, proceed);
    }
  };
}
