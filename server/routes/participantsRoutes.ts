import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';
import { generateImportTemplateXlsx, parseParticipantsFile } from '../excel.js';
import type { CertificateType } from '../../shared/types.js';

export const participantsRouter = Router();

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const participantSchema = z.object({
  organization_id: z.coerce.number().int().positive(),
  full_name_ar: z.string().min(2).max(180),
  full_name_en: z.string().max(180).default(''),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid email')
    .default(''),
  phone: z.string().max(40).default(''),
  national_id: z.string().max(50).default(''),
  affiliation: z.string().max(180).default(''),
  notes: z.string().max(500).default(''),
  gender: z.enum(['female', 'male']).default('female'),
  roles: z
    .array(z.enum(['trainer', 'participant', 'contributor']))
    .min(1)
    .default(['participant']),
  default_contributor_role: z.string().max(120).default(''),
  assigned_workshop_id: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
    .transform((v) => (typeof v === 'number' && v > 0 ? v : null))
    .default(null),
});

function parseRolesJson(raw: unknown): CertificateType[] {
  if (typeof raw !== 'string') return ['participant'];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.filter((r): r is CertificateType =>
        ['trainer', 'participant', 'contributor'].includes(r)
      );
    }
  } catch {
    // ignore
  }
  return ['participant'];
}

function loadAssignedWorkshopsMap(
  participantIds: number[]
): Map<number, Array<{ id: number; title_ar: string; title_en: string }>> {
  const map = new Map<number, Array<{ id: number; title_ar: string; title_en: string }>>();
  if (participantIds.length === 0) return map;

  const placeholders = participantIds.map(() => '?').join(',');
  const links = db
    .prepare(
      `SELECT wp.participant_id, w.id, w.title_ar, w.title_en
       FROM workshop_participants wp
       JOIN workshops w ON w.id = wp.workshop_id
       WHERE wp.participant_id IN (${placeholders})
       ORDER BY wp.assigned_at DESC, wp.id DESC`
    )
    .all(...participantIds) as Array<{
    participant_id: number;
    id: number;
    title_ar: string;
    title_en: string;
  }>;

  for (const row of links) {
    const list = map.get(row.participant_id) || [];
    list.push({ id: row.id, title_ar: row.title_ar, title_en: row.title_en });
    map.set(row.participant_id, list);
  }
  return map;
}

function hydrateParticipant(
  row: Record<string, unknown>,
  assignedWorkshops?: Array<{ id: number; title_ar: string; title_en: string }>
) {
  return {
    ...row,
    gender: row.gender === 'male' ? 'male' : 'female',
    roles: parseRolesJson(row.roles_json),
    default_contributor_role: String(row.default_contributor_role || ''),
    assigned_workshop_id:
      row.assigned_workshop_id != null ? Number(row.assigned_workshop_id) : null,
    assigned_workshop_title_ar: String(row.assigned_workshop_title_ar || ''),
    assigned_workshop_title_en: String(row.assigned_workshop_title_en || ''),
    assigned_workshops: assignedWorkshops || [],
  };
}

participantsRouter.get('/import-template', requireAuth, async (_req, res) => {
  try {
    const buf = await generateImportTemplateXlsx();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="participants-import-template.xlsx"'
    );
    res.send(buf);
  } catch (err) {
    console.error('Template download error:', err);
    res.status(500).json({ message_ar: 'تعذر إنشاء قالب الاستيراد', message_en: 'Failed to generate template' });
  }
});

participantsRouter.get('/', requireAuth, (req, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const search = String(req.query.search || '').trim();
  const roleFilter = String(req.query.role || '').trim();
  const workshopId = req.query.workshopId ? Number(req.query.workshopId) : null;
  const assignedWorkshopId = req.query.assignedWorkshopId
    ? Number(req.query.assignedWorkshopId)
    : null;
  const certType = String(req.query.certType || '').trim();

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (orgId) {
    clauses.push('p.organization_id = ?');
    params.push(orgId);
  }
  if (search) {
    clauses.push(
      '(p.full_name_ar LIKE ? OR p.full_name_en LIKE ? OR p.email LIKE ? OR p.phone LIKE ? OR p.affiliation LIKE ? OR p.national_id LIKE ? OR p.default_contributor_role LIKE ?)'
    );
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q, q);
  }
  if (['trainer', 'participant', 'contributor'].includes(roleFilter)) {
    clauses.push('p.roles_json LIKE ?');
    params.push(`%"${roleFilter}"%`);
  }
  if (assignedWorkshopId) {
    clauses.push(
      '(p.assigned_workshop_id = ? OR EXISTS (SELECT 1 FROM workshop_participants wp WHERE wp.participant_id = p.id AND wp.workshop_id = ?))'
    );
    params.push(assignedWorkshopId, assignedWorkshopId);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeCertType = ['trainer', 'participant', 'contributor'].includes(certType)
    ? certType
    : null;

  const hasWorkshopCertSelect =
    workshopId && safeCertType
      ? `, (SELECT COUNT(*) FROM certificates c2 WHERE c2.participant_id = p.id AND c2.workshop_id = ${Math.trunc(workshopId)} AND c2.cert_type = '${safeCertType}' AND c2.status = 'active') as has_active_cert_for_workshop`
      : workshopId
      ? `, (SELECT COUNT(*) FROM certificates c2 WHERE c2.participant_id = p.id AND c2.workshop_id = ${Math.trunc(workshopId)} AND c2.status = 'active') as has_active_cert_for_workshop`
      : '';

  const isAssignedToWorkshopSelect = workshopId
    ? `, (CASE WHEN p.assigned_workshop_id = ${Math.trunc(workshopId)} OR EXISTS (SELECT 1 FROM workshop_participants wp2 WHERE wp2.participant_id = p.id AND wp2.workshop_id = ${Math.trunc(workshopId)}) THEN 1 ELSE 0 END) as is_assigned_to_workshop`
    : '';

  const rows = db
    .prepare(
      `SELECT p.*,
        aw.title_ar as assigned_workshop_title_ar,
        aw.title_en as assigned_workshop_title_en,
        (SELECT COUNT(*) FROM certificates c WHERE c.participant_id = p.id AND c.status = 'active') as certificates_count
        ${hasWorkshopCertSelect}
        ${isAssignedToWorkshopSelect}
       FROM participants p
       LEFT JOIN workshops aw ON aw.id = p.assigned_workshop_id
       ${where}
       ORDER BY p.id DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const ids = rows.map((r) => Number(r.id)).filter((n) => n > 0);
  const workshopsMap = loadAssignedWorkshopsMap(ids);

  res.json({
    participants: rows.map((r) => hydrateParticipant(r, workshopsMap.get(Number(r.id)))),
  });
});

// Bulk Assign or Change Workshop for Selected Participants
participantsRouter.post(
  '/bulk-assign-workshop',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      organization_id: z.coerce.number().int().positive(),
      workshop_id: z.coerce.number().int().positive(),
      participant_ids: z.array(z.coerce.number().int().positive()).min(1),
      replace_existing: z.boolean().optional().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message_ar: 'يرجى تحديد الورشة ومشارك واحد على الأقل',
        message_en: 'Please select a workshop and at least one participant',
        issues: parsed.error.issues,
      });
      return;
    }

    const { organization_id, workshop_id, participant_ids, replace_existing } = parsed.data;
    const uniqueIds = Array.from(new Set(participant_ids));

    const workshop = db
      .prepare('SELECT id, title_ar, title_en FROM workshops WHERE id = ? AND organization_id = ?')
      .get(workshop_id, organization_id) as
      | { id: number; title_ar: string; title_en: string }
      | undefined;

    if (!workshop) {
      res.status(404).json({
        message_ar: 'الورشة المحددة غير موجودة',
        message_en: 'Selected workshop was not found',
      });
      return;
    }

    const checkParticipant = db.prepare(
      'SELECT id FROM participants WHERE id = ? AND organization_id = ?'
    );
    const updatePrimary = db.prepare(
      "UPDATE participants SET assigned_workshop_id = ?, updated_at = datetime('now') WHERE id = ?"
    );
    const deleteOldLinks = db.prepare(
      'DELETE FROM workshop_participants WHERE participant_id = ? AND organization_id = ?'
    );
    const insertLink = db.prepare(
      'INSERT OR IGNORE INTO workshop_participants (organization_id, workshop_id, participant_id) VALUES (?, ?, ?)'
    );

    let updatedCount = 0;
    db.exec('BEGIN');
    try {
      for (const pId of uniqueIds) {
        const exists = checkParticipant.get(pId, organization_id);
        if (!exists) continue;
        updatePrimary.run(workshop_id, pId);
        if (replace_existing) {
          deleteOldLinks.run(pId, organization_id);
        }
        insertLink.run(organization_id, workshop_id, pId);
        updatedCount++;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('Bulk assign workshop error:', err);
      res.status(500).json({
        message_ar: 'تعذر تعيين الورشة للمشاركين المحددين',
        message_en: 'Failed to assign workshop to selected participants',
      });
      return;
    }

    recordAudit({
      req,
      organizationId: organization_id,
      action: 'participant.bulk_assign_workshop',
      entityType: 'workshop',
      entityId: workshop_id,
      summaryAr: `${
        replace_existing ? 'تعيين/تغيير' : 'ربط'
      } الورشة "${workshop.title_ar}" لعدد ${updatedCount} مشارك دفعة واحدة`,
      summaryEn: `${
        replace_existing ? 'Assigned/changed' : 'Linked'
      } workshop "${workshop.title_en || workshop.title_ar}" for ${updatedCount} participants`,
      details: { workshop_id, updatedCount, replace_existing },
    });

    res.json({
      ok: true,
      workshop_id,
      workshop_title_ar: workshop.title_ar,
      workshop_title_en: workshop.title_en,
      updatedCount,
    });
  }
);

// Get full certificate history for a single person across all roles & activities
participantsRouter.get('/:id/certificates', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const person = db
    .prepare(
      `SELECT p.*, aw.title_ar as assigned_workshop_title_ar, aw.title_en as assigned_workshop_title_en
       FROM participants p
       LEFT JOIN workshops aw ON aw.id = p.assigned_workshop_id
       WHERE p.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!person) {
    res.status(404).json({ message_ar: 'الشخص غير موجود', message_en: 'Person not found' });
    return;
  }

  const certificates = db
    .prepare(
      `SELECT c.*, w.title_ar as workshop_title_ar, w.title_en as workshop_title_en, w.date as workshop_date, w.hours as workshop_hours
       FROM certificates c
       JOIN workshops w ON w.id = c.workshop_id
       WHERE c.participant_id = ?
       ORDER BY c.id DESC`
    )
    .all(id);

  const workshopsMap = loadAssignedWorkshopsMap([id]);
  res.json({ participant: hydrateParticipant(person, workshopsMap.get(id)), certificates });
});

participantsRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = participantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'يرجى التحقق من البيانات المدخلة',
      message_en: 'Please verify person information',
      issues: parsed.error.issues,
    });
    return;
  }

  const d = parsed.data;
  const emailNorm = d.email.trim().toLowerCase();
  const uniqueRoles = Array.from(new Set(d.roles));

  if (emailNorm) {
    const dup = db
      .prepare('SELECT id FROM participants WHERE organization_id = ? AND lower(email) = ?')
      .get(d.organization_id, emailNorm);
    if (dup) {
      res.status(409).json({
        message_ar: 'هذا الشخص مسجل بالفعل بنفس البريد الإلكتروني — يمكنك تعديل أدواره بدلاً من تكرار الحساب',
        message_en: 'A person with this email already exists — edit their roles instead of creating a duplicate',
      });
      return;
    }
  }

  let validWorkshopId: number | null = null;
  if (d.assigned_workshop_id) {
    const wExists = db
      .prepare('SELECT id FROM workshops WHERE id = ? AND organization_id = ?')
      .get(d.assigned_workshop_id, d.organization_id);
    if (wExists) validWorkshopId = d.assigned_workshop_id;
  }

  const result = db
    .prepare(
      `INSERT INTO participants (
        organization_id, full_name_ar, full_name_en, email, phone, national_id, affiliation, notes,
        gender, roles_json, default_contributor_role, assigned_workshop_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.organization_id,
      d.full_name_ar.trim(),
      d.full_name_en.trim(),
      emailNorm,
      d.phone.trim(),
      d.national_id.trim(),
      d.affiliation.trim(),
      d.notes.trim(),
      d.gender,
      JSON.stringify(uniqueRoles),
      d.default_contributor_role.trim(),
      validWorkshopId
    );

  const id = Number(result.lastInsertRowid);
  if (validWorkshopId) {
    db.prepare(
      'INSERT OR IGNORE INTO workshop_participants (organization_id, workshop_id, participant_id) VALUES (?, ?, ?)'
    ).run(d.organization_id, validWorkshopId, id);
  }

  const row = db
    .prepare(
      `SELECT p.*, aw.title_ar as assigned_workshop_title_ar, aw.title_en as assigned_workshop_title_en
       FROM participants p
       LEFT JOIN workshops aw ON aw.id = p.assigned_workshop_id
       WHERE p.id = ?`
    )
    .get(id) as Record<string, unknown>;

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'participant.create',
    entityType: 'participant',
    entityId: id,
    summaryAr: `إضافة شخص جديد: ${d.full_name_ar} (الأدوار: ${uniqueRoles.join(', ')})`,
    summaryEn: `Added person: ${d.full_name_en || d.full_name_ar} (roles: ${uniqueRoles.join(', ')})`,
  });

  const workshopsMap = loadAssignedWorkshopsMap([id]);
  res.status(201).json({ participant: hydrateParticipant(row, workshopsMap.get(id)) });
});

participantsRouter.put('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ message_ar: 'السجل غير موجود', message_en: 'Person not found' });
    return;
  }

  const parsed = participantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message_ar: 'بيانات الشخص غير صالحة',
      message_en: 'Invalid person data',
    });
    return;
  }

  const d = parsed.data;
  const emailNorm = d.email.trim().toLowerCase();
  const uniqueRoles = Array.from(new Set(d.roles));

  if (emailNorm) {
    const dup = db
      .prepare(
        'SELECT id FROM participants WHERE organization_id = ? AND lower(email) = ? AND id != ?'
      )
      .get(d.organization_id, emailNorm, id);
    if (dup) {
      res.status(409).json({
        message_ar: 'البريد الإلكتروني مستخدم لشخص آخر في نفس المؤسسة',
        message_en: 'Email already belongs to another person in this organization',
      });
      return;
    }
  }

  let validWorkshopId: number | null = null;
  if (d.assigned_workshop_id) {
    const wExists = db
      .prepare('SELECT id FROM workshops WHERE id = ? AND organization_id = ?')
      .get(d.assigned_workshop_id, d.organization_id);
    if (wExists) validWorkshopId = d.assigned_workshop_id;
  }

  db.prepare(
    `UPDATE participants SET
      full_name_ar=?, full_name_en=?, email=?, phone=?, national_id=?, affiliation=?, notes=?,
      gender=?, roles_json=?, default_contributor_role=?, assigned_workshop_id=?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.full_name_ar.trim(),
    d.full_name_en.trim(),
    emailNorm,
    d.phone.trim(),
    d.national_id.trim(),
    d.affiliation.trim(),
    d.notes.trim(),
    d.gender,
    JSON.stringify(uniqueRoles),
    d.default_contributor_role.trim(),
    validWorkshopId,
    id
  );

  if (validWorkshopId) {
    db.prepare(
      'INSERT OR IGNORE INTO workshop_participants (organization_id, workshop_id, participant_id) VALUES (?, ?, ?)'
    ).run(d.organization_id, validWorkshopId, id);
  }

  const row = db
    .prepare(
      `SELECT p.*, aw.title_ar as assigned_workshop_title_ar, aw.title_en as assigned_workshop_title_en
       FROM participants p
       LEFT JOIN workshops aw ON aw.id = p.assigned_workshop_id
       WHERE p.id = ?`
    )
    .get(id) as Record<string, unknown>;

  recordAudit({
    req,
    organizationId: d.organization_id,
    action: 'participant.update',
    entityType: 'participant',
    entityId: id,
    summaryAr: `تحديث بيانات وأدوار: ${d.full_name_ar}`,
    summaryEn: `Updated person & roles: ${d.full_name_en || d.full_name_ar}`,
  });

  const workshopsMap = loadAssignedWorkshopsMap([id]);
  res.json({ participant: hydrateParticipant(row, workshopsMap.get(id)) });
});

participantsRouter.delete('/:id', requireAuth, requireRole('super_admin', 'admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM participants WHERE id = ?').get(id) as
    | { id: number; organization_id: number; full_name_ar: string; full_name_en: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ message_ar: 'السجل غير موجود', message_en: 'Person not found' });
    return;
  }

  const certsCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM certificates WHERE participant_id = ?').get(id) as {
      cnt: number;
    }
  ).cnt;
  if (certsCount > 0) {
    res.status(409).json({
      message_ar: 'لا يمكن حذف شخص لديه شهادات مسجلة في النظام',
      message_en: 'Cannot delete a person who has certificates in the system',
    });
    return;
  }

  db.prepare('DELETE FROM participants WHERE id = ?').run(id);
  recordAudit({
    req,
    organizationId: existing.organization_id,
    action: 'participant.delete',
    entityType: 'participant',
    entityId: id,
    summaryAr: `حذف السجل: ${existing.full_name_ar}`,
    summaryEn: `Deleted person: ${existing.full_name_en || existing.full_name_ar}`,
  });
  res.json({ ok: true });
});

participantsRouter.post(
  '/import-preview',
  requireAuth,
  uploadMemory.single('file'),
  async (req, res) => {
    try {
      const orgId = Number(req.body.organization_id || req.query.organizationId);
      if (!orgId) {
        res.status(400).json({ message_ar: 'معرف المؤسسة مطلوب', message_en: 'Organization ID required' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ message_ar: 'يرجى رفع ملف Excel أو CSV', message_en: 'Please upload an Excel or CSV file' });
        return;
      }

      const rows = await parseParticipantsFile(req.file.buffer, req.file.originalname);

      const existingEmails = new Set<string>(
        (
          db
            .prepare("SELECT lower(email) as email FROM participants WHERE organization_id = ? AND email != ''")
            .all(orgId) as Array<{ email: string }>
        ).map((r) => r.email)
      );

      const seenInFile = new Set<string>();
      const preview = rows.map((row) => {
        const emailLower = row.email.trim().toLowerCase();
        let status: 'valid' | 'duplicate_db' | 'duplicate_file' | 'invalid' = 'valid';
        let message = '';

        if (row.error) {
          status = 'invalid';
          message = row.error;
        } else if (emailLower && existingEmails.has(emailLower)) {
          status = 'duplicate_db';
          message = 'مسجل مسبقاً بنفس البريد الإلكتروني / Already exists by email';
        } else if (emailLower && seenInFile.has(emailLower)) {
          status = 'duplicate_file';
          message = 'مكرر داخل الملف / Duplicate email inside file';
        }

        if (emailLower) seenInFile.add(emailLower);

        return {
          ...row,
          status,
          message,
        };
      });

      res.json({
        filename: req.file.originalname,
        total: preview.length,
        validCount: preview.filter((r) => r.status === 'valid').length,
        duplicateCount: preview.filter((r) => r.status === 'duplicate_db' || r.status === 'duplicate_file').length,
        invalidCount: preview.filter((r) => r.status === 'invalid').length,
        rows: preview,
      });
    } catch (err) {
      console.error('Import preview error:', err);
      res.status(400).json({
        message_ar: 'تعذر قراءة الملف. تأكد أنه بصيغة .xlsx أو .csv صحيحة',
        message_en: 'Failed to parse file. Please ensure it is a valid .xlsx or .csv file',
      });
    }
  }
);

participantsRouter.post('/import-commit', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    organization_id: z.coerce.number().int().positive(),
    default_role: z.enum(['trainer', 'participant', 'contributor']).default('participant'),
    default_gender: z.enum(['female', 'male']).default('female'),
    workshop_id: z
      .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
      .transform((v) => (typeof v === 'number' && v > 0 ? v : null))
      .default(null),
    rows: z.array(
      z.object({
        full_name_ar: z.string().min(1),
        full_name_en: z.string().default(''),
        email: z.string().default(''),
        phone: z.string().default(''),
        national_id: z.string().default(''),
        affiliation: z.string().default(''),
        notes: z.string().default(''),
      })
    ),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message_ar: 'بيانات الاستيراد غير صالحة', message_en: 'Invalid import payload' });
    return;
  }

  const { organization_id, rows, default_role, default_gender, workshop_id } = parsed.data;
  const insertedIds: number[] = [];
  const existingIds: number[] = [];
  let skippedCount = 0;

  let validWorkshop: { id: number; title_ar: string; title_en: string } | undefined;
  if (workshop_id) {
    validWorkshop = db
      .prepare('SELECT id, title_ar, title_en FROM workshops WHERE id = ? AND organization_id = ?')
      .get(workshop_id, organization_id) as
      | { id: number; title_ar: string; title_en: string }
      | undefined;
  }

  const findByEmail = db.prepare(
    'SELECT id FROM participants WHERE organization_id = ? AND lower(email) = ?'
  );
  const insertStmt = db.prepare(
    `INSERT INTO participants (
      organization_id, full_name_ar, full_name_en, email, phone, national_id, affiliation, notes,
      gender, roles_json, assigned_workshop_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const updateWorkshopStmt = db.prepare(
    "UPDATE participants SET assigned_workshop_id = ?, updated_at = datetime('now') WHERE id = ?"
  );
  const insertLinkStmt = db.prepare(
    'INSERT OR IGNORE INTO workshop_participants (organization_id, workshop_id, participant_id) VALUES (?, ?, ?)'
  );

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const nameAr = r.full_name_ar.trim();
      if (!nameAr) {
        skippedCount++;
        continue;
      }
      const emailNorm = r.email.trim().toLowerCase();
      if (emailNorm) {
        const existing = findByEmail.get(organization_id, emailNorm) as { id: number } | undefined;
        if (existing) {
          existingIds.push(existing.id);
          if (validWorkshop) {
            updateWorkshopStmt.run(validWorkshop.id, existing.id);
            insertLinkStmt.run(organization_id, validWorkshop.id, existing.id);
          }
          skippedCount++;
          continue;
        }
      }

      const info = insertStmt.run(
        organization_id,
        nameAr,
        r.full_name_en.trim(),
        emailNorm,
        r.phone.trim(),
        r.national_id.trim(),
        r.affiliation.trim(),
        r.notes.trim(),
        default_gender,
        JSON.stringify([default_role]),
        validWorkshop ? validWorkshop.id : null
      );
      const newId = Number(info.lastInsertRowid);
      insertedIds.push(newId);

      if (validWorkshop) {
        insertLinkStmt.run(organization_id, validWorkshop.id, newId);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Import commit error:', err);
    res.status(500).json({ message_ar: 'حدث خطأ أثناء حفظ البيانات المستوردة', message_en: 'Error saving imported rows' });
    return;
  }

  recordAudit({
    req,
    organizationId: organization_id,
    action: 'participant.import',
    entityType: 'participant',
    entityId: validWorkshop ? `workshop:${validWorkshop.id}` : 'batch',
    summaryAr: validWorkshop
      ? `استيراد ${insertedIds.length} مشارك وربطهم تلقائياً بالورشة "${validWorkshop.title_ar}"`
      : `استيراد ${insertedIds.length} سجل جديد من ملف (تخطي ${skippedCount} مكرر/غير صالح)`,
    summaryEn: validWorkshop
      ? `Imported ${insertedIds.length} participants and linked to "${validWorkshop.title_en || validWorkshop.title_ar}"`
      : `Imported ${insertedIds.length} new people from file (${skippedCount} skipped)`,
    details: {
      insertedCount: insertedIds.length,
      skippedCount,
      workshop_id: validWorkshop?.id ?? null,
    },
  });

  res.status(201).json({
    insertedCount: insertedIds.length,
    skippedCount,
    insertedIds,
    allAffectedIds: [...insertedIds, ...existingIds],
    workshop_id: validWorkshop?.id ?? null,
  });
});
