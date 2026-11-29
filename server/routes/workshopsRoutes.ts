import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';

export const workshopsRouter = Router();

const workshopSchema = z.object({
  organization_id: z.coerce.number().int().positive(),
  title_ar: z.string().min(2).max(200),
  title_en: z.string().max(200).default(''),
  trainer_name_ar: z.string().min(2).max(160),
  trainer_name_en: z.string().max(160).default(''),
  date: z.string().min(4).max(30),
  end_date: z.string().max(30).default(''),
  hours: z.coerce.number().min(0.5).max(500).default(2),
  mode: z.enum(['in_person', 'online', 'hybrid']).default('in_person'),
  location: z.string().max(200).default(''),
  description_ar: z.string().max(1000).default(''),
  description_en: z.string().max(1000).default(''),
  custom_body_female_ar: z.string().max(1500).default(''),
  custom_body_male_ar: z.string().max(1500).default(''),
  default_template_id: z.coerce.number().int().positive().nullable().optional(),
});

workshopsRouter.get('/', requireAuth, (req, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const search = String(req.query.search || '').trim();

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (orgId) {
    clauses.push('w.organization_id = ?');
    params.push(orgId);
  }
  if (search) {
    clauses.push('(w.title_ar LIKE ? OR w.title_en LIKE ? OR w.trainer_name_ar LIKE ? OR w.trainer_name_en LIKE ?)');
    const q = `%${search}%`;
    params.push(q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const workshops = db
    .prepare(
      `SELECT w.*,
        (SELECT COUNT(*) FROM certificates c WHERE c.workshop_id = w.id) as certificates_count,
        (SELECT COUNT(*) FROM certificates c WHERE c.workshop_id = w.id AND c.status = 'active') as active_certificates_count
       FROM workshops w
       ${where}
       ORDER BY w.date DESC, w.id DESC`
    )
    .all(...params);

  res.json({ workshops });
});

workshopsRouter.post('/', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = workshopSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى التحقق من بيانات الورشة التدريبية',
      message_en: 'Please verify workshop details',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  const result = db
    .prepare(
      `INSERT INTO workshops (
        organization_id, title_ar, title_en, trainer_name_ar, trainer_name_en,
        date, end_date, hours, mode, location, description_ar, description_en,
        custom_body_female_ar, custom_body_male_ar, default_template_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.organization_id,
      d.title_ar.trim(),
      d.title_en.trim(),
      d.trainer_name_ar.trim(),
      d.trainer_name_en.trim(),
      d.date,
      d.end_date,
      d.hours,
      d.mode,
      d.location.trim(),
      d.description_ar,
      d.description_en,
      d.custom_body_female_ar.trim(),
      d.custom_body_male_ar.trim(),
      d.default_template_id ?? null
    );

  const id = Number(result.lastInsertRowid);
  const workshop = db.prepare('SELECT * FROM workshops WHERE id = ?').get(id);

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'workshop.create',
    entityType: 'workshop',
    entityId: id,
    summaryAr: `إضافة ورشة جديدة: ${d.title_ar} (${d.hours} ساعات)`,
    summaryEn: `Created workshop: ${d.title_en || d.title_ar} (${d.hours} hrs)`,
  });

  res.status(201).json({ workshop });
});

workshopsRouter.put('/:id', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM workshops WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ message_ar: 'الورشة غير موجودة', message_en: 'Workshop not found' });
    return;
  }

  const parsed = workshopSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'بيانات الورشة غير صالحة',
      message_en: 'Invalid workshop data',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE workshops SET
      title_ar=?, title_en=?, trainer_name_ar=?, trainer_name_en=?,
      date=?, end_date=?, hours=?, mode=?, location=?,
      description_ar=?, description_en=?,
      custom_body_female_ar=?, custom_body_male_ar=?,
      default_template_id=?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.title_ar.trim(),
    d.title_en.trim(),
    d.trainer_name_ar.trim(),
    d.trainer_name_en.trim(),
    d.date,
    d.end_date,
    d.hours,
    d.mode,
    d.location.trim(),
    d.description_ar,
    d.description_en,
    d.custom_body_female_ar.trim(),
    d.custom_body_male_ar.trim(),
    d.default_template_id ?? null,
    id
  );

  const workshop = db.prepare('SELECT * FROM workshops WHERE id = ?').get(id);

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'workshop.update',
    entityType: 'workshop',
    entityId: id,
    summaryAr: `تحديث بيانات الورشة: ${d.title_ar}`,
    summaryEn: `Updated workshop: ${d.title_en || d.title_ar}`,
  });

  res.json({ workshop });
});

// Update ONLY custom certificate descriptive text for a specific workshop
workshopsRouter.put(
  '/:id/certificate-text',
  requireAuth,
  requireRole('super_admin', 'admin'),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, organization_id, title_ar, title_en FROM workshops WHERE id = ?')
      .get(id) as
      | { id: number; organization_id: number; title_ar: string; title_en: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ message_ar: 'الورشة غير موجودة', message_en: 'Workshop not found' });
      return;
    }

    const schema = z.object({
      custom_body_female_ar: z.string().max(1500).default(''),
      custom_body_male_ar: z.string().max(1500).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message_ar: 'النص المدخل غير صالح',
        message_en: 'Invalid certificate text',
      });
      return;
    }

    const female = parsed.data.custom_body_female_ar.trim();
    const male = parsed.data.custom_body_male_ar.trim();

    db.prepare(
      `UPDATE workshops
       SET custom_body_female_ar = ?, custom_body_male_ar = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(female, male, id);

    const workshop = db.prepare('SELECT * FROM workshops WHERE id = ?').get(id);

    recordAudit({
      req,
      organizationId: existing.organization_id,
      action: 'workshop.certificate_text_update',
      entityType: 'workshop',
      entityId: id,
      summaryAr: female || male
        ? `تخصيص نص شهادة الحضور للورشة: ${existing.title_ar}`
        : `إعادة نص شهادة الحضور للورشة (${existing.title_ar}) إلى النص العام للقالب`,
      summaryEn: female || male
        ? `Updated custom attendance certificate text for workshop: ${existing.title_en || existing.title_ar}`
        : `Reset workshop (${existing.title_en || existing.title_ar}) certificate text to global template default`,
    });

    res.json({ workshop });
  }
);

workshopsRouter.delete('/:id', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM workshops WHERE id = ?').get(id) as
    | { id: number; organization_id: number; title_ar: string; title_en: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ message_ar: 'الورشة غير موجودة', message_en: 'Workshop not found' });
    return;
  }

  const certsCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM certificates WHERE workshop_id = ?').get(id) as {
      cnt: number;
    }
  ).cnt;
  if (certsCount > 0) {
    res.status(409).json({
      message_ar: 'لا يمكن حذف ورشة لها شهادات صادرة بالفعل',
      message_en: 'Cannot delete a workshop that already has issued certificates',
    });
    return;
  }

  db.prepare('DELETE FROM workshops WHERE id = ?').run(id);
  recordAudit({
    req,
    organizationId: existing.organization_id,
    action: 'workshop.delete',
    entityType: 'workshop',
    entityId: id,
    summaryAr: `حذف الورشة: ${existing.title_ar}`,
    summaryEn: `Deleted workshop: ${existing.title_en || existing.title_ar}`,
  });
  res.json({ ok: true });
});
