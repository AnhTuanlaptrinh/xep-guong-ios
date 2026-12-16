import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');
const IOS_APP_DIR = resolve(ROOT_DIR, 'ios/App/App');
const IOS_ASSETS_DIR = resolve(IOS_APP_DIR, 'Assets.xcassets');

const FACET_COLORS = [
  [0x2d, 0xd4, 0xbf], // #2DD4BF top
  [0x38, 0xbd, 0xf8], // #38BDF8 top-right
  [0x34, 0xd3, 0x99], // #34D399 right
  [0x81, 0x8c, 0xf8], // #818CF8 bottom-right
  [0xfb, 0xbf, 0x24], // #FBBF24 bottom
  [0xfb, 0x71, 0x85], // #FB7185 bottom-left
  [0xa7, 0x8b, 0xfa], // #A78BFA left
  [0x14, 0xb8, 0xa6]  // #14B8A6 top-left
];

const LEAD = [0x07, 0x0e, 0x17];
const GOLD_HI = [0xfd, 0xe6, 0x8a];
const GOLD_MID = [0xe5, 0xb8, 0x69];
const GOLD_SH = [0xb4, 0x7b, 0x2b];
const JEWEL_STAR = [0xfe, 0xf3, 0xc7];
const WHITE = [0xff, 0xff, 0xff];

const COS_PI_8 = Math.cos(Math.PI / 8);
const PI_4 = Math.PI / 4;
const TWO_PI = Math.PI * 2;
const SEAM_OFFSET = (5 * Math.PI) / 8;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = data.length;
  const out = Buffer.allocUnsafe(12 + len);
  out.writeUInt32BE(len, 0);
  out.write(type, 4, 4, 'ascii');
  data.copy(out, 8);
  const crc = crc32(out.subarray(4, 8 + len));
  out.writeUInt32BE(crc, 8 + len);
  return out;
}

/**
 * Encode 24-bit opaque RGB PNG (colorType = 2, no alpha channel — Apple AppIcon standard).
 */
function encodePngRgb(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowIn = y * stride;
    const rowOut = y * (stride + 1);
    raw[rowOut] = 1; // PNG Sub filter
    for (let x = 0; x < stride; x++) {
      const left = x >= 3 ? rgb[rowIn + x - 3] : 0;
      raw[rowOut + 1 + x] = (rgb[rowIn + x] - left) & 0xff;
    }
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB (no alpha channel)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function octNorm(dx, dy) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return Math.max(ax, ay, (ax + ay) * Math.SQRT1_2) / COS_PI_8;
}

function inFourPointStar(dx, dy, outerR, innerR) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > outerR || ay > outerR) return false;
  return ax * innerR + ay * outerR <= outerR * innerR || ay * innerR + ax * outerR <= outerR * innerR;
}

function sampleBackground(nx, ny) {
  const gx = nx - 0.36;
  const gy = ny - 0.3;
  const dGlow = Math.sqrt(gx * gx + gy * gy);
  const glowT = Math.max(0, 1 - dGlow / 0.82);
  let r = lerp(11, 19, glowT * glowT);
  let g = lerp(19, 42, glowT * glowT);
  let b = lerp(30, 58, glowT * glowT);

  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const dCenter = Math.sqrt(cx * cx + cy * cy);
  const aura = Math.max(0, 1 - dCenter / 0.55);
  r += aura * aura * 10;
  g += aura * aura * 22;
  b += aura * aura * 24;

  return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
}

function sampleEmblem(dx, dy, radius) {
  const rNorm = octNorm(dx, dy) / radius;
  if (rNorm > 1) return null;

  if (rNorm <= 0.25) {
    const dist = Math.sqrt(dx * dx + dy * dy) / radius;
    if (dist <= 0.05) {
      return [WHITE[0], WHITE[1], WHITE[2]];
    }
    if (inFourPointStar(dx / radius, dy / radius, 0.175, 0.052)) {
      return [JEWEL_STAR[0], JEWEL_STAR[1], JEWEL_STAR[2]];
    }
    if (rNorm <= 0.205) {
      const t = (dx / radius + dy / radius + 0.41) / 0.82;
      return mixRgb(GOLD_HI, GOLD_MID, t);
    }
    return [LEAD[0], LEAD[1], LEAD[2]];
  }

  if (rNorm >= 0.942) {
    return [LEAD[0], LEAD[1], LEAD[2]];
  }

  const diag = Math.max(0, Math.min(1, ((dx + dy) / radius + 1.4) / 2.8));
  if (rNorm >= 0.875) {
    return diag < 0.5 ? mixRgb(GOLD_HI, GOLD_MID, diag * 2) : mixRgb(GOLD_MID, GOLD_SH, (diag - 0.5) * 2);
  }
  if (rNorm >= 0.805) {
    return diag < 0.5 ? mixRgb(GOLD_SH, GOLD_MID, diag * 2) : mixRgb(GOLD_MID, GOLD_HI, (diag - 0.5) * 2);
  }
  if (rNorm >= 0.772) {
    return [LEAD[0], LEAD[1], LEAD[2]];
  }

  let angle = (Math.atan2(dy, dx) + SEAM_OFFSET) % TWO_PI;
  if (angle < 0) angle += TWO_PI;
  const sector = angle / PI_4;
  const facetIdx = Math.floor(sector) & 7;
  const frac = sector - Math.floor(sector);
  const nearestEdgeAngle = Math.min(frac, 1 - frac) * PI_4;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const seamDist = dist * Math.sin(nearestEdgeAngle);

  if (seamDist <= radius * 0.024) {
    return [LEAD[0], LEAD[1], LEAD[2]];
  }

  const base = FACET_COLORS[facetIdx];
  const radialShade = 0.88 + 0.14 * (1 - rNorm / 0.772);
  let r = base[0] * radialShade;
  let g = base[1] * radialShade;
  let b = base[2] * radialShade;

  if (dx * 0.7 + dy * 0.7 < 0) {
    const sheen = Math.max(0, 0.24 * (1 - (dx + dy + radius) / (1.4 * radius)));
    r = lerp(r, 255, sheen);
    g = lerp(g, 255, sheen);
    b = lerp(b, 255, sheen);
  }

  return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
}

function renderOpaqueMirrorPng(width, height, emblemRadius) {
  const rgb = Buffer.allocUnsafe(width * height * 3);
  const cx = width / 2;
  const cy = height / 2;
  const margin = emblemRadius + 2;
  const xMin = Math.max(0, Math.floor(cx - margin));
  const xMax = Math.min(width - 1, Math.ceil(cx + margin));
  const yMin = Math.max(0, Math.floor(cy - margin));
  const yMax = Math.min(height - 1, Math.ceil(cy + margin));
  const subOffsets = [0.125, 0.375, 0.625, 0.875];

  for (let py = 0; py < height; py++) {
    const inEmblemY = py >= yMin && py <= yMax;
    for (let px = 0; px < width; px++) {
      const idx = (py * width + px) * 3;
      const inEmblemBox = inEmblemY && px >= xMin && px <= xMax;

      if (!inEmblemBox) {
        const bg = sampleBackground((px + 0.5) / width, (py + 0.5) / height);
        rgb[idx] = Math.round(bg[0]);
        rgb[idx + 1] = Math.round(bg[1]);
        rgb[idx + 2] = Math.round(bg[2]);
        continue;
      }

      let accR = 0;
      let accG = 0;
      let accB = 0;

      for (let sy = 0; sy < 4; sy++) {
        const y = py + subOffsets[sy];
        const dy = y - cy;
        const ny = y / height;
        for (let sx = 0; sx < 4; sx++) {
          const x = px + subOffsets[sx];
          const dx = x - cx;
          const nx = x / width;
          const em = sampleEmblem(dx, dy, emblemRadius);
          const color = em ?? sampleBackground(nx, ny);
          accR += color[0];
          accG += color[1];
          accB += color[2];
        }
      }

      rgb[idx] = Math.min(255, Math.round(accR / 16));
      rgb[idx + 1] = Math.min(255, Math.round(accG / 16));
      rgb[idx + 2] = Math.min(255, Math.round(accB / 16));
    }
  }

  return encodePngRgb(width, height, rgb);
}

const t0 = Date.now();

mkdirSync(PUBLIC_DIR, { recursive: true });
const appleTouchPng = renderOpaqueMirrorPng(180, 180, 180 * 0.41);
writeFileSync(resolve(PUBLIC_DIR, 'apple-touch-icon.png'), appleTouchPng);
console.log(`Generated public/apple-touch-icon.png (180x180, ${appleTouchPng.length}B)`);

if (existsSync(IOS_APP_DIR)) {
  const appIconDir = resolve(IOS_ASSETS_DIR, 'AppIcon.appiconset');
  mkdirSync(appIconDir, { recursive: true });
  const appIconPng = renderOpaqueMirrorPng(1024, 1024, 1024 * 0.4);
  writeFileSync(resolve(appIconDir, 'AppIcon-512@2x.png'), appIconPng);
  writeFileSync(
    resolve(appIconDir, 'Contents.json'),
    `${JSON.stringify(
      {
        images: [
          {
            filename: 'AppIcon-512@2x.png',
            idiom: 'universal',
            platform: 'ios',
            size: '1024x1024'
          }
        ],
        info: {
          author: 'xcode',
          version: 1
        }
      },
      null,
      2
    )}\n`
  );
  console.log(`Generated AppIcon-512@2x.png (1024x1024, ${appIconPng.length}B)`);

  const splashDir = resolve(IOS_ASSETS_DIR, 'Splash.imageset');
  mkdirSync(splashDir, { recursive: true });
  const splashPng = renderOpaqueMirrorPng(2732, 2732, 2732 * 0.14);
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    writeFileSync(resolve(splashDir, name), splashPng);
  }
  console.log(`Generated 3 Splash.imageset PNGs (2732x2732, ${splashPng.length}B each)`);
}

console.log(`Completed iOS icon generation in ${Date.now() - t0}ms`);
