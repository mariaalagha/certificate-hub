import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.js';
import { recordAudit } from '../audit.js';
import { exportTableToCsv, exportTableToXlsx } from '../excel.js';

export const dashboardRouter = Router();

dashboardRouter.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const orgFilter = orgId ? 'WHERE organization_id = ?' : '';
  const orgAnd = orgId ? 'AND c.organization_id = ?' : '';
  const params = orgId ? [orgId] : [];

  const totalCertificates = (
    db.prepare(`SELECT COUNT(*) as cnt FROM certificates ${orgFilter}`).get(...params) as { cnt: number }
  ).cnt;

  const activeCertificates = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM certificates ${orgFilter ? `${orgFilter} AND` : 'WHERE'} status = 'active'`
      )
      .get(...params) as { cnt: number }
  ).cnt;

  const revokedCertificates = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM certificates ${orgFilter ? `${orgFilter} AND` : 'WHERE'} status = 'revoked'`
      )
      .get(...params) as { cnt: number }
  ).cnt;

  const currentMonthPrefix = new Date().toISOString().slice(0, 7);
  const issuedThisMonth = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM certificates ${orgFilter ? `${orgFilter} AND` : 'WHERE'} substr(issued_at, 1, 7) = ?`
      )
      .get(...params, currentMonthPrefix) as { cnt: number }
  ).cnt;

  const totalParticipants = (
    db.prepare(`SELECT COUNT(*) as cnt FROM participants ${orgFilter}`).get(...params) as { cnt: number }
  ).cnt;

  const totalWorkshops = (
    db.prepare(`SELECT COUNT(*) as cnt FROM workshops ${orgFilter}`).get(...params) as { cnt: number }
  ).cnt;

  const totalTemplates = (
    db.prepare(`SELECT COUNT(*) as cnt FROM certificate_templates ${orgFilter}`).get(...params) as {
      cnt: number;
    }
  ).cnt;

  const totalOrganizations = (
    db.prepare('SELECT COUNT(*) as cnt FROM organizations').get() as { cnt: number }
  ).cnt;

  const totalTrainingHours = (
    db
      .prepare(
        `SELECT COALESCE(SUM(w.hours), 0) as total
         FROM certificates c
         JOIN workshops w ON w.id = c.workshop_id
         WHERE c.status = 'active' ${orgAnd}`
      )
      .get(...params) as { total: number }
  ).total;

  // Monthly issuance trend (last 6 months or grouped months)
  const monthlyTrend = db
    .prepare(
      `SELECT substr(issued_at, 1, 7) as month,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as count,
        SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) as revoked
       FROM certificates
       ${orgFilter}
       GROUP BY substr(issued_at, 1, 7)
       ORDER BY month ASC
       LIMIT 12`
    )
    .all(...params);

  const topWorkshops = db
    .prepare(
      `SELECT w.id, w.title_ar, w.title_en, w.hours,
        COUNT(c.id) as count
       FROM workshops w
       LEFT JOIN certificates c ON c.workshop_id = w.id AND c.status = 'active'
       ${orgId ? 'WHERE w.organization_id = ?' : ''}
       GROUP BY w.id
       ORDER BY count DESC, w.date DESC
       LIMIT 5`
    )
    .all(...params);

  const recentCertificates = db
    .prepare(
      `SELECT c.*,
        p.full_name_ar as participant_name_ar,
        p.full_name_en as participant_name_en,
        w.title_ar as workshop_title_ar,
        w.title_en as workshop_title_en,
        w.hours as workshop_hours
       FROM certificates c
       JOIN participants p ON p.id = c.participant_id
       JOIN workshops w ON w.id = c.workshop_id
       ${orgId ? 'WHERE c.organization_id = ?' : ''}
       ORDER BY c.id DESC
       LIMIT 6`
    )
    .all(...params);

  const canViewAudit = req.user?.role === 'super_admin' || req.user?.role === 'admin';
  const recentLogs = canViewAudit
    ? db
        .prepare(
          `SELECT * FROM audit_logs
           ${orgId ? 'WHERE organization_id = ? OR organization_id IS NULL' : ''}
           ORDER BY id DESC
           LIMIT 8`
        )
        .all(...params)
    : [];

  const byTypeRows = db
    .prepare(
      `SELECT cert_type, COUNT(*) as cnt
       FROM certificates
       WHERE status = 'active' ${orgId ? 'AND organization_id = ?' : ''}
       GROUP BY cert_type`
    )
    .all(...params) as Array<{ cert_type: string; cnt: number }>;

  const byType = {
    trainer: byTypeRows.find((r) => r.cert_type === 'trainer')?.cnt || 0,
    participant: byTypeRows.find((r) => r.cert_type === 'participant')?.cnt || 0,
    contributor: byTypeRows.find((r) => r.cert_type === 'contributor')?.cnt || 0,
  };

  res.json({
    totalCertificates,
    activeCertificates,
    revokedCertificates,
    issuedThisMonth,
    totalParticipants,
    totalWorkshops,
    totalTemplates: 3,
    totalOrganizations,
    totalTrainingHours,
    byType,
    monthlyTrend,
    topWorkshops,
    recentCertificates,
    recentLogs,
  });
});

dashboardRouter.get('/audit-logs', requireAuth, requireRole('super_admin', 'admin'), (req, res) => {
  const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
  const action = String(req.query.action || '').trim();
  const search = String(req.query.search || '').trim();
  const limit = Math.min(Number(req.query.limit || 200), 500);

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (orgId) {
    clauses.push('(organization_id = ? OR organization_id IS NULL)');
    params.push(orgId);
  }
  if (action) {
    clauses.push('action LIKE ?');
    params.push(`${action}%`);
  }
  if (search) {
    clauses.push('(summary_ar LIKE ? OR summary_en LIKE ? OR actor_name LIKE ? OR entity_id LIKE ?)');
    const q = `%${search}%`;
    params.push(q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const logs = db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, limit);

  res.json({ logs });
});

dashboardRouter.get('/exports/:type', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const type = String(req.params.type);
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
    const params = orgId ? [orgId] : [];

    let sheetName = 'Export';
    let columns: Array<{ header: string; key: string; width?: number }> = [];
    let rows: Array<Record<string, unknown>> = [];

    if (type === 'certificates' || type === 'revoked') {
      sheetName = type === 'revoked' ? 'الشهادات الملغاة' : 'الشهادات';
      const statusClause = type === 'revoked' ? "AND c.status = 'revoked'" : '';
      columns = [
        { header: 'الرقم التعريفي / Code', key: 'certificate_code', width: 22 },
        { header: 'نوع الشهادة / Type', key: 'cert_type', width: 16 },
        { header: 'الدور / Role', key: 'role_title', width: 18 },
        { header: 'المستفيد (عربي)', key: 'participant_name_ar', width: 28 },
        { header: 'Recipient (EN)', key: 'participant_name_en', width: 24 },
        { header: 'البريد الإلكتروني', key: 'participant_email', width: 26 },
        { header: 'الورشة / النشاط', key: 'activity_title', width: 32 },
        { header: 'الساعات التدريبية', key: 'workshop_hours', width: 14 },
        { header: 'ساعات المساهمة', key: 'contribution_hours', width: 14 },
        { header: 'الحالة / Status', key: 'status', width: 14 },
        { header: 'تاريخ الإصدار', key: 'issued_at', width: 22 },
        { header: 'تاريخ الإلغاء', key: 'revoked_at', width: 22 },
        { header: 'سبب الإلغاء', key: 'revocation_reason', width: 34 },
      ];
      rows = db
        .prepare(
          `SELECT c.certificate_code, c.cert_type, c.role_title, p.full_name_ar as participant_name_ar, p.full_name_en as participant_name_en,
            p.email as participant_email, COALESCE(NULLIF(c.activity_title_ar, ''), w.title_ar) as activity_title,
            CASE WHEN c.cert_type = 'contributor' THEN 0 ELSE w.hours END as workshop_hours,
            c.contribution_hours, c.status, c.issued_at, c.revoked_at, c.revocation_reason
           FROM certificates c
           JOIN participants p ON p.id = c.participant_id
           JOIN workshops w ON w.id = c.workshop_id
           WHERE 1=1 ${orgId ? 'AND c.organization_id = ?' : ''} ${statusClause}
           ORDER BY c.id DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;
    } else if (type === 'participants') {
      sheetName = 'المشاركون';
      columns = [
        { header: 'الاسم بالعربية', key: 'full_name_ar', width: 28 },
        { header: 'Name (EN)', key: 'full_name_en', width: 24 },
        { header: 'البريد الإلكتروني', key: 'email', width: 28 },
        { header: 'الجوال', key: 'phone', width: 18 },
        { header: 'رقم الهوية', key: 'national_id', width: 18 },
        { header: 'الجهة', key: 'affiliation', width: 24 },
        { header: 'عدد الشهادات', key: 'certificates_count', width: 14 },
        { header: 'تاريخ الإضافة', key: 'created_at', width: 22 },
      ];
      rows = db
        .prepare(
          `SELECT p.*, (SELECT COUNT(*) FROM certificates c WHERE c.participant_id = p.id AND c.status = 'active') as certificates_count
           FROM participants p
           ${orgId ? 'WHERE p.organization_id = ?' : ''}
           ORDER BY p.id DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;
    } else if (type === 'workshops') {
      sheetName = 'الورش التدريبية';
      columns = [
        { header: 'عنوان الورشة (عربي)', key: 'title_ar', width: 34 },
        { header: 'Workshop Title (EN)', key: 'title_en', width: 30 },
        { header: 'المدرب', key: 'trainer_name_ar', width: 24 },
        { header: 'التاريخ', key: 'date', width: 16 },
        { header: 'عدد الساعات', key: 'hours', width: 14 },
        { header: 'النمط', key: 'mode', width: 14 },
        { header: 'الموقع', key: 'location', width: 24 },
        { header: 'الشهادات الفعّالة', key: 'active_certs', width: 16 },
      ];
      rows = db
        .prepare(
          `SELECT w.*, (SELECT COUNT(*) FROM certificates c WHERE c.workshop_id = w.id AND c.status = 'active') as active_certs
           FROM workshops w
           ${orgId ? 'WHERE w.organization_id = ?' : ''}
           ORDER BY w.date DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;
    } else if (type === 'audit_logs') {
      sheetName = 'سجل العمليات';
      columns = [
        { header: 'التاريخ والوقت', key: 'created_at', width: 22 },
        { header: 'المنفذ', key: 'actor_name', width: 22 },
        { header: 'العملية', key: 'action', width: 24 },
        { header: 'الكيان', key: 'entity_type', width: 16 },
        { header: 'المعرف', key: 'entity_id', width: 20 },
        { header: 'التفاصيل (عربي)', key: 'summary_ar', width: 42 },
        { header: 'Summary (EN)', key: 'summary_en', width: 42 },
      ];
      rows = db
        .prepare(
          `SELECT * FROM audit_logs ${orgId ? 'WHERE organization_id = ? OR organization_id IS NULL' : ''} ORDER BY id DESC LIMIT 1000`
        )
        .all(...params) as Array<Record<string, unknown>>;
    } else {
      res.status(400).json({ message_ar: 'نوع التصدير غير مدعوم', message_en: 'Unsupported export type' });
      return;
    }

    recordAudit({
      req,
      organizationId: orgId,
      action: 'data.export',
      entityType: type,
      entityId: format,
      summaryAr: `تصدير بيانات (${sheetName}) بصيغة ${format.toUpperCase()} (${rows.length} سجل)`,
      summaryEn: `Exported ${type} data as ${format.toUpperCase()} (${rows.length} rows)`,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const buf = exportTableToCsv(columns, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="CertificateHub-${type}-${stamp}.csv"`);
      res.send(buf);
    } else {
      const buf = await exportTableToXlsx(sheetName, columns, rows);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="CertificateHub-${type}-${stamp}.xlsx"`);
      res.send(buf);
    }
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ message_ar: 'تعذر تصدير البيانات', message_en: 'Export failed' });
  }
});

// One-click atomic full SQLite database backup download (super_admin only)
dashboardRouter.get(
  '/admin/backup-db',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthenticatedRequest, res) => {
    const tmpFile = path.join(
      os.tmpdir(),
      `ch-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`
    );
    try {
      db.exec(`VACUUM INTO '${tmpFile.replace(/'/g, "''")}'`);
      const buf = fs.readFileSync(tmpFile);
      const stamp = new Date().toISOString().slice(0, 10);

      recordAudit({
        req,
        action: 'admin.backup_db',
        entityType: 'database',
        entityId: stamp,
        summaryAr: `تنزيل نسخة احتياطية كاملة لقاعدة البيانات (${(buf.length / 1024).toFixed(1)} KB)`,
        summaryEn: `Downloaded full database backup (${(buf.length / 1024).toFixed(1)} KB)`,
      });

      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="CertificateHub-Backup-${stamp}.db"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch (err) {
      console.error('Database backup error:', err);
      res.status(500).json({
        message_ar: 'تعذر إنشاء النسخة الاحتياطية لقاعدة البيانات',
        message_en: 'Failed to create database backup',
      });
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }
);
