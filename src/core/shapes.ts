import type { Coord, ShapeTemplate } from './types';

export function coordKey(c: Coord): string {
  return `${c.r},${c.c}`;
}

export function wallKeyBetween(a: Coord, b: Coord): string {
  const dr = Math.abs(a.r - b.r);
  const dc = Math.abs(a.c - b.c);
  if (dr + dc !== 1) {
    throw new Error(`Cells (${a.r},${a.c}) and (${b.r},${b.c}) are not orthogonal neighbors`);
  }
  if (dr === 1) {
    return `h:${Math.min(a.r, b.r)},${a.c}`;
  }
  return `v:${a.r},${Math.min(a.c, b.c)}`;
}

export function areAdjacentOpen(a: Coord, b: Coord, wallSet: ReadonlySet<string>): boolean {
  const dr = Math.abs(a.r - b.r);
  const dc = Math.abs(a.c - b.c);
  if (dr + dc !== 1) return false;
  return !wallSet.has(wallKeyBetween(a, b));
}

export function hasNoInternalWall(cells: Coord[], wallSet: ReadonlySet<string>): boolean {
  if (cells.length <= 1 || wallSet.size === 0) return true;
  const cellSet = new Set(cells.map(coordKey));
  for (const cell of cells) {
    const right: Coord = { r: cell.r, c: cell.c + 1 };
    if (cellSet.has(coordKey(right)) && wallSet.has(wallKeyBetween(cell, right))) {
      return false;
    }
    const down: Coord = { r: cell.r + 1, c: cell.c };
    if (cellSet.has(coordKey(down)) && wallSet.has(wallKeyBetween(cell, down))) {
      return false;
    }
  }
  return true;
}

export function isConnectedRespectingWalls(
  cells: Coord[],
  wallSet: ReadonlySet<string>
): boolean {
  if (cells.length === 0) return false;
  if (cells.length === 1) return true;

  const byKey = new Map<string, Coord>();
  for (const cell of cells) {
    byKey.set(coordKey(cell), cell);
  }
  if (byKey.size !== cells.length) return false;

  const visited = new Set<string>();
  const queue: Coord[] = [cells[0]];
  visited.add(coordKey(cells[0]));

  const dirs: Coord[] = [
    { r: -1, c: 0 },
    { r: 1, c: 0 },
    { r: 0, c: -1 },
    { r: 0, c: 1 }
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const next: Coord = { r: cur.r + d.r, c: cur.c + d.c };
      const k = coordKey(next);
      if (byKey.has(k) && !visited.has(k) && areAdjacentOpen(cur, next, wallSet)) {
        visited.add(k);
        queue.push(next);
      }
    }
  }

  return visited.size === cells.length;
}

export function isAxisAlignedRectangle(
  cells: Coord[],
  wallSet: ReadonlySet<string>
): boolean {
  if (cells.length === 0) return false;
  const unique = new Set(cells.map(coordKey));
  if (unique.size !== cells.length) return false;

  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const cell of cells) {
    if (cell.r < minR) minR = cell.r;
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c < minC) minC = cell.c;
    if (cell.c > maxC) maxC = cell.c;
  }

  const expectedArea = (maxR - minR + 1) * (maxC - minC + 1);
  if (expectedArea !== cells.length) return false;

  return isConnectedRespectingWalls(cells, wallSet) && hasNoInternalWall(cells, wallSet);
}

function normalizeAndSerialize(coords: Coord[]): string {
  let minR = Infinity;
  let minC = Infinity;
  for (const p of coords) {
    if (p.r < minR) minR = p.r;
    if (p.c < minC) minC = p.c;
  }
  const shifted = coords
    .map((p) => ({ r: p.r - minR, c: p.c - minC }))
    .sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
  return shifted.map((p) => `${p.r},${p.c}`).join('|');
}

function rotate90(coords: Coord[]): Coord[] {
  return coords.map((p) => ({ r: p.c, c: -p.r }));
}

function reflectX(coords: Coord[]): Coord[] {
  return coords.map((p) => ({ r: p.r, c: -p.c }));
}

export function normalizeCoords(coords: Coord[]): Coord[] {
  let minR = Infinity;
  let minC = Infinity;
  for (const p of coords) {
    if (p.r < minR) minR = p.r;
    if (p.c < minC) minC = p.c;
  }
  return coords
    .map((p) => ({ r: p.r - minR, c: p.c - minC }))
    .sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
}

export function getShapeOrientations(cells: Coord[], allowFlip: boolean): Coord[][] {
  const seen = new Set<string>();
  const result: Coord[][] = [];

  const bases = allowFlip ? [cells, reflectX(cells)] : [cells];
  for (const base of bases) {
    let cur = base;
    for (let i = 0; i < 4; i++) {
      const key = normalizeAndSerialize(cur);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(normalizeCoords(cur));
      }
      cur = rotate90(cur);
    }
  }
  return result;
}

export function canonicalShapeKey(cells: Coord[], allowFlip: boolean): string {
  if (cells.length === 0) return '';
  let best = '';
  const bases = allowFlip ? [cells, reflectX(cells)] : [cells];
  for (const base of bases) {
    let cur = base;
    for (let i = 0; i < 4; i++) {
      const key = normalizeAndSerialize(cur);
      if (best === '' || key < best) {
        best = key;
      }
      cur = rotate90(cur);
    }
  }
  return best;
}

export const SHAPE_TEMPLATES: Record<string, ShapeTemplate> = {
  I2: {
    id: 'I2',
    labelVi: 'Thanh 2 ô',
    labelEn: 'Domino (I2)',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 }
    ]
  },
  I3: {
    id: 'I3',
    labelVi: 'Thanh 3 ô',
    labelEn: 'Bar 3 (I3)',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 }
    ]
  },
  L3: {
    id: 'L3',
    labelVi: 'Góc L3',
    labelEn: 'Corner L3',
    cells: [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ]
  },
  I4: {
    id: 'I4',
    labelVi: 'Thanh 4 ô',
    labelEn: 'Bar 4 (I4)',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 }
    ]
  },
  O4: {
    id: 'O4',
    labelVi: 'Khối vuông 2×2',
    labelEn: 'Square 2×2',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ]
  },
  L4: {
    id: 'L4',
    labelVi: 'Chữ L4',
    labelEn: 'L-Shape (L4)',
    cells: [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 2, c: 1 }
    ]
  },
  T4: {
    id: 'T4',
    labelVi: 'Chữ T4',
    labelEn: 'T-Shape (T4)',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 1 }
    ]
  },
  S4: {
    id: 'S4',
    labelVi: 'Zíc-zắc S4',
    labelEn: 'Skew (S4)',
    cells: [
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ]
  },
  L5: {
    id: 'L5',
    labelVi: 'Chữ L5',
    labelEn: 'Long L5',
    cells: [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 3, c: 0 },
      { r: 3, c: 1 }
    ]
  },
  P5: {
    id: 'P5',
    labelVi: 'Khối P5',
    labelEn: 'P-Pentomino',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 2, c: 0 }
    ]
  },
  T5: {
    id: 'T5',
    labelVi: 'Chữ T5',
    labelEn: 'T-Pentomino',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 1 },
      { r: 2, c: 1 }
    ]
  },
  U5: {
    id: 'U5',
    labelVi: 'Chữ U5',
    labelEn: 'U-Pentomino',
    cells: [
      { r: 0, c: 0 },
      { r: 0, c: 2 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 1, c: 2 }
    ]
  },
  V5: {
    id: 'V5',
    labelVi: 'Chữ V5',
    labelEn: 'Corner V5',
    cells: [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 2, c: 2 }
    ]
  },
  W5: {
    id: 'W5',
    labelVi: 'Bậc thang W5',
    labelEn: 'Stair W5',
    cells: [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 2, c: 1 },
      { r: 2, c: 2 }
    ]
  }
};
