import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');
mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createMonochromeIcon(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const margin = Math.max(1, Math.round(size * 0.08));
  const stroke = Math.max(1, Math.round(size * 0.12));
  const innerMin = Math.round(size * 0.32);
  const innerMax = size - innerMin;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // No filter
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const inBox =
        x >= margin && x < size - margin && y >= margin && y < size - margin;
      if (!inBox) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const isBorder =
        x < margin + stroke ||
        x >= size - margin - stroke ||
        y < margin + stroke ||
        y >= size - margin - stroke;

      const isCenterMark =
        x >= innerMin && x < innerMax && y >= innerMin && y < innerMax;

      // Crisp black background square with white border + white center square
      const val = isBorder ? 255 : isCenterMark ? 255 : 12;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
      raw[idx + 3] = 255;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon-${size}.png`), createMonochromeIcon(size));
}
console.log('Generated monochrome icons (16, 32, 48, 128).');
