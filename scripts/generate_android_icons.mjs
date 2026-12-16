import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const RES_DIR = resolve(process.cwd(), 'android/app/src/main/res');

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

function encodePngRgba(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowIn = y * stride;
    const rowOut = y * (stride + 1);
    raw[rowOut] = 1; // Sub filter for crisp compression
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[rowIn + x - 4] : 0;
      raw[rowOut + 1 + x] = (rgba[rowIn + x] - left) & 0xff;
    }
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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
  // Two diagonal half-planes defining the 1st-quadrant arm pair
  return (ax * innerR + ay * outerR <= outerR * innerR) || (ay * innerR + ax * outerR <= outerR * innerR);
}

function sampleBackground(nx, ny) {
  // Deep sea-glass backdrop (#0B131E -> #132A3A) with subtle caustic glow
  const gx = nx - 0.36;
  const gy = ny - 0.3;
  const dGlow = Math.sqrt(gx * gx + gy * gy);
  const glowT = Math.max(0, 1 - dGlow / 0.82);
  let r = lerp(11, 19, glowT * glowT);
  let g = lerp(19, 42, glowT * glowT);
  let b = lerp(30, 58, glowT * glowT);

  // Secondary subtle teal/gold aura around center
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

  // Center jewel & star glint
  if (rNorm <= 0.25) {
    const dist = Math.sqrt(dx * dx + dy * dy) / radius;
    if (dist <= 0.05) {
      return [WHITE[0], WHITE[1], WHITE[2], 255];
    }
    if (inFourPointStar(dx / radius, dy / radius, 0.175, 0.052)) {
      return [JEWEL_STAR[0], JEWEL_STAR[1], JEWEL_STAR[2], 255];
    }
    if (rNorm <= 0.205) {
      const t = (dx / radius + dy / radius + 0.41) / 0.82;
      const gold = mixRgb(GOLD_HI, GOLD_MID, t);
      return [gold[0], gold[1], gold[2], 255];
    }
    return [LEAD[0], LEAD[1], LEAD[2], 255];
  }

  // Outer dark lead octagon frame
  if (rNorm >= 0.942) {
    return [LEAD[0], LEAD[1], LEAD[2], 255];
  }

  // Double-bevel gold/brass octagonal rim
  const diag = Math.max(0, Math.min(1, ((dx + dy) / radius + 1.4) / 2.8));
  if (rNorm >= 0.875) {
    const c = diag < 0.5 ? mixRgb(GOLD_HI, GOLD_MID, diag * 2) : mixRgb(GOLD_MID, GOLD_SH, (diag - 0.5) * 2);
    return [c[0], c[1], c[2], 255];
  }
  if (rNorm >= 0.805) {
    const c = diag < 0.5 ? mixRgb(GOLD_SH, GOLD_MID, diag * 2) : mixRgb(GOLD_MID, GOLD_HI, (diag - 0.5) * 2);
    return [c[0], c[1], c[2], 255];
  }
  if (rNorm >= 0.772) {
    return [LEAD[0], LEAD[1], LEAD[2], 255];
  }

  // 8 radial prism facets + dark lead seams
  let angle = (Math.atan2(dy, dx) + SEAM_OFFSET) % TWO_PI;
  if (angle < 0) angle += TWO_PI;
  const sector = angle / PI_4;
  const facetIdx = Math.floor(sector) & 7;
  const frac = sector - Math.floor(sector);
  const nearestEdgeAngle = Math.min(frac, 1 - frac) * PI_4;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const seamDist = dist * Math.sin(nearestEdgeAngle);

  if (seamDist <= radius * 0.024) {
    return [LEAD[0], LEAD[1], LEAD[2], 255];
  }

  const base = FACET_COLORS[facetIdx];
  // Radial depth shading + diagonal prism sheen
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

  return [Math.min(255, r), Math.min(255, g), Math.min(255, b), 255];
}

function renderIcon({ width, height, mode, emblemRadius }) {
  const rgba = Buffer.allocUnsafe(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  const minDim = Math.min(width, height);
  const roundRadius = minDim * 0.485;
  const margin = emblemRadius + 2;
  const xMin = Math.max(0, Math.floor(cx - margin));
  const xMax = Math.min(width - 1, Math.ceil(cx + margin));
  const yMin = Math.max(0, Math.floor(cy - margin));
  const yMax = Math.min(height - 1, Math.ceil(cy + margin));

  const subOffsets = [0.125, 0.375, 0.625, 0.875];

  for (let py = 0; py < height; py++) {
    const inEmblemY = py >= yMin && py <= yMax;
    for (let px = 0; px < width; px++) {
      const idx = (py * width + px) * 4;
      const inEmblemBox = inEmblemY && px >= xMin && px <= xMax;

      // Fast path for splash pixels outside the emblem bounding box (smooth gradient, no hard edges)
      if (mode === 'splash' && !inEmblemBox) {
        const bg = sampleBackground((px + 0.5) / width, (py + 0.5) / height);
        rgba[idx] = Math.round(bg[0]);
        rgba[idx + 1] = Math.round(bg[1]);
        rgba[idx + 2] = Math.round(bg[2]);
        rgba[idx + 3] = 255;
        continue;
      }

      if (mode === 'foreground' && !inEmblemBox) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      // 4x4 SSAA (16 samples per pixel)
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < 4; sy++) {
        const y = py + subOffsets[sy];
        const dy = y - cy;
        const ny = y / height;
        for (let sx = 0; sx < 4; sx++) {
          const x = px + subOffsets[sx];
          const dx = x - cx;
          const nx = x / width;

          if (mode === 'round') {
            const distFromCenter = Math.sqrt(dx * dx + dy * dy);
            if (distFromCenter > roundRadius) {
              continue; // transparent outside circle
            }
          }

          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sa = 0;

          if (mode !== 'foreground') {
            const bg = sampleBackground(nx, ny);
            sr = bg[0];
            sg = bg[1];
            sb = bg[2];
            sa = 255;

            if (mode === 'round') {
              const distFromCenter = Math.sqrt(dx * dx + dy * dy);
              if (distFromCenter >= roundRadius - minDim * 0.024) {
                sr = lerp(sr, GOLD_MID[0], 0.55);
                sg = lerp(sg, GOLD_MID[1], 0.55);
                sb = lerp(sb, GOLD_MID[2], 0.55);
              }
            }
          }

          if (inEmblemBox) {
            const em = sampleEmblem(dx, dy, emblemRadius);
            if (em !== null) {
              sr = em[0];
              sg = em[1];
              sb = em[2];
              sa = em[3];
            }
          }

          accR += sr * (sa / 255);
          accG += sg * (sa / 255);
          accB += sb * (sa / 255);
          accA += sa;
        }
      }

      if (accA <= 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      } else {
        const avgA = accA / 16;
        const invAlphaSum = 255 / accA;
        rgba[idx] = Math.min(255, Math.round(accR * invAlphaSum));
        rgba[idx + 1] = Math.min(255, Math.round(accG * invAlphaSum));
        rgba[idx + 2] = Math.min(255, Math.round(accB * invAlphaSum));
        rgba[idx + 3] = Math.min(255, Math.round(avgA));
      }
    }
  }

  return encodePngRgba(width, height, rgba);
}

const TARGETS = [
  // mipmap-mdpi
  { rel: 'mipmap-mdpi/ic_launcher.png', w: 48, h: 48, mode: 'square', rRatio: 0.40 },
  { rel: 'mipmap-mdpi/ic_launcher_round.png', w: 48, h: 48, mode: 'round', rRatio: 0.37 },
  { rel: 'mipmap-mdpi/ic_launcher_foreground.png', w: 108, h: 108, mode: 'foreground', rRatio: 30 / 108 },
  // mipmap-hdpi
  { rel: 'mipmap-hdpi/ic_launcher.png', w: 72, h: 72, mode: 'square', rRatio: 0.40 },
  { rel: 'mipmap-hdpi/ic_launcher_round.png', w: 72, h: 72, mode: 'round', rRatio: 0.37 },
  { rel: 'mipmap-hdpi/ic_launcher_foreground.png', w: 162, h: 162, mode: 'foreground', rRatio: 30 / 108 },
  // mipmap-xhdpi
  { rel: 'mipmap-xhdpi/ic_launcher.png', w: 96, h: 96, mode: 'square', rRatio: 0.40 },
  { rel: 'mipmap-xhdpi/ic_launcher_round.png', w: 96, h: 96, mode: 'round', rRatio: 0.37 },
  { rel: 'mipmap-xhdpi/ic_launcher_foreground.png', w: 216, h: 216, mode: 'foreground', rRatio: 30 / 108 },
  // mipmap-xxhdpi
  { rel: 'mipmap-xxhdpi/ic_launcher.png', w: 144, h: 144, mode: 'square', rRatio: 0.40 },
  { rel: 'mipmap-xxhdpi/ic_launcher_round.png', w: 144, h: 144, mode: 'round', rRatio: 0.37 },
  { rel: 'mipmap-xxhdpi/ic_launcher_foreground.png', w: 324, h: 324, mode: 'foreground', rRatio: 30 / 108 },
  // mipmap-xxxhdpi
  { rel: 'mipmap-xxxhdpi/ic_launcher.png', w: 192, h: 192, mode: 'square', rRatio: 0.40 },
  { rel: 'mipmap-xxxhdpi/ic_launcher_round.png', w: 192, h: 192, mode: 'round', rRatio: 0.37 },
  { rel: 'mipmap-xxxhdpi/ic_launcher_foreground.png', w: 432, h: 432, mode: 'foreground', rRatio: 30 / 108 },
  // splash
  { rel: 'drawable/splash.png', w: 480, h: 320, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-port-mdpi/splash.png', w: 320, h: 480, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-port-hdpi/splash.png', w: 480, h: 800, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-port-xhdpi/splash.png', w: 720, h: 1280, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-port-xxhdpi/splash.png', w: 960, h: 1600, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-port-xxxhdpi/splash.png', w: 1280, h: 1920, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-land-mdpi/splash.png', w: 480, h: 320, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-land-hdpi/splash.png', w: 800, h: 480, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-land-xhdpi/splash.png', w: 1280, h: 720, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-land-xxhdpi/splash.png', w: 1600, h: 960, mode: 'splash', rRatio: 0.24 },
  { rel: 'drawable-land-xxxhdpi/splash.png', w: 1920, h: 1280, mode: 'splash', rRatio: 0.24 }
];

const t0 = Date.now();
for (const item of TARGETS) {
  const outPath = resolve(RES_DIR, item.rel);
  mkdirSync(dirname(outPath), { recursive: true });
  const emblemRadius = Math.min(item.w, item.h) * item.rRatio;
  const png = renderIcon({
    width: item.w,
    height: item.h,
    mode: item.mode,
    emblemRadius
  });
  writeFileSync(outPath, png);
  console.log(`Generated ${item.rel} (${item.w}x${item.h}, ${png.length}B)`);
}
console.log(`Generated ${TARGETS.length} Android PNGs in ${Date.now() - t0}ms`);
