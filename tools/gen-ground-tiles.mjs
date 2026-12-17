/**
 * Generates the ground material set in `public/assets/atlas/`:
 *
 *   gnd.road.asphalt.webp    seamless asphalt, city road surface
 *   gnd.road.corner.webp     quarter-turn junction
 *   gnd.road.cross.webp      four-way junction
 *   gnd.road.crosswalk.webp  zebra crossing
 *   gnd.sidewalk.webp        seamless concrete slabs
 *   gnd.plaza.webp           dark-violet plaza under the buildings
 *   gnd.grass.webp           lawn / park / map edge
 *   gnd.sand.webp            sunset beach
 *   gnd.water.webp           turquoise ocean
 *
 * The supplied `gnd.road.straight.webp` is the colour reference for the road
 * materials: all base values below are sampled from it. The land materials
 * follow the 80s Miami palette: deep violet paving, saturated lawns, warm
 * sand and teal water.
 *
 * The tiles are 256×256 (8 m at 32 px/m). `gnd.road.straight.webp` ships at
 * 16 px/m; both are scaled to an 8 m world module, and 256 keeps TileSprite
 * power-of-two wrapping intact.
 *
 * Output is PNG (lossless, no image dependency), then WebP via Pillow.
 *
 * Usage: node tools/gen-ground-tiles.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const SIZE = 256;
const OUT_DIR = join('public', 'assets', 'atlas');

// --- palette (sampled from the supplied straight tile) ---------------------
const ASPHALT = [88, 82, 80];
const SIDEWALK = [177, 170, 165];
const SEAM = [140, 132, 128];
const SEAM_LIGHT = [199, 192, 186];
const CURB = [200, 167, 169];
const CURB_SHADOW = [58, 54, 60];
const MARK = [231, 226, 219];

// --- tiny PNG writer -------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(image) {
  const { w, h, data } = image;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1);
    raw[row] = 0; // filter: none
    Buffer.from(data.buffer, y * w * 4, w * 4).copy(raw, row + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- raster helpers --------------------------------------------------------
function makeImage(width = SIZE, height = width) {
  return { w: width, h: height, data: new Uint8ClampedArray(width * height * 4) };
}

function setPixel(image, x, y, color, alpha = 1) {
  if (x < 0 || y < 0 || x >= image.w || y >= image.h) return;
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0) return;

  const i = (y * image.w + x) * 4;
  const dstA = image.data[i + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;

  image.data[i] = (color[0] * a + image.data[i] * dstA * (1 - a)) / outA;
  image.data[i + 1] = (color[1] * a + image.data[i + 1] * dstA * (1 - a)) / outA;
  image.data[i + 2] = (color[2] * a + image.data[i + 2] * dstA * (1 - a)) / outA;
  image.data[i + 3] = outA * 255;
}

function fill(image, color) {
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = color[0];
    image.data[i + 1] = color[1];
    image.data[i + 2] = color[2];
    image.data[i + 3] = 255;
  }
}

function rect(image, x, y, w, h, color, alpha = 1) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) setPixel(image, px, py, color, alpha);
  }
}

function ellipse(image, cx, cy, rx, ry, color, alpha = 1) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d <= 1) setPixel(image, x, y, color, alpha);
    }
  }
}

/** Anti-aliased thick line. */
function line(image, x0, y0, x1, y1, color, thickness = 2, alpha = 1) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(image, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thickness / 2, color, alpha);
  }
}

function disc(image, cx, cy, radius, color, alpha = 1) {
  const min = Math.floor(-radius - 1);
  const max = Math.ceil(radius + 1);
  for (let dy = min; dy <= max; dy++) {
    for (let dx = min; dx <= max; dx++) {
      const distance = Math.sqrt(dx * dx + dy * dy);
      const coverage = Math.min(1, Math.max(0, radius + 0.5 - distance));
      if (coverage > 0) setPixel(image, Math.round(cx) + dx, Math.round(cy) + dy, color, alpha * coverage);
    }
  }
}

/** Anti-aliased arc band of the given thickness, centred on `radius`. */
function arc(image, cx, cy, radius, from, to, color, thickness, alpha = 1) {
  const pad = Math.ceil(radius + thickness + 2);
  for (let y = cy - pad; y <= cy + pad; y++) {
    for (let x = cx - pad; x <= cx + pad; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const band = Math.abs(distance - radius);
      if (band > thickness / 2 + 1) continue;

      let angle = Math.atan2(dy, dx);
      if (angle < 0) angle += Math.PI * 2;
      let a = from;
      let b = to;
      while (a < 0) {
        a += Math.PI * 2;
        b += Math.PI * 2;
      }
      const inside = angle >= a && angle <= b;
      if (!inside) continue;

      const edge = Math.min(1, Math.max(0, thickness / 2 + 0.5 - band));
      setPixel(image, x, y, color, alpha * edge);
    }
  }
}

// --- seamless noise --------------------------------------------------------
function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function periodicNoise(seed, period, periodY = period) {
  const grid = new Float32Array(period * periodY);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = hash2(i % period, Math.floor(i / period), seed);
  }

  return (u, v) => {
    const fx = u * period;
    const fy = v * periodY;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const i0 = ((x0 % period) + period) % period;
    const i1 = (i0 + 1) % period;
    const j0 = ((y0 % periodY) + periodY) % periodY;
    const j1 = (j0 + 1) % periodY;
    const a = grid[j0 * period + i0];
    const b = grid[j0 * period + i1];
    const c = grid[j1 * period + i0];
    const d = grid[j1 * period + i1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  };
}

function makeFbm(seed) {
  const octaves = [
    { noise: periodicNoise(seed + 1, 3), weight: 0.5 },
    { noise: periodicNoise(seed + 2, 7), weight: 0.3 },
    { noise: periodicNoise(seed + 3, 17), weight: 0.2 },
  ];
  return (u, v) => octaves.reduce((sum, octave) => sum + octave.noise(u, v) * octave.weight, 0);
}

/**
 * Tileable gradient (Perlin-style) noise. Value noise leaves visible lattice
 * squares at high frequencies; the gradient field keeps natural materials soft.
 */
function periodicGradientNoise(seed, px, py = px) {
  const angles = new Float32Array(px * py);
  for (let i = 0; i < angles.length; i++) {
    angles[i] = hash2(i % px, Math.floor(i / px), seed) * Math.PI * 2;
  }
  const wrap = (value, period) => ((value % period) + period) % period;

  return (u, v) => {
    const fx = u * px;
    const fy = v * py;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const ix0 = wrap(x0, px);
    const ix1 = wrap(ix0 + 1, px);
    const iy0 = wrap(y0, py);
    const iy1 = wrap(iy0 + 1, py);
    const dx = fx - x0;
    const dy = fy - y0;
    const dot = (ix, iy, ox, oy) => {
      const a = angles[iy * px + ix];
      return Math.cos(a) * ox + Math.sin(a) * oy;
    };
    const v00 = dot(ix0, iy0, dx, dy);
    const v10 = dot(ix1, iy0, dx - 1, dy);
    const v01 = dot(ix0, iy1, dx, dy - 1);
    const v11 = dot(ix1, iy1, dx - 1, dy - 1);
    return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty) * 1.5;
  };
}

function makeGradientFbm(seed, { px = 3, py = px, octaves = 5 } = {}) {
  const layers = [];
  let amp = 1;
  let total = 0;

  for (let o = 0; o < octaves; o++) {
    const scale = 1 << o;
    layers.push({ noise: periodicGradientNoise(seed + o * 31, px * scale, py * scale), amp });
    total += amp;
    amp *= 0.55;
  }

  return (u, v) => {
    let sum = 0;
    for (const layer of layers) sum += layer.noise(u, v) * layer.amp;
    return sum / total;
  };
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Draws at the wrapped position too, so decorations tile across the edge. */
function eachWrapped(image, x, y, margin, draw) {
  const xs = [x];
  const ys = [y];
  if (x < margin) xs.push(x + image.w);
  else if (x > image.w - margin) xs.push(x - image.w);
  if (y < margin) ys.push(y + image.h);
  else if (y > image.h - margin) ys.push(y - image.h);
  for (const px of xs) for (const py of ys) draw(px, py);
}

function discWrap(image, x, y, radius, color, alpha = 1) {
  eachWrapped(image, x, y, radius + 2, (px, py) => disc(image, px, py, radius, color, alpha));
}

function ellipseWrap(image, x, y, rx, ry, color, alpha = 1) {
  eachWrapped(image, x, y, Math.max(rx, ry) + 2, (px, py) => ellipse(image, px, py, rx, ry, color, alpha));
}

function lineWrap(image, x0, y0, x1, y1, color, thickness = 1, alpha = 1) {
  const margin = thickness + 3;
  for (let ox = -image.w; ox <= image.w; ox += image.w) {
    for (let oy = -image.h; oy <= image.h; oy += image.h) {
      const ax0 = x0 + ox;
      const ay0 = y0 + oy;
      const ax1 = x1 + ox;
      const ay1 = y1 + oy;
      if (Math.max(ax0, ax1) < -margin || Math.min(ax0, ax1) > image.w + margin) continue;
      if (Math.max(ay0, ay1) < -margin || Math.min(ay0, ay1) > image.h + margin) continue;
      line(image, ax0, ay0, ax1, ay1, color, thickness, alpha);
    }
  }
}

function tint(color, delta) {
  return [clamp(color[0] + delta, 0, 255), clamp(color[1] + delta, 0, 255), clamp(color[2] + delta, 0, 255)];
}

// --- material layers -------------------------------------------------------
function asphaltBase(image, seed) {
  const fbm = makeFbm(seed);
  fill(image, ASPHALT);

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;
      const broad = (fbm(u, v) - 0.5) * 18;
      const grain = (hash2(x, y, seed + 11) - 0.5) * 11;
      setPixel(image, x, y, tint(ASPHALT, Math.round(broad + grain)), 1);
    }
  }

  // Aggregate: coarse light and dark chips.
  for (let i = 0; i < 620; i++) {
    const x = Math.floor(hash2(i, 1, seed + 21) * image.w);
    const y = Math.floor(hash2(i, 2, seed + 21) * image.h);
    const light = hash2(i, 3, seed + 21) < 0.55;
    const size = hash2(i, 4, seed + 21) < 0.86 ? 1 : 2;
    rect(image, x, y, size, size, tint(ASPHALT, light ? 17 : -13), light ? 0.5 : 0.42);
  }

  // Tar lines and hairline cracks.
  for (let i = 0; i < 7; i++) {
    let x = 14 + hash2(i, 5, seed + 31) * (image.w - 28);
    let y = 14 + hash2(i, 6, seed + 31) * (image.h - 28);
    const steps = 4 + Math.floor(hash2(i, 7, seed + 31) * 7);
    for (let s = 0; s < steps; s++) {
      const nx = clamp(x + (hash2(i, s + 8, seed + 31) - 0.5) * 26, 8, image.w - 8);
      const ny = clamp(y + (hash2(i, s + 9, seed + 31) - 0.5) * 26, 8, image.h - 8);
      line(image, x, y, nx, ny, tint(ASPHALT, -22), 1.4, 0.42);
      x = nx;
      y = ny;
    }
  }

  // Faint oil sheen.
  for (let i = 0; i < 4; i++) {
    const cx = 24 + hash2(i, 12, seed + 41) * (image.w - 48);
    const cy = 24 + hash2(i, 13, seed + 41) * (image.h - 48);
    ellipse(image, cx, cy, 14 + hash2(i, 14, seed + 41) * 22, 9 + hash2(i, 15, seed + 41) * 16, [40, 37, 38], 0.05);
  }
}

function sidewalkBase(image, seed) {
  const fbm = makeFbm(seed);
  fill(image, SIDEWALK);

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;
      const broad = (fbm(u, v) - 0.5) * 14;
      const grain = (hash2(x, y, seed + 12) - 0.5) * 9;
      setPixel(image, x, y, tint(SIDEWALK, Math.round(broad + grain)), 1);
    }
  }

  // Slab grid: 2 m slabs (64 px), so the pattern repeats across tiles.
  const STEP = 64;
  for (let gx = 0; gx < image.w; gx += STEP) {
    rect(image, gx, 0, 2, image.h, SEAM, 0.85);
    rect(image, gx + 2, 0, 1, image.h, SEAM_LIGHT, 0.7);
  }
  for (let gy = 0; gy < image.h; gy += STEP) {
    rect(image, 0, gy, image.w, 2, SEAM, 0.85);
    rect(image, 0, gy + 2, image.w, 1, SEAM_LIGHT, 0.7);
  }

  // Chips, stains and small cracks, kept inside slabs.
  for (let i = 0; i < 420; i++) {
    const x = Math.floor(hash2(i, 1, seed + 22) * image.w);
    const y = Math.floor(hash2(i, 2, seed + 22) * image.h);
    const light = hash2(i, 3, seed + 22) < 0.5;
    const size = hash2(i, 4, seed + 22) < 0.9 ? 1 : 2;
    rect(image, x, y, size, size, tint(SIDEWALK, light ? 16 : -16), 0.35);
  }

  for (let i = 0; i < 6; i++) {
    const cellX = Math.floor(hash2(i, 5, seed + 32) * 4) * STEP;
    const cellY = Math.floor(hash2(i, 6, seed + 32) * 4) * STEP;
    let x = cellX + 12 + hash2(i, 7, seed + 32) * (STEP - 24);
    let y = cellY + 12 + hash2(i, 8, seed + 32) * (STEP - 24);
    const steps = 3 + Math.floor(hash2(i, 9, seed + 32) * 5);
    for (let s = 0; s < steps; s++) {
      const nx = clamp(x + (hash2(i, s + 10, seed + 32) - 0.5) * 18, cellX + 4, cellX + STEP - 4);
      const ny = clamp(y + (hash2(i, s + 11, seed + 32) - 0.5) * 18, cellY + 4, cellY + STEP - 4);
      line(image, x, y, nx, ny, tint(SIDEWALK, -34), 1, 0.4);
      x = nx;
      y = ny;
    }
  }

  for (let i = 0; i < 3; i++) {
    const cx = 32 + hash2(i, 12, seed + 42) * (image.w - 64);
    const cy = 32 + hash2(i, 13, seed + 42) * (image.h - 64);
    ellipse(image, cx, cy, 12 + hash2(i, 14, seed + 42) * 20, 8 + hash2(i, 15, seed + 42) * 14, [120, 112, 108], 0.08);
  }
}

// --- land materials --------------------------------------------------------
const PLAZA_DEEP = [24, 17, 42];
const PLAZA = [45, 34, 68];
const PLAZA_LIGHT = [72, 56, 104];

const GRASS_DEEP = [18, 60, 42];
const GRASS = [34, 98, 52];
const GRASS_LIT = [74, 140, 64];
const GRASS_DRY = [130, 160, 80];

const SAND_DARK = [206, 168, 120];
const SAND = [230, 194, 144];
const SAND_LIGHT = [244, 214, 166];
const SAND_SHELL = [250, 245, 234];

const WATER_DEEP = [6, 64, 90];
const WATER = [16, 108, 126];
const WATER_LIGHT = [42, 152, 160];
const WATER_CREST = [150, 226, 224];

/** Soft radial pool of colour, used for wet neon reflections. */
function glow(image, cx, cy, rx, ry, color, strength) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      setPixel(image, x, y, color, strength * (1 - d) ** 2);
    }
  }
}

function glowWrap(image, cx, cy, rx, ry, color, strength) {
  eachWrapped(image, cx, cy, Math.max(rx, ry) + 2, (x, y) =>
    glow(image, x, y, rx, ry, color, strength),
  );
}

function plazaBase(image, seed) {
  const broad = makeGradientFbm(seed, { px: 2, py: 2, octaves: 5 });
  const grain = makeGradientFbm(seed + 41, { px: 48, py: 48, octaves: 2 });
  const slab = 128;

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;
      const b = clamp(broad(u, v) * 0.52 + 0.5, 0, 1);
      const g = clamp(grain(u, v) * 0.5 + 0.5, 0, 1);
      const speck = (hash2(x, y, seed + 1) - 0.5) * 9 + (hash2(x >> 1, y >> 1, seed + 2) - 0.5) * 5;

      let color = mix(PLAZA_DEEP, PLAZA, smoothstep(0.15, 0.85, b));
      color = mix(color, PLAZA_LIGHT, smoothstep(0.55, 0.95, g) * 0.5);
      setPixel(image, x, y, tint(color, speck), 1);
    }
  }

  // Large 4 m slabs, each with its own tone, bevel and hairline joint.
  for (let sy = 0; sy < image.h; sy += slab) {
    for (let sx = 0; sx < image.w; sx += slab) {
      const shift = (hash2(sx, sy, seed + 3) - 0.5) * 9;
      rect(image, sx + 2, sy + 2, slab - 4, slab - 4, tint(PLAZA, shift), 0.16);

      // Bevel: light catches the inner top and left edges.
      rect(image, sx + 2, sy + 2, slab - 4, 1, PLAZA_LIGHT, 0.16);
      rect(image, sx + 2, sy + 2, 1, slab - 4, PLAZA_LIGHT, 0.12);
      rect(image, sx + 2, sy + slab - 3, slab - 4, 1, PLAZA_DEEP, 0.22);
      rect(image, sx + slab - 3, sy + 2, 1, slab - 4, PLAZA_DEEP, 0.22);
    }
  }

  for (let gx = 0; gx < image.w; gx += slab) {
    rect(image, gx, 0, 2, image.h, [14, 9, 25], 0.72);
    rect(image, gx + 2, 0, 1, image.h, [72, 56, 108], 0.22);
  }
  for (let gy = 0; gy < image.h; gy += slab) {
    rect(image, 0, gy, image.w, 2, [14, 9, 25], 0.72);
    rect(image, 0, gy + 2, image.w, 1, [72, 56, 108], 0.22);
  }

  // Wet neon reflections: soft magenta and cyan pools.
  for (let i = 0; i < 7; i++) {
    const cx = 18 + hash2(i, 3, seed + 4) * (image.w - 36);
    const cy = 18 + hash2(i, 4, seed + 4) * (image.h - 36);
    const color = i % 2 === 0 ? [255, 48, 140] : [0, 236, 255];
    glowWrap(
      image,
      cx,
      cy,
      22 + hash2(i, 5, seed + 4) * 34,
      12 + hash2(i, 6, seed + 4) * 20,
      color,
      0.075 + hash2(i, 7, seed + 4) * 0.045,
    );
  }

  // Stone grit: dark pores and light crystals.
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 1, seed + 5) * image.w;
    const y = hash2(i, 2, seed + 5) * image.h;
    const n = hash2(i, 3, seed + 5);
    const size = n < 0.8 ? 0.5 : n < 0.96 ? 1 : 1.6;
    discWrap(
      image,
      x,
      y,
      size,
      n < 0.45 ? tint(PLAZA_LIGHT, 26) : tint(PLAZA_DEEP, -8),
      0.25 + hash2(i, 4, seed + 5) * 0.3,
    );
  }

  // Hairline cracks meandering across a slab.
  for (let i = 0; i < 6; i++) {
    let x = 16 + hash2(i, 7, seed + 6) * (image.w - 32);
    let y = 16 + hash2(i, 8, seed + 6) * (image.h - 32);
    const steps = 3 + Math.floor(hash2(i, 9, seed + 6) * 5);
    for (let s = 0; s < steps; s++) {
      const nx = clamp(x + (hash2(i, s + 10, seed + 6) - 0.5) * 24, 8, image.w - 8);
      const ny = clamp(y + (hash2(i, s + 11, seed + 6) - 0.5) * 24, 8, image.h - 8);
      lineWrap(image, x, y, nx, ny, [12, 8, 22], 1.2, 0.5);
      lineWrap(image, x, y + 1, nx, ny + 1, PLAZA_LIGHT, 0.7, 0.14);
      x = nx;
      y = ny;
    }
  }
}

function grassBase(image, seed) {
  const broad = makeGradientFbm(seed, { px: 2, py: 2, octaves: 5 });
  const mid = makeGradientFbm(seed + 41, { px: 8, py: 8, octaves: 4 });
  const fine = makeGradientFbm(seed + 77, { px: 32, py: 32, octaves: 2 });

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;
      const b = clamp(broad(u, v) * 0.5 + 0.5, 0, 1);
      const m = clamp(mid(u, v) * 0.5 + 0.5, 0, 1);
      const f = clamp(fine(u, v) * 0.5 + 0.5, 0, 1);
      const grain = (hash2(x, y, seed + 1) - 0.5) * 0.1;
      const t = clamp(b * 0.46 + m * 0.32 + f * 0.22 + grain, 0, 1);

      let color = t < 0.45
        ? mix(GRASS_DEEP, GRASS, smoothstep(0, 0.45, t))
        : mix(GRASS, GRASS_LIT, smoothstep(0.45, 0.94, t));
      if (t > 0.9) color = mix(color, GRASS_DRY, (t - 0.9) * 4);
      setPixel(image, x, y, color, 1);
    }
  }

  // Sun-bleached and shaded patches under the blade layer.
  for (let i = 0; i < 9; i++) {
    const cx = hash2(i, 2, seed + 2) * image.w;
    const cy = hash2(i, 3, seed + 2) * image.h;
    glowWrap(
      image,
      cx,
      cy,
      14 + hash2(i, 4, seed + 2) * 30,
      9 + hash2(i, 5, seed + 2) * 18,
      i % 2 === 0 ? [150, 190, 96] : [10, 42, 28],
      0.06 + hash2(i, 6, seed + 2) * 0.05,
    );
  }

  // Blades: short two-segment strokes with a sunlit tip.
  for (let i = 0; i < 3800; i++) {
    const x = hash2(i, 7, seed + 3) * image.w;
    const y = hash2(i, 8, seed + 3) * image.h;
    const tone = hash2(i, 9, seed + 3);
    const color = tone < 0.18
      ? GRASS_DEEP
      : tone < 0.5
        ? GRASS
        : tone < 0.86
          ? GRASS_LIT
          : GRASS_DRY;
    const len = 2 + hash2(i, 10, seed + 3) * 5;
    const lean = (hash2(i, 11, seed + 3) - 0.5) * 3.4;
    const alpha = 0.2 + hash2(i, 12, seed + 3) * 0.36;
    const midX = x + lean * 0.45;
    const midY = y - len * 0.55;

    lineWrap(image, x, y, midX, midY, color, 1, alpha * 0.8);
    lineWrap(image, midX, midY, x + lean, y - len, color, 1, alpha);

    // Catch light on the tip.
    const tip = mix(color, GRASS_DRY, 0.4);
    eachWrapped(image, x + lean, y - len, 2, (px, py) =>
      setPixel(image, px, py, tip, Math.min(0.75, alpha + 0.12)),
    );
  }

  // Darker roots give the lawn depth at the 1 metre scale.
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 13, seed + 4) * image.w;
    const y = hash2(i, 14, seed + 4) * image.h;
    discWrap(image, x, y, 0.6 + hash2(i, 15, seed + 4) * 0.8, GRASS_DEEP, 0.18);
  }

  // Clover tufts and tiny 80s flowers.
  for (let i = 0; i < 12; i++) {
    const cx = hash2(i, 16, seed + 5) * image.w;
    const cy = hash2(i, 17, seed + 5) * image.h;
    for (let leaf = 0; leaf < 3; leaf++) {
      const a = (leaf / 3) * Math.PI * 2;
      discWrap(image, cx + Math.cos(a) * 1.6, cy + Math.sin(a) * 1.6, 1.1, GRASS_LIT, 0.4);
    }
  }

  for (let i = 0; i < 16; i++) {
    const x = hash2(i, 18, seed + 6) * image.w;
    const y = hash2(i, 19, seed + 6) * image.h;
    const color = i % 3 === 0
      ? [255, 118, 182]
      : i % 3 === 1
        ? [255, 222, 120]
        : [244, 248, 255];
    eachWrapped(image, x, y, 3, (px, py) => {
      setPixel(image, px - 1, py, color, 0.8);
      setPixel(image, px + 1, py, color, 0.8);
      setPixel(image, px, py - 1, color, 0.8);
      setPixel(image, px, py + 1, color, 0.8);
      setPixel(image, px, py, [255, 250, 205], 0.9);
    });
  }
}

function sandBase(image, seed) {
  const broad = makeGradientFbm(seed, { px: 2, py: 2, octaves: 5 });
  const warp = makeGradientFbm(seed + 31, { px: 3, py: 3, octaves: 4 });
  const fine = makeGradientFbm(seed + 57, { px: 24, py: 24, octaves: 2 });

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;
      const b = clamp(broad(u, v) * 0.55 + 0.5, 0, 1);
      const w = warp(u, v) * 3.6 + fine(u, v) * 1.1;

      // Wind ripples. Every term has an integer period, so the tile wraps.
      const wave =
        Math.sin(Math.PI * 2 * (2 * v) + w) * 0.5 +
        Math.sin(Math.PI * 2 * (4 * v + u) - w * 0.8) * 0.28 +
        Math.sin(Math.PI * 2 * (7 * v - 2 * u) + w * 0.5) * 0.22;

      const grain = (hash2(x, y, seed + 1) - 0.5) * 10 + (hash2(x >> 1, y >> 1, seed + 2) - 0.5) * 6;
      const t = clamp(b * 0.58 + 0.17 + wave * 0.1 + grain / 110, 0, 1);

      const color = t < 0.5
        ? mix(SAND_DARK, SAND, smoothstep(0, 0.5, t))
        : mix(SAND, SAND_LIGHT, smoothstep(0.5, 1, t));
      setPixel(image, x, y, color, 1);

      // Light the crest of each ripple and darken the trough.
      if (wave > 0.5) setPixel(image, x, y, SAND_LIGHT, (wave - 0.5) * 0.4);
      else if (wave < -0.5) setPixel(image, x, y, SAND_DARK, (-wave - 0.5) * 0.34);
    }
  }

  // Sand grain: thousands of one-pixel mineral flecks.
  for (let i = 0; i < 3200; i++) {
    const x = hash2(i, 3, seed + 3) * image.w;
    const y = hash2(i, 4, seed + 3) * image.h;
    const n = hash2(i, 5, seed + 3);
    const color = n < 0.34
      ? [168, 134, 96]
      : n < 0.62
        ? [252, 236, 204]
        : n < 0.86
          ? [214, 176, 128]
          : [244, 224, 190];
    discWrap(image, x, y, n < 0.9 ? 0.5 : 0.9, color, 0.25 + hash2(i, 6, seed + 3) * 0.3);
  }

  // Small pebbles with a shadow and a lit crown.
  for (let i = 0; i < 72; i++) {
    const x = hash2(i, 7, seed + 4) * image.w;
    const y = hash2(i, 8, seed + 4) * image.h;
    const r = 0.9 + hash2(i, 9, seed + 4) * 2.1;
    const tone = hash2(i, 10, seed + 4);
    const body = tone < 0.4 ? [186, 148, 102] : tone < 0.75 ? [214, 180, 138] : [238, 212, 174];
    ellipseWrap(image, x + 0.5, y + 0.9, r + 0.7, r * 0.7, [142, 110, 78], 0.26);
    ellipseWrap(image, x, y, r, r * 0.85, body, 0.92);
    discWrap(image, x - r * 0.3, y - r * 0.35, Math.max(0.5, r * 0.45), [252, 240, 216], 0.55);
  }

  // Fragments of shell and coral.
  for (let i = 0; i < 16; i++) {
    const x = hash2(i, 11, seed + 5) * image.w;
    const y = hash2(i, 12, seed + 5) * image.h;
    const color = i % 3 === 0 ? [252, 226, 224] : i % 3 === 1 ? SAND_SHELL : [236, 238, 232];
    const rx = 0.7 + hash2(i, 13, seed + 5) * 1.2;
    const ry = 0.5 + hash2(i, 14, seed + 5) * 0.8;
    ellipseWrap(image, x, y, rx, ry, [172, 142, 108], 0.35);
    ellipseWrap(image, x, y - 0.3, rx * 0.8, ry * 0.8, color, 0.62);
  }
}

function waterBase(image, seed) {
  const broad = makeGradientFbm(seed, { px: 2, py: 3, octaves: 5 });
  const swell = makeGradientFbm(seed + 31, { px: 4, py: 3, octaves: 4 });
  const detail = makeGradientFbm(seed + 57, { px: 12, py: 9, octaves: 3 });

  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const u = x / image.w;
      const v = y / image.h;

      // Two noise fields: `s` shades the swells, `detail` adds fine chop.
      const b = broad(u, v);
      const s = swell(u, v);
      const d = detail(u, v);
      const grain = (hash2(x, y, seed + 6) - 0.5) * 0.05;
      const t = clamp(0.5 + b * 0.46 + s * 0.12 + d * 0.04 + grain, 0, 1);

      let color = t < 0.5
        ? mix(WATER_DEEP, WATER, smoothstep(0, 0.5, t))
        : mix(WATER, WATER_LIGHT, smoothstep(0.5, 1, t));

      // Soft sheen along the swell, no hard wave lines at this scale.
      const sheen = smoothstep(0.1, 0.7, s);
      color = mix(color, [64, 164, 176], sheen * 0.2);
      setPixel(image, x, y, color, 1);
    }
  }

  // Long reflections and shaded troughs, all very low contrast.
  for (let i = 0; i < 9; i++) {
    const cx = hash2(i, 2, seed + 2) * image.w;
    const cy = hash2(i, 3, seed + 2) * image.h;
    glowWrap(
      image,
      cx,
      cy,
      26 + hash2(i, 4, seed + 2) * 42,
      9 + hash2(i, 5, seed + 2) * 15,
      [4, 52, 76],
      0.09,
    );
  }
  for (let i = 0; i < 26; i++) {
    const cx = hash2(i, 6, seed + 3) * image.w;
    const cy = hash2(i, 7, seed + 3) * image.h;
    ellipseWrap(
      image,
      cx,
      cy,
      10 + hash2(i, 8, seed + 3) * 28,
      1 + hash2(i, 9, seed + 3) * 1.8,
      [150, 226, 226],
      0.04 + hash2(i, 10, seed + 3) * 0.05,
    );
  }

  // A few distant whitecaps.
  for (let i = 0; i < 20; i++) {
    const cx = hash2(i, 15, seed + 5) * image.w;
    const cy = hash2(i, 16, seed + 5) * image.h;
    glowWrap(
      image,
      cx,
      cy,
      2.5 + hash2(i, 17, seed + 5) * 7,
      0.8 + hash2(i, 18, seed + 5) * 2,
      [214, 246, 248],
      0.1 + hash2(i, 19, seed + 5) * 0.12,
    );
  }

  // Sparse sun glitter.
  for (let i = 0; i < 110; i++) {
    const x = hash2(i, 11, seed + 4) * image.w;
    const y = hash2(i, 12, seed + 4) * image.h;
    const n = hash2(i, 13, seed + 4);
    discWrap(
      image,
      x,
      y,
      n < 0.92 ? 0.4 : 0.7,
      n < 0.55 ? [225, 252, 250] : [170, 234, 238],
      0.18 + hash2(i, 14, seed + 4) * 0.24,
    );
  }
}

// --- tiles -----------------------------------------------------------------
function makeAsphalt() {
  const image = makeImage();
  asphaltBase(image, 101);
  return image;
}

function makeSidewalk() {
  const image = makeImage();
  sidewalkBase(image, 202);
  return image;
}

function makePlaza() {
  const image = makeImage();
  plazaBase(image, 707);
  return image;
}

function makeGrass() {
  const image = makeImage();
  grassBase(image, 808);
  return image;
}

function makeSand() {
  const image = makeImage();
  sandBase(image, 909);
  return image;
}

function makeWater() {
  const image = makeImage();
  waterBase(image, 1001);
  return image;
}

/** Sea foam strip: 8 m × 2 m, transparent outside the surf band. */
function makeFoam() {
  const image = makeImage(256, 64);
  const low = periodicNoise(1301, 3);
  const mid = periodicNoise(1302, 8);
  const lace = periodicNoise(1303, 24);
  const fine = periodicNoise(1304, 64);

  const centers = new Float32Array(image.w);
  const thickness = new Float32Array(image.w);

  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    centers[x] = 29 + (low(u, 0.3) - 0.5) * 12 + (mid(u, 0.7) - 0.5) * 5;
    thickness[x] = 5.5 + (mid(u, 0.2) - 0.5) * 4 + (lace(u, 0.5) - 0.5) * 2.2;
  }

  // Translucent wash under the breaking wave.
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    const cy = centers[x];
    for (let y = 0; y < image.h; y++) {
      const d = Math.abs(y - cy) / 15;
      if (d >= 1) continue;
      const a = (1 - d) ** 2 * (0.1 + (lace(u, y / image.h) - 0.5) * 0.05);
      if (a > 0) setPixel(image, x, y, [196, 242, 246], a);
    }
  }

  // Bright, lacy main crest.
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    const cy = centers[x];
    const half = thickness[x];
    for (let y = 0; y < image.h; y++) {
      const d = Math.abs(y - cy) / half;
      if (d > 1.9) continue;
      const body = clamp(1 - d, 0, 1);
      const holes = clamp((lace(u, y / image.h) * 0.6 + fine(u, y / image.h) * 0.4 - 0.3) * 2.8, 0, 1);
      const a = body ** 1.5 * (0.5 + 0.5 * holes);
      if (a > 0) setPixel(image, x, y, [244, 253, 255], a * 0.92);
    }
  }

  // Second, thinner crest rolling just below.
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    const cy = centers[x] + 15 + (mid(u, 0.9) - 0.5) * 5;
    const half = 2 + (lace(u, 0.1) - 0.5) * 1.6;
    for (let y = Math.floor(cy - half - 2); y <= Math.ceil(cy + half + 2); y++) {
      const d = Math.abs(y - cy) / half;
      if (d > 1) continue;
      setPixel(image, x, y, [150, 236, 242], (1 - d) * 0.5);
    }
  }

  // Bubble lace and flying droplets.
  for (let i = 0; i < 220; i++) {
    const x = hash2(i, 1, 1305) * image.w;
    const cy = centers[Math.min(image.w - 1, Math.floor(x))];
    const y = cy + (hash2(i, 2, 1305) - 0.5) * 30;
    if (y < 3 || y > image.h - 3) continue;
    const r = 0.6 + hash2(i, 3, 1305) ** 2 * 2.6;
    discWrap(image, x, y, r, [250, 255, 255], 0.35 + hash2(i, 4, 1305) * 0.5);
    if (r > 1.6) {
      // A darker pinprick turns a blob into a bubble.
      discWrap(image, x, y, r * 0.35, [188, 238, 242], 0.35);
    }
  }

  for (let i = 0; i < 60; i++) {
    const x = hash2(i, 5, 1305) * image.w;
    const cy = centers[Math.min(image.w - 1, Math.floor(x))];
    const y = cy - 7 - hash2(i, 6, 1305) * 7;
    discWrap(image, x, y, 0.4 + hash2(i, 7, 1305) * 0.6, [240, 253, 255], 0.35);
  }

  return image;
}

/** Grass-to-sand transition: 8 m × 4 m, a long soft blend, transparent at both ends. */
function makeBeachEdge() {
  const image = makeImage(256, 128);

  // Same lawn as `gnd.grass`, so the strip blends into the grass tile above.
  const grass = makeImage();
  grassBase(grass, 808);

  const low = periodicNoise(1401, 2);
  const mid = periodicNoise(1402, 7);
  const fine = periodicNoise(1403, 19);
  const dither = periodicNoise(1406, 64);

  const wobble = new Float32Array(image.w);
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    wobble[x] = (low(u, 0.3) - 0.5) * 20 + (mid(u, 0.6) - 0.5) * 10 + (fine(u, 0.1) - 0.5) * 4;
  }

  // A long alpha ramp instead of a hard fringe: grass dissolves into sand
  // over roughly 1.5 m, and the dither breaks up the banding.
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    const shift = wobble[x];
    for (let y = 0; y < image.h; y++) {
      if (y < 6) continue;
      const fadeIn = smoothstep(6, 42, y);
      const fadeAway = 1 - smoothstep(46 + shift * 0.5, 112 + shift, y);
      let alpha = Math.min(fadeIn, fadeAway);
      if (alpha <= 0) continue;
      alpha *= 0.7 + 0.3 * dither(u, y / image.h);

      const i = (y * grass.w + x) * 4;
      setPixel(image, x, y, [grass.data[i], grass.data[i + 1], grass.data[i + 2]], alpha * 0.98);
    }
  }

  // Sparse blades across the blend, not a dense hedge.
  for (let i = 0; i < 380; i++) {
    const x = hash2(i, 1, 1404) * image.w;
    const shift = wobble[Math.min(image.w - 1, Math.floor(x))];
    const y = 46 + hash2(i, 2, 1404) * 56 + shift;
    const len = 2 + hash2(i, 3, 1404) * 7;
    const lean = (hash2(i, 4, 1404) - 0.5) * 6;
    const tone = hash2(i, 5, 1404);
    const color = tone < 0.2 ? GRASS_DEEP : tone < 0.75 ? GRASS : GRASS_LIT;
    lineWrap(image, x, y, x + lean, y - len, color, 1, 0.24 + hash2(i, 6, 1404) * 0.24);
  }

  // A few taller clumps break the silhouette.
  for (let i = 0; i < 35; i++) {
    const x = hash2(i, 11, 1404) * image.w;
    const shift = wobble[Math.min(image.w - 1, Math.floor(x))];
    const y = 58 + shift + hash2(i, 12, 1404) * 26;
    lineWrap(
      image,
      x,
      y,
      x + (hash2(i, 13, 1404) - 0.5) * 4,
      y - 8 - hash2(i, 14, 1404) * 7,
      GRASS_LIT,
      1,
      0.38,
    );
  }

  // Blown sand grains in the lower half.
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 7, 1405) * image.w;
    const y = 72 + hash2(i, 8, 1405) * 48;
    const color = i % 3 === 0 ? [244, 226, 196] : i % 3 === 1 ? [214, 180, 138] : [196, 166, 126];
    discWrap(image, x, y, 0.5 + hash2(i, 9, 1405) * 0.8, color, 0.18 + hash2(i, 10, 1405) * 0.2);
  }

  return image;
}

/** Rotates an RGBA image by 90° (clockwise when `clockwise` is true). */
function rotateImage(image, clockwise) {
  const out = makeImage(image.h, image.w);
  for (let y = 0; y < image.h; y++) {
    for (let x = 0; x < image.w; x++) {
      const i = (y * image.w + x) * 4;
      const nx = clockwise ? image.h - 1 - y : y;
      const ny = clockwise ? x : image.w - 1 - x;
      const j = (ny * out.w + nx) * 4;
      out.data[j] = image.data[i];
      out.data[j + 1] = image.data[i + 1];
      out.data[j + 2] = image.data[i + 2];
      out.data[j + 3] = image.data[i + 3];
    }
  }
  return out;
}

/**
 * Road-to-grass verge: 8 m × 2 m ahead of rotation. The bottom edge is the
 * asphalt side (a shadow, then the pink curb), the top is lawn that fades into
 * the neighbouring grass tile. Variants are rotated so the asphalt side always
 * faces the road.
 */
function makeRoadVerge() {
  const image = makeImage(256, 64);
  const grass = makeImage();
  grassBase(grass, 808);

  const fine = periodicNoise(1502, 12);

  // The lawn fades in from above, so the strip joins the grass tile seamlessly.
  for (let x = 0; x < image.w; x++) {
    for (let y = 0; y < 46; y++) {
      const alpha = smoothstep(0, 15, y) * 0.98;
      if (alpha <= 0) continue;
      const i = (y * grass.w + x) * 4;
      setPixel(image, x, y, [grass.data[i], grass.data[i + 1], grass.data[i + 2]], alpha);
    }
  }

  // Ragged lawn edge where it meets the gravel.
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 1, 1503) * image.w;
    const y = 36 + hash2(i, 2, 1503) * 10;
    const tone = hash2(i, 3, 1503);
    const color = tone < 0.25 ? GRASS_DEEP : tone < 0.8 ? GRASS : GRASS_LIT;
    lineWrap(
      image,
      x,
      y,
      x + (hash2(i, 4, 1503) - 0.5) * 2.5,
      y + 1 + hash2(i, 5, 1503) * 4,
      color,
      1,
      0.45 + hash2(i, 6, 1503) * 0.3,
    );
  }

  // Gravel shoulder: packed pebbles of mixed size.
  for (let y = 40; y < 48; y++) {
    for (let x = 0; x < image.w; x++) {
      const n = hash2(x, y, 1504);
      if (n < 0.35) continue;
      const alpha = 0.3 + ((y - 40) / 8) * 0.25;
      const color = n < 0.55 ? [128, 112, 92] : n < 0.78 ? [162, 142, 110] : [198, 178, 148];
      setPixel(image, x, y, color, alpha);
    }
  }
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 6, 1505) * image.w;
    const y = 41 + hash2(i, 7, 1505) * 7;
    const r = 0.6 + hash2(i, 8, 1505) * 1.3;
    discWrap(image, x, y, r, i % 3 === 0 ? [226, 208, 178] : [150, 132, 104], 0.55);
  }

  // Curb: lit top bevel, weathered face.
  for (let x = 0; x < image.w; x++) {
    const u = x / image.w;
    const weather = (fine(u, 0.4) - 0.5) * 9;
    for (let y = 48; y < 60; y++) {
      const v = (y - 48) / 12;
      setPixel(image, x, y, tint(CURB, (v - 0.35) * 26 + weather), 1);
    }
    setPixel(image, x, 48, [238, 226, 220], 0.55);
    setPixel(image, x, 49, [228, 212, 208], 0.3);
  }

  // Expansion joints every 2 m.
  for (let x = 0; x < image.w; x += 64) {
    rect(image, x, 48, 1, 12, [122, 96, 100], 0.45);
    rect(image, x + 1, 48, 1, 12, [232, 214, 210], 0.18);
  }

  // Shadow cast onto the asphalt.
  for (let y = 60; y < 64; y++) {
    rect(image, 0, y, image.w, 1, CURB_SHADOW, 0.28 + ((y - 60) / 4) * 0.42);
  }

  return image;
}

function makeCorner() {
  const image = makeImage();
  asphaltBase(image, 303);

  const concrete = makeImage();
  sidewalkBase(concrete, 903);

  // The block corner: a concrete square with the junction-facing corner
  // rounded off, so the road wraps around it.
  const block = 104;
  const round = 34;

  for (let y = 0; y < block; y++) {
    for (let x = 0; x < block; x++) {
      const ix = block - x;
      const iy = block - y;
      if (ix < round && iy < round && Math.hypot(ix - round, iy - round) > round) continue;
      const i = (y * image.w + x) * 4;
      setPixel(image, x, y, [concrete.data[i], concrete.data[i + 1], concrete.data[i + 2]], 1);
    }
  }

  // Curb along the south and east edges plus the rounded corner.
  rect(image, 0, block - 8, block - round, 8, CURB, 1);
  rect(image, block - 8, 0, 8, block - round, CURB, 1);
  rect(image, 0, block, block - round, 4, CURB_SHADOW, 0.8);
  rect(image, block, 0, 4, block - round, CURB_SHADOW, 0.8);

  const ccx = block - round;
  const ccy = block - round;
  arc(image, ccx, ccy, round - 4, 0, Math.PI / 2, CURB, 8, 1);
  arc(image, ccx, ccy, round + 2, 0, Math.PI / 2, CURB_SHADOW, 4, 0.8);

  // Dashed centre line of the turning road: radius = half of the road band.
  const guide = (256 - block) / 2;
  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const a0 = (Math.PI / 2) * (i / segments);
    const a1 = a0 + (Math.PI / 2 / segments) * 0.55;
    arc(image, block, block, guide, a0, a1, MARK, 4, 0.72);
  }

  return image;
}

function makeCross() {
  const image = makeImage();
  asphaltBase(image, 404);

  const concrete = makeImage();
  sidewalkBase(concrete, 904);

  const corner = 96;
  const round = 30;

  // One concrete corner per quadrant; the corner that faces the junction is
  // rounded and edged with a curb.
  const corners = [
    { left: 0, top: 0, sx: 1, sy: 1 },
    { left: image.w - corner, top: 0, sx: -1, sy: 1 },
    { left: image.w - corner, top: image.h - corner, sx: -1, sy: -1 },
    { left: 0, top: image.h - corner, sx: 1, sy: -1 },
  ];

  for (const { left, top, sx, sy } of corners) {
    for (let y = top; y < top + corner; y++) {
      for (let x = left; x < left + corner; x++) {
        // Distance from the junction-facing corner, inside the square.
        const ix = sx > 0 ? corner - (x - left) : x - left;
        const iy = sy > 0 ? corner - (y - top) : y - top;
        if (ix < round && iy < round && Math.hypot(ix - round, iy - round) > round) continue;
        const i = (y * image.w + x) * 4;
        setPixel(image, x, y, [concrete.data[i], concrete.data[i + 1], concrete.data[i + 2]], 1);
      }
    }

    const edgeX = sx > 0 ? left + corner : left;
    const edgeY = sy > 0 ? top + corner : top;
    const dirX = sx > 0 ? -1 : 1;
    const dirY = sy > 0 ? -1 : 1;

    // Straight curb runs, stopped where the rounded corner starts.
    rect(image, edgeX + dirX * 8, top, 8, corner - round, CURB, 1);
    rect(image, left, edgeY + dirY * 8, corner - round, 8, CURB, 1);
    rect(image, edgeX, top, 4, corner - round, CURB_SHADOW, 0.8);
    rect(image, left, edgeY, corner - round, 4, CURB_SHADOW, 0.8);

    // Rounded curb around the junction-facing corner.
    const ccx = edgeX + dirX * round;
    const ccy = edgeY + dirY * round;
    const a0 = Math.atan2(edgeY - ccy, edgeX - ccx);
    const a1 = Math.atan2(top - ccy, left - ccx);
    let start = Math.min(a0, a1);
    let end = Math.max(a0, a1);
    while (start < 0) {
      start += Math.PI * 2;
      end += Math.PI * 2;
    }
    arc(image, ccx, ccy, round - 4, start, end, CURB, 8, 1);
    arc(image, ccx, ccy, round + 2, start, end, CURB_SHADOW, 4, 0.8);
  }

  // Stop lines on each approach.
  rect(image, 104, 10, 48, 8, MARK, 0.6);
  rect(image, 104, image.h - 18, 48, 8, MARK, 0.6);
  rect(image, 10, 104, 8, 48, MARK, 0.6);
  rect(image, image.w - 18, 104, 8, 48, MARK, 0.6);

  return image;
}

function makeCrosswalk() {
  const image = makeImage();
  asphaltBase(image, 505);

  // Zebra bars run across the road and repeat along it.
  const barWidth = 14;
  const step = 38;
  for (let x = 26; x < image.w - 26; x += step) {
    rect(image, x, 10, barWidth, image.h - 20, MARK, 0.82);
    // Slight wear on each bar.
    for (let i = 0; i < 26; i++) {
      const px = x + Math.floor(hash2(i, x, 606) * barWidth);
      const py = 12 + Math.floor(hash2(i, x + 1, 606) * (image.h - 24));
      setPixel(image, px, py, ASPHALT, 0.35);
    }
  }

  return image;
}

// --- run -------------------------------------------------------------------
mkdirSync(OUT_DIR, { recursive: true });
const tiles = {
  'gnd.road.asphalt': makeAsphalt(),
  'gnd.road.corner': makeCorner(),
  'gnd.road.cross': makeCross(),
  'gnd.road.crosswalk': makeCrosswalk(),
  'gnd.sidewalk': makeSidewalk(),
  'gnd.plaza': makePlaza(),
  'gnd.grass': makeGrass(),
  'gnd.sand': makeSand(),
  'gnd.water': makeWater(),
  'gnd.foam': makeFoam(),
  'gnd.beachEdge': makeBeachEdge(),
};

const verge = makeRoadVerge();
tiles['gnd.roadVerge.n'] = verge;
tiles['gnd.roadVerge.s'] = rotateImage(rotateImage(verge, true), true);
tiles['gnd.roadVerge.e'] = rotateImage(verge, true);
tiles['gnd.roadVerge.w'] = rotateImage(verge, false);

const pngFiles = [];
for (const [name, image] of Object.entries(tiles)) {
  const file = join(OUT_DIR, `${name}.png`);
  writeFileSync(file, encodePng(image));
  pngFiles.push(file);
  console.log(`[ground] ${file} (${image.w}×${image.h})`);
}

// Try to shrink to WebP when Pillow is available; the PNGs are a fallback.
const convert = spawnSync(
  'python',
  [
    '-c',
    `from PIL import Image; import sys\nfor f in sys.argv[1:]:\n    Image.open(f).save(f[:-4] + '.webp', quality=88, method=6)\n`,
    ...pngFiles,
  ],
  { stdio: 'inherit' },
);

if (convert.status === 0) {
  for (const file of pngFiles) rmSync(file);
  console.log(`[ground] encoded WebP`);
} else {
  console.error(
    '[ground] Pillow is required to write WebP (pip install pillow). ' +
      'The PNGs are still on disk for manual conversion; the manifest expects .webp.',
  );
  process.exitCode = 1;
}
