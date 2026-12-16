import {
  SHAPE_TEMPLATES,
  canonicalShapeKey,
  coordKey,
  getShapeOrientations,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls,
  wallKeyBetween
} from './shapes';
import type { Clue, Coord, Difficulty, PuzzleDef, RuleCard, ShapeTemplate } from './types';

export type RuleCategory =
  | 'number_rect'
  | 'shape_fixed'
  | 'one_shape'
  | 'star'
  | 'sun_moon'
  | 'shape_palette'
  | 'shape_quota'
  | 'freeform_mix';
export type { Difficulty } from './types';
export type EndlessSizePreset = 'auto' | '4x4' | '5x5' | '6x6' | '7x7' | '8x8' | '9x9';

export function difficultyStars(d?: Difficulty): 1 | 2 | 3 | 4 {
  if (d === 'master') return 4;
  if (d === 'hard') return 3;
  if (d === 'medium') return 2;
  return 1;
}

export interface GeneratePuzzleOptions {
  id?: string;
  titleVi?: string;
  titleEn?: string;
  ruleType: RuleCategory;
  difficulty: Difficulty;
  seed: number;
  rows?: number;
  cols?: number;
  allowWalls?: boolean;
  rectOnly?: boolean;
  pieceSize?: number;
  maxArea?: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildPlacementsForGrid(
  rows: number,
  cols: number,
  wallSet: ReadonlySet<string>,
  shapeCells: Coord[],
  allowFlip: boolean
): number[][][] {
  const total = rows * cols;
  const orientations = getShapeOrientations(shapeCells, allowFlip);
  // placementsByFirstCell[cellIdx] = array of placements (each placement is array of cellIndices)
  const placementsByFirstCell: number[][][] = Array.from({ length: total }, () => []);

  for (const orient of orientations) {
    let maxR = 0;
    let maxC = 0;
    for (const p of orient) {
      if (p.r > maxR) maxR = p.r;
      if (p.c > maxC) maxC = p.c;
    }

    for (let br = 0; br + maxR < rows; br++) {
      for (let bc = 0; bc + maxC < cols; bc++) {
        const coords = orient.map((p) => ({ r: br + p.r, c: bc + p.c }));
        // Check no internal walls inside placement
        let blocked = false;
        if (wallSet.size > 0) {
          const localSet = new Set(coords.map(coordKey));
          for (const p of coords) {
            const right = { r: p.r, c: p.c + 1 };
            if (localSet.has(coordKey(right)) && wallSet.has(wallKeyBetween(p, right))) {
              blocked = true;
              break;
            }
            const down = { r: p.r + 1, c: p.c };
            if (localSet.has(coordKey(down)) && wallSet.has(wallKeyBetween(p, down))) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked) continue;

        const indices = coords.map((p) => p.r * cols + p.c).sort((a, b) => a - b);
        placementsByFirstCell[indices[0]].push(indices);
      }
    }
  }

  return placementsByFirstCell;
}

const S4_CANONICAL_KEY = canonicalShapeKey(SHAPE_TEMPLATES.S4.cells, true);
const T4_CANONICAL_KEY = canonicalShapeKey(SHAPE_TEMPLATES.T4.cells, true);

function buildWallAwareNeighbors(
  rows: number,
  cols: number,
  wallSet: ReadonlySet<string>
): number[][] {
  const total = rows * cols;
  const neighbors: number[][] = Array.from({ length: total }, () => []);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (r + 1 < rows && !wallSet.has(`h:${r},${c}`)) {
        const down = (r + 1) * cols + c;
        neighbors[idx].push(down);
        neighbors[down].push(idx);
      }
      if (c + 1 < cols && !wallSet.has(`v:${r},${c}`)) {
        const right = r * cols + (c + 1);
        neighbors[idx].push(right);
        neighbors[right].push(idx);
      }
    }
  }
  return neighbors;
}

function hasValidComponentAreas(
  total: number,
  shapeLen: number,
  used: Uint8Array,
  neighbors: number[][],
  visited: Int32Array,
  queue: Int32Array,
  stamp: number,
  cols: number,
  isT4: boolean
): boolean {
  for (let i = 0; i < total; i++) {
    if (used[i] !== 0 || visited[i] === stamp) continue;

    let head = 0;
    let tail = 0;
    let compBlack = 0;
    queue[tail++] = i;
    visited[i] = stamp;

    while (head < tail) {
      const u = queue[head++];
      if (isT4) {
        const r = Math.floor(u / cols);
        const c = u % cols;
        if (((r + c) & 1) === 0) compBlack++;
      }
      const adj = neighbors[u];
      for (let k = 0; k < adj.length; k++) {
        const v = adj[k];
        if (used[v] === 0 && visited[v] !== stamp) {
          visited[v] = stamp;
          queue[tail++] = v;
        }
      }
    }

    if (tail % shapeLen !== 0) return false;

    if (isT4) {
      const compPieces = tail >> 2;
      const compWhite = tail - compBlack;
      if (compBlack < compPieces || compWhite < compPieces || ((compBlack - compPieces) & 1) !== 0) {
        return false;
      }
    }
  }
  return true;
}

export function findExactTilingWithShape(
  rows: number,
  cols: number,
  walls: string[],
  shapeCells: Coord[],
  allowFlip: boolean,
  rng?: () => number,
  maxSteps = 45000
): Coord[][] | null {
  const total = rows * cols;
  const shapeLen = shapeCells.length;
  if (total === 0 || shapeLen === 0 || total % shapeLen !== 0) return null;

  // Preserve exact Shore 1-6 & Daily traversal order when rng is supplied on <= 6x6 grids
  const useLegacySearch = rng !== undefined && total <= 36;

  if (!useLegacySearch) {
    const canonKey = canonicalShapeKey(shapeCells, true);
    if (canonKey === S4_CANONICAL_KEY) return null;
    if (canonKey === T4_CANONICAL_KEY && total % 8 !== 0) return null;
  }

  const wallSet = new Set(walls);
  const placementsByCell = buildPlacementsForGrid(rows, cols, wallSet, shapeCells, allowFlip);

  if (rng) {
    for (const list of placementsByCell) {
      if (list.length > 1) shuffleInPlace(list, rng);
    }
  }

  const used = new Uint8Array(total);
  const chosen: number[][] = [];
  let steps = 0;

  if (useLegacySearch) {
    function dfsLegacy(): boolean {
      if (steps++ > maxSteps) return false;
      let first = -1;
      for (let i = 0; i < total; i++) {
        if (used[i] === 0) {
          first = i;
          break;
        }
      }
      if (first === -1) return true;

      const candidates = placementsByCell[first];
      for (let k = 0; k < candidates.length; k++) {
        const p = candidates[k];
        let fits = true;
        for (let m = 0; m < p.length; m++) {
          if (used[p[m]] === 1) {
            fits = false;
            break;
          }
        }
        if (!fits) continue;

        for (let m = 0; m < p.length; m++) used[p[m]] = 1;
        chosen.push(p);

        if (dfsLegacy()) return true;

        chosen.pop();
        for (let m = 0; m < p.length; m++) used[p[m]] = 0;
      }
      return false;
    }

    if (!dfsLegacy()) return null;
    return chosen.map((group) =>
      group.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols }))
    );
  }

  const isT4 = canonicalShapeKey(shapeCells, true) === T4_CANONICAL_KEY;
  const neighbors = buildWallAwareNeighbors(rows, cols, wallSet);
  const visited = new Int32Array(total);
  const queue = new Int32Array(total);
  let visitStamp = 1;

  if (!hasValidComponentAreas(total, shapeLen, used, neighbors, visited, queue, visitStamp++, cols, isT4)) {
    return null;
  }

  const effectiveMaxSteps = rng ? Math.max(maxSteps, 120000) : Number.POSITIVE_INFINITY;

  function dfsPruned(): boolean {
    if (steps++ > effectiveMaxSteps) return false;
    let first = -1;
    for (let i = 0; i < total; i++) {
      if (used[i] === 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return true;

    const candidates = placementsByCell[first];
    for (let k = 0; k < candidates.length; k++) {
      const p = candidates[k];
      let fits = true;
      for (let m = 0; m < p.length; m++) {
        if (used[p[m]] === 1) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      for (let m = 0; m < p.length; m++) used[p[m]] = 1;
      if (
        hasValidComponentAreas(
          total,
          shapeLen,
          used,
          neighbors,
          visited,
          queue,
          visitStamp++,
          cols,
          isT4
        )
      ) {
        chosen.push(p);
        if (dfsPruned()) return true;
        chosen.pop();
      }
      for (let m = 0; m < p.length; m++) used[p[m]] = 0;
    }
    return false;
  }

  if (!dfsPruned()) return null;
  return chosen.map((group) =>
    group.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols }))
  );
}

export function canTileGridWithShape(
  rows: number,
  cols: number,
  walls: string[],
  shapeCells: Coord[],
  allowFlip: boolean
): boolean {
  const total = rows * cols;
  const shapeLen = shapeCells.length;
  if (total === 0 || shapeLen === 0 || total % shapeLen !== 0) return false;

  const canonKey = canonicalShapeKey(shapeCells, true);
  if (canonKey === S4_CANONICAL_KEY) return false;
  const isT4 = canonKey === T4_CANONICAL_KEY;
  if (isT4 && total % 8 !== 0) return false;

  const wallSet = new Set(walls);
  const placementsByFirst = buildPlacementsForGrid(rows, cols, wallSet, shapeCells, allowFlip);
  const placementsCoveringCell: number[][][] = Array.from({ length: total }, () => []);

  for (let i = 0; i < total; i++) {
    for (const p of placementsByFirst[i]) {
      for (let m = 0; m < p.length; m++) {
        placementsCoveringCell[p[m]].push(p);
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (placementsCoveringCell[i].length === 0) return false;
  }

  const neighbors = buildWallAwareNeighbors(rows, cols, wallSet);
  const used = new Uint8Array(total);
  const visited = new Int32Array(total);
  const queue = new Int32Array(total);
  let visitStamp = 1;

  if (!hasValidComponentAreas(total, shapeLen, used, neighbors, visited, queue, visitStamp++, cols, isT4)) {
    return false;
  }

  function dfsMrv(remaining: number): boolean {
    if (remaining === 0) return true;

    if (
      !hasValidComponentAreas(
        total,
        shapeLen,
        used,
        neighbors,
        visited,
        queue,
        visitStamp++,
        cols,
        isT4
      )
    ) {
      return false;
    }

    let bestCell = -1;
    let bestCount = Infinity;

    for (let i = 0; i < total; i++) {
      if (used[i] !== 0) continue;
      const list = placementsCoveringCell[i];
      let avail = 0;
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        let fits = true;
        for (let m = 0; m < p.length; m++) {
          if (used[p[m]] !== 0) {
            fits = false;
            break;
          }
        }
        if (fits) {
          avail++;
          if (avail >= bestCount) break;
        }
      }
      if (avail === 0) return false;
      if (avail < bestCount) {
        bestCount = avail;
        bestCell = i;
        if (bestCount === 1) break;
      }
    }

    if (bestCell === -1) return false;

    const candidates = placementsCoveringCell[bestCell];
    for (let k = 0; k < candidates.length; k++) {
      const p = candidates[k];
      let fits = true;
      for (let m = 0; m < p.length; m++) {
        if (used[p[m]] !== 0) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      for (let m = 0; m < p.length; m++) used[p[m]] = 1;
      if (dfsMrv(remaining - shapeLen)) return true;
      for (let m = 0; m < p.length; m++) used[p[m]] = 0;
    }

    return false;
  }

  return dfsMrv(total);
}

function collectBoundaryWalls(rows: number, cols: number, solution: Coord[][]): string[] {
  const owner = new Int32Array(rows * cols);
  solution.forEach((group, idx) => {
    for (const c of group) owner[c.r * cols + c.c] = idx;
  });

  const boundaries: string[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = owner[r * cols + c];
      if (c + 1 < cols && owner[r * cols + (c + 1)] !== id) {
        boundaries.push(`v:${r},${c}`);
      }
      if (r + 1 < rows && owner[(r + 1) * cols + c] !== id) {
        boundaries.push(`h:${r},${c}`);
      }
    }
  }
  return boundaries;
}

function partitionRectangles(
  rows: number,
  cols: number,
  minArea: number,
  maxArea: number,
  rng: () => number
): Coord[][] {
  const total = rows * cols;
  const used = new Uint8Array(total);
  const result: Coord[][] = [];
  let steps = 0;
  const maxSolveSteps = 15000;

  function solve(allowAreaOne: boolean): boolean {
    if (!allowAreaOne && ++steps > maxSolveSteps) return false;
    let first = -1;
    for (let i = 0; i < total; i++) {
      if (used[i] === 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return true;

    const r0 = Math.floor(first / cols);
    const c0 = first % cols;
    const options: { h: number; w: number; cells: number[] }[] = [];

    for (let h = 1; r0 + h <= rows; h++) {
      for (let w = 1; c0 + w <= cols; w++) {
        const area = h * w;
        if (area > maxArea) break;
        if (area < (allowAreaOne ? 1 : minArea)) continue;

        let ok = true;
        const cells: number[] = [];
        for (let dr = 0; dr < h && ok; dr++) {
          for (let dc = 0; dc < w; dc++) {
            const idx = (r0 + dr) * cols + (c0 + dc);
            if (used[idx] === 1) {
              ok = false;
              break;
            }
            cells.push(idx);
          }
        }
        if (ok) options.push({ h, w, cells });
      }
    }

    shuffleInPlace(options, rng);
    // Slightly prefer non-1x1 rectangles first
    options.sort((a, b) => (a.cells.length === 1 ? 1 : 0) - (b.cells.length === 1 ? 1 : 0));

    for (const opt of options) {
      for (const idx of opt.cells) used[idx] = 1;
      result.push(opt.cells.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols })));
      if (solve(allowAreaOne)) return true;
      result.pop();
      for (const idx of opt.cells) used[idx] = 0;
    }
    return false;
  }

  if (!solve(false)) {
    used.fill(0);
    result.length = 0;
    solve(true);
  }
  return result;
}

function fallbackNoSingletonRects(rows: number, cols: number): Coord[][] {
  const result: Coord[][] = [];
  let startRow = 0;
  if (cols % 2 === 1 && rows % 2 === 1 && cols >= 3) {
    result.push([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 }
    ]);
    for (let c = 3; c + 1 < cols; c += 2) {
      result.push([
        { r: 0, c },
        { r: 0, c: c + 1 }
      ]);
    }
    startRow = 1;
  }

  if (cols % 2 === 0) {
    for (let r = startRow; r < rows; r++) {
      for (let c = 0; c < cols; c += 2) {
        result.push([
          { r, c },
          { r, c: c + 1 }
        ]);
      }
    }
  } else {
    for (let r = startRow; r + 1 < rows; r += 2) {
      for (let c = 0; c < cols; c++) {
        result.push([
          { r, c },
          { r: r + 1, c }
        ]);
      }
    }
  }
  return result;
}

function partitionFixedSizePolyominoes(
  rows: number,
  cols: number,
  pieceSize: number,
  rng: () => number
): Coord[][] | null {
  const total = rows * cols;
  if (total % pieceSize !== 0) return null;

  const used = new Uint8Array(total);
  const visited = new Int32Array(total);
  const queue = new Int32Array(total);
  let visitStamp = 1;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];
  const chosen: Coord[][] = [];
  let steps = 0;

  function hasDivisibleComponents(): boolean {
    const stamp = visitStamp++;
    for (let i = 0; i < total; i++) {
      if (used[i] !== 0 || visited[i] === stamp) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = stamp;
      while (head < tail) {
        const u = queue[head++];
        const r = Math.floor(u / cols);
        const c = u % cols;
        if (r > 0) {
          const v = u - cols;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (r + 1 < rows) {
          const v = u + cols;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (c > 0) {
          const v = u - 1;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (c + 1 < cols) {
          const v = u + 1;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
      }
      if (tail % pieceSize !== 0) return false;
    }
    return true;
  }

  function enumeratePolyominoesFrom(startIdx: number): number[][] {
    const found = new Map<string, number[]>();
    const current = [startIdx];
    const inCur = new Set<number>([startIdx]);

    function grow(): void {
      if (found.size >= 14) return;
      if (current.length === pieceSize) {
        const sorted = [...current].sort((a, b) => a - b);
        found.set(sorted.join(','), sorted);
        return;
      }

      const frontier = new Set<number>();
      for (const idx of current) {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            const nIdx = nr * cols + nc;
            if (used[nIdx] === 0 && !inCur.has(nIdx)) {
              frontier.add(nIdx);
            }
          }
        }
      }

      const frontierArr = shuffleInPlace([...frontier], rng);
      for (const next of frontierArr) {
        inCur.add(next);
        current.push(next);
        grow();
        current.pop();
        inCur.delete(next);
        if (found.size >= 14) return;
      }
    }

    grow();
    return [...found.values()];
  }

  function dfs(): boolean {
    if (steps++ > 6000) return false;
    let first = -1;
    for (let i = 0; i < total; i++) {
      if (used[i] === 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return true;

    const pieces = enumeratePolyominoesFrom(first);
    for (const p of pieces) {
      for (const idx of p) used[idx] = 1;
      if (hasDivisibleComponents()) {
        chosen.push(p.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols })));
        if (dfs()) return true;
        chosen.pop();
      }
      for (const idx of p) used[idx] = 0;
    }
    return false;
  }

  return dfs() ? chosen : null;
}

const SHAPE_FAMILIES_BY_AREA: Record<number, ShapeTemplate[]> = {
  3: [SHAPE_TEMPLATES.L3, SHAPE_TEMPLATES.I3],
  4: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4, SHAPE_TEMPLATES.T4, SHAPE_TEMPLATES.S4],
  5: [SHAPE_TEMPLATES.L5, SHAPE_TEMPLATES.P5, SHAPE_TEMPLATES.T5, SHAPE_TEMPLATES.U5]
};

const MULTI_SHAPE_POOL: ShapeTemplate[] = [
  SHAPE_TEMPLATES.I2,
  SHAPE_TEMPLATES.L3,
  SHAPE_TEMPLATES.I3,
  SHAPE_TEMPLATES.L4,
  SHAPE_TEMPLATES.O4,
  SHAPE_TEMPLATES.T4,
  SHAPE_TEMPLATES.S4,
  SHAPE_TEMPLATES.I4,
  SHAPE_TEMPLATES.L5,
  SHAPE_TEMPLATES.P5,
  SHAPE_TEMPLATES.T5,
  SHAPE_TEMPLATES.U5,
  SHAPE_TEMPLATES.V5,
  SHAPE_TEMPLATES.W5
];

export interface MultiShapeTilingResult {
  solution: Coord[][];
  matchedTemplates: ShapeTemplate[];
}

export function findMultiShapeTiling(
  rows: number,
  cols: number,
  walls: string[],
  templates: ShapeTemplate[],
  allowFlip: boolean,
  rng: () => number,
  requireDistinctTemplates = 2
): MultiShapeTilingResult | null {
  const total = rows * cols;
  if (total === 0 || templates.length === 0 || requireDistinctTemplates > templates.length) {
    return null;
  }

  const areas = [...new Set(templates.map((t) => t.cells.length))].filter((a) => a > 0);
  if (areas.length === 0) return null;

  const canMakeArea = new Uint8Array(total + 1);
  canMakeArea[0] = 1;
  for (let s = 1; s <= total; s++) {
    for (const a of areas) {
      if (a <= s && canMakeArea[s - a] === 1) {
        canMakeArea[s] = 1;
        break;
      }
    }
  }
  if (canMakeArea[total] === 0) return null;

  const wallSet = new Set(walls);
  interface MultiPlacement {
    templateIdx: number;
    cells: number[];
  }
  const placementsCoveringCell: MultiPlacement[][] = Array.from({ length: total }, () => []);

  for (let tIdx = 0; tIdx < templates.length; tIdx++) {
    const byFirst = buildPlacementsForGrid(rows, cols, wallSet, templates[tIdx].cells, allowFlip);
    for (let i = 0; i < total; i++) {
      for (const p of byFirst[i]) {
        const entry: MultiPlacement = { templateIdx: tIdx, cells: p };
        for (let m = 0; m < p.length; m++) {
          placementsCoveringCell[p[m]].push(entry);
        }
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (placementsCoveringCell[i].length === 0) return null;
    if (placementsCoveringCell[i].length > 1) {
      shuffleInPlace(placementsCoveringCell[i], rng);
    }
  }

  const neighbors = buildWallAwareNeighbors(rows, cols, wallSet);
  const used = new Uint8Array(total);
  const visited = new Int32Array(total);
  const queue = new Int32Array(total);
  const usedTemplateCounts = new Int32Array(templates.length);
  const chosen: MultiPlacement[] = [];
  let visitStamp = 1;
  let distinctUsed = 0;
  let steps = 0;
  const maxSteps = 14000;

  function hasReachableComponents(): boolean {
    const stamp = visitStamp++;
    for (let i = 0; i < total; i++) {
      if (used[i] !== 0 || visited[i] === stamp) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = stamp;
      while (head < tail) {
        const u = queue[head++];
        const adj = neighbors[u];
        for (let k = 0; k < adj.length; k++) {
          const v = adj[k];
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
      }
      if (canMakeArea[tail] === 0) return false;
    }
    return true;
  }

  function dfs(remaining: number): boolean {
    if (remaining === 0) {
      return distinctUsed >= requireDistinctTemplates;
    }
    if (steps++ > maxSteps) return false;
    if (!hasReachableComponents()) return false;

    let bestCell = -1;
    let bestCount = Infinity;
    for (let i = 0; i < total; i++) {
      if (used[i] !== 0) continue;
      const list = placementsCoveringCell[i];
      let avail = 0;
      for (let k = 0; k < list.length; k++) {
        const p = list[k].cells;
        let fits = true;
        for (let m = 0; m < p.length; m++) {
          if (used[p[m]] !== 0) {
            fits = false;
            break;
          }
        }
        if (fits) {
          avail++;
          if (avail >= bestCount) break;
        }
      }
      if (avail === 0) return false;
      if (avail < bestCount) {
        bestCount = avail;
        bestCell = i;
        if (bestCount === 1) break;
      }
    }

    if (bestCell === -1) return false;

    const fitting: MultiPlacement[] = [];
    const list = placementsCoveringCell[bestCell];
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      let fits = true;
      for (let m = 0; m < p.cells.length; m++) {
        if (used[p.cells[m]] !== 0) {
          fits = false;
          break;
        }
      }
      if (fits) fitting.push(p);
    }

    // Bias toward templates not yet placed so distinct shapes appear naturally
    fitting.sort((a, b) => {
      const aNew = usedTemplateCounts[a.templateIdx] === 0 ? 0 : 1;
      const bNew = usedTemplateCounts[b.templateIdx] === 0 ? 0 : 1;
      if (aNew !== bNew) return aNew - bNew;
      return usedTemplateCounts[a.templateIdx] - usedTemplateCounts[b.templateIdx];
    });

    for (let k = 0; k < fitting.length; k++) {
      const p = fitting[k];
      for (let m = 0; m < p.cells.length; m++) used[p.cells[m]] = 1;
      if (usedTemplateCounts[p.templateIdx] === 0) distinctUsed++;
      usedTemplateCounts[p.templateIdx]++;
      chosen.push(p);

      if (dfs(remaining - p.cells.length)) return true;

      chosen.pop();
      usedTemplateCounts[p.templateIdx]--;
      if (usedTemplateCounts[p.templateIdx] === 0) distinctUsed--;
      for (let m = 0; m < p.cells.length; m++) used[p.cells[m]] = 0;
    }

    return false;
  }

  if (!dfs(total)) return null;

  return {
    solution: chosen.map((p) =>
      p.cells.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols }))
    ),
    matchedTemplates: chosen.map((p) => templates[p.templateIdx])
  };
}

function fallbackMultiShapePartition(
  rows: number,
  cols: number,
  rng: () => number
): MultiShapeTilingResult {
  const total = rows * cols;
  const wallSet = new Set<string>();
  // Use simple rectangles matching I2, I3, O4, I4 via partitionRectangles
  const rects = partitionRectangles(rows, cols, 2, 4, rng);
  const groups: Coord[][] = [];
  for (const g of rects) {
    if (g.length >= 2 && g.length <= 4) {
      groups.push(g);
    } else if (g.length === 1) {
      groups.push(g);
    } else {
      groups.push(g);
    }
  }
  const keyToTemplate = new Map<string, ShapeTemplate>();
  for (const t of [SHAPE_TEMPLATES.I2, SHAPE_TEMPLATES.I3, SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4]) {
    keyToTemplate.set(canonicalShapeKey(t.cells, true), t);
  }

  // Ensure every group matches one of I2, I3, O4, I4 (fallbackNoSingletonRects produces only I2 & I3)
  let cleanGroups = groups;
  const allMatched = cleanGroups.every((g) => keyToTemplate.has(canonicalShapeKey(g, true)));
  if (!allMatched || cleanGroups.some((g) => g.length < 2)) {
    cleanGroups = fallbackNoSingletonRects(rows, cols);
  }

  // Ensure >= 2 distinct shapes by merging two adjacent aligned I2s into O4 or I4 if all match same template
  const matched = cleanGroups.map((g) => keyToTemplate.get(canonicalShapeKey(g, true))!);
  const distinctIds = new Set(matched.map((t) => t.id));
  if (distinctIds.size < 2 && cleanGroups.length >= 2 && total >= 4) {
    outer: for (let i = 0; i < cleanGroups.length; i++) {
      for (let j = i + 1; j < cleanGroups.length; j++) {
        const merged = [...cleanGroups[i], ...cleanGroups[j]];
        const k = canonicalShapeKey(merged, true);
        const tmpl = keyToTemplate.get(k);
        if (tmpl && isConnectedRespectingWalls(merged, wallSet)) {
          cleanGroups = cleanGroups.filter((_, idx) => idx !== i && idx !== j);
          cleanGroups.push(merged);
          break outer;
        }
      }
    }
  }

  const finalMatched = cleanGroups.map((g) => keyToTemplate.get(canonicalShapeKey(g, true)) ?? SHAPE_TEMPLATES.I2);
  return { solution: cleanGroups, matchedTemplates: finalMatched };
}

function partitionPolyominoesRandomSizes(
  rows: number,
  cols: number,
  minArea: number,
  maxArea: number,
  rng: () => number
): Coord[][] {
  const total = rows * cols;
  const used = new Uint8Array(total);
  const visited = new Int32Array(total);
  const queue = new Int32Array(total);
  let visitStamp = 1;
  const emptyWalls = new Set<string>();
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];
  const chosen: Coord[][] = [];
  let steps = 0;

  function hasMinComponents(): boolean {
    const stamp = visitStamp++;
    for (let i = 0; i < total; i++) {
      if (used[i] !== 0 || visited[i] === stamp) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = stamp;
      while (head < tail) {
        const u = queue[head++];
        const r = Math.floor(u / cols);
        const c = u % cols;
        if (r > 0) {
          const v = u - cols;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (r + 1 < rows) {
          const v = u + cols;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (c > 0) {
          const v = u - 1;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
        if (c + 1 < cols) {
          const v = u + 1;
          if (used[v] === 0 && visited[v] !== stamp) {
            visited[v] = stamp;
            queue[tail++] = v;
          }
        }
      }
      if (tail < minArea) return false;
    }
    return true;
  }

  function growCandidatePieces(startIdx: number): number[][] {
    const found = new Map<string, number[]>();
    const current = [startIdx];
    const inCur = new Set<number>([startIdx]);
    const targetSizes = shuffleInPlace(
      Array.from({ length: maxArea - minArea + 1 }, (_, k) => minArea + k),
      rng
    );
    const preferredSize = targetSizes[0];

    function grow(): void {
      if (found.size >= 10) return;
      if (current.length >= minArea && current.length <= maxArea) {
        if (current.length === preferredSize || current.length === maxArea || rng() < 0.35) {
          const sorted = [...current].sort((a, b) => a - b);
          found.set(sorted.join(','), sorted);
          if (current.length === maxArea) return;
        }
      }
      if (current.length >= maxArea) return;

      const frontier = new Set<number>();
      for (const idx of current) {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            const nIdx = nr * cols + nc;
            if (used[nIdx] === 0 && !inCur.has(nIdx)) {
              frontier.add(nIdx);
            }
          }
        }
      }

      const frontierArr = shuffleInPlace([...frontier], rng);
      for (const next of frontierArr) {
        inCur.add(next);
        current.push(next);
        grow();
        current.pop();
        inCur.delete(next);
        if (found.size >= 10) return;
      }
    }

    grow();
    const list = [...found.values()];
    // Slightly prefer non-rectangular shapes and sizes closer to preferredSize
    list.sort((a, b) => {
      const aCoords = a.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols }));
      const bCoords = b.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols }));
      const aRect = isAxisAlignedRectangle(aCoords, emptyWalls) ? 1 : 0;
      const bRect = isAxisAlignedRectangle(bCoords, emptyWalls) ? 1 : 0;
      if (aRect !== bRect) return aRect - bRect;
      return Math.abs(a.length - preferredSize) - Math.abs(b.length - preferredSize);
    });
    return list;
  }

  function dfs(): boolean {
    if (steps++ > 2200) return false;
    let first = -1;
    for (let i = 0; i < total; i++) {
      if (used[i] === 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return true;

    const pieces = growCandidatePieces(first);
    for (const p of pieces) {
      for (const idx of p) used[idx] = 1;
      if (hasMinComponents()) {
        chosen.push(p.map((idx) => ({ r: Math.floor(idx / cols), c: idx % cols })));
        if (dfs()) return true;
        chosen.pop();
      }
      for (const idx of p) used[idx] = 0;
    }
    return false;
  }

  let result: Coord[][];
  if (dfs()) {
    result = chosen;
  } else {
    // Constructive merge fallback: zero singletons guaranteed
    const base = fallbackNoSingletonRects(rows, cols);
    const merged: Coord[][] = base.map((g) => g.map((c) => ({ r: c.r, c: c.c })));
    const touches = (a: Coord[], b: Coord[]): boolean =>
      a.some((ca) => b.some((cb) => Math.abs(ca.r - cb.r) + Math.abs(ca.c - cb.c) === 1));

    let didMerge = true;
    while (didMerge) {
      didMerge = false;
      for (let i = 0; i < merged.length; i++) {
        for (let j = i + 1; j < merged.length; j++) {
          if (merged[i].length + merged[j].length <= maxArea && touches(merged[i], merged[j]) && rng() < 0.72) {
            merged[i] = [...merged[i], ...merged[j]];
            merged.splice(j, 1);
            didMerge = true;
            break;
          }
        }
        if (didMerge) break;
      }
    }
    result = merged;
  }

  // Ensure at least one non-rectangular polyomino is present when possible
  if (result.length >= 2 && result.every((g) => isAxisAlignedRectangle(g, emptyWalls))) {
    outerSwap: for (let i = 0; i < result.length; i++) {
      if (result[i].length < 3) continue;
      for (let j = 0; j < result.length; j++) {
        if (i === j || result[j].length >= maxArea) continue;
        for (let ci = 0; ci < result[i].length; ci++) {
          const cell = result[i][ci];
          const touchesJ = result[j].some((cb) => Math.abs(cb.r - cell.r) + Math.abs(cb.c - cell.c) === 1);
          if (!touchesJ) continue;
          const nextI = result[i].filter((_, idx) => idx !== ci);
          const nextJ = [...result[j], cell];
          if (
            isConnectedRespectingWalls(nextI, emptyWalls) &&
            isConnectedRespectingWalls(nextJ, emptyWalls) &&
            (!isAxisAlignedRectangle(nextI, emptyWalls) || !isAxisAlignedRectangle(nextJ, emptyWalls))
          ) {
            result[i] = nextI;
            result[j] = nextJ;
            break outerSwap;
          }
        }
      }
    }
  }

  return result;
}

function defaultDimsFor(ruleType: RuleCategory, difficulty: Difficulty, rng: () => number): [number, number] {
  if (ruleType === 'number_rect') {
    if (difficulty === 'easy') return rng() < 0.5 ? [4, 4] : [4, 5];
    if (difficulty === 'medium') return rng() < 0.5 ? [5, 5] : [5, 6];
    if (difficulty === 'hard') return rng() < 0.5 ? [6, 6] : [7, 7];
    return rng() < 0.5 ? [8, 8] : [9, 9];
  }
  if (ruleType === 'shape_fixed' || ruleType === 'one_shape') {
    if (difficulty === 'easy') return [4, 4];
    if (difficulty === 'medium') return rng() < 0.5 ? [4, 6] : [5, 6];
    if (difficulty === 'hard') return rng() < 0.5 ? [6, 6] : [5, 8];
    const pick = rng();
    return pick < 0.34 ? [8, 8] : pick < 0.67 ? [6, 9] : [8, 9];
  }
  if (ruleType === 'star') {
    if (difficulty === 'easy') return [4, 4];
    if (difficulty === 'medium') return [5, 6];
    if (difficulty === 'hard') return [6, 6];
    return rng() < 0.5 ? [8, 8] : [9, 9];
  }
  if (ruleType === 'shape_palette' || ruleType === 'shape_quota') {
    if (difficulty === 'easy') return rng() < 0.5 ? [4, 4] : [4, 5];
    if (difficulty === 'medium') return rng() < 0.5 ? [4, 6] : [5, 6];
    if (difficulty === 'hard') return rng() < 0.5 ? [6, 6] : [6, 8];
    return rng() < 0.5 ? [8, 8] : [8, 9];
  }
  if (ruleType === 'freeform_mix') {
    if (difficulty === 'easy') return rng() < 0.5 ? [4, 4] : [4, 5];
    if (difficulty === 'medium') return rng() < 0.5 ? [5, 6] : [6, 6];
    if (difficulty === 'hard') return rng() < 0.5 ? [6, 7] : [7, 7];
    return rng() < 0.5 ? [8, 8] : [9, 9];
  }
  // sun_moon
  if (difficulty === 'easy') return [4, 4];
  if (difficulty === 'medium') return [4, 6];
  if (difficulty === 'hard') return [6, 6];
  return rng() < 0.5 ? [8, 8] : [9, 9];
}

function normalizeShapeGridDims(
  rows: number,
  cols: number,
  preferAreas: number[] = [4, 3, 5]
): [number, number] {
  const isDivisible = (r: number, c: number): boolean => {
    const t = r * c;
    return preferAreas.some((a) => t % a === 0);
  };
  if (isDivisible(rows, cols)) return [rows, cols];

  const candidates: [number, number][] = [
    [rows - 1, cols],
    [rows, cols - 1],
    [rows - 1, cols - 1],
    [rows, cols + 1],
    [rows + 1, cols],
    [6, 6],
    [6, 7],
    [4, 4]
  ];
  for (const [r, c] of candidates) {
    if (r >= 3 && c >= 3 && isDivisible(r, c)) {
      return [r, c];
    }
  }
  return [6, 6];
}

export function generatePuzzle(options: GeneratePuzzleOptions): PuzzleDef {
  const rng = mulberry32(options.seed);
  const [baseR, baseC] = defaultDimsFor(options.ruleType, options.difficulty, rng);
  let rows = options.rows ?? baseR;
  let cols = options.cols ?? baseC;
  const allowWalls = options.allowWalls ?? options.difficulty !== 'easy';

  if (options.ruleType === 'number_rect') {
    const maxArea =
      options.maxArea ??
      (options.difficulty === 'easy'
        ? 4
        : options.difficulty === 'medium'
          ? 6
          : options.difficulty === 'hard'
            ? 9
            : 14);
    const solution = partitionRectangles(rows, cols, 2, maxArea, rng);
    const clues: Clue[] = solution.map((group) => {
      const pick = group[Math.floor(rng() * group.length)];
      return { r: pick.r, c: pick.c, kind: 'number', value: group.length };
    });

    const boundaries = collectBoundaryWalls(rows, cols, solution);
    shuffleInPlace(boundaries, rng);
    const wallRatio = allowWalls
      ? options.difficulty === 'master'
        ? 0.34
        : options.difficulty === 'hard'
          ? 0.28
          : 0.16
      : 0;
    const walls = boundaries.slice(0, Math.floor(boundaries.length * wallRatio));

    return {
      id: options.id ?? `gen-num-${options.seed}`,
      difficulty: options.difficulty,
      titleVi: options.titleVi ?? 'Lưới Số Kính Màu',
      titleEn: options.titleEn ?? 'Numbered Sea Glass',
      rows,
      cols,
      walls,
      clues,
      rule: { type: 'number_rect' },
      solution
    };
  }

  if (options.ruleType === 'shape_fixed') {
    [rows, cols] = normalizeShapeGridDims(rows, cols, [4, 3, 5]);
    const total = rows * cols;
    const pool: ShapeTemplate[] = [];
    if (
      options.pieceSize !== undefined &&
      SHAPE_FAMILIES_BY_AREA[options.pieceSize] &&
      total % options.pieceSize === 0
    ) {
      pool.push(...SHAPE_FAMILIES_BY_AREA[options.pieceSize]);
    } else {
      if (total % 4 === 0) {
        pool.push(...SHAPE_FAMILIES_BY_AREA[4]);
      }
      if (total % 3 === 0) {
        pool.push(...SHAPE_FAMILIES_BY_AREA[3]);
      }
      if (total % 5 === 0 && (options.difficulty !== 'easy' || pool.length === 0)) {
        pool.push(...SHAPE_FAMILIES_BY_AREA[5]);
      }
    }
    if (pool.length === 0) pool.push(SHAPE_TEMPLATES.I2);

    shuffleInPlace(pool, rng);
    let chosenTemplate = pool[0];
    let solution: Coord[][] | null = null;

    for (const tmpl of pool) {
      const sol = findExactTilingWithShape(rows, cols, [], tmpl.cells, true, rng);
      if (sol) {
        chosenTemplate = tmpl;
        solution = sol;
        break;
      }
    }

    if (!solution && total % 5 === 0) {
      const i5Template: ShapeTemplate = {
        id: 'I5',
        labelVi: 'Thanh 5 ô',
        labelEn: 'Bar 5 (I5)',
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 0, c: 4 }
        ]
      };
      const sol = findExactTilingWithShape(rows, cols, [], i5Template.cells, true, rng);
      if (sol) {
        chosenTemplate = i5Template;
        solution = sol;
      }
    }

    if (!solution) {
      // Deterministic fallback for sizes like 5x5 if no area-5 template tiled
      const fallbackDims: [number, number][] =
        rows === 5 && cols === 5
          ? [
              [5, 6],
              [4, 5],
              [6, 6]
            ]
          : [
              [rows, cols + 1],
              [rows + 1, cols],
              [6, 6]
            ];
      for (const [fr, fc] of fallbackDims) {
        const fTotal = fr * fc;
        const fPool: ShapeTemplate[] = [];
        if (options.pieceSize && SHAPE_FAMILIES_BY_AREA[options.pieceSize] && fTotal % options.pieceSize === 0) {
          fPool.push(...SHAPE_FAMILIES_BY_AREA[options.pieceSize]);
        } else {
          if (fTotal % 5 === 0) fPool.push(...SHAPE_FAMILIES_BY_AREA[5]);
          if (fTotal % 4 === 0) fPool.push(...SHAPE_FAMILIES_BY_AREA[4]);
          if (fTotal % 3 === 0) fPool.push(...SHAPE_FAMILIES_BY_AREA[3]);
        }
        shuffleInPlace(fPool, rng);
        for (const tmpl of fPool) {
          const sol = findExactTilingWithShape(fr, fc, [], tmpl.cells, true, rng);
          if (sol) {
            rows = fr;
            cols = fc;
            chosenTemplate = tmpl;
            solution = sol;
            break;
          }
        }
        if (solution) break;
      }
    }

    if (!solution) {
      chosenTemplate = SHAPE_TEMPLATES.I2;
      solution =
        findExactTilingWithShape(rows, cols, [], SHAPE_TEMPLATES.I2.cells, true, rng) ??
        partitionRectangles(rows, cols, 2, 2, rng);
    }

    const boundaries = collectBoundaryWalls(rows, cols, solution);
    shuffleInPlace(boundaries, rng);
    const wallCount = allowWalls ? Math.floor(boundaries.length * 0.25) : Math.min(2, boundaries.length);
    const walls = boundaries.slice(0, wallCount);

    return {
      id: options.id ?? `gen-shape-${options.seed}`,
      difficulty: options.difficulty,
      titleVi: options.titleVi ?? `Kính ${chosenTemplate.labelVi}`,
      titleEn: options.titleEn ?? `${chosenTemplate.labelEn} Glass`,
      rows,
      cols,
      walls,
      clues: [],
      rule: { type: 'shape_fixed', template: chosenTemplate, allowFlip: true },
      solution
    };
  }

  if (options.ruleType === 'one_shape') {
    if (rows === 7 && cols === 7) {
      if (options.pieceSize === 3) {
        rows = 6;
        cols = 7;
      } else {
        rows = 6;
        cols = 6;
      }
    } else {
      [rows, cols] = normalizeShapeGridDims(rows, cols, [4, 3, 5]);
    }

    const total = rows * cols;
    const area =
      options.pieceSize !== undefined &&
      SHAPE_FAMILIES_BY_AREA[options.pieceSize] &&
      total % options.pieceSize === 0
        ? options.pieceSize
        : total % 5 === 0 &&
            (options.difficulty === 'hard' ||
              options.difficulty === 'master' ||
              (total % 4 !== 0 && total % 3 !== 0))
          ? 5
          : total % 4 === 0
            ? 4
            : total % 3 === 0
              ? 3
              : 4;
    let family = [...(SHAPE_FAMILIES_BY_AREA[area] ?? SHAPE_FAMILIES_BY_AREA[4])];
    shuffleInPlace(family, rng);

    let target = family[0];
    let solution: Coord[][] | null = null;
    for (const tmpl of family) {
      const sol = findExactTilingWithShape(rows, cols, [], tmpl.cells, true, rng);
      if (sol) {
        target = tmpl;
        solution = sol;
        break;
      }
    }

    if (!solution) {
      if (rows === 5 && cols === 5) {
        const area5FallbackDims: [number, number][] = [
          [5, 6],
          [4, 5]
        ];
        for (const [fr, fc] of area5FallbackDims) {
          for (const tmpl of family) {
            const sol = findExactTilingWithShape(fr, fc, [], tmpl.cells, true, rng);
            if (sol) {
              target = tmpl;
              solution = sol;
              break;
            }
          }
          if (solution) break;
        }
      }
      if (!solution) {
        family = [...SHAPE_FAMILIES_BY_AREA[4]];
        target = SHAPE_TEMPLATES.L4;
        solution = findExactTilingWithShape(4, 4, [], target.cells, true, rng)!;
      }
    }

    const realRows = solution.reduce((m, g) => Math.max(m, ...g.map((c) => c.r + 1)), 0);
    const realCols = solution.reduce((m, g) => Math.max(m, ...g.map((c) => c.c + 1)), 0);
    const allBoundaries = collectBoundaryWalls(realRows, realCols, solution);
    shuffleInPlace(allBoundaries, rng);

    const decoys = family.filter((c) => c.id !== target.id);
    const wantedCandidateCount =
      options.difficulty === 'hard' || options.difficulty === 'master' ? 3 : 2;
    const walls: string[] = [];

    // Seed initial walls (batch ~25% on large >= 48-cell grids)
    const isLargeGrid = realRows * realCols >= 48;
    const minWalls =
      options.allowWalls === false
        ? 0
        : isLargeGrid
          ? Math.min(allBoundaries.length, Math.max(4, Math.floor(allBoundaries.length * 0.25)))
          : Math.min(allBoundaries.length, options.difficulty === 'easy' ? 2 : 4);
    for (let i = 0; i < minWalls; i++) {
      walls.push(allBoundaries[i]);
    }

    // Add boundary walls until decoys cannot tile the grid (stride 3 on large grids)
    const validDecoys: ShapeTemplate[] = [];
    const stride = isLargeGrid ? 3 : 1;
    for (const decoy of decoys) {
      let idx = walls.length;
      while (
        canTileGridWithShape(realRows, realCols, walls, decoy.cells, true) &&
        idx < allBoundaries.length
      ) {
        const end = Math.min(allBoundaries.length, idx + stride);
        while (idx < end) {
          walls.push(allBoundaries[idx++]);
        }
      }
      if (!canTileGridWithShape(realRows, realCols, walls, decoy.cells, true)) {
        validDecoys.push(decoy);
        if (1 + validDecoys.length >= wantedCandidateCount) break;
      }
    }

    const candidates = shuffleInPlace([target, ...validDecoys], rng);
    const rule: RuleCard =
      candidates.length >= 2
        ? { type: 'one_shape', candidates, allowFlip: true }
        : { type: 'shape_fixed', template: target, allowFlip: true };

    return {
      id: options.id ?? `gen-oneshape-${options.seed}`,
      difficulty: options.difficulty,
      titleVi: options.titleVi ?? 'Bảng Một Hình',
      titleEn: options.titleEn ?? 'One-Shape Board',
      rows: realRows,
      cols: realCols,
      walls,
      clues: [],
      rule,
      solution
    };
  }

  if (options.ruleType === 'star') {
    const total = rows * cols;
    const pieceSize = options.pieceSize ?? (total % 4 === 0 ? 4 : total % 3 === 0 ? 3 : 4);
    const useRect = options.rectOnly ?? (options.difficulty === 'easy' || rng() < 0.4);
    let solution: Coord[][] | null = null;
    if (!useRect && total % pieceSize === 0) {
      solution = partitionFixedSizePolyominoes(rows, cols, pieceSize, rng);
    }
    if (!solution && useRect && options.pieceSize !== undefined && total % options.pieceSize === 0) {
      const exactRect = partitionRectangles(rows, cols, options.pieceSize, options.pieceSize, rng);
      if (exactRect.every((g) => g.length === options.pieceSize)) {
        solution = exactRect;
      }
    }
    if (!solution) {
      solution = partitionRectangles(rows, cols, 2, 5, rng);
    }

    const uniformSize = solution.every((g) => g.length === solution![0].length)
      ? solution[0].length
      : undefined;

    const clues: Clue[] = solution.map((group) => {
      const pick = group[Math.floor(rng() * group.length)];
      return { r: pick.r, c: pick.c, kind: 'star' };
    });

    const boundaries = collectBoundaryWalls(rows, cols, solution);
    shuffleInPlace(boundaries, rng);
    const wallRatio = allowWalls ? 0.3 : 0.12;
    const walls = boundaries.slice(0, Math.floor(boundaries.length * wallRatio));

    return {
      id: options.id ?? `gen-star-${options.seed}`,
      difficulty: options.difficulty,
      titleVi: options.titleVi ?? 'Chòm Sao Kính',
      titleEn: options.titleEn ?? 'Starlight Glass',
      rows,
      cols,
      walls,
      clues,
      rule: {
        type: 'star',
        pieceSize: uniformSize,
        rectOnly: useRect
      },
      solution
    };
  }

  if (options.ruleType === 'shape_palette' || options.ruleType === 'shape_quota') {
    const total = rows * cols;
    const isPalette = options.ruleType === 'shape_palette';
    const wantedCount =
      options.difficulty === 'easy'
        ? isPalette
          ? rng() < 0.5
            ? 2
            : 3
          : 2
        : options.difficulty === 'master'
          ? rng() < 0.5
            ? 3
            : 4
          : 3;

    const poolForDiff =
      options.difficulty === 'easy'
        ? [
            SHAPE_TEMPLATES.L3,
            SHAPE_TEMPLATES.I3,
            SHAPE_TEMPLATES.O4,
            SHAPE_TEMPLATES.L4,
            SHAPE_TEMPLATES.T4,
            SHAPE_TEMPLATES.I4,
            SHAPE_TEMPLATES.I2
          ]
        : MULTI_SHAPE_POOL;

    let chosenSubset: ShapeTemplate[] = [];
    let tiling: MultiShapeTilingResult | null = null;

    for (let attempt = 0; attempt < 5 && !tiling; attempt++) {
      const candidatePool = shuffleInPlace([...poolForDiff], rng);
      const picked: ShapeTemplate[] = [];
      for (const tmpl of candidatePool) {
        if (picked.length >= wantedCount) break;
        if (options.difficulty === 'easy' && tmpl.cells.length === 5 && total % 5 !== 0) continue;
        picked.push(tmpl);
      }
      if (picked.length < 2) continue;
      // Ensure non-S4 diversity
      if (picked.every((t) => t.id === 'S4')) continue;
      const res = findMultiShapeTiling(rows, cols, [], picked, true, rng, 2);
      if (res) {
        chosenSubset = picked;
        tiling = res;
      }
    }

    if (!tiling) {
      const safeSubsets: ShapeTemplate[][] = [
        [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.T4, SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L3],
        [SHAPE_TEMPLATES.L3, SHAPE_TEMPLATES.I3, SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L4],
        [SHAPE_TEMPLATES.L3, SHAPE_TEMPLATES.I3, SHAPE_TEMPLATES.I2, SHAPE_TEMPLATES.O4]
      ];
      for (const sub of safeSubsets) {
        const res = findMultiShapeTiling(rows, cols, [], sub, true, rng, 2);
        if (res) {
          chosenSubset = sub;
          tiling = res;
          break;
        }
      }
    }

    if (!tiling) {
      tiling = fallbackMultiShapePartition(rows, cols, rng);
      chosenSubset = [...new Map(tiling.matchedTemplates.map((t) => [t.id, t])).values()];
    }

    const solution = tiling.solution;
    const countMap = new Map<string, { template: ShapeTemplate; count: number }>();
    for (const t of tiling.matchedTemplates) {
      const prev = countMap.get(t.id);
      if (prev) prev.count += 1;
      else countMap.set(t.id, { template: t, count: 1 });
    }

    const boundaries = collectBoundaryWalls(rows, cols, solution);
    shuffleInPlace(boundaries, rng);
    const wallRatio = allowWalls
      ? options.difficulty === 'master'
        ? 0.28
        : options.difficulty === 'hard'
          ? 0.24
          : 0.18
      : 0;
    const walls = boundaries.slice(0, Math.floor(boundaries.length * wallRatio));

    if (isPalette) {
      const usedTemplates = [...countMap.values()].map((e) => e.template);
      const candidates = [...usedTemplates];
      for (const extra of chosenSubset) {
        if (candidates.length >= Math.min(4, Math.max(2, wantedCount))) break;
        if (!candidates.some((c) => c.id === extra.id)) {
          candidates.push(extra);
        }
      }
      shuffleInPlace(candidates, rng);
      return {
        id: options.id ?? `gen-palette-${options.seed}`,
        difficulty: options.difficulty,
        titleVi: options.titleVi ?? 'Bảng Tập Hợp Hình',
        titleEn: options.titleEn ?? 'Shape Palette',
        rows,
        cols,
        walls,
        clues: [],
        rule: { type: 'shape_palette', candidates, allowFlip: true },
        solution
      };
    }

    const quotas = shuffleInPlace([...countMap.values()], rng);
    return {
      id: options.id ?? `gen-quota-${options.seed}`,
      difficulty: options.difficulty,
      titleVi: options.titleVi ?? 'Bảng Chỉ Tiêu Hình',
      titleEn: options.titleEn ?? 'Shape Quota',
      rows,
      cols,
      walls,
      clues: [],
      rule: { type: 'shape_quota', quotas, allowFlip: true },
      solution
    };
  }

  if (options.ruleType === 'freeform_mix') {
    const minArea = options.difficulty === 'easy' ? 2 : 3;
    const maxArea = options.maxArea ?? (options.difficulty === 'easy' ? 5 : 6);
    const solution = partitionPolyominoesRandomSizes(rows, cols, minArea, maxArea, rng);
    const variant: 'area_freeform' | 'hybrid_clues' =
      options.difficulty === 'easy' || options.seed % 2 === 0 || solution.length < 2
        ? 'area_freeform'
        : 'hybrid_clues';

    const clues: Clue[] = [];
    if (variant === 'area_freeform') {
      for (const group of solution) {
        const pick = group[Math.floor(rng() * group.length)];
        clues.push({ r: pick.r, c: pick.c, kind: 'number', value: group.length });
      }
    } else {
      const modes: Array<'number' | 'star' | 'sun_moon'> = [];
      for (let i = 0; i < solution.length; i++) {
        if (i === 0) modes.push('number');
        else if (i === 1) modes.push('star');
        else if (i === 2 && solution[i].length >= 2) modes.push('sun_moon');
        else {
          const r = rng();
          if (r < 0.38) modes.push('number');
          else if (r < 0.72) modes.push('star');
          else if (solution[i].length >= 2) modes.push('sun_moon');
          else modes.push('number');
        }
      }
      shuffleInPlace(modes, rng);
      for (let i = 0; i < solution.length; i++) {
        const group = solution[i];
        const mode = modes[i] === 'sun_moon' && group.length < 2 ? 'number' : modes[i];
        const copy = shuffleInPlace([...group], rng);
        if (mode === 'number') {
          clues.push({ r: copy[0].r, c: copy[0].c, kind: 'number', value: group.length });
        } else if (mode === 'star') {
          clues.push({ r: copy[0].r, c: copy[0].c, kind: 'star' });
        } else {
          clues.push({ r: copy[0].r, c: copy[0].c, kind: 'sun' });
          clues.push({ r: copy[1].r, c: copy[1].c, kind: 'moon' });
        }
      }
    }

    const boundaries = collectBoundaryWalls(rows, cols, solution);
    shuffleInPlace(boundaries, rng);
    const wallRatio = allowWalls
      ? options.difficulty === 'master'
        ? 0.3
        : options.difficulty === 'hard'
          ? 0.25
          : 0.18
      : 0;
    const walls = boundaries.slice(0, Math.floor(boundaries.length * wallRatio));

    return {
      id: options.id ?? `gen-freeform-${options.seed}`,
      difficulty: options.difficulty,
      titleVi:
        options.titleVi ?? (variant === 'area_freeform' ? 'Kính Tự Do Diện Tích' : 'Kính Tự Do Hỗn Hợp'),
      titleEn:
        options.titleEn ?? (variant === 'area_freeform' ? 'Freeform Area Glass' : 'Hybrid Clue Glass'),
      rows,
      cols,
      walls,
      clues,
      rule: { type: 'freeform_mix', variant },
      solution
    };
  }

  // sun_moon
  const total = rows * cols;
  const pieceSize = options.pieceSize ?? (total % 4 === 0 ? 4 : total % 3 === 0 ? 3 : 4);
  const usePoly =
    options.rectOnly !== undefined
      ? !options.rectOnly && total % pieceSize === 0
      : total % pieceSize === 0 && options.difficulty !== 'easy';
  let solution = usePoly ? partitionFixedSizePolyominoes(rows, cols, pieceSize, rng) : null;
  if (
    !solution &&
    !usePoly &&
    options.pieceSize !== undefined &&
    options.pieceSize >= 2 &&
    total % options.pieceSize === 0
  ) {
    const exactRect = partitionRectangles(rows, cols, options.pieceSize, options.pieceSize, rng);
    if (exactRect.every((g) => g.length === options.pieceSize)) {
      solution = exactRect;
    }
  }
  if (!solution) {
    solution = partitionRectangles(rows, cols, 3, 6, rng);
  }
  // Ensure every pane has at least 2 cells so both sun and moon fit!
  if (solution.some((g) => g.length < 2)) {
    solution = partitionRectangles(rows, cols, 2, 6, rng);
  }
  if (solution.some((g) => g.length < 2)) {
    solution = fallbackNoSingletonRects(rows, cols);
  }

  const clues: Clue[] = [];
  for (const group of solution) {
    const copy = shuffleInPlace([...group], rng);
    clues.push({ r: copy[0].r, c: copy[0].c, kind: 'sun' });
    clues.push({ r: copy[1].r, c: copy[1].c, kind: 'moon' });
  }

  const boundaries = collectBoundaryWalls(rows, cols, solution);
  shuffleInPlace(boundaries, rng);
  const wallRatio = allowWalls ? 0.32 : 0.15;
  const walls = boundaries.slice(0, Math.floor(boundaries.length * wallRatio));

  return {
    id: options.id ?? `gen-sunmoon-${options.seed}`,
    difficulty: options.difficulty,
    titleVi: options.titleVi ?? 'Nhật Nguyệt Giao Hòa',
    titleEn: options.titleEn ?? 'Suns & Moons',
    rows,
    cols,
    walls,
    clues,
    rule: {
      type: 'sun_moon',
      rectOnly: options.rectOnly ?? !usePoly
    },
    solution
  };
}
