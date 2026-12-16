import { coordKey } from './shapes';
import type { Coord } from './types';

export interface PanePathOptions {
  cellSize?: number;
  inset?: number;
  convexRadius?: number;
}

export interface PaneLoopVertex {
  x: number;
  y: number;
  convex: boolean;
  radius: number;
}

interface HalfEdge {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  dx: number;
  dy: number;
  used: boolean;
}

interface Point2D {
  x: number;
  y: number;
}

function fmtNum(v: number): string {
  const rounded = Math.round(v * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Extracts simplified orthogonal closed boundary loops (outer + any inner holes)
 * in clockwise interior-on-right order (SVG +x right, +y down).
 */
export function extractPaneLoops(cells: Coord[], cellSize = 100): Point2D[][] {
  if (!(cellSize > 0) || !Number.isFinite(cellSize)) {
    throw new RangeError(`cellSize must be a positive finite number, got ${cellSize}`);
  }

  const uniqueCells = new Map<string, Coord>();
  for (const cell of cells) {
    const k = coordKey(cell);
    if (!uniqueCells.has(k)) {
      uniqueCells.set(k, cell);
    }
  }
  if (uniqueCells.size === 0) return [];

  const edges: HalfEdge[] = [];
  const outgoingByVertex = new Map<string, HalfEdge[]>();

  const addEdge = (sx: number, sy: number, ex: number, ey: number): void => {
    const edge: HalfEdge = {
      sx,
      sy,
      ex,
      ey,
      dx: ex - sx,
      dy: ey - sy,
      used: false
    };
    edges.push(edge);
    const key = `${sx},${sy}`;
    let list = outgoingByVertex.get(key);
    if (!list) {
      list = [];
      outgoingByVertex.set(key, list);
    }
    list.push(edge);
  };

  for (const cell of uniqueCells.values()) {
    const { r, c } = cell;
    // Top edge: interior below (on the right of +x)
    if (!uniqueCells.has(`${r - 1},${c}`)) {
      addEdge(c, r, c + 1, r);
    }
    // Right edge: interior left (on the right of +y)
    if (!uniqueCells.has(`${r},${c + 1}`)) {
      addEdge(c + 1, r, c + 1, r + 1);
    }
    // Bottom edge: interior above (on the right of -x)
    if (!uniqueCells.has(`${r + 1},${c}`)) {
      addEdge(c + 1, r + 1, c, r + 1);
    }
    // Left edge: interior right (on the right of -y)
    if (!uniqueCells.has(`${r},${c - 1}`)) {
      addEdge(c, r + 1, c, r);
    }
  }

  const pickNextEdge = (cur: HalfEdge): HalfEdge | undefined => {
    const candidates = outgoingByVertex.get(`${cur.ex},${cur.ey}`);
    if (!candidates) return undefined;

    // Rightmost turn priority in SVG screen coordinates (+x right, +y down):
    // 1. Right turn (90 deg CW): (-dy, dx)
    // 2. Straight (0 deg): (dx, dy)
    // 3. Left turn (90 deg CCW): (dy, -dx)
    // 4. Reverse (180 deg): (-dx, -dy)
    const dirs: [number, number][] = [
      [-cur.dy, cur.dx],
      [cur.dx, cur.dy],
      [cur.dy, -cur.dx],
      [-cur.dx, -cur.dy]
    ];

    for (const [ndx, ndy] of dirs) {
      for (const cand of candidates) {
        if (!cand.used && cand.dx === ndx && cand.dy === ndy) {
          return cand;
        }
      }
    }
    return undefined;
  };

  const loops: Point2D[][] = [];

  for (const startEdge of edges) {
    if (startEdge.used) continue;

    const rawVertices: Point2D[] = [];
    let cur: HalfEdge | undefined = startEdge;

    while (cur && !cur.used) {
      cur.used = true;
      rawVertices.push({ x: cur.sx, y: cur.sy });
      cur = pickNextEdge(cur);
    }

    if (rawVertices.length < 4) continue;

    // Merge collinear vertices so every corner is a strict 90-degree turn
    const simplified: Point2D[] = [];
    const n = rawVertices.length;
    for (let i = 0; i < n; i++) {
      const prev = rawVertices[(i - 1 + n) % n];
      const curr = rawVertices[i];
      const next = rawVertices[(i + 1) % n];
      const dx1 = Math.sign(curr.x - prev.x);
      const dy1 = Math.sign(curr.y - prev.y);
      const dx2 = Math.sign(next.x - curr.x);
      const dy2 = Math.sign(next.y - curr.y);
      if (dx1 === dx2 && dy1 === dy2) {
        continue;
      }
      simplified.push({ x: curr.x * cellSize, y: curr.y * cellSize });
    }

    if (simplified.length >= 4) {
      loops.push(simplified);
    }
  }

  return loops;
}

/**
 * Offsets each loop inward by `inset`, computes concentric convex/concave radii
 * (`rConcave = rConvex + 2 * inset`), clamps safely against post-inset adjacent
 * segment lengths, and builds an SVG path `d` string.
 */
export function buildPaneSvgPath(cells: Coord[], options?: PanePathOptions): string {
  const cellSize = options?.cellSize ?? 100;
  const inset = options?.inset ?? 3;
  const convexRadius = Math.max(0, options?.convexRadius ?? 16);

  if (!(cellSize > 0) || !Number.isFinite(cellSize)) {
    throw new RangeError(`cellSize must be a positive finite number, got ${cellSize}`);
  }
  if (!Number.isFinite(inset) || inset < 0 || inset >= cellSize / 2) {
    throw new RangeError(`inset must satisfy 0 <= inset < cellSize / 2, got ${inset} (cellSize=${cellSize})`);
  }

  const loops = extractPaneLoops(cells, cellSize);
  if (loops.length === 0) return '';

  const pathParts: string[] = [];

  for (const loop of loops) {
    const n = loop.length;
    if (n < 4) continue;

    // 1. Shift corners inward by inset * (n1 + n2) and classify convex vs concave
    const u1List: Point2D[] = new Array(n);
    const u2List: Point2D[] = new Array(n);
    const shifted: Point2D[] = new Array(n);
    const isConvex: boolean[] = new Array(n);

    for (let i = 0; i < n; i++) {
      const prev = loop[(i - 1 + n) % n];
      const curr = loop[i];
      const next = loop[(i + 1) % n];

      const e1x = curr.x - prev.x;
      const e1y = curr.y - prev.y;
      const len1 = Math.hypot(e1x, e1y);
      const u1x = e1x / len1;
      const u1y = e1y / len1;

      const e2x = next.x - curr.x;
      const e2y = next.y - curr.y;
      const len2 = Math.hypot(e2x, e2y);
      const u2x = e2x / len2;
      const u2y = e2y / len2;

      u1List[i] = { x: u1x, y: u1y };
      u2List[i] = { x: u2x, y: u2y };

      // Inward normals (interior on right in SVG +x right, +y down): n = (-dy, dx)
      const n1x = -u1y;
      const n1y = u1x;
      const n2x = -u2y;
      const n2y = u2x;

      shifted[i] = {
        x: curr.x + inset * (n1x + n2x),
        y: curr.y + inset * (n1y + n2y)
      };

      const cross = u1x * u2y - u1y * u2x;
      isConvex[i] = cross > 0;
    }

    // 2. Clamp each corner radius against post-inset adjacent segment lengths
    const vertices: PaneLoopVertex[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const prevShifted = shifted[(i - 1 + n) % n];
      const currShifted = shifted[i];
      const nextShifted = shifted[(i + 1) % n];

      const lenBefore = Math.hypot(currShifted.x - prevShifted.x, currShifted.y - prevShifted.y);
      const lenAfter = Math.hypot(nextShifted.x - currShifted.x, nextShifted.y - currShifted.y);

      const desiredR = isConvex[i] ? convexRadius : convexRadius + 2 * inset;
      const radius = Math.max(0, Math.min(desiredR, lenBefore * 0.48, lenAfter * 0.48));

      vertices[i] = {
        x: currShifted.x,
        y: currShifted.y,
        convex: isConvex[i],
        radius
      };
    }

    // 3. Emit SVG path commands M ... L ... A r,r 0 0 sweep ... Z
    const segs: string[] = [];
    for (let i = 0; i < n; i++) {
      const v = vertices[i];
      const u1 = u1List[i];
      const u2 = u2List[i];
      const pInX = v.x - u1.x * v.radius;
      const pInY = v.y - u1.y * v.radius;
      const pOutX = v.x + u2.x * v.radius;
      const pOutY = v.y + u2.y * v.radius;

      if (i === 0) {
        segs.push(`M ${fmtNum(pInX)},${fmtNum(pInY)}`);
      } else {
        segs.push(`L ${fmtNum(pInX)},${fmtNum(pInY)}`);
      }

      const sweep = v.convex ? 1 : 0;
      if (v.radius > 0) {
        segs.push(`A ${fmtNum(v.radius)},${fmtNum(v.radius)} 0 0 ${sweep} ${fmtNum(pOutX)},${fmtNum(pOutY)}`);
      }
    }
    segs.push('Z');
    pathParts.push(segs.join(' '));
  }

  return pathParts.join(' ');
}
