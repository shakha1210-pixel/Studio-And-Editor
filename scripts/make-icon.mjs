// Builds host/Assets/app.ico (256px PNG-in-ICO) and frontend/public/app-icon.png
// for the My Studio mark, without any image tooling. Run: node scripts/make-icon.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 256;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const mixRgb = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const BG_A = [0x6a, 0x91, 0x7b];
const BG_B = [0x44, 0x60, 0x4f];
const BG_C = [0x24, 0x38, 0x2f];
const PAPER = [0xfb, 0xf7, 0xee];
const PAPER_SHADE = [0xe4, 0xd9, 0xc2];
const GOLD_A = [0xf9, 0xe9, 0xc8];
const GOLD_B = [0xe7, 0xc6, 0x91];
const GOLD_C = [0xc3, 0x9a, 0x5f];
const SPARK = [0xfb, 0xe7, 0xbf];

function inRoundedRect(x, y, inset, radius) {
  const min = inset;
  const max = SIZE - 1 - inset;
  if (x < min || x > max || y < min || y > max) return false;
  const cx = Math.min(Math.max(x, min + radius), max - radius);
  const cy = Math.min(Math.max(y, min + radius), max - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function inQuad(px, py, [a, b, c, d]) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const s1 = cross(a, b, [px, py]);
  const s2 = cross(b, c, [px, py]);
  const s3 = cross(c, d, [px, py]);
  const s4 = cross(d, a, [px, py]);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0 && s4 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0 && s4 <= 0);
}

// Quill: tapered leaf from base (124, 172) to tip (190, 48)
const QUILL_BASE = [124, 172];
const QUILL_TIP = [190, 48];
const QUILL_LEN = Math.hypot(QUILL_TIP[0] - QUILL_BASE[0], QUILL_TIP[1] - QUILL_BASE[1]);
function quillAt(px, py) {
  const ax = (QUILL_TIP[0] - QUILL_BASE[0]) / QUILL_LEN;
  const ay = (QUILL_TIP[1] - QUILL_BASE[1]) / QUILL_LEN;
  const dx = px - QUILL_BASE[0];
  const dy = py - QUILL_BASE[1];
  const t = (dx * ax + dy * ay) / QUILL_LEN;
  if (t < 0 || t > 1) return null;
  const perp = Math.abs(dx * -ay + dy * ax);
  const half = 27 * Math.sin(Math.PI * Math.pow(t, 0.85)) * (1 - 0.3 * t);
  return perp <= half ? t : null;
}

function sparkAt(px, py) {
  const dx = Math.abs(px - 198);
  const dy = Math.abs(py - 174);
  const d = dx + dy;
  const radius = 13;
  if (d > radius) return 0;
  // four-point diamond with a pinch in the middle
  return 1 - clamp01(d / radius) * 0.15;
}

function shade(px, py) {
  // Rounded glass tile
  if (!inRoundedRect(px, py, 2, 68)) return null;

  const u = px / (SIZE - 1);
  const v = py / (SIZE - 1);
  const diag = clamp01((u + v) / 2);
  let color = diag < 0.5 ? mixRgb(BG_A, BG_B, diag * 2) : mixRgb(BG_B, BG_C, (diag - 0.5) * 2);

  // Soft top-left glow
  const glowDist = Math.hypot(u - 0.18, v - 0.08) / 0.95;
  const glow = Math.pow(clamp01(1 - glowDist), 2) * 0.42;
  color = mixRgb(color, [255, 255, 255], glow);

  // Rim light
  const rim = inRoundedRect(px, py, 2, 68) && !inRoundedRect(px, py, 5, 65);
  if (rim) color = mixRgb(color, [255, 255, 255], 0.16);

  // Open book
  const leftPage = [
    [54, 158],
    [128, 170],
    [128, 214],
    [54, 199]
  ];
  const rightPage = [
    [128, 170],
    [202, 158],
    [202, 199],
    [128, 214]
  ];
  if (inQuad(px, py, leftPage) || inQuad(px, py, rightPage)) {
    const pv = clamp01((py - 158) / 56);
    color = mixRgb(PAPER, PAPER_SHADE, pv);
  }
  // Page fold
  if (px >= 125.5 && px <= 130 && py >= 171 && py <= 215) {
    color = mixRgb(color, [0xb9, 0xa8, 0x8b], 0.8);
  }

  // Gold quill on top of the pages
  const qt = quillAt(px, py);
  if (qt !== null) {
    color = qt < 0.5 ? mixRgb(GOLD_C, GOLD_B, qt * 2) : mixRgb(GOLD_B, GOLD_A, (qt - 0.5) * 2);
    // central rachis line
    const ax = (QUILL_TIP[0] - QUILL_BASE[0]) / QUILL_LEN;
    const ay = (QUILL_TIP[1] - QUILL_BASE[1]) / QUILL_LEN;
    const perp = Math.abs((px - QUILL_BASE[0]) * -ay + (py - QUILL_BASE[1]) * ax);
    if (perp < 1.3) color = mixRgb(color, [0x6a, 0x4e, 0x28], 0.5);
  }

  // Spark
  const sp = sparkAt(px, py);
  if (sp > 0) color = mixRgb(color, SPARK, sp * 0.95);

  // Subtle inner shadow at the bottom edge
  const edge = clamp01((py - (SIZE - 2) + 10) / 10);
  color = mixRgb(color, [0, 0, 0], edge * 0.12);

  return color;
}

// ---- raster ----
const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const c = shade(x + 0.5, y + 0.5);
    const i = (y * SIZE + x) * 4;
    if (!c) continue;
    rgba[i] = Math.round(c[0]);
    rgba[i + 1] = Math.round(c[1]);
    rgba[i + 2] = Math.round(c[2]);
    rgba[i + 3] = 255;
  }
}

// ---- PNG encode ----
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

// ---- ICO (single 256px PNG entry) ----
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 0; // width 256
entry[1] = 0; // height 256
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(22, 12);
const ico = Buffer.concat([icoHeader, entry, png]);

mkdirSync(resolve(root, 'host/Assets'), { recursive: true });
mkdirSync(resolve(root, 'frontend/public'), { recursive: true });
writeFileSync(resolve(root, 'host/Assets/app.ico'), ico);
writeFileSync(resolve(root, 'frontend/public/app-icon.png'), png);
console.log(`app.ico ${ico.length} bytes, app-icon.png ${png.length} bytes`);
