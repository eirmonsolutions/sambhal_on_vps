import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRoutes } from './routes/auth.routes.js';
import { meRoutes } from './routes/me.routes.js';
import { familyRoutes } from './routes/family.routes.js';
import { adminRoutes } from './routes/admin.routes.js';
import { opsRoutes } from './routes/ops.routes.js';
import { mediaRoutes } from './routes/media.routes.js';
import { pool } from './db/pool.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Signed photo links are opened by the apps from another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: true, credentials: false, maxAge: 600 }));
  // The local-upload route streams raw bytes, so it must not go through the JSON parser.
  app.use((req, res, next) =>
    req.path === '/media/local-upload' ? next() : express.json({ limit: '1mb' })(req, res, next),
  );
  if (!config.isTest) app.use(pinoHttp({ logger }));

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('select 1');
      res.json({ ok: true, service: 'sambhal-api', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ error: { code: 'unavailable', message: 'Database is not reachable.' } });
    }
  });

  app.use(authRoutes);
  // Before meRoutes: its blanket requireAuth would swallow signed upload and read links.
  app.use(mediaRoutes);
  app.use('/admin', adminRoutes);
  app.use(meRoutes);
  app.use(familyRoutes);
  app.use(opsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
