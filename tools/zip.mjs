/**
 * Packs dist/ into dist.zip with index.html at the archive root.
 * Windows ships bsdtar (supports -a for zip), other systems use zip.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve('dist');
const out = resolve('dist.zip');

if (!existsSync(dist)) {
  console.error('[zip] dist/ not found — run `npm run build` first');
  process.exit(1);
}
if (!existsSync(resolve(dist, 'index.html'))) {
  console.error('[zip] dist/index.html not found');
  process.exit(1);
}

if (existsSync(out)) rmSync(out);

if (process.platform === 'win32') {
  execFileSync('tar', ['-a', '-c', '-f', out, '-C', dist, '.'], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-q', out, '.'], { cwd: dist, stdio: 'inherit' });
}

const size = statSync(out).size / (1024 * 1024);
console.log(`[zip] ${out} (${size.toFixed(2)} MB)`);
