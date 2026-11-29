import { Router } from 'express';
import { z } from 'zod';
import { db, ensureMasterTemplateForOrg } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';
import { generateUniqueCertificateCode } from '../seed.js';
import { createRateLimiter, noStoreCache } from '../security.js';
import {
  generateCertificatesZipBuffer,
  generateQrDataUrl,
  generateUnifiedCertificatePdfBuffer,
} from '../pdf.js';
import {
  CERTIFICATE_TYPE_LABELS,
  type CertificateRenderData,
  type CertificateType,
  type CertificateTypeConfig,
  type MasterTemplate,
  type Organization,
  type RecipientGender,
} from '../../shared/types.js';

export const certificatesRouter = Router();
export const publicVerifyRouter = Router();

const publicVerifyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  messageAr: 'تم تجاوز حد طلبات التحقق مؤقتاً. يرجى المحاولة بعد دقيقة',
  messageEn: 'Too many verification requests. Please try again in a minute.',
});

const publicPdfLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  messageAr: 'تم تجاوز حد تحميل ملفات PDF مؤقتاً. يرجى المحاولة بعد دقيقة',
  messageEn: 'Too many PDF download requests. Please wait a minute.',
});

publicVerifyRouter.use(noStoreCache);

function resolvePublicOrigin(req: import('express').Request): string {
  const configured = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  if (configured) return configured;
  return `${req.protocol}://${req.get('host')}`;
}

interface FullCertRow {
  id: number;
  certificate_code: string;
  organization_id: number;
  workshop_id: number;
  participant_id: number;
  template_id: number;
  cert_type: CertificateType;
  recipient_gender: RecipientGender;
  role_title: string;
  activity_title_ar: string;
  activity_title_en: string;
  activity_date: string;
  contribution_hours: number;
  replaces_certificate_id: number | null;
  status: 'active' | 'revoked';
  issued_at: string;
  issued_by: string;
  custom_note: string;
  custom_body_ar?: string;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  download_count: number;
  created_at: string;
  participant_name_ar: string;
  participant_name_en: string;
  participant_email: string;
  workshop_title_ar: string;
  workshop_title_en: string;
  trainer_name_ar: string;
  trainer_name_en: string;
  workshop_date: string;
  workshop_hours: number;
  workshop_custom_body_female_ar?: string;
  workshop_custom_body_male_ar?: string;
  org_name_ar: string;
  org_name_en: string;
  org_logo_url: string;
  org_signature_url: string;
  org_primary_color: string;
  org_secondary_color: string;
}

function getUnifiedConfigForRow(row: FullCertRow): {
  master: MasterTemplate;
  typeConfig: CertificateTypeConfig;
} {
  const { master, types } = ensureMasterTemplateForOrg(row.organization_id);
  const safeType: CertificateType = ['trainer', 'participant', 'contributor'].includes(row.cert_type)
    ? row.cert_type
    : 'participant';
  const typeConfig = types.find((t) => t.cert_type === safeType) || types[0];
  return { master, typeConfig };
}

function getFullCertificateById(id: number): FullCertRow | undefined {
  return db
    .prepare(
      `SELECT c.*,
        p.full_name_ar as participant_name_ar,
        p.full_name_en as participant_name_en,
        p.email as participant_email,
        w.title_ar as workshop_title_ar,
        w.title_en as workshop_title_en,
        w.trainer_name_ar,
        w.trainer_name_en,
        w.date as workshop_date,
        w.hours as workshop_hours,
        w.custom_body_female_ar as workshop_custom_body_female_ar,
        w.custom_body_male_ar as workshop_custom_body_male_ar,
        o.name_ar as org_name_ar,
        o.name_en as org_name_en,
        o.logo_url as org_logo_url,
        o.signature_url as org_signature_url,
        o.primary_color as org_primary_color,
        o.secondary_color as org_secondary_color
       FROM certificates c
       JOIN participants p ON p.id = c.participant_id
       JOIN workshops w ON w.id = c.workshop_id
       JOIN organizations o ON o.id = c.organization_id
       WHERE c.id = ?`
    )
    .get(id) as unknown as FullCertRow | undefined;
}

function getFullCertificateByCode(code: string): FullCertRow | undefined {
  return db
    .prepare(
      `SELECT c.*,
        p.full_name_ar as participant_name_ar,
        p.full_name_en as participant_name_en,
        p.email as participant_email,
        w.title_ar as workshop_title_ar,
        w.title_en as workshop_title_en,
        w.trainer_name_ar,
        w.trainer_name_en,
        w.date as workshop_date,
        w.hours as workshop_hours,
        w.custom_body_female_ar as workshop_custom_body_female_ar,
        w.custom_body_male_ar as workshop_custom_body_male_ar,
        o.name_ar as org_name_ar,
        o.name_en as org_name_en,
        o.logo_url as org_logo_url,
        o.signature_url as org_signature_url,
        o.primary_color as org_primary_color,
        o.secondary_color as org_secondary_color
       FROM certificates c
       JOIN participants p ON p.id = c.participant_id
       JOIN workshops w ON w.id = c.workshop_id
       JOIN organizations o ON o.id = c.organization_id
       WHERE upper(c.certificate_code) = upper(?)`
    )
    .get(code.trim()) as unknown as FullCertRow | undefined;
}

function buildRenderData(row: FullCertRow, origin: string): CertificateRenderData {
  const safeType: CertificateType = ['trainer', 'participant', 'contributor'].includes(row.cert_type)
    ? row.cert_type
    : 'participant';
  const gender: RecipientGender = row.recipient_gender === 'male' ? 'male' : 'female';
  const workshopCustomBody =
    safeType === 'participant'
      ? gender === 'male'
        ? (row.workshop_custom_body_male_ar || row.workshop_custom_body_female_ar || '').trim()
        : (row.workshop_custom_body_female_ar || row.workshop_custom_body_male_ar || '').trim()
      : '';
  const resolvedCustomBody = (row.custom_body_ar || '').trim() || workshopCustomBody;

  return {
    certificateCode: row.certificate_code,
    certType: safeType,
    recipientGender: gender,
    participantNameAr: row.participant_name_ar,
    participantNameEn: row.participant_name_en,
    workshopTitleAr: row.activity_title_ar || row.workshop_title_ar,
    workshopTitleEn: row.activity_title_en || row.workshop_title_en,
    roleTitle: row.role_title || '',
    trainerNameAr: row.trainer_name_ar,
    trainerNameEn: row.trainer_name_en,
    workshopDate: row.activity_date || row.workshop_date,
    hours: safeType === 'contributor' ? 0 : row.workshop_hours,
    contributionHours: Number(row.contribution_hours) || 0,
    issuedAt: row.issued_at,
    verifyUrl: `${origin}/verify/${row.certificate_code}`,
    orgNameAr: row.org_name_ar,
    orgNameEn: row.org_name_en,
    orgLogoUrl: row.org_logo_url,
    orgSignatureUrl: row.org_signature_url,
    status: row.status,
    customNote: row.custom_note,
    customBodyAr: resolvedCustomBody,
  };
}

function addRoleToPerson(participantId: number, role: CertificateType): void {
  const row = db
    .prepare('SELECT roles_json FROM participants WHERE id = ?')
    .get(participantId) as { roles_json?: string } | undefined;
  if (!row) return;
  let roles: string[] = [];
  try {
    const parsed = JSON.parse(row.roles_json || '[]');
    if (Array.isArray(parsed)) roles = parsed;
  } catch {
    roles = [];
  }
  if (!roles.includes(role)) {
    roles.push(role);
    db.prepare('UPDATE participants SET roles_json = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
      JSON.stringify(roles),
      participantId
    );
  }
}

// List certificates
certificatesRouter.get('/', requireAuth, (req, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const workshopId = req.query.workshopId ? Number(req.query.workshopId) : null;
  const status = String(req.query.status || '').trim();
  const certType = String(req.query.certType || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (orgId) {
    clauses.push('c.organization_id = ?');
    params.push(orgId);
  }
  if (workshopId) {
    clauses.push('c.workshop_id = ?');
    params.push(workshopId);
  }
  if (status === 'active' || status === 'revoked') {
    clauses.push('c.status = ?');
    params.push(status);
  }
  if (certType === 'trainer' || certType === 'participant' || certType === 'contributor') {
    clauses.push('c.cert_type = ?');
    params.push(certType);
  }
  if (search) {
    clauses.push(
      '(c.certificate_code LIKE ? OR p.full_name_ar LIKE ? OR p.full_name_en LIKE ? OR p.email LIKE ? OR w.title_ar LIKE ? OR c.activity_title_ar LIKE ? OR c.role_title LIKE ?)'
    );
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const certificates = db
    .prepare(
      `SELECT c.*,
        p.full_name_ar as participant_name_ar,
        p.full_name_en as participant_name_en,
        p.email as participant_email,
        w.title_ar as workshop_title_ar,
        w.title_en as workshop_title_en,
        w.trainer_name_ar,
        w.trainer_name_en,
        w.date as workshop_date,
        w.hours as workshop_hours,
        w.custom_body_female_ar as workshop_custom_body_female_ar,
        w.custom_body_male_ar as workshop_custom_body_male_ar,
        o.name_ar as org_name_ar,
        o.name_en as org_name_en
       FROM certificates c
       JOIN participants p ON p.id = c.participant_id
       JOIN workshops w ON w.id = c.workshop_id
       JOIN organizations o ON o.id = c.organization_id
       ${where}
       ORDER BY c.id DESC`
    )
    .all(...params);

  res.json({ certificates });
});

// Get single certificate with Unified Master Template + Type Config + QR for preview
certificatesRouter.get('/:id', requireAuth, async (req, res) => {
  const row = getFullCertificateById(Number(req.params.id));
  if (!row) {
    res.status(404).json({ message_ar: 'الشهادة غير موجودة', message_en: 'Certificate not found' });
    return;
  }

  const { master, typeConfig } = getUnifiedConfigForRow(row);
  const origin = resolvePublicOrigin(req);
  const renderData = buildRenderData(row, origin);
  renderData.qrDataUrl = await generateQrDataUrl(
    renderData.verifyUrl,
    master.primary_color || '#722731'
  );

  res.json({ certificate: row, master, typeConfig, renderData });
});

// Smart Single & Batch Issuance (auto-selects Master Template + Certificate Type Config)
certificatesRouter.post('/issue', requireAuth, (req: AuthenticatedRequest, res) => {
  const recipientItemSchema = z.object({
    participant_id: z.coerce.number().int().positive(),
    gender: z.enum(['female', 'male']).optional(),
    role_title: z.string().max(120).optional(),
    contribution_hours: z.coerce.number().min(0).max(500).optional(),
  });

  const schema = z.object({
    organization_id: z.coerce.number().int().positive(),
    workshop_id: z.coerce.number().int().positive(),
    cert_type: z.enum(['trainer', 'participant', 'contributor']).default('participant'),
    participant_ids: z.array(z.coerce.number().int().positive()).optional(),
    recipients: z.array(recipientItemSchema).optional(),
    role_title: z.string().max(120).default(''),
    recipient_gender: z.enum(['female', 'male']).optional(),
    activity_title_ar: z.string().max(200).default(''),
    activity_title_en: z.string().max(200).default(''),
    activity_date: z.string().max(30).default(''),
    contribution_hours: z.coerce.number().min(0).max(500).default(0),
    replaces_certificate_id: z.coerce.number().int().positive().nullable().optional(),
    issued_at: z.string().optional(),
    custom_note: z.string().max(400).default(''),
    custom_body_ar: z.string().max(1500).default(''),
    save_body_to_workshop: z.boolean().optional().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى تحديد نوع الشهادة والنشاط ومستفيد واحد على الأقل',
      message_en: 'Please select certificate type, activity, and at least one recipient',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  const recipientList: Array<{
    participant_id: number;
    gender?: RecipientGender;
    role_title?: string;
    contribution_hours?: number;
  }> =
    d.recipients && d.recipients.length > 0
      ? d.recipients
      : (d.participant_ids || []).map((id) => ({ participant_id: id }));

  if (recipientList.length === 0) {
    res.status(400).json({
      message_ar: 'يرجى تحديد مستفيد واحد على الأقل',
      message_en: 'Please select at least one recipient',
    });
    return;
  }

  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(d.organization_id) as
    | Organization
    | undefined;
  const workshop = db.prepare('SELECT * FROM workshops WHERE id = ?').get(d.workshop_id) as
    | { id: number; title_ar: string; title_en: string; date: string; organization_id: number }
    | undefined;

  if (!org || !workshop) {
    res.status(404).json({
      message_ar: 'المؤسسة أو الورشة المحددة غير موجودة',
      message_en: 'Selected organization or workshop was not found',
    });
    return;
  }

  // Ensure legacy template FK id exists
  let fallbackTpl = db
    .prepare('SELECT id FROM certificate_templates WHERE organization_id = ? ORDER BY is_default DESC, id ASC LIMIT 1')
    .get(d.organization_id) as { id: number } | undefined;
  if (!fallbackTpl) {
    const r = db
      .prepare("INSERT INTO certificate_templates (organization_id, name_ar, name_en, is_default) VALUES (?, 'التصميم الرئيسي الموحد', 'Unified Master Template', 1)")
      .run(d.organization_id);
    fallbackTpl = { id: Number(r.lastInsertRowid) };
  }

  ensureMasterTemplateForOrg(d.organization_id);

  // Deduplicate incoming recipients by participant_id
  const seenPIds = new Set<number>();
  const uniqueRecipients = recipientList.filter((r) => {
    if (seenPIds.has(r.participant_id)) return false;
    seenPIds.add(r.participant_id);
    return true;
  });

  const issuedAt = d.issued_at
    ? `${d.issued_at.slice(0, 10)} ${new Date().toTimeString().slice(0, 8)}`
    : new Date().toISOString().replace('T', ' ').slice(0, 19);

  const checkExistingActive = db.prepare(
    `SELECT c.id, c.certificate_code, p.full_name_ar, p.full_name_en
     FROM certificates c
     JOIN participants p ON p.id = c.participant_id
     WHERE c.workshop_id = ? AND c.participant_id = ? AND c.cert_type = ? AND c.status = 'active'`
  );

  const getPersonStmt = db.prepare(
    'SELECT id, full_name_ar, gender, default_contributor_role FROM participants WHERE id = ?'
  );

  const trimmedCustomBody = d.custom_body_ar.trim();
  const isUserAdmin = req.user?.role === 'super_admin' || req.user?.role === 'admin';
  const shouldSaveToWorkshop =
    Boolean(d.save_body_to_workshop) &&
    isUserAdmin &&
    d.cert_type === 'participant' &&
    trimmedCustomBody.length > 0;

  if (shouldSaveToWorkshop) {
    db.prepare(
      `UPDATE workshops SET custom_body_female_ar = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(trimmedCustomBody, d.workshop_id);
  }

  const certStoredCustomBody = shouldSaveToWorkshop ? '' : trimmedCustomBody;

  const insertCert = db.prepare(
    `INSERT INTO certificates (
      certificate_code, organization_id, workshop_id, participant_id, template_id,
      cert_type, recipient_gender, role_title, activity_title_ar, activity_title_en,
      activity_date, contribution_hours, replaces_certificate_id,
      status, issued_at, issued_by, custom_note, custom_body_ar
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
  );

  const issued: Array<{ id: number; certificate_code: string; participant_id: number; cert_type: CertificateType }> = [];
  const skippedDuplicates: Array<{
    participant_id: number;
    full_name_ar: string;
    full_name_en: string;
    existing_code: string;
  }> = [];

  db.exec('BEGIN');
  try {
    for (const rec of uniqueRecipients) {
      const existing = checkExistingActive.get(
        d.workshop_id,
        rec.participant_id,
        d.cert_type
      ) as
        | { id: number; certificate_code: string; full_name_ar: string; full_name_en: string }
        | undefined;

      if (existing) {
        skippedDuplicates.push({
          participant_id: rec.participant_id,
          full_name_ar: existing.full_name_ar,
          full_name_en: existing.full_name_en,
          existing_code: existing.certificate_code,
        });
        continue;
      }

      const person = getPersonStmt.get(rec.participant_id) as
        | { id: number; full_name_ar: string; gender: string; default_contributor_role: string }
        | undefined;
      if (!person) continue;

      const gender: RecipientGender =
        rec.gender || d.recipient_gender || (person.gender === 'male' ? 'male' : 'female');
      const roleTitle =
        d.cert_type === 'contributor'
          ? (rec.role_title || d.role_title || person.default_contributor_role || 'عضو فريق العمل').trim()
          : d.cert_type === 'trainer'
          ? gender === 'male'
            ? 'مدرب'
            : 'مدربة'
          : '';
      const contribHours =
        d.cert_type === 'contributor'
          ? Number(rec.contribution_hours ?? d.contribution_hours ?? 0)
          : 0;

      const code = generateUniqueCertificateCode(org.code_prefix);
      const info = insertCert.run(
        code,
        d.organization_id,
        d.workshop_id,
        rec.participant_id,
        fallbackTpl.id,
        d.cert_type,
        gender,
        roleTitle,
        d.activity_title_ar.trim() || workshop.title_ar,
        d.activity_title_en.trim() || workshop.title_en,
        d.activity_date.trim() || workshop.date,
        contribHours,
        d.replaces_certificate_id ?? null,
        issuedAt,
        req.user!.name,
        d.custom_note,
        certStoredCustomBody
      );

      // Keep unified person profile enriched with this role automatically!
      addRoleToPerson(rec.participant_id, d.cert_type);

      issued.push({
        id: Number(info.lastInsertRowid),
        certificate_code: code,
        participant_id: rec.participant_id,
        cert_type: d.cert_type,
      });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Issue certificate error:', err);
    res.status(409).json({
      message_ar: 'تعذر الإصدار بسبب وجود شهادة فعّالة مطابقة للشخص نفسه عن النشاط نفسه والنوع نفسه',
      message_en: 'Issuance blocked due to duplicate active certificate for the same person, activity, and type',
    });
    return;
  }

  if (issued.length === 0 && skippedDuplicates.length > 0) {
    res.status(409).json({
      message_ar: 'جميع الأشخاص المحددين لديهم شهادة فعّالة مسبقاً بنفس النوع عن نفس النشاط (تم منع التكرار)',
      message_en: 'All selected people already have an active certificate of this type for this activity',
      issued,
      skippedDuplicates,
    });
    return;
  }

  const typeLabel = CERTIFICATE_TYPE_LABELS[d.cert_type];
  recordAudit({
    req,
    organizationId: d.organization_id,
    action: issued.length > 1 ? 'certificate.batch_issue' : 'certificate.issue',
    entityType: 'certificate',
    entityId: issued.length === 1 ? issued[0].certificate_code : `batch:${issued.length}`,
    summaryAr:
      issued.length > 1
        ? `إصدار دفعة من ${issued.length} (${typeLabel.ar}) لنشاط "${d.activity_title_ar || workshop.title_ar}"`
        : `إصدار ${typeLabel.ar} (${issued[0].certificate_code}) لنشاط "${d.activity_title_ar || workshop.title_ar}"`,
    summaryEn:
      issued.length > 1
        ? `Issued batch of ${issued.length} (${typeLabel.en}) for "${d.activity_title_en || workshop.title_en || workshop.title_ar}"`
        : `Issued ${typeLabel.en} (${issued[0].certificate_code})`,
    details: {
      cert_type: d.cert_type,
      workshop_id: d.workshop_id,
      replaces_certificate_id: d.replaces_certificate_id ?? null,
      issuedCodes: issued.map((i) => i.certificate_code),
      skippedDuplicatesCount: skippedDuplicates.length,
    },
  });

  res.status(201).json({
    issued,
    skippedDuplicates,
    issuedCount: issued.length,
    skippedCount: skippedDuplicates.length,
  });
});

// Revoke a certificate with immutable reason & log (Admin / Super Admin only)
certificatesRouter.post('/:id/revoke', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    reason: z.string().min(3).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى كتابة سبب الإلغاء (3 أحرف على الأقل)',
      message_en: 'Please provide a revocation reason (at least 3 characters)',
    });
    return;
  }

  const cert = getFullCertificateById(id);
  if (!cert) {
    res.status(404).json({ message_ar: 'الشهادة غير موجودة', message_en: 'Certificate not found' });
    return;
  }
  if (cert.status === 'revoked') {
    res.status(400).json({ message_ar: 'الشهادة ملغاة مسبقاً', message_en: 'Certificate is already revoked' });
    return;
  }

  db.prepare(
    `UPDATE certificates SET
      status = 'revoked',
      revoked_at = datetime('now'),
      revoked_by = ?,
      revocation_reason = ?
     WHERE id = ?`
  ).run(req.user!.name, parsed.data.reason.trim(), id);

  const updated = getFullCertificateById(id);

  recordAudit({
    req,
    organizationId: cert.organization_id,
    action: 'certificate.revoke',
    entityType: 'certificate',
    entityId: cert.certificate_code,
    summaryAr: `إلغاء الشهادة ${cert.certificate_code} للمستفيد ${cert.participant_name_ar} — السبب: ${parsed.data.reason.trim()}`,
    summaryEn: `Revoked certificate ${cert.certificate_code} for ${cert.participant_name_en || cert.participant_name_ar} — Reason: ${parsed.data.reason.trim()}`,
    details: { reason: parsed.data.reason.trim(), certificate_id: id },
  });

  res.json({ certificate: updated });
});

// Download Single Certificate PDF (Unified Master Template)
certificatesRouter.get('/:id/pdf', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const row = getFullCertificateById(id);
    if (!row) {
      res.status(404).json({ message_ar: 'الشهادة غير موجودة', message_en: 'Certificate not found' });
      return;
    }

    const { master, typeConfig } = getUnifiedConfigForRow(row);
    const origin = resolvePublicOrigin(req);
    const renderData = buildRenderData(row, origin);
    const pdfBuf = await generateUnifiedCertificatePdfBuffer(master, typeConfig, renderData);

    db.prepare('UPDATE certificates SET download_count = download_count + 1 WHERE id = ?').run(id);

    recordAudit({
      req,
      organizationId: row.organization_id,
      action: 'certificate.download_pdf',
      entityType: 'certificate',
      entityId: row.certificate_code,
      summaryAr: `تنزيل ملف PDF للشهادة ${row.certificate_code}`,
      summaryEn: `Downloaded PDF for certificate ${row.certificate_code}`,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${row.certificate_code}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    console.error('PDF generation error:', err);
    res.status(500).json({
      message_ar: 'تعذر توليد ملف PDF للشهادة',
      message_en: 'Failed to generate certificate PDF',
    });
  }
});

// Download Batch ZIP of Certificates (Unified Master Template)
certificatesRouter.post('/batch-zip', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      certificate_ids: z.array(z.coerce.number().int().positive()).optional(),
      workshop_id: z.coerce.number().int().positive().optional(),
      include_revoked: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message_ar: 'طلب تنزيل ZIP غير صالح', message_en: 'Invalid ZIP request' });
      return;
    }

    let ids: number[] = [];
    if (parsed.data.certificate_ids && parsed.data.certificate_ids.length > 0) {
      ids = parsed.data.certificate_ids;
    } else if (parsed.data.workshop_id) {
      const statusClause = parsed.data.include_revoked ? '' : "AND status = 'active'";
      const rows = db
        .prepare(`SELECT id FROM certificates WHERE workshop_id = ? ${statusClause} ORDER BY id ASC`)
        .all(parsed.data.workshop_id) as Array<{ id: number }>;
      ids = rows.map((r) => r.id);
    }

    if (ids.length === 0) {
      res.status(400).json({
        message_ar: 'لا توجد شهادات محددة لتنزيلها في ملف ZIP',
        message_en: 'No certificates selected for ZIP download',
      });
      return;
    }

    if (ids.length > 50) {
      res.status(400).json({
        message_ar: 'الحد الأقصى لتنزيل ملف ZIP هو 50 شهادة في الدفعة الواحدة حفاظاً على استقرار الخادم',
        message_en: 'Maximum 50 certificates allowed per ZIP download',
      });
      return;
    }

    const origin = resolvePublicOrigin(req);
    const items: Array<{
      code: string;
      participantName: string;
      master: MasterTemplate;
      typeConfig: CertificateTypeConfig;
      data: CertificateRenderData;
    }> = [];

    let orgId: number | null = null;
    for (const id of ids) {
      const row = getFullCertificateById(id);
      if (!row) continue;
      if (!orgId) orgId = row.organization_id;
      const { master, typeConfig } = getUnifiedConfigForRow(row);
      items.push({
        code: row.certificate_code,
        participantName: row.participant_name_en || row.participant_name_ar,
        master,
        typeConfig,
        data: buildRenderData(row, origin),
      });
    }

    const zipBuf = await generateCertificatesZipBuffer(items);

    const updateDl = db.prepare(
      'UPDATE certificates SET download_count = download_count + 1 WHERE id = ?'
    );
    for (const id of ids) {
      updateDl.run(id);
    }

    recordAudit({
      req,
      organizationId: orgId,
      action: 'certificate.download_zip',
      entityType: 'certificate',
      entityId: `zip:${items.length}`,
      summaryAr: `تنزيل ملف ZIP يحتوي على ${items.length} شهادة PDF`,
      summaryEn: `Downloaded ZIP archive containing ${items.length} certificate PDFs`,
      details: { count: items.length, codes: items.map((i) => i.code) },
    });

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CertificateHub-${stamp}-${items.length}.zip"`
    );
    res.send(zipBuf);
  } catch (err) {
    console.error('Batch ZIP error:', err);
    res.status(500).json({
      message_ar: 'تعذر إنشاء ملف ZIP للشهادات',
      message_en: 'Failed to generate ZIP archive',
    });
  }
});

// ======================== PUBLIC VERIFICATION ENDPOINTS ========================

publicVerifyRouter.get('/:code', publicVerifyLimiter, async (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!code) {
    res.status(400).json({ found: false, status: 'not_found' });
    return;
  }

  const row = getFullCertificateByCode(code);
  if (!row) {
    res.json({ found: false, status: 'not_found', code });
    return;
  }

  const { master, typeConfig } = getUnifiedConfigForRow(row);
  const origin = resolvePublicOrigin(req);
  const renderData = buildRenderData(row, origin);
  renderData.qrDataUrl = await generateQrDataUrl(
    renderData.verifyUrl,
    master.primary_color || '#722731'
  );

  const safeType: CertificateType = ['trainer', 'participant', 'contributor'].includes(row.cert_type)
    ? row.cert_type
    : 'participant';
  const typeMeta = CERTIFICATE_TYPE_LABELS[safeType];

  res.json({
    found: true,
    status: row.status,
    certificate: {
      certificate_code: row.certificate_code,
      cert_type: safeType,
      cert_type_label_ar: typeMeta.ar,
      cert_type_label_en: typeMeta.en,
      role_title: row.role_title,
      status: row.status,
      issued_at: row.issued_at,
      revoked_at: row.revoked_at,
      revocation_reason: row.revocation_reason,
      participant_name_ar: row.participant_name_ar,
      participant_name_en: row.participant_name_en,
      workshop_title_ar: row.activity_title_ar || row.workshop_title_ar,
      workshop_title_en: row.activity_title_en || row.workshop_title_en,
      trainer_name_ar: row.trainer_name_ar,
      trainer_name_en: row.trainer_name_en,
      workshop_date: row.activity_date || row.workshop_date,
      workshop_hours: safeType === 'contributor' ? 0 : row.workshop_hours,
      contribution_hours: Number(row.contribution_hours) || 0,
      org_name_ar: row.org_name_ar,
      org_name_en: row.org_name_en,
      org_logo_url: row.org_logo_url,
      org_primary_color: row.org_primary_color,
      org_secondary_color: row.org_secondary_color,
    },
    master,
    typeConfig,
    renderData,
  });
});

publicVerifyRouter.get('/:code/pdf', publicPdfLimiter, async (req, res) => {
  try {
    const row = getFullCertificateByCode(String(req.params.code || ''));
    if (!row) {
      res.status(404).json({ message_ar: 'الشهادة غير موجودة', message_en: 'Certificate not found' });
      return;
    }
    if (row.status === 'revoked') {
      res.status(403).json({
        message_ar: 'لا يمكن تنزيل شهادة ملغاة',
        message_en: 'Revoked certificates cannot be downloaded',
      });
      return;
    }

    const { master, typeConfig } = getUnifiedConfigForRow(row);
    const origin = resolvePublicOrigin(req);
    const pdfBuf = await generateUnifiedCertificatePdfBuffer(
      master,
      typeConfig,
      buildRenderData(row, origin)
    );

    db.prepare('UPDATE certificates SET download_count = download_count + 1 WHERE id = ?').run(row.id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${row.certificate_code}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    console.error('Public PDF error:', err);
    res.status(500).json({ message_ar: 'تعذر تحميل الشهادة', message_en: 'Failed to download certificate' });
  }
});
