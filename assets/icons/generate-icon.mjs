import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SIZES = [16, 32, 48, 128, 256];

// Distance from point (px, py) to segment (x1, y1)-(x2, y2)
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Signed distance to a rounded rectangle centered at (128, 128)
function sdRoundedBox(px, py, halfW, halfH, r) {
  const qx = Math.abs(px - 128) - (halfW - r);
  const qy = Math.abs(py - 128) - (halfH - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

const HEX_VERTS = [
  [84, 44],
  [172, 44],
  [218, 128],
  [172, 212],
  [84, 212],
  [38, 128],
];

const W_SEGMENTS = [
  [82, 100, 106, 168],
  [106, 168, 128, 118],
  [128, 118, 150, 168],
  [150, 168, 174, 100],
];

function sampleWebWatchPixel(px, py, size) {
  // Slightly thicken strokes at tiny icon sizes (16x16 / 32x32) for crystal clarity
  const strokeBoost = size <= 24 ? 1.55 : size <= 48 ? 1.2 : 1.0;

  const boxD = sdRoundedBox(px, py, 116, 116, 54);
  if (boxD > 0) return [0, 0, 0, 0];

  // Dark charcoal badge with subtle rim border
  let r = 20;
  let g = 20;
  let b = 20;
  let a = 255;

  if (boxD > -7) {
    r = 46;
    g = 46;
    b = 46;
  }

  // Hexagonal outline
  let hexDist = Infinity;
  for (let i = 0; i < HEX_VERTS.length; i++) {
    const [x1, y1] = HEX_VERTS[i];
    const [x2, y2] = HEX_VERTS[(i + 1) % HEX_VERTS.length];
    hexDist = Math.min(hexDist, distToSegment(px, py, x1, y1, x2, y2));
  }

  // W monogram strokes
  let wDist = Infinity;
  for (const [x1, y1, x2, y2] of W_SEGMENTS) {
    wDist = Math.min(wDist, distToSegment(px, py, x1, y1, x2, y2));
  }

  // Signature International Orange (#FE4701) live monitoring signal dot
  const dotDist = Math.hypot(px - 128, py - 76);
  const dotRadius = 14.5 * strokeBoost;
  if (dotDist <= dotRadius) {
    return [254, 71, 1, 255];
  }

  if (wDist <= 8.5 * strokeBoost || hexDist <= 7.2 * strokeBoost) {
    return [255, 255, 255, 255];
  }

  return [r, g, b, a];
}

function renderRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for crisp anti-aliasing
  const totalSamples = samples * samples;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = ((x + (sx + 0.5) / samples) / size) * 256;
          const v = ((y + (sy + 0.5) / samples) / size) * 256;
          const [sr, sg, sb, sa] = sampleWebWatchPixel(u, v, size);
          const alphaFrac = sa / 255;
          rAcc += sr * alphaFrac;
          gAcc += sg * alphaFrac;
          bAcc += sb * alphaFrac;
          aAcc += sa;
        }
      }

      const outA = Math.round(aAcc / totalSamples);
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        const aSumFrac = aAcc / 255;
        buf[idx] = Math.min(255, Math.round(rAcc / aSumFrac));
        buf[idx + 1] = Math.min(255, Math.round(gAcc / aSumFrac));
        buf[idx + 2] = Math.min(255, Math.round(bAcc / aSumFrac));
        buf[idx + 3] = outA;
      }
    }
  }
  return buf;
}

// Standard CRC32 for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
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

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildIco(pngFrames) {
  const count = pngFrames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of pngFrames) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngFrames.map((f) => f.png)]);
}

const frames = SIZES.map((size) => {
  const rgba = renderRgba(size);
  const png = encodePng(size, size, rgba);
  return { size, png };
});

const icoBuffer = buildIco(frames);
const icoPath = path.join(__dirname, 'webwatch.ico');
fs.writeFileSync(icoPath, icoBuffer);
console.log(
  `Generated multi-resolution WebWatch icon (${SIZES.join(', ')} px) -> ${icoPath} (${icoBuffer.length} bytes)`,
);
