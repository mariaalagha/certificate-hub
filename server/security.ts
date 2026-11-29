import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
  messageAr?: string;
  messageEn?: string;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, Math.max(options.windowMs, 60_000));
  cleanupTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = options.keyGenerator ? options.keyGenerator(req) : getClientIp(req);
    const now = Date.now();
    const entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (entry.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'TooManyRequests',
        retryAfterSeconds: retryAfterSec,
        message_ar:
          options.messageAr ||
          'تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار قليلاً والمحاولة لاحقاً',
        message_en:
          options.messageEn ||
          'Too many attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    entry.count += 1;
    next();
  };
}

export function isStrongPassword(password: string): boolean {
  if (password.length < 10 || password.length > 128) return false;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  return hasLower && hasUpper && hasDigit;
}

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>();
  const envOrigins = [
    process.env.PUBLIC_BASE_URL,
    process.env.CORS_ORIGIN,
    process.env.APP_URL,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .flatMap((v) => v.split(','))
    .map((v) => v.trim().replace(/\/$/, ''));

  for (const o of envOrigins) {
    origins.add(o);
  }

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://127.0.0.1:3001');
    origins.add('http://localhost:3001');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:5173');
  }

  return Array.from(origins);
}

/**
 * CSRF Origin Verification for state-changing API requests.
 * Checks that browser-supplied Origin/Referer matches our own Host or allowed origins.
 */
export function verifySameOriginForMutations(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  const requestHost = req.get('host');
  const allowed = getAllowedOrigins();

  const isAllowedOrigin = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      const normalized = `${parsed.protocol}//${parsed.host}`;
      if (allowed.includes(normalized)) return true;
      if (requestHost && parsed.host === requestHost) return true;
      return false;
    } catch {
      return false;
    }
  };

  if (originHeader && !isAllowedOrigin(originHeader)) {
    res.status(403).json({
      error: 'ForbiddenOrigin',
      message_ar: 'تم رفض الطلب لأسباب أمنية (مصدر غير مصرح به)',
      message_en: 'Request rejected due to untrusted origin',
    });
    return;
  }

  if (!originHeader && refererHeader && !isAllowedOrigin(refererHeader)) {
    res.status(403).json({
      error: 'ForbiddenReferer',
      message_ar: 'تم رفض الطلب لأسباب أمنية (مرجع غير مصرح به)',
      message_en: 'Request rejected due to untrusted referer',
    });
    return;
  }

  next();
}

export function noStoreCache(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
}
