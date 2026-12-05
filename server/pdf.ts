import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import puppeteer, { type Browser } from 'puppeteer-core';
import {
  LEGACY_UPLOADS_DIR,
  ROOT_DIR,
  UPLOADS_DIR,
  getUploadedAsset,
} from './db.js';
import { renderUnifiedCertificateFullDocument } from '../shared/certificateRenderer.js';
import type {
  CertificateRenderData,
  CertificateTypeConfig,
  MasterTemplate,
} from '../shared/types.js';

let cachedFontCss: string | null = null;
let browserInstance: Browser | null = null;
let browserLaunchPromise: Promise<Browser> | null = null;
let idleCloseTimer: NodeJS.Timeout | null = null;

// Serialize PDF jobs to keep RAM bounded in free-tier containers (512MB RAM)
let pdfQueueTail: Promise<unknown> = Promise.resolve();
const IDLE_CLOSE_MS = 2 * 60 * 1000;
const PDF_JOB_TIMEOUT_MS = 30_000;

function resetIdleTimer(): void {
  if (idleCloseTimer) clearTimeout(idleCloseTimer);
  idleCloseTimer = setTimeout(() => {
    closePdfBrowser().catch(() => {});
  }, IDLE_CLOSE_MS);
  idleCloseTimer.unref?.();
}

function findBrowserExecutable(): string | null {
  const envPaths = [process.env.CHROME_PATH, process.env.PUPPETEER_EXECUTABLE_PATH];
  for (const p of envPaths) {
    if (p && fs.existsSync(p)) return p;
  }

  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/microsoft-edge',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function isPdfEngineAvailable(): boolean {
  return findBrowserExecutable() !== null;
}

function loadEmbeddedArabicFontsCss(): string {
  if (cachedFontCss !== null) return cachedFontCss;

  const fontConfigs: Array<{ pkg: string; family: string; weights: number[] }> = [
    { pkg: '@fontsource/cairo', family: 'Cairo', weights: [400, 600, 700, 800] },
    { pkg: '@fontsource/tajawal', family: 'Tajawal', weights: [400, 500, 700, 800] },
    { pkg: '@fontsource/amiri', family: 'Amiri', weights: [400, 700] },
    { pkg: '@fontsource/almarai', family: 'Almarai', weights: [400, 700] },
    { pkg: '@fontsource/changa', family: 'Changa', weights: [400, 700] },
    { pkg: '@fontsource/el-messiri', family: 'El Messiri', weights: [400, 700] },
    { pkg: '@fontsource/ibm-plex-sans-arabic', family: 'IBM Plex Sans Arabic', weights: [400, 700] },
    { pkg: '@fontsource/mada', family: 'Mada', weights: [400, 700] },
    { pkg: '@fontsource/noto-kufi-arabic', family: 'Noto Kufi Arabic', weights: [400, 700] },
    { pkg: '@fontsource/noto-naskh-arabic', family: 'Noto Naskh Arabic', weights: [400, 700] },
  ];

  const rules: string[] = [];

  for (const cfg of fontConfigs) {
    const filesDir = path.join(ROOT_DIR, 'node_modules', cfg.pkg, 'files');
    if (!fs.existsSync(filesDir)) continue;
    const files = fs.readdirSync(filesDir);

    for (const weight of cfg.weights) {
      const match = files.find((f) => f.includes(`-arabic-${weight}-normal.woff2`));
      if (!match) continue;
      const fullPath = path.join(filesDir, match);
      const b64 = fs.readFileSync(fullPath).toString('base64');
      rules.push(`
        @font-face {
          font-family: '${cfg.family}';
          font-style: normal;
          font-weight: ${weight};
          font-display: swap;
          src: url(data:font/woff2;base64,${b64}) format('woff2');
        }
      `);
    }
  }

  cachedFontCss = rules.join('\n');
  return cachedFontCss;
}

function inlineLocalUploadAsDataUrl(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('/uploads/')) {
    const filename = path.basename(url);

    // 1. Prefer persistent DB-stored asset
    const dbAsset = getUploadedAsset(filename);
    if (dbAsset) {
      const b64 = Buffer.from(dbAsset.data).toString('base64');
      return `data:${dbAsset.mime_type};base64,${b64}`;
    }

    // 2. Fallback to disk directories for legacy local files
    for (const dir of [UPLOADS_DIR, LEGACY_UPLOADS_DIR]) {
      const fullPath = path.join(dir, filename);
      if (fs.existsSync(fullPath)) {
        const ext = path.extname(filename).toLowerCase();
        const mime =
          ext === '.png'
            ? 'image/png'
            : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
            ? 'image/webp'
            : 'application/octet-stream';
        const b64 = fs.readFileSync(fullPath).toString('base64');
        return `data:${mime};base64,${b64}`;
      }
    }
  }
  return '';
}

async function getBrowser(): Promise<Browser> {
  if (browserInstance && browserInstance.connected) {
    resetIdleTimer();
    return browserInstance;
  }
  if (browserLaunchPromise) {
    return browserLaunchPromise;
  }

  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new Error(
      'No Chrome/Chromium or Microsoft Edge executable found for PDF rendering. Please install Chromium or set CHROME_PATH.'
    );
  }

  browserLaunchPromise = puppeteer
    .launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-sync',
        '--metrics-recording-only',
        '--mute-audio',
        '--no-first-run',
        '--font-render-hinting=none',
      ],
    })
    .then((b) => {
      browserInstance = b;
      browserLaunchPromise = null;
      resetIdleTimer();
      b.on('disconnected', () => {
        browserInstance = null;
      });
      return b;
    })
    .catch((err) => {
      browserLaunchPromise = null;
      throw err;
    });

  return browserLaunchPromise;
}

export async function closePdfBrowser(): Promise<void> {
  if (idleCloseTimer) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
  if (browserInstance) {
    await browserInstance.close().catch(() => {});
    browserInstance = null;
  }
}

export async function generateQrDataUrl(
  url: string,
  darkColor = '#722731'
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: darkColor,
      light: '#FFFFFF',
    },
  });
}

function enqueuePdfTask<T>(task: () => Promise<T>): Promise<T> {
  const run = pdfQueueTail.then(() =>
    Promise.race<T>([
      task(),
      new Promise<T>((_resolve, reject) => {
        setTimeout(() => reject(new Error('PDF generation timed out')), PDF_JOB_TIMEOUT_MS);
      }),
    ])
  );
  pdfQueueTail = run.catch(() => {});
  return run;
}

export async function generateUnifiedCertificatePdfBuffer(
  master: MasterTemplate,
  typeConfig: CertificateTypeConfig,
  data: CertificateRenderData
): Promise<Buffer> {
  const qrDataUrl =
    data.qrDataUrl ||
    (master.show_qr
      ? await generateQrDataUrl(data.verifyUrl, master.primary_color || '#722731')
      : undefined);

  const inlinedMaster: MasterTemplate = {
    ...master,
    logo_url: inlineLocalUploadAsDataUrl(master.logo_url),
    signature_url: inlineLocalUploadAsDataUrl(master.signature_url),
    seal_url: inlineLocalUploadAsDataUrl(master.seal_url),
  };

  const inlinedData: CertificateRenderData = {
    ...data,
    qrDataUrl,
    orgLogoUrl: inlineLocalUploadAsDataUrl(data.orgLogoUrl),
    orgSignatureUrl: inlineLocalUploadAsDataUrl(data.orgSignatureUrl),
  };

  const html = renderUnifiedCertificateFullDocument(inlinedMaster, typeConfig, inlinedData, {
    embeddedFontCss: loadEmbeddedArabicFontsCss(),
    forPdf: true,
  });

  return enqueuePdfTask(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();

    try {
      await page.setViewport({ width: 1122, height: 794, deviceScaleFactor: 2 });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(async () => {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      });

      const pdfUint8 = await page.pdf({
        format: 'A4',
        landscape: true,
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: 0, right: 0, bottom: 0, left: 0 },
      });

      resetIdleTimer();
      return Buffer.from(pdfUint8);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

function safeFileName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

export async function generateCertificatesZipBuffer(
  items: Array<{
    code: string;
    participantName: string;
    master: MasterTemplate;
    typeConfig: CertificateTypeConfig;
    data: CertificateRenderData;
  }>
): Promise<Buffer> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const pdfBuf = await generateUnifiedCertificatePdfBuffer(
      item.master,
      item.typeConfig,
      item.data
    );
    let fileName = `${item.code}_${safeFileName(item.participantName || 'Certificate')}.pdf`;
    let counter = 1;
    while (usedNames.has(fileName)) {
      fileName = `${item.code}_${safeFileName(item.participantName)}_${counter++}.pdf`;
    }
    usedNames.add(fileName);
    zip.file(fileName, pdfBuf);
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
