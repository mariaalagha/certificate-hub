import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import {
  LEGACY_UPLOADS_DIR,
  ROOT_DIR,
  UPLOADS_DIR,
  db,
  getUploadedAsset,
  initSchema,
  saveUploadedAsset,
} from './db.js';
import { seedInitialData } from './seed.js';
import {
  purgeExpiredSessions,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './auth.js';
import { recordAudit } from './audit.js';
import { closePdfBrowser, isPdfEngineAvailable } from './pdf.js';
import { getAllowedOrigins, verifySameOriginForMutations } from './security.js';
import { authRouter } from './routes/authRoutes.js';
import { organizationsRouter } from './routes/organizationsRoutes.js';
import { templatesRouter } from './routes/templatesRoutes.js';
import { workshopsRouter } from './routes/workshopsRoutes.js';
import { participantsRouter } from './routes/participantsRoutes.js';
import { certificatesRouter, publicVerifyRouter } from './routes/certificatesRoutes.js';
import { dashboardRouter } from './routes/dashboardAndExportRoutes.js';

initSchema();
seedInitialData();

// Hourly cleanup of expired sessions
const sessionCleanupTimer = setInterval(purgeExpiredSessions, 60 * 60 * 1000);
sessionCleanupTimer.unref?.();

const app = express();
app.set('trust proxy', 1);

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

const allowedOrigins = getAllowedOrigins();
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / server-to-server / curl requests with no Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/$/, '');
      if (allowedOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// CSRF same-origin enforcement on state-changing API calls
app.use('/api', verifySameOriginForMutations);

// Serve uploaded images from persistent DB storage first, falling back to disk
app.get('/uploads/:filename', (req, res, next) => {
  const safeName = path.basename(String(req.params.filename || ''));
  const asset = getUploadedAsset(safeName);
  if (asset) {
    res.setHeader('Content-Type', asset.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(asset.data));
    return;
  }
  next();
});
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/uploads', express.static(LEGACY_UPLOADS_DIR));

// Image upload endpoint (PNG, JPG, WEBP only — stored in SQLite for persistence across restarts)
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, and WEBP images are allowed'));
    }
  },
});

app.get('/api/health', (_req, res) => {
  let dbOk = false;
  try {
    db.prepare('SELECT 1 as ok').get();
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const pdfReady = isPdfEngineAvailable();
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    app: 'Certificate Hub',
    db: dbOk ? 'connected' : 'error',
    pdfEngine: pdfReady ? 'ready' : 'missing',
    timestamp: new Date().toISOString(),
  });
});

app.post(
  '/api/uploads/image',
  requireAuth,
  requireRole('super_admin', 'admin'),
  imageUpload.single('file'),
  (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ message_ar: 'لم يتم رفع أي صورة', message_en: 'No image uploaded' });
      return;
    }
    const ext = path.extname(req.file.originalname).toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    saveUploadedAsset(filename, req.file.mimetype, req.file.originalname, req.file.buffer);
    const url = `/uploads/${filename}`;
    recordAudit({
      req,
      action: 'asset.upload',
      entityType: 'upload',
      entityId: filename,
      summaryAr: `رفع وحفظ صورة جديدة (${req.file.originalname})`,
      summaryEn: `Uploaded and persisted image asset (${req.file.originalname})`,
    });
    res.status(201).json({ url, filename });
  }
);

// API Routes
app.use('/api/auth', authRouter);
app.use('/api/organizations', organizationsRouter);
app.use('/api/templates', templatesRouter);
app.use('/api/workshops', workshopsRouter);
app.use('/api/participants', participantsRouter);
app.use('/api/certificates', certificatesRouter);
app.use('/api/public/verify', publicVerifyRouter);
app.use('/api', dashboardRouter);

// Serve built frontend in production / unified mode
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global Error Handler (hides raw internal errors in production)
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Server error:', err);
    const isProd = process.env.NODE_ENV === 'production';
    res.status(500).json({
      message_ar: isProd
        ? 'حدث خطأ غير متوقع في الخادم'
        : err.message || 'حدث خطأ غير متوقع في الخادم',
      message_en: isProd
        ? 'Unexpected server error'
        : err.message || 'Unexpected server error',
    });
  }
);

const server = app.listen(PORT, HOST, () => {
  console.log(`Certificate Hub server running at http://${HOST}:${PORT}`);
});

async function shutdown() {
  clearInterval(sessionCleanupTimer);
  await closePdfBrowser();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
