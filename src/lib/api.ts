import type { Language } from '../../shared/types';

export class ApiError extends Error {
  status: number;
  messageAr: string;
  messageEn: string;
  data: unknown;

  constructor(status: number, messageAr: string, messageEn: string, data?: unknown) {
    super(messageEn || messageAr);
    this.status = status;
    this.messageAr = messageAr;
    this.messageEn = messageEn;
    this.data = data;
  }

  getLocalized(lang: Language): string {
    return lang === 'ar' ? this.messageAr || this.messageEn : this.messageEn || this.messageAr;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let payload: Record<string, unknown> = {};
    try {
      payload = await res.json();
    } catch {
      // ignore non-json error
    }
    throw new ApiError(
      res.status,
      String(payload.message_ar || payload.error || 'حدث خطأ في الاتصال بالخادم'),
      String(payload.message_en || payload.error || 'Request failed'),
      payload
    );
  }

  return res.json() as Promise<T>;
}

export async function downloadBlob(
  url: string,
  fallbackFilename: string,
  options: RequestInit = {}
): Promise<void> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let payload: Record<string, unknown> = {};
    try {
      payload = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      res.status,
      String(payload.message_ar || 'تعذر تنزيل الملف'),
      String(payload.message_en || 'Download failed'),
      payload
    );
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
