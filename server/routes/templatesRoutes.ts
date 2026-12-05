import { Router } from 'express';
import { z } from 'zod';
import { db, ensureMasterTemplateForOrg, resetMasterTemplateForOrg } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';
import { generateUnifiedCertificatePdfBuffer } from '../pdf.js';
import { TEMPLATE_FONTS } from '../../shared/types.js';
import type {
  CertificateType,
  CertificateTypeConfig,
  MasterTemplate,
  Organization,
  RecipientGender,
} from '../../shared/types.js';

export const templatesRouter = Router();

const masterSchema = z.object({
  organization_id: z.coerce.number().int().positive(),
  primary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#722731'),
  secondary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#F9E0DF'),
  background_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#FFFFFF'),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#C89B3C'),
  text_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2B171A'),
  border_style: z
    .enum(['royal_double', 'classic_ornate', 'clean_ribbon', 'geometric_gold', 'soft_arch'])
    .default('royal_double'),
  bg_style: z
    .enum(['soft_blush_white', 'pure_white_blush_frame', 'blush_gradient'])
    .default('soft_blush_white'),
  font_family: z.enum(TEMPLATE_FONTS).default('Cairo'),
  logo_url: z.string().max(500).default(''),
  logo_position: z.enum(['top_center', 'top_start', 'top_end']).default('top_center'),
  signature_url: z.string().max(500).default(''),
  seal_url: z.string().max(500).default(''),
  signer_name_ar: z.string().max(160).default('ماريا الآغا'),
  signer_name_en: z.string().max(160).default('Maria Al-Agha'),
  signer_title_ar: z.string().max(160).default('مؤسسة المبادرة (Founder)'),
  signer_title_en: z.string().max(160).default('Founder'),
  show_signer: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
  signer_name_size: z.coerce.number().int().min(18).max(48).default(29),
  signer_title_size: z.coerce.number().int().min(10).max(24).default(12),
  element_spacing: z.enum(['compact', 'balanced', 'spacious']).default('balanced'),
  header_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  title_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  intro_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  name_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  body_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  metadata_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  signer_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  workshop_chip_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#F9E0DF'),
  hours_chip_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#F9E0DF'),
  date_chip_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#F9E0DF'),
  workshop_chip_scale: z.coerce.number().int().min(70).max(160).default(100),
  hours_chip_scale: z.coerce.number().int().min(70).max(160).default(100),
  date_chip_scale: z.coerce.number().int().min(70).max(160).default(100),
  workshop_chip_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  hours_chip_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  date_chip_offset_y: z.coerce.number().int().min(-120).max(120).default(0),
  title_size: z.coerce.number().int().min(28).max(52).default(40),
  name_size: z.coerce.number().int().min(26).max(50).default(38),
  body_size: z.coerce.number().int().min(13).max(22).default(17),
  intro_size: z.coerce.number().int().min(13).max(36).default(17),
  show_qr: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
  show_code: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
  show_seal: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
  show_border_pattern: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
});

const typeConfigSchema = z.object({
  organization_id: z.coerce.number().int().positive(),
  title_ar: z.string().min(2).max(160),
  title_en: z.string().max(160).default(''),
  intro_ar: z.string().min(2).max(240),
  intro_en: z.string().max(240).default(''),
  body_male_ar: z.string().max(1500).default(''),
  body_female_ar: z.string().min(5).max(1500),
  body_en: z.string().max(1500).default(''),
  show_hours: z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1),
});

// Get Master Template + 3 Certificate Type Configs for an Organization
templatesRouter.get('/master', requireAuth, (req, res) => {
  const orgId = Number(req.query.organizationId) || 1;
  const result = ensureMasterTemplateForOrg(orgId);
  res.json(result);
});

// Update Shared Master Template (automatically updates all 3 certificate types!)
templatesRouter.put('/master', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = masterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'بيانات التصميم الرئيسي غير صالحة',
      message_en: 'Invalid Master Template configuration',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  ensureMasterTemplateForOrg(d.organization_id);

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
    d.primary_color,
    d.secondary_color,
    d.background_color,
    d.accent_color,
    d.text_color,
    d.border_style,
    d.bg_style,
    d.font_family,
    d.logo_url,
    d.logo_position,
    d.signature_url,
    d.seal_url,
    d.signer_name_ar,
    d.signer_name_en,
    d.signer_title_ar,
    d.signer_title_en,
    d.show_signer,
    d.signer_name_size,
    d.signer_title_size,
    d.element_spacing,
    d.header_offset_y,
    d.title_offset_y,
    d.intro_offset_y,
    d.name_offset_y,
    d.body_offset_y,
    d.metadata_offset_y,
    d.signer_offset_y,
    d.workshop_chip_color,
    d.hours_chip_color,
    d.date_chip_color,
    d.workshop_chip_scale,
    d.hours_chip_scale,
    d.date_chip_scale,
    d.workshop_chip_offset_y,
    d.hours_chip_offset_y,
    d.date_chip_offset_y,
    d.title_size,
    d.name_size,
    d.body_size,
    d.intro_size,
    d.show_qr,
    d.show_code,
    d.show_seal,
    d.show_border_pattern,
    d.organization_id
  );

  const updated = ensureMasterTemplateForOrg(d.organization_id);

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'template.master_update',
    entityType: 'master_template',
    entityId: updated.master.id,
    summaryAr: 'تحديث التصميم الرئيسي الموحد للشهادات (ينعكس على الأنواع الثلاثة)',
    summaryEn: 'Updated unified Master Template visual identity (applies to all 3 certificate types)',
  });

  res.json(updated);
});

// Update Independent Text Content for One Certificate Type (trainer | participant | contributor)
templatesRouter.put('/types/:certType', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const certType = String(req.params.certType) as CertificateType;
  if (!['trainer', 'participant', 'contributor'].includes(certType)) {
    res.status(400).json({ message_ar: 'نوع الشهادة غير صحيح', message_en: 'Invalid certificate type' });
    return;
  }

  const parsed = typeConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى التأكد من إدخال نصوص الشهادة بشكل صحيح',
      message_en: 'Invalid certificate type text configuration',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  ensureMasterTemplateForOrg(d.organization_id);

  const bodyFemale = d.body_female_ar.trim();
  const bodyMale = d.body_male_ar.trim() || bodyFemale;

  db.prepare(
    `UPDATE certificate_type_configs SET
      title_ar=?, title_en=?, intro_ar=?, intro_en=?,
      body_male_ar=?, body_female_ar=?, body_en=?, show_hours=?,
      updated_at = datetime('now')
     WHERE organization_id = ? AND cert_type = ?`
  ).run(
    d.title_ar.trim(),
    d.title_en.trim(),
    d.intro_ar.trim(),
    d.intro_en.trim(),
    bodyMale,
    bodyFemale,
    d.body_en.trim(),
    d.show_hours,
    d.organization_id,
    certType
  );

  const updated = ensureMasterTemplateForOrg(d.organization_id);

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'template.type_update',
    entityType: 'certificate_type',
    entityId: certType,
    summaryAr: `تحديث نصوص قالب شهادة (${certType}) بشكل مستقل`,
    summaryEn: `Updated text configuration for certificate type (${certType})`,
  });

  res.json(updated);
});

// Reset Master Template & All 3 Certificate Types to Heart of the Community Defaults
templatesRouter.post('/master/reset', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const orgId = Number(req.body?.organization_id) || 1;
  ensureMasterTemplateForOrg(orgId);
  const reset = resetMasterTemplateForOrg(orgId);

  recordAudit({
    req,
    organizationId: orgId,
    action: 'template.master_reset',
    entityType: 'master_template',
    entityId: reset.master.id,
    summaryAr: 'استعادة التصميم الرئيسي الافتراضي ونصوص الشهادات الثلاث لمبادرة قلب المجتمع',
    summaryEn: 'Restored default Master Template and all 3 certificate type texts',
  });

  res.json(reset);
});

// Generate Live Sample PDF directly from Designer (supports unsaved master/type edits!)
templatesRouter.post('/master/preview-pdf', requireAuth, async (req, res) => {
  try {
    const orgId = Number(req.body?.organization_id) || 1;
    const certType = (req.body?.cert_type || 'participant') as CertificateType;
    const gender = (req.body?.gender || 'female') as RecipientGender;

    const current = ensureMasterTemplateForOrg(orgId);
    const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId) as
      | Organization
      | undefined;

    const master: MasterTemplate = req.body?.master
      ? { ...current.master, ...req.body.master }
      : current.master;

    const savedType =
      current.types.find((t) => t.cert_type === certType) || current.types[0];
    const typeConfig: CertificateTypeConfig = req.body?.typeConfig
      ? { ...savedType, ...req.body.typeConfig }
      : savedType;

    const sampleDefaults: Record<
      CertificateType,
      { nameAr: string; nameEn: string; workshopAr: string; roleTitle: string; hours: number }
    > = {
      trainer: {
        nameAr: gender === 'female' ? 'اسم المدربة' : 'اسم المدرب',
        nameEn: 'Trainer Name',
        workshopAr: 'اسم الورشة التدريبية',
        roleTitle: gender === 'female' ? 'مدربة' : 'مدرب',
        hours: 4,
      },
      participant: {
        nameAr: gender === 'female' ? 'اسم المشاركة' : 'اسم المشارك',
        nameEn: 'Participant Name',
        workshopAr: 'اسم الورشة التدريبية',
        roleTitle: '',
        hours: 4,
      },
      contributor: {
        nameAr: gender === 'female' ? 'اسم المساهمة' : 'اسم المساهم',
        nameEn: 'Contributor Name',
        workshopAr: org?.name_ar || 'مبادرة قلب المجتمع',
        roleTitle: gender === 'female' ? 'عضو فريق العمل' : 'عضو فريق العمل',
        hours: 0,
      },
    };

    const sample = sampleDefaults[certType] || sampleDefaults.participant;
    const origin = `${req.protocol}://${req.get('host')}`;
    const sampleCode = `${org?.code_prefix || 'HOC'}-${new Date().getFullYear()}-${certType.slice(0, 3).toUpperCase()}000`;

    const pdfBuf = await generateUnifiedCertificatePdfBuffer(master, typeConfig, {
      certificateCode: sampleCode,
      certType,
      recipientGender: gender,
      participantNameAr: req.body?.sampleNameAr || sample.nameAr,
      participantNameEn: req.body?.sampleNameEn || sample.nameEn,
      workshopTitleAr: req.body?.sampleWorkshopAr || sample.workshopAr,
      workshopTitleEn: 'Community Leadership & Volunteer Management',
      roleTitle: req.body?.sampleRoleTitle || sample.roleTitle,
      trainerNameAr: req.body?.sampleTrainerAr || 'سارة أحمد',
      trainerNameEn: 'Sara Ahmed',
      workshopDate: req.body?.sampleDate || new Date().toISOString().slice(0, 10),
      hours: Number(req.body?.sampleHours ?? sample.hours),
      contributionHours: Number(req.body?.sampleContributionHours ?? 0),
      issuedAt: new Date().toISOString().slice(0, 10),
      verifyUrl: `${origin}/verify/${sampleCode}`,
      orgNameAr: org?.name_ar || 'مبادرة قلب المجتمع',
      orgNameEn: org?.name_en || 'Heart of the Community Initiative',
      orgLogoUrl: org?.logo_url || '',
      orgSignatureUrl: org?.signature_url || '',
      customBodyAr: typeof req.body?.customBodyAr === 'string' ? req.body.customBodyAr : '',
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CertificateHub-Sample-${certType}.pdf"`
    );
    res.send(pdfBuf);
  } catch (err) {
    console.error('Master preview PDF error:', err);
    res.status(500).json({
      message_ar: 'تعذر إنشاء ملف PDF التجريبي',
      message_en: 'Failed to generate sample PDF',
    });
  }
});

// Backward-compatible legacy listing endpoint
templatesRouter.get('/', requireAuth, (req, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const templates = orgId
    ? db
        .prepare('SELECT * FROM certificate_templates WHERE organization_id = ? ORDER BY is_default DESC, id ASC')
        .all(orgId)
    : db.prepare('SELECT * FROM certificate_templates ORDER BY is_default DESC, id ASC').all();
  res.json({ templates });
});
