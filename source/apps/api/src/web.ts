/**
 * The live site: one process serving the API under /api and the three web apps,
 * chosen by the first part of the address (staff.…, admin.…, anything else is family).
 * One origin per app means no cross-site rules to maintain and one thing to host.
 */
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { join } from 'node:path';
import { storageOrigin } from './providers/storage.js';

const appFor = (host: string) => (/^(staff|admin)\./i.exec(host)?.[1] ?? 'family').toLowerCase();

export function createSite(api: RequestHandler, dir: string) {
  const site = express();
  const photos = storageOrigin();
  const files = Object.fromEntries(['family', 'staff', 'admin'].map((name) => [
    name, express.static(join(dir, name), {
      index: false,
      setHeaders: (res, path) => {
        res.setHeader('cache-control', /[\\/]_expo[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  ]));

  site.disable('x-powered-by');
  site.use('/api', api);
  site.get('/health', (req, res, next) => api(req, res, next));

  site.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"], // react-native-web writes its styles into the page
        imgSrc: ["'self'", 'data:', 'blob:', ...photos],
        connectSrc: ["'self'", 'blob:', ...photos],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  site.use((_req, res, next) => { res.setHeader('x-robots-tag', 'noindex'); next(); });
  site.use((req, res, next) => files[appFor(req.hostname)]!(req, res, next));
  site.use((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method) || /^\/(_expo|assets)\//.test(req.path)) { res.status(404).end(); return; }
    // every other address is a screen inside the app
    res.setHeader('cache-control', 'no-cache');
    res.sendFile(join(dir, appFor(req.hostname), 'index.html'));
  });
  return site;
}
