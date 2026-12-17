/**
 * Pre-upload checks for the Yandex Games archive (docs/yandex-sdk.md §3.1).
 * Run after `vite build`.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const DIST = 'dist';
const MAX_BYTES = 100 * 1024 * 1024;
const WARN_BYTES = 25 * 1024 * 1024;
const FILE_NAME_RE = /^[a-z0-9\-_.]+$/i;
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml']);
const FORBIDDEN = ['games.s3.yandex.net', 'https://sdk.games.s3'];

const errors = [];
const warnings = [];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

try {
  await stat(join(DIST, 'index.html'));
} catch {
  console.error('[validate] dist/index.html is missing — run `vite build` first');
  process.exit(1);
}

const files = await walk(DIST);
let totalBytes = 0;

for (const file of files) {
  const rel = relative(DIST, file);
  const info = await stat(file);
  totalBytes += info.size;

  const segments = rel.split(sep);
  for (const segment of segments) {
    if (!FILE_NAME_RE.test(segment)) {
      errors.push(`bad file name: ${rel}`);
      break;
    }
  }

  const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase();
  if (!TEXT_EXT.has(ext)) continue;

  const text = await readFile(file, 'utf8');
  for (const needle of FORBIDDEN) {
    if (text.includes(needle)) errors.push(`forbidden URL "${needle}" in ${rel}`);
  }
}

const indexHtml = await readFile(join(DIST, 'index.html'), 'utf8');
if (!indexHtml.includes('/sdk.js')) {
  errors.push('dist/index.html does not reference /sdk.js');
}

const mb = totalBytes / (1024 * 1024);
if (totalBytes > MAX_BYTES) errors.push(`archive is ${mb.toFixed(1)} MB, limit is 100 MB`);
else if (totalBytes > WARN_BYTES) warnings.push(`archive is ${mb.toFixed(1)} MB, target budget is 25 MB`);

for (const warning of warnings) console.warn(`[validate] warning: ${warning}`);

if (errors.length > 0) {
  for (const error of errors) console.error(`[validate] error: ${error}`);
  process.exit(1);
}

console.log(`[validate] ok — ${files.length} files, ${mb.toFixed(2)} MB`);
