import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  getDefaultMasterTemplate,
  getDefaultTypeConfigs,
  type CertificateTypeConfig,
  type MasterTemplate,
} from '../shared/types.js';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT_DIR, 'data');
export const LEGACY_UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(DATA_DIR, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, 'certificate-hub.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function hasColumn(tableName: string, colName: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === colName);
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS organizations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE,
      code_prefix TEXT NOT NULL DEFAULT 'CERT',
      description_ar TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      primary_color TEXT NOT NULL DEFAULT '#722731',
      secondary_color TEXT NOT NULL DEFAULT '#F9E0DF',
      background_color TEXT NOT NULL DEFAULT '#FFFFFF',
      accent_color TEXT NOT NULL DEFAULT '#C89B3C',
      logo_url TEXT NOT NULL DEFAULT '',
      signature_url TEXT NOT NULL DEFAULT '',
      signer_name_ar TEXT NOT NULL DEFAULT '',
      signer_name_en TEXT NOT NULL DEFAULT '',
      signer_title_ar TEXT NOT NULL DEFAULT '',
      signer_title_en TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS master_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
      primary_color TEXT NOT NULL DEFAULT '#722731',
      secondary_color TEXT NOT NULL DEFAULT '#F9E0DF',
      background_color TEXT NOT NULL DEFAULT '#FFFFFF',
      accent_color TEXT NOT NULL DEFAULT '#C89B3C',
      text_color TEXT NOT NULL DEFAULT '#2B171A',
      border_style TEXT NOT NULL DEFAULT 'royal_double',
      bg_style TEXT NOT NULL DEFAULT 'soft_blush_white',
      font_family TEXT NOT NULL DEFAULT 'Cairo',
      logo_url TEXT NOT NULL DEFAULT '',
      logo_position TEXT NOT NULL DEFAULT 'top_center',
      signature_url TEXT NOT NULL DEFAULT '',
      seal_url TEXT NOT NULL DEFAULT '',
      signer_name_ar TEXT NOT NULL DEFAULT 'ماريا الآغا',
      signer_name_en TEXT NOT NULL DEFAULT 'Maria Al-Agha',
      signer_title_ar TEXT NOT NULL DEFAULT 'مؤسسة المبادرة (Founder)',
      signer_title_en TEXT NOT NULL DEFAULT 'Founder',
      show_signer INTEGER NOT NULL DEFAULT 1,
      signer_name_size INTEGER NOT NULL DEFAULT 29,
      signer_title_size INTEGER NOT NULL DEFAULT 12,
      element_spacing TEXT NOT NULL DEFAULT 'balanced',
      header_offset_y INTEGER NOT NULL DEFAULT 0,
      title_offset_y INTEGER NOT NULL DEFAULT 0,
      intro_offset_y INTEGER NOT NULL DEFAULT 0,
      name_offset_y INTEGER NOT NULL DEFAULT 0,
      body_offset_y INTEGER NOT NULL DEFAULT 0,
      metadata_offset_y INTEGER NOT NULL DEFAULT 0,
      signer_offset_y INTEGER NOT NULL DEFAULT 0,
      workshop_chip_color TEXT NOT NULL DEFAULT '#F9E0DF',
      hours_chip_color TEXT NOT NULL DEFAULT '#F9E0DF',
      date_chip_color TEXT NOT NULL DEFAULT '#F9E0DF',
      workshop_chip_scale INTEGER NOT NULL DEFAULT 100,
      hours_chip_scale INTEGER NOT NULL DEFAULT 100,
      date_chip_scale INTEGER NOT NULL DEFAULT 100,
      workshop_chip_offset_y INTEGER NOT NULL DEFAULT 0,
      hours_chip_offset_y INTEGER NOT NULL DEFAULT 0,
      date_chip_offset_y INTEGER NOT NULL DEFAULT 0,
      title_size INTEGER NOT NULL DEFAULT 40,
      name_size INTEGER NOT NULL DEFAULT 38,
      body_size INTEGER NOT NULL DEFAULT 17,
      intro_size INTEGER NOT NULL DEFAULT 17,
      show_qr INTEGER NOT NULL DEFAULT 1,
      show_code INTEGER NOT NULL DEFAULT 1,
      show_seal INTEGER NOT NULL DEFAULT 1,
      show_border_pattern INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificate_type_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      cert_type TEXT NOT NULL CHECK (cert_type IN ('trainer', 'participant', 'contributor')),
      label_ar TEXT NOT NULL,
      label_en TEXT NOT NULL DEFAULT '',
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL DEFAULT '',
      intro_ar TEXT NOT NULL,
      intro_en TEXT NOT NULL DEFAULT '',
      body_male_ar TEXT NOT NULL,
      body_female_ar TEXT NOT NULL,
      body_en TEXT NOT NULL DEFAULT '',
      show_hours INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(organization_id, cert_type)
    );

    CREATE TABLE IF NOT EXISTS certificate_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      layout TEXT NOT NULL DEFAULT 'classic',
      language TEXT NOT NULL DEFAULT 'ar',
      orientation TEXT NOT NULL DEFAULT 'landscape',
      font_family TEXT NOT NULL DEFAULT 'Cairo',
      primary_color TEXT NOT NULL DEFAULT '#722731',
      secondary_color TEXT NOT NULL DEFAULT '#F9E0DF',
      background_color TEXT NOT NULL DEFAULT '#FFFFFF',
      accent_color TEXT NOT NULL DEFAULT '#C89B3C',
      text_color TEXT NOT NULL DEFAULT '#2B171A',
      title_ar TEXT NOT NULL DEFAULT 'شهادة حضور',
      title_en TEXT NOT NULL DEFAULT 'CERTIFICATE OF ATTENDANCE',
      subtitle_ar TEXT NOT NULL DEFAULT 'تشهد مبادرة قلب المجتمع بأن',
      subtitle_en TEXT NOT NULL DEFAULT 'Heart of the Community certifies that',
      body_ar TEXT NOT NULL DEFAULT '',
      body_en TEXT NOT NULL DEFAULT '',
      footer_ar TEXT NOT NULL DEFAULT '',
      footer_en TEXT NOT NULL DEFAULT '',
      signer_name_ar TEXT NOT NULL DEFAULT '',
      signer_name_en TEXT NOT NULL DEFAULT '',
      signer_title_ar TEXT NOT NULL DEFAULT '',
      signer_title_en TEXT NOT NULL DEFAULT '',
      signer2_name_ar TEXT NOT NULL DEFAULT '',
      signer2_name_en TEXT NOT NULL DEFAULT '',
      signer2_title_ar TEXT NOT NULL DEFAULT '',
      signer2_title_en TEXT NOT NULL DEFAULT '',
      show_qr INTEGER NOT NULL DEFAULT 1,
      show_code INTEGER NOT NULL DEFAULT 1,
      show_hours INTEGER NOT NULL DEFAULT 1,
      show_trainer INTEGER NOT NULL DEFAULT 1,
      show_date INTEGER NOT NULL DEFAULT 1,
      show_seal INTEGER NOT NULL DEFAULT 1,
      show_border_pattern INTEGER NOT NULL DEFAULT 1,
      logo_url TEXT NOT NULL DEFAULT '',
      signature_url TEXT NOT NULL DEFAULT '',
      background_image_url TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workshops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL DEFAULT '',
      trainer_name_ar TEXT NOT NULL,
      trainer_name_en TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      end_date TEXT NOT NULL DEFAULT '',
      hours REAL NOT NULL DEFAULT 2,
      mode TEXT NOT NULL DEFAULT 'in_person',
      location TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      custom_body_female_ar TEXT NOT NULL DEFAULT '',
      custom_body_male_ar TEXT NOT NULL DEFAULT '',
      default_template_id INTEGER REFERENCES certificate_templates(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      full_name_ar TEXT NOT NULL,
      full_name_en TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      affiliation TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT 'female',
      roles_json TEXT NOT NULL DEFAULT '["participant"]',
      default_contributor_role TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_org_email
      ON participants(organization_id, lower(email))
      WHERE email != '';

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_code TEXT NOT NULL UNIQUE,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
      participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      template_id INTEGER NOT NULL REFERENCES certificate_templates(id) ON DELETE RESTRICT,
      cert_type TEXT NOT NULL DEFAULT 'participant' CHECK (cert_type IN ('trainer', 'participant', 'contributor')),
      recipient_gender TEXT NOT NULL DEFAULT 'female' CHECK (recipient_gender IN ('male', 'female')),
      role_title TEXT NOT NULL DEFAULT '',
      activity_title_ar TEXT NOT NULL DEFAULT '',
      activity_title_en TEXT NOT NULL DEFAULT '',
      activity_date TEXT NOT NULL DEFAULT '',
      contribution_hours REAL NOT NULL DEFAULT 0,
      replaces_certificate_id INTEGER REFERENCES certificates(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      issued_by TEXT NOT NULL DEFAULT 'System',
      custom_note TEXT NOT NULL DEFAULT '',
      custom_body_ar TEXT NOT NULL DEFAULT '',
      revoked_at TEXT,
      revoked_by TEXT,
      revocation_reason TEXT,
      download_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_certificates_org ON certificates(organization_id);
    CREATE INDEX IF NOT EXISTS idx_certificates_code ON certificates(certificate_code);
    CREATE INDEX IF NOT EXISTS idx_workshops_org ON workshops(organization_id);
    CREATE INDEX IF NOT EXISTS idx_participants_org ON participants(organization_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER REFERENCES organizations(id) ON DELETE SET NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL DEFAULT 'System',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      summary_ar TEXT NOT NULL,
      summary_en TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workshop_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
      participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(workshop_id, participant_id)
    );

    CREATE INDEX IF NOT EXISTS idx_workshop_participants_workshop ON workshop_participants(workshop_id);
    CREATE INDEX IF NOT EXISTS idx_workshop_participants_participant ON workshop_participants(participant_id);

    CREATE TABLE IF NOT EXISTS uploaded_assets (
      filename TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      data BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
  `);

  // Safe Additive Migrations for existing databases (preserves ALL existing data!)
  if (!hasColumn('participants', 'gender')) {
    db.exec(`ALTER TABLE participants ADD COLUMN gender TEXT NOT NULL DEFAULT 'female'`);
  }
  if (!hasColumn('participants', 'roles_json')) {
    db.exec(`ALTER TABLE participants ADD COLUMN roles_json TEXT NOT NULL DEFAULT '["participant"]'`);
  }
  if (!hasColumn('participants', 'default_contributor_role')) {
    db.exec(`ALTER TABLE participants ADD COLUMN default_contributor_role TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('participants', 'assigned_workshop_id')) {
    db.exec(`ALTER TABLE participants ADD COLUMN assigned_workshop_id INTEGER REFERENCES workshops(id) ON DELETE SET NULL`);
  }

  if (!hasColumn('certificates', 'cert_type')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN cert_type TEXT NOT NULL DEFAULT 'participant'`);
  }
  if (!hasColumn('certificates', 'recipient_gender')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN recipient_gender TEXT NOT NULL DEFAULT 'female'`);
  }
  if (!hasColumn('certificates', 'role_title')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN role_title TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('certificates', 'activity_title_ar')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN activity_title_ar TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('certificates', 'activity_title_en')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN activity_title_en TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('certificates', 'activity_date')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN activity_date TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('certificates', 'contribution_hours')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN contribution_hours REAL NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('certificates', 'replaces_certificate_id')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN replaces_certificate_id INTEGER`);
  }
  if (!hasColumn('certificates', 'custom_body_ar')) {
    db.exec(`ALTER TABLE certificates ADD COLUMN custom_body_ar TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('workshops', 'custom_body_female_ar')) {
    db.exec(`ALTER TABLE workshops ADD COLUMN custom_body_female_ar TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('workshops', 'custom_body_male_ar')) {
    db.exec(`ALTER TABLE workshops ADD COLUMN custom_body_male_ar TEXT NOT NULL DEFAULT ''`);
  }
  if (!hasColumn('master_templates', 'intro_size')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN intro_size INTEGER NOT NULL DEFAULT 17`);
  }
  if (!hasColumn('master_templates', 'show_signer')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN show_signer INTEGER NOT NULL DEFAULT 1`);
  }
  if (!hasColumn('master_templates', 'signer_name_size')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN signer_name_size INTEGER NOT NULL DEFAULT 29`);
  }
  if (!hasColumn('master_templates', 'signer_title_size')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN signer_title_size INTEGER NOT NULL DEFAULT 12`);
  }
  if (!hasColumn('master_templates', 'header_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN header_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'title_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN title_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'intro_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN intro_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'name_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN name_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'body_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN body_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'metadata_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN metadata_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'signer_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN signer_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'workshop_chip_color')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN workshop_chip_color TEXT NOT NULL DEFAULT '#F9E0DF'`);
  }
  if (!hasColumn('master_templates', 'hours_chip_color')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN hours_chip_color TEXT NOT NULL DEFAULT '#F9E0DF'`);
  }
  if (!hasColumn('master_templates', 'date_chip_color')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN date_chip_color TEXT NOT NULL DEFAULT '#F9E0DF'`);
  }
  if (!hasColumn('master_templates', 'workshop_chip_scale')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN workshop_chip_scale INTEGER NOT NULL DEFAULT 100`);
  }
  if (!hasColumn('master_templates', 'hours_chip_scale')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN hours_chip_scale INTEGER NOT NULL DEFAULT 100`);
  }
  if (!hasColumn('master_templates', 'date_chip_scale')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN date_chip_scale INTEGER NOT NULL DEFAULT 100`);
  }
  if (!hasColumn('master_templates', 'workshop_chip_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN workshop_chip_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'hours_chip_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN hours_chip_offset_y INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn('master_templates', 'date_chip_offset_y')) {
    db.exec(`ALTER TABLE master_templates ADD COLUMN date_chip_offset_y INTEGER NOT NULL DEFAULT 0`);
  }

  // Upgrade unique duplicate-prevention index to (workshop_id, participant_id, cert_type)
  // so the same person can hold different roles/types in different or same activities,
  // while exact duplicate (same person + same activity + same certificate type) is strictly blocked!
  db.exec(`DROP INDEX IF EXISTS idx_unique_active_cert_per_workshop;`);
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_cert_activity_type
      ON certificates(workshop_id, participant_id, cert_type)
      WHERE status = 'active';
  `);

  // Safe migration: replace previous default signer with Founder Maria Al-Agha & clear certificate logo
  db.exec(`
    UPDATE master_templates
    SET signer_name_ar = 'ماريا الآغا',
        signer_name_en = 'Maria Al-Agha',
        signer_title_ar = 'مؤسسة المبادرة (Founder)',
        signer_title_en = 'Founder',
        logo_url = '',
        signature_url = '',
        updated_at = datetime('now')
    WHERE signer_name_ar IN ('إدارة مبادرة قلب المجتمع', 'أ. سارة العبدالله', '');
  `);

  db.exec(`
    UPDATE organizations
    SET signer_name_ar = 'ماريا الآغا',
        signer_name_en = 'Maria Al-Agha',
        signer_title_ar = 'مؤسسة المبادرة (Founder)',
        signer_title_en = 'Founder'
    WHERE signer_name_ar IN ('إدارة مبادرة قلب المجتمع', 'أ. سارة العبدالله', '');
  `);
}

export function ensureMasterTemplateForOrg(orgId: number): {
  master: MasterTemplate;
  types: CertificateTypeConfig[];
} {
  let master = db
    .prepare('SELECT * FROM master_templates WHERE organization_id = ?')
    .get(orgId) as unknown as MasterTemplate | undefined;

  if (!master) {
    const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId) as
      | {
          primary_color?: string;
          secondary_color?: string;
          background_color?: string;
          accent_color?: string;
          logo_url?: string;
          signature_url?: string;
          signer_name_ar?: string;
          signer_name_en?: string;
          signer_title_ar?: string;
          signer_title_en?: string;
        }
      | undefined;

    const def = getDefaultMasterTemplate(orgId);
    db.prepare(
      `INSERT INTO master_templates (
        organization_id, primary_color, secondary_color, background_color, accent_color, text_color,
        border_style, bg_style, font_family, logo_url, logo_position, signature_url, seal_url,
        signer_name_ar, signer_name_en, signer_title_ar, signer_title_en,
        element_spacing, title_size, name_size, body_size, intro_size,
        show_qr, show_code, show_seal, show_border_pattern
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      orgId,
      org?.primary_color || def.primary_color,
      org?.secondary_color || def.secondary_color,
      org?.background_color || def.background_color,
      org?.accent_color || def.accent_color,
      def.text_color,
      def.border_style,
      def.bg_style,
      def.font_family,
      org?.logo_url || def.logo_url,
      def.logo_position,
      org?.signature_url || def.signature_url,
      def.seal_url,
      org?.signer_name_ar || def.signer_name_ar,
      org?.signer_name_en || def.signer_name_en,
      org?.signer_title_ar || def.signer_title_ar,
      org?.signer_title_en || def.signer_title_en,
      def.element_spacing,
      def.title_size,
      def.name_size,
      def.body_size,
      def.intro_size,
      def.show_qr,
      def.show_code,
      def.show_seal,
      def.show_border_pattern
    );

    master = db
      .prepare('SELECT * FROM master_templates WHERE organization_id = ?')
      .get(orgId) as unknown as MasterTemplate;
  }

  const defaults = getDefaultTypeConfigs(orgId);
  for (const cfg of defaults) {
    const exists = db
      .prepare('SELECT id FROM certificate_type_configs WHERE organization_id = ? AND cert_type = ?')
      .get(orgId, cfg.cert_type);
    if (!exists) {
      db.prepare(
        `INSERT INTO certificate_type_configs (
          organization_id, cert_type, label_ar, label_en, title_ar, title_en,
          intro_ar, intro_en, body_male_ar, body_female_ar, body_en, show_hours
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        orgId,
        cfg.cert_type,
        cfg.label_ar,
        cfg.label_en,
        cfg.title_ar,
        cfg.title_en,
        cfg.intro_ar,
        cfg.intro_en,
        cfg.body_male_ar,
        cfg.body_female_ar,
        cfg.body_en,
        cfg.show_hours
      );
    }
  }

  const types = db
    .prepare(
      `SELECT * FROM certificate_type_configs
       WHERE organization_id = ?
       ORDER BY CASE cert_type WHEN 'trainer' THEN 1 WHEN 'participant' THEN 2 ELSE 3 END`
    )
    .all(orgId) as unknown as CertificateTypeConfig[];

  return { master, types };
}

export function resetMasterTemplateForOrg(orgId: number): {
  master: MasterTemplate;
  types: CertificateTypeConfig[];
} {
  const def = getDefaultMasterTemplate(orgId);
  db.prepare(
    `UPDATE master_templates SET
      primary_color=?, secondary_color=?, background_color=?, accent_color=?, text_color=?,
      border_style=?, bg_style=?, font_family=?, logo_url=?, logo_position=?,
      signature_url=?, seal_url=?, signer_name_ar=?, signer_name_en=?,
      signer_title_ar=?, signer_title_en=?,
      show_signer=?, signer_name_size=?, signer_title_size=?, element_spacing=?,
      header_offset_y=?, title_offset_y=?, intro_offset_y=?, name_offset_y=?,
      body_offset_y=?, metadata_offset_y=?, signer_offset_y=?,
      workshop_chip_color=?, hours_chip_color=?, date_chip_color=?,
      workshop_chip_scale=?, hours_chip_scale=?, date_chip_scale=?,
      workshop_chip_offset_y=?, hours_chip_offset_y=?, date_chip_offset_y=?,
      title_size=?, name_size=?, body_size=?, intro_size=?,
      show_qr=?, show_code=?, show_seal=?, show_border_pattern=?,
      updated_at = datetime('now')
     WHERE organization_id = ?`
  ).run(
    def.primary_color,
    def.secondary_color,
    def.background_color,
    def.accent_color,
    def.text_color,
    def.border_style,
    def.bg_style,
    def.font_family,
    def.logo_url,
    def.logo_position,
    def.signature_url,
    def.seal_url,
    def.signer_name_ar,
    def.signer_name_en,
    def.signer_title_ar,
    def.signer_title_en,
    def.show_signer,
    def.signer_name_size,
    def.signer_title_size,
    def.element_spacing,
    def.header_offset_y,
    def.title_offset_y,
    def.intro_offset_y,
    def.name_offset_y,
    def.body_offset_y,
    def.metadata_offset_y,
    def.signer_offset_y,
    def.workshop_chip_color,
    def.hours_chip_color,
    def.date_chip_color,
    def.workshop_chip_scale,
    def.hours_chip_scale,
    def.date_chip_scale,
    def.workshop_chip_offset_y,
    def.hours_chip_offset_y,
    def.date_chip_offset_y,
    def.title_size,
    def.name_size,
    def.body_size,
    def.intro_size,
    def.show_qr,
    def.show_code,
    def.show_seal,
    def.show_border_pattern,
    orgId
  );

  const defaults = getDefaultTypeConfigs(orgId);
  for (const cfg of defaults) {
    db.prepare(
      `UPDATE certificate_type_configs SET
        label_ar=?, label_en=?, title_ar=?, title_en=?,
        intro_ar=?, intro_en=?, body_male_ar=?, body_female_ar=?, body_en=?,
        show_hours=?, updated_at = datetime('now')
       WHERE organization_id = ? AND cert_type = ?`
    ).run(
      cfg.label_ar,
      cfg.label_en,
      cfg.title_ar,
      cfg.title_en,
      cfg.intro_ar,
      cfg.intro_en,
      cfg.body_male_ar,
      cfg.body_female_ar,
      cfg.body_en,
      cfg.show_hours,
      orgId,
      cfg.cert_type
    );
  }

  return ensureMasterTemplateForOrg(orgId);
}

export function saveUploadedAsset(
  filename: string,
  mimeType: string,
  originalName: string,
  data: Buffer
): void {
  db.prepare(
    `INSERT OR REPLACE INTO uploaded_assets (filename, mime_type, original_name, data)
     VALUES (?, ?, ?, ?)`
  ).run(filename, mimeType, originalName, data);
}

export function getUploadedAsset(
  filename: string
): { filename: string; mime_type: string; data: Uint8Array } | undefined {
  const safeName = path.basename(filename);
  return db
    .prepare('SELECT filename, mime_type, data FROM uploaded_assets WHERE filename = ?')
    .get(safeName) as
    | { filename: string; mime_type: string; data: Uint8Array }
    | undefined;
}

