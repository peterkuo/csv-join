// Minimalist dual-table join icon generator for csv-join.
// Draws two clean overlapping rounded rectangles representing a Table Join (Left + Right + Overlap).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function roundRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return out + inside - r;
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t)
  ];
}

function alphaBlend(dst, src, a) {
  if (a <= 0) return dst;
  if (a >= 1) return src;
  return mix(dst, src, a);
}

const BG = [0x2d, 0x5a, 0x4b];       // Calm forest teal #2d5a4b
const PAPER = [0xf5, 0xf3, 0xec];    // Warm paper #f5f3ec
const LEFT = [0xe8, 0xf0, 0xf7];     // Soft left sheet
const RIGHT = [0xf7, 0xec, 0xdf];    // Soft right sheet
const OVERLAP = [0x7c, 0xc4, 0xa8];  // Crisp overlap highlight
const LINE = [0x2d, 0x5a, 0x4b];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const buf = Buffer.alloc((n * 3 + 1) * n);
  const aa = 1.25 / n;
  for (let y = 0; y < n; y++) {
    const rowOff = y * (n * 3 + 1);
    buf[rowOff] = 0;
    const ny = (y + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const nx = (x + 0.5) / n;
      let col = BG;

      // Subtle rounded inner frame edge
      const frame = roundRectSdf(nx, ny, 0.5, 0.5, 0.44, 0.44, 0.14);
      if (frame < 0 && frame > -0.012) {
        col = mix(BG, PAPER, 0.1);
      }

      // Left table card
      const dL = roundRectSdf(nx, ny, 0.39, 0.48, 0.21, 0.24, 0.045);
      // Right table card
      const dR = roundRectSdf(nx, ny, 0.61, 0.52, 0.21, 0.24, 0.045);

      const covL = Math.max(0, Math.min(1, 0.5 - dL / aa));
      const covR = Math.max(0, Math.min(1, 0.5 - dR / aa));
      const covBoth = covL * covR;

      if (covL > 0) col = alphaBlend(col, LEFT, covL);
      if (covR > 0) col = alphaBlend(col, RIGHT, covR);
      if (covBoth > 0) col = alphaBlend(col, OVERLAP, covBoth);

      // Clean horizontal row lines inside outer wings of left & right cards
      const inL = dL < -0.025;
      const inR = dR < -0.025;
      if (inL || inR) {
        const lineL = inL && nx > 0.23 && nx < 0.37 &&
          (Math.abs(ny - 0.38) < 0.014 || Math.abs(ny - 0.49) < 0.014 || Math.abs(ny - 0.60) < 0.014);
        const lineR = inR && nx > 0.63 && nx < 0.77 &&
          (Math.abs(ny - 0.42) < 0.014 || Math.abs(ny - 0.53) < 0.014 || Math.abs(ny - 0.64) < 0.014);
        if (lineL || lineR) col = alphaBlend(col, LINE, 0.48);
      }

      // Crisp overlap inner seam stroke
      const borderBoth = Math.abs(Math.max(dL, dR)) < 0.012 && dL <= 0.012 && dR <= 0.012;
      if (borderBoth) col = alphaBlend(col, PAPER, 0.85);

      const off = rowOff + 1 + x * 3;
      buf[off] = col[0];
      buf[off + 1] = col[1];
      buf[off + 2] = col[2];
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(buf)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
