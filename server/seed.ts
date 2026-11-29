import crypto from 'node:crypto';
import { db, ensureMasterTemplateForOrg } from './db.js';
import { hashPassword, purgeExpiredSessions } from './auth.js';
import { isStrongPassword } from './security.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateUniqueCertificateCode(prefix: string): string {
  const cleanPrefix =
    (prefix || 'CERT')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'CERT';
  const year = new Date().getFullYear();

  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.randomBytes(6);
    let rand = '';
    for (let i = 0; i < 6; i++) {
      rand += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    }
    const code = `${cleanPrefix}-${year}-${rand}`;
    const existing = db
      .prepare('SELECT id FROM certificates WHERE certificate_code = ?')
      .get(code);
    if (!existing) return code;
  }
  return `${cleanPrefix}-${year}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Secure Production Bootstrap:
 * - NEVER embeds hardcoded admin credentials in source code.
 * - If no users exist yet AND INIT_ADMIN_EMAIL + INIT_ADMIN_PASSWORD env vars are provided
 *   with a strong password, creates the initial super_admin automatically.
 * - Otherwise leaves users empty so the owner sets up the first super_admin via the
 *   one-time /api/auth/setup UI on first launch.
 * - Preserves all existing users, organizations, templates, and records untouched.
 */
export function seedInitialData(): void {
  purgeExpiredSessions();

  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount === 0) {
    const initEmail = (process.env.INIT_ADMIN_EMAIL || '').trim().toLowerCase();
    const initPassword = process.env.INIT_ADMIN_PASSWORD || '';
    const initName = (process.env.INIT_ADMIN_NAME || 'إدارة مبادرة قلب المجتمع').trim();

    if (initEmail && initPassword) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(initEmail)) {
        console.warn('[security] INIT_ADMIN_EMAIL is invalid; skipping env admin bootstrap.');
      } else if (!isStrongPassword(initPassword)) {
        console.warn(
          '[security] INIT_ADMIN_PASSWORD does not meet strength policy (min 10 chars, upper, lower, digit); skipping env admin bootstrap.'
        );
      } else {
        db.prepare(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
        ).run(initName, initEmail, hashPassword(initPassword), 'super_admin');
        console.log(`[security] Initial super_admin bootstrapped from environment (${initEmail}).`);
      }
    } else {
      console.log(
        '[security] No admin account exists yet. Complete one-time admin setup on /login.'
      );
    }
  }

  const orgCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM organizations').get() as { cnt: number }
  ).cnt;

  if (orgCount === 0) {
    const orgRes = db
      .prepare(
        `INSERT INTO organizations (
          name_ar, name_en, slug, code_prefix, description_ar, description_en,
          primary_color, secondary_color, background_color, accent_color,
          signer_name_ar, signer_name_en, signer_title_ar, signer_title_en,
          website, email, is_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'مبادرة قلب المجتمع',
        'Heart of the Community Initiative',
        'heart-of-the-community',
        'HOC',
        'مبادرة مجتمعية تطوعية تُعنى بتمكين الشباب وتطوير المهارات وتعزيز الأثر المجتمعي المستدام.',
        'A community volunteer initiative dedicated to youth empowerment, skill building, and sustainable social impact.',
        '#722731',
        '#F9E0DF',
        '#FFFFFF',
        '#C89B3C',
        'ماريا الآغا',
        'Maria Al-Agha',
        'مؤسسة المبادرة (Founder)',
        'Founder',
        'https://heartcommunity.org',
        'info@heartcommunity.org',
        1
      );
    const orgId = Number(orgRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO certificate_templates (
        organization_id, name_ar, name_en, layout, language, orientation, font_family,
        primary_color, secondary_color, background_color, accent_color, text_color,
        title_ar, title_en, subtitle_ar, subtitle_en,
        signer_name_ar, signer_name_en, signer_title_ar, signer_title_en, is_default
      ) VALUES (?, ?, ?, 'classic', 'ar', 'landscape', 'Cairo', '#722731', '#F9E0DF', '#FFFFFF', '#C89B3C', '#2B171A', 'شهادة حضور', 'CERTIFICATE OF ATTENDANCE', 'تشهد مبادرة قلب المجتمع بأن', 'Heart of the Community certifies that', 'ماريا الآغا', 'Maria Al-Agha', 'مؤسسة المبادرة (Founder)', 'Founder', 1)`
    ).run(orgId, 'التصميم الرئيسي الموحد', 'Unified Master Template');
  }

  const allOrgs = db.prepare('SELECT id FROM organizations').all() as Array<{ id: number }>;
  for (const org of allOrgs) {
    ensureMasterTemplateForOrg(org.id);
  }
}
