import { Router } from 'express';
import { z } from 'zod';
import { db, ensureMasterTemplateForOrg } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';

export const organizationsRouter = Router();

const orgSchema = z.object({
  name_ar: z.string().min(2).max(160),
  name_en: z.string().max(160).default(''),
  code_prefix: z
    .string()
    .min(2)
    .max(8)
    .regex(/^[A-Za-z0-9]+$/)
    .default('CERT'),
  description_ar: z.string().max(600).default(''),
  description_en: z.string().max(600).default(''),
  primary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#722731'),
  secondary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#F9E0DF'),
  background_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#FFFFFF'),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#C89B3C'),
  logo_url: z.string().max(500).default(''),
  signature_url: z.string().max(500).default(''),
  signer_name_ar: z.string().max(120).default(''),
  signer_name_en: z.string().max(120).default(''),
  signer_title_ar: z.string().max(160).default(''),
  signer_title_en: z.string().max(160).default(''),
  website: z.string().max(240).default(''),
  email: z.string().max(160).default(''),
});

function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'org'}-${Date.now().toString(36).slice(-4)}`;
}

organizationsRouter.get('/', requireAuth, (_req, res) => {
  const organizations = db
    .prepare(
      `SELECT o.*,
        (SELECT COUNT(*) FROM workshops w WHERE w.organization_id = o.id) as workshops_count,
        (SELECT COUNT(*) FROM participants p WHERE p.organization_id = o.id) as participants_count,
        (SELECT COUNT(*) FROM certificates c WHERE c.organization_id = o.id AND c.status = 'active') as certificates_count
       FROM organizations o
       ORDER BY o.is_default DESC, o.id ASC`
    )
    .all();
  res.json({ organizations });
});

organizationsRouter.post('/', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = orgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى التحقق من بيانات المؤسسة وأكواد الألوان',
      message_en: 'Please verify organization details and color codes',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  const slug = makeSlug(d.name_en || d.code_prefix);

  const result = db
    .prepare(
      `INSERT INTO organizations (
        name_ar, name_en, slug, code_prefix, description_ar, description_en,
        primary_color, secondary_color, background_color, accent_color,
        logo_url, signature_url, signer_name_ar, signer_name_en,
        signer_title_ar, signer_title_en, website, email, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      d.name_ar.trim(),
      d.name_en.trim(),
      slug,
      d.code_prefix.toUpperCase(),
      d.description_ar,
      d.description_en,
      d.primary_color,
      d.secondary_color,
      d.background_color,
      d.accent_color,
      d.logo_url,
      d.signature_url,
      d.signer_name_ar,
      d.signer_name_en,
      d.signer_title_ar,
      d.signer_title_en,
      d.website,
      d.email
    );

  const newOrgId = Number(result.lastInsertRowid);

  // Create a starter default template tailored to the new organization's brand!
  db.prepare(
    `INSERT INTO certificate_templates (
      organization_id, name_ar, name_en, layout, language, orientation, font_family,
      primary_color, secondary_color, background_color, accent_color, text_color,
      title_ar, title_en, subtitle_ar, subtitle_en,
      signer_name_ar, signer_name_en, signer_title_ar, signer_title_en,
      logo_url, signature_url, is_default
    ) VALUES (?, ?, ?, 'classic', 'ar', 'landscape', 'Cairo', ?, ?, ?, ?, '#2B171A', 'شهادة مشاركة', 'CERTIFICATE OF PARTICIPATION', ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    newOrgId,
    'القالب الرسمي الافتراضي',
    'Default Official Template',
    d.primary_color,
    d.secondary_color,
    d.background_color,
    d.accent_color,
    `تشهد ${d.name_ar.trim()} بأن المشارك/ة`,
    `${d.name_en.trim() || d.name_ar.trim()} certifies that`,
    d.signer_name_ar || 'إدارة المؤسسة',
    d.signer_name_en || 'Organization Management',
    d.signer_title_ar || 'المشرف العام',
    d.signer_title_en || 'General Director',
    d.logo_url,
    d.signature_url
  );

  ensureMasterTemplateForOrg(newOrgId);
  const organization = db.prepare('SELECT * FROM organizations WHERE id = ?').get(newOrgId);

  recordAudit({
    req,
    organizationId: newOrgId,
    action: 'organization.create',
    entityType: 'organization',
    entityId: newOrgId,
    summaryAr: `إضافة مؤسسة جديدة: ${d.name_ar}`,
    summaryEn: `Created new organization: ${d.name_en || d.name_ar}`,
  });

  res.status(201).json({ organization });
});

organizationsRouter.put('/:id', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM organizations WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ message_ar: 'المؤسسة غير موجودة', message_en: 'Organization not found' });
    return;
  }

  const parsed = orgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'بيانات المؤسسة غير صالحة',
      message_en: 'Invalid organization data',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE organizations SET
      name_ar = ?, name_en = ?, code_prefix = ?, description_ar = ?, description_en = ?,
      primary_color = ?, secondary_color = ?, background_color = ?, accent_color = ?,
      logo_url = ?, signature_url = ?, signer_name_ar = ?, signer_name_en = ?,
      signer_title_ar = ?, signer_title_en = ?, website = ?, email = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.name_ar.trim(),
    d.name_en.trim(),
    d.code_prefix.toUpperCase(),
    d.description_ar,
    d.description_en,
    d.primary_color,
    d.secondary_color,
    d.background_color,
    d.accent_color,
    d.logo_url,
    d.signature_url,
    d.signer_name_ar,
    d.signer_name_en,
    d.signer_title_ar,
    d.signer_title_en,
    d.website,
    d.email,
    id
  );

  const organization = db.prepare('SELECT * FROM organizations WHERE id = ?').get(id);

  recordAudit({
    req,
    organizationId: id,
    action: 'organization.update',
    entityType: 'organization',
    entityId: id,
    summaryAr: `تحديث هوية وبيانات المؤسسة: ${d.name_ar}`,
    summaryEn: `Updated organization branding & profile: ${d.name_en || d.name_ar}`,
  });

  res.json({ organization });
});

organizationsRouter.delete('/:id', requireAuth, requireRole('super_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM organizations WHERE id = ?').get(id) as
    | { id: number; is_default: number; name_ar: string; name_en: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ message_ar: 'المؤسسة غير موجودة', message_en: 'Organization not found' });
    return;
  }
  if (existing.is_default === 1) {
    res.status(400).json({
      message_ar: 'لا يمكن حذف المؤسسة الرئيسية الافتراضية',
      message_en: 'Cannot delete the default primary organization',
    });
    return;
  }

  db.prepare('DELETE FROM organizations WHERE id = ?').run(id);
  recordAudit({
    req,
    action: 'organization.delete',
    entityType: 'organization',
    entityId: id,
    summaryAr: `حذف المؤسسة: ${existing.name_ar}`,
    summaryEn: `Deleted organization: ${existing.name_en || existing.name_ar}`,
  });
  res.json({ ok: true });
});
