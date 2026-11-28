import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(iconsDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 1.35 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-0.5, 0.5]
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;

      // Rounded square badge
      const dBox = sdRoundedBox(u, v, 0.45, 0.45, 0.14);
      const bgAlpha = 1 - smoothstep(-aa, aa, dBox);

      // Diagonal rich gradient: deep violet (#6d28d9) -> indigo (#4f46e5) -> magenta rose (#db2777)
      const grad = Math.max(0, Math.min(1, (u + v + 0.9) / 1.8));
      let r = 109 + (219 - 109) * grad;
      let g = 40 + (39 - 40) * grad;
      let b = 217 + (119 - 217) * grad;

      // Subtle inner top highlight
      const glow = Math.max(0, 1 - Math.hypot(u + 0.12, v + 0.18) * 1.9);
      r = Math.min(255, r + glow * 45);
      g = Math.min(255, g + glow * 35);
      b = Math.min(255, b + glow * 55);

      // Crisp white beamed eighth-note / audio mark
      const dHead1 = Math.hypot((u + 0.11) / 1.15, v - 0.15) - 0.088;
      const dHead2 = Math.hypot((u - 0.13) / 1.15, v - 0.09) - 0.088;
      const dStem1 = sdSegment(u, v, -0.025, 0.14, -0.025, -0.17) - 0.032;
      const dStem2 = sdSegment(u, v, 0.215, 0.08, 0.215, -0.22) - 0.032;
      const dBeam = sdSegment(u, v, -0.025, -0.17, 0.215, -0.22) - 0.045;
      const dNote = Math.min(dHead1, dHead2, dStem1, dStem2, dBeam);
      const noteAlpha = 1 - smoothstep(-aa, aa, dNote);

      r = r * (1 - noteAlpha) + 255 * noteAlpha;
      g = g * (1 - noteAlpha) + 255 * noteAlpha;
      b = b * (1 - noteAlpha) + 255 * noteAlpha;

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = Math.round(bgAlpha * 255);
    }
  }
  return encodePng(size, size, buf);
}

for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon-${size}.png`), renderIcon(size));
}
console.log('Generated icon-16.png, icon-48.png, icon-128.png');
