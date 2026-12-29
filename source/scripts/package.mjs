/**
 * Makes the zip for whoever deploys Sambhal: the guide, the server files with the
 * built site, and the source. Needs Docker running.
 *
 *   npm run package              version is today's date
 *   npm run package -- 2027-01-15b
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const now = new Date();
const tag = process.argv[2] ?? [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
if (!/^[\w.-]+$/.test(tag)) throw new Error('The version may only have letters, numbers, dots and dashes.');
const image = `sambhal-site:${tag}`;
const name = `sambhal-hostinger-${tag}`;
const out = join(root, 'dist-package');
const dir = join(out, name);

// Windows line endings stop shell scripts running on the server.
const copy = (from, to) => {
  mkdirSync(dirname(to), { recursive: true });
  const data = readFileSync(from);
  if (data.includes(0)) copyFileSync(from, to);
  else writeFileSync(to, data.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
};
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

console.log(`Building ${image}`);
execFileSync('docker', ['build', '--platform', 'linux/amd64', '-t', image, '.'], { stdio: 'inherit' });

rmSync(dir, { recursive: true, force: true });
copy('docs/deploy-vps.md', join(dir, 'DEPLOY-GUIDE.md'));
for (const f of readdirSync('deploy/vps')) copy(join('deploy/vps', f), join(dir, 'server', f));

// Exactly what git would hold, so .env and other ignored files can never slip in.
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
for (const f of files) if (existsSync(f) && !f.startsWith('.claude/')) copy(f, join(dir, 'source', f));

const saved = spawn('docker', ['save', image], { stdio: ['ignore', 'pipe', 'inherit'] });
const done = new Promise((ok, no) => saved.on('close', (c) => (c === 0 ? ok() : no(new Error('docker save failed')))));
await pipeline(saved.stdout, createGzip(), createWriteStream(join(dir, 'server', `sambhal-site-${tag}.tar.gz`)));
await done;

const sums = [];
for (const f of walk(dir).sort()) {
  const h = createHash('sha256');
  for await (const c of createReadStream(f)) h.update(c);
  sums.push(`${h.digest('hex')}  ${relative(dir, f).replaceAll('\\', '/')}\n`);
}
writeFileSync(join(dir, 'SHA256SUMS'), sums.join(''));

const zip = join(out, `${name}.zip`);
rmSync(zip, { force: true });
// Windows and macOS tar write zip files; most Linux systems have zip instead.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
if (process.platform === 'linux') execFileSync('zip', ['-qr', zip, name], { cwd: out, stdio: 'inherit' });
else execFileSync(tar, ['-a', '-cf', zip, name], { cwd: out, stdio: 'inherit' });
console.log(`\n${zip}\n${(statSync(zip).size / 1e6).toFixed(0)} MB, ${sums.length} files`);
