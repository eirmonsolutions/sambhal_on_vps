/**
 * Temporary public links to this machine, for testing with demo data only.
 *
 *   npm run share               build the web apps, then open the links
 *   npm run share -- --no-build reuse the last build
 *
 * The API must already be on :4000 (docker compose up -d). Each app gets its own
 * link; the API is served under /api on each, so nothing else on this machine is
 * reachable. Demo sign-in codes show on screen, so the admin link also asks for a
 * password (SHARE_ADMIN_PASSWORD in .env, made on first run), and the other links
 * refuse admin requests. Links change on every run and stop when this process does.
 */
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'http://localhost:4000';
const apps = [{ name: 'family', port: 8090 }, { name: 'staff', port: 8091 }, { name: 'admin', port: 8092 }];
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};
const installed = 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe';
const cloudflared = existsSync(installed) ? installed : 'cloudflared';
const children = [];
const stop = (code = 0) => { children.forEach((c) => c.kill()); process.exit(code); };
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const build = ({ name }) => new Promise((done, fail) => {
  const p = spawn(process.execPath, [join(root, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', 'dist'], {
    cwd: join(root, 'apps', name), env: { ...process.env, EXPO_PUBLIC_API_URL: '/api', CI: '1' }, stdio: ['ignore', 'ignore', 'inherit'],
  });
  p.on('error', fail);
  p.on('exit', (code) => (code ? fail(new Error(`${name} build failed`)) : done()));
});

/* ------------------------------------------------- the admin link's password */

function adminPassword() {
  const file = join(root, '.env');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const found = text.match(/^SHARE_ADMIN_PASSWORD=(\S+)/m)?.[1];
  if (found) return found;
  const made = randomBytes(12).toString('base64url');
  appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}SHARE_ADMIN_PASSWORD=${made}\n`);
  return made;
}

const key = randomBytes(32); // new every run, so old cookies stop working
const sign = (v) => createHmac('sha256', key).update(v).digest('hex');
const same = (a, b) => timingSafeEqual(Buffer.from(sign(a)), Buffer.from(sign(b)));
const password = adminPassword();
const pass = sign('admin link');
const isLocal = (req) => /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host ?? '');

const gatePage = (wrong) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sambhal Admin</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fa;color:#14263f;font:16px/1.5 "Segoe UI",system-ui,sans-serif}
form{width:min(340px,88vw);display:grid;gap:12px}h1{font-size:24px;margin:0}p{margin:0}label{font-weight:600}
input,button{font:inherit;padding:10px 12px;border-radius:9px;border:1px solid #8493a8}button{background:#12336b;color:#fff;border-color:#12336b;font-weight:600;cursor:pointer}
:focus-visible{outline:3px solid #e58a2b;outline-offset:2px}.e{color:#b3231b}</style>
<form method="post" action="/__open"><h1>Sambhal admin</h1><p>This test link needs a password.</p>
<label for="p">Link password</label><input id="p" name="password" type="password" autofocus autocomplete="current-password">
${wrong ? '<p class="e" role="alert">That password is not right. Try again.</p>' : ''}<button>Continue</button></form></html>`;

/** True once this browser has given the password; otherwise it answers the request itself. */
function admitted(req, res) {
  if ((req.headers.cookie ?? '').split(/;\s*/).some((c) => c.startsWith('sambhal_admin=') && same(c.slice(14), pass))) return true;
  const show = (status, wrong) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }).end(gatePage(wrong));
  if (req.method !== 'POST' || req.url !== '/__open') { show(401, false); return false; }
  let body = '';
  req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); }).on('end', () => {
    if (!same(new URLSearchParams(body).get('password') ?? '', password)) return setTimeout(() => show(401, true), 500);
    res.writeHead(303, { location: '/', 'set-cookie': `sambhal_admin=${pass}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${isLocal(req) ? '' : '; Secure'}` }).end();
  });
  return false;
}

/** The API address asked for, tidied first so no spelling of /admin slips past the check. */
function apiTarget(url) {
  try {
    const u = new URL(API + url.slice(4));
    return { url: u, admin: /^\/+admin(\/|$)/i.test(decodeURIComponent(u.pathname)) };
  } catch { return null; }
}

function proxy(req, res, name) {
  const target = apiTarget(req.url);
  if (!target) return res.writeHead(400).end();
  if (target.admin && name !== 'admin') {
    return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"code":"not_found","message":"No such endpoint."}}');
  }
  const headers = { ...req.headers, host: 'localhost:4000' };
  delete headers['accept-encoding'];
  delete headers.cookie;
  const up = http.request(target.url, { method: req.method, headers }, (r) => {
    if (!String(r.headers['content-type']).includes('json')) { res.writeHead(r.statusCode, r.headers); r.pipe(res); return; }
    // signed photo links carry the API's own address; point them back through this link
    const parts = [];
    r.on('data', (d) => parts.push(d)).on('end', () => {
      const body = Buffer.concat(parts).toString().replaceAll(`${API}/media/`, `${isLocal(req) ? 'http' : 'https'}://${req.headers.host}/api/media/`);
      const h = { ...r.headers, 'content-length': Buffer.byteLength(body) };
      delete h['transfer-encoding'];
      delete h.etag;
      res.writeHead(r.statusCode, h).end(body);
    });
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"error":{"code":"offline","message":"Sambhal is not running right now."}}'); });
  req.pipe(up);
}

function serve({ name, port }) {
  const dist = join(root, 'apps', name, 'dist');
  http.createServer((req, res) => {
    if (name === 'admin' && !admitted(req, res)) return undefined;
    if (req.url.startsWith('/api/')) return proxy(req, res, name);
    let path;
    try { path = decodeURIComponent(req.url.split('?')[0]); } catch { return res.writeHead(400).end(); }
    let file = resolve(dist, `.${path}`);
    if (file !== dist && !file.startsWith(dist + sep)) return res.writeHead(404).end();
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (/^\/(_expo|assets)\//.test(path)) return res.writeHead(404).end();
      file = join(dist, 'index.html');
    }
    res.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff',
      'cache-control': path.startsWith('/_expo/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1');
}

function tunnel({ name, port }) {
  const p = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  children.push(p);
  let shown = false;
  p.stderr.on('data', (d) => {
    const url = String(d).match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
    if (url && !shown) { shown = true; console.log(`${name}: ${url}`); }
  });
  p.on('error', () => { console.error('cloudflared is not installed: winget install Cloudflare.cloudflared'); stop(1); });
  p.on('exit', (code) => { console.error(`${name} link closed (${code})`); stop(1); });
}

if (!(await fetch(`${API}/health`).catch(() => null))?.ok) { console.error('The API is not running. Start it with: docker compose up -d'); process.exit(1); }
if (!process.argv.includes('--no-build')) { console.log('building the web apps…'); await Promise.all(apps.map(build)); }
apps.forEach(serve);
apps.forEach(tunnel);
console.log('The admin link asks for a password: SHARE_ADMIN_PASSWORD in .env');
