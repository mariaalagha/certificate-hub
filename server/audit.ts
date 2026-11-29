import type { Request } from 'express';
import { db } from './db.js';
import type { AuthenticatedRequest } from './auth.js';

export interface AuditInput {
  req?: Request;
  organizationId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summaryAr: string;
  summaryEn: string;
  details?: Record<string, unknown>;
  actorName?: string;
  userId?: number | null;
}

export function recordAudit(input: AuditInput): void {
  const authReq = input.req as AuthenticatedRequest | undefined;
  const userId = input.userId ?? authReq?.user?.id ?? null;
  const actorName = input.actorName ?? authReq?.user?.name ?? 'System';
  const ip =
    (input.req?.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    input.req?.socket?.remoteAddress ||
    '';

  try {
    db.prepare(
      `INSERT INTO audit_logs (
        organization_id, user_id, actor_name, action, entity_type, entity_id,
        summary_ar, summary_en, details_json, ip_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.organizationId ?? null,
      userId,
      actorName,
      input.action,
      input.entityType,
      input.entityId != null ? String(input.entityId) : null,
      input.summaryAr,
      input.summaryEn,
      JSON.stringify(input.details ?? {}),
      ip
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
