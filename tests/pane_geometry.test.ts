import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPaneSvgPath, extractPaneLoops } from '../src/core/paneGeometry';
import type { Coord } from '../src/core/types';

interface ParsedArc {
  rx: number;
  ry: number;
  xRot: number;
  largeArc: number;
  sweep: number;
  x: number;
  y: number;
}

function parseArcs(pathD: string): ParsedArc[] {
  const arcs: ParsedArc[] = [];
  const regex = /A\s+([0-9.+-]+),([0-9.+-]+)\s+([0-9.+-]+)\s+([01])\s+([01])\s+([0-9.+-]+),([0-9.+-]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pathD)) !== null) {
    arcs.push({
      rx: Number(match[1]),
      ry: Number(match[2]),
      xRot: Number(match[3]),
      largeArc: Number(match[4]),
      sweep: Number(match[5]),
      x: Number(match[6]),
      y: Number(match[7])
    });
  }
  return arcs;
}

describe('Pane Geometry: Concentric SVG Path & Loop Extraction', () => {
  it('returns empty loops/path for empty cells and deduplicates duplicate coordinates', () => {
    expect(extractPaneLoops([])).toEqual([]);
    expect(buildPaneSvgPath([])).toBe('');

    const uniqueCells: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 }
    ];
    const duplicatedCells: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 0, c: 1 }
    ];

    expect(extractPaneLoops(duplicatedCells)).toEqual(extractPaneLoops(uniqueCells));
    expect(buildPaneSvgPath(duplicatedCells)).toBe(buildPaneSvgPath(uniqueCells));
  });

  it('extracts simplified loops and builds convex arcs for single cell and 2x2 rectangle', () => {
    const single = [{ r: 1, c: 2 }];
    const singleLoops = extractPaneLoops(single, 100);
    expect(singleLoops).toHaveLength(1);
    expect(singleLoops[0]).toHaveLength(4);

    const singlePath = buildPaneSvgPath(single, { cellSize: 100, inset: 3, convexRadius: 16 });
    const singleArcs = parseArcs(singlePath);
    expect(singleArcs).toHaveLength(4);
    expect(singleArcs.every((a) => a.sweep === 1 && a.rx === 16 && a.ry === 16)).toBe(true);

    const rect2x2: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    const rectLoops = extractPaneLoops(rect2x2, 100);
    expect(rectLoops).toHaveLength(1);
    expect(rectLoops[0]).toHaveLength(4);

    const rectPath = buildPaneSvgPath(rect2x2, { cellSize: 100, inset: 3, convexRadius: 16 });
    const rectArcs = parseArcs(rectPath);
    expect(rectArcs).toHaveLength(4);
    expect(rectArcs.every((a) => a.sweep === 1 && a.rx === 16 && a.ry === 16)).toBe(true);
  });

  it('produces both convex and concave concentric arcs for L4, T4, and U5 shapes', () => {
    const shapes: { name: string; cells: Coord[]; expectedVertices: number; convexCount: number; concaveCount: number }[] = [
      {
        name: 'L4',
        cells: [
          { r: 0, c: 0 },
          { r: 1, c: 0 },
          { r: 2, c: 0 },
          { r: 2, c: 1 }
        ],
        expectedVertices: 6,
        convexCount: 5,
        concaveCount: 1
      },
      {
        name: 'T4',
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 1, c: 1 }
        ],
        expectedVertices: 8,
        convexCount: 6,
        concaveCount: 2
      },
      {
        name: 'U5',
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 2 },
          { r: 1, c: 0 },
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ],
        expectedVertices: 8,
        convexCount: 6,
        concaveCount: 2
      }
    ];

    const inset = 3;
    const convexRadius = 16;
    const expectedConcaveRadius = convexRadius + 2 * inset;

    for (const s of shapes) {
      const loops = extractPaneLoops(s.cells, 100);
      expect(loops, `${s.name} loop count`).toHaveLength(1);
      expect(loops[0], `${s.name} simplified vertex count`).toHaveLength(s.expectedVertices);

      const d = buildPaneSvgPath(s.cells, { cellSize: 100, inset, convexRadius });
      const arcs = parseArcs(d);
      const convexArcs = arcs.filter((a) => a.sweep === 1);
      const concaveArcs = arcs.filter((a) => a.sweep === 0);

      expect(convexArcs, `${s.name} convex arcs`).toHaveLength(s.convexCount);
      expect(concaveArcs, `${s.name} concave arcs`).toHaveLength(s.concaveCount);
      expect(convexArcs.every((a) => a.rx === convexRadius && a.ry === convexRadius)).toBe(true);
      expect(
        concaveArcs.every((a) => a.rx === expectedConcaveRadius && a.ry === expectedConcaveRadius)
      ).toBe(true);
    }
  });

  it('handles 3x3 ring with 1x1 hole as multi-loop M ... Z M ... Z path', () => {
    const ring: Coord[] = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 1 && c === 1) continue;
        ring.push({ r, c });
      }
    }

    const loops = extractPaneLoops(ring, 100);
    expect(loops).toHaveLength(2);
    expect(loops.every((l) => l.length === 4)).toBe(true);

    const d = buildPaneSvgPath(ring, { cellSize: 100, inset: 3, convexRadius: 16 });
    expect(d.match(/M\s+/g)?.length).toBe(2);
    expect(d.match(/\bZ\b/g)?.length).toBe(2);

    const arcs = parseArcs(d);
    expect(arcs.filter((a) => a.sweep === 1)).toHaveLength(4);
    expect(arcs.filter((a) => a.sweep === 0)).toHaveLength(4);
  });

  it('separates diagonally touching cells at pinch vertex without self-crossing', () => {
    const diag: Coord[] = [
      { r: 0, c: 0 },
      { r: 1, c: 1 }
    ];

    const loops = extractPaneLoops(diag, 100);
    expect(loops).toHaveLength(2);
    expect(loops[0]).toHaveLength(4);
    expect(loops[1]).toHaveLength(4);

    // Each loop encloses a 100x100 cell disjointly
    const loopBounds = loops.map((loop) => ({
      minX: Math.min(...loop.map((p) => p.x)),
      maxX: Math.max(...loop.map((p) => p.x)),
      minY: Math.min(...loop.map((p) => p.y)),
      maxY: Math.max(...loop.map((p) => p.y))
    }));
    expect(loopBounds).toContainEqual({ minX: 0, maxX: 100, minY: 0, maxY: 100 });
    expect(loopBounds).toContainEqual({ minX: 100, maxX: 200, minY: 100, maxY: 200 });

    const d = buildPaneSvgPath(diag, { cellSize: 100, inset: 3, convexRadius: 16 });
    expect(d.match(/M\s+/g)?.length).toBe(2);
    expect(d.match(/\bZ\b/g)?.length).toBe(2);
    const arcs = parseArcs(d);
    expect(arcs).toHaveLength(8);
    expect(arcs.every((a) => a.sweep === 1)).toBe(true);
  });

  it('enforces concentric rConcave = rConvex + 2 * inset and clamps safely on small cellSize', () => {
    const l4: Coord[] = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 2, c: 1 }
    ];

    // Custom unclamped parameters
    const customD = buildPaneSvgPath(l4, { cellSize: 100, inset: 5, convexRadius: 12 });
    const customArcs = parseArcs(customD);
    const customConvex = customArcs.filter((a) => a.sweep === 1);
    const customConcave = customArcs.filter((a) => a.sweep === 0);
    expect(customConvex.every((a) => a.rx === 12)).toBe(true);
    expect(customConcave.every((a) => a.rx === 12 + 2 * 5)).toBe(true);

    // Small cellSize on 1x1 cell: every post-inset edge is 20 - 2*3 = 14, so all 4 arcs clamp <= 7
    const smallSingleD = buildPaneSvgPath([{ r: 0, c: 0 }], { cellSize: 20, inset: 3, convexRadius: 16 });
    const smallSingleArcs = parseArcs(smallSingleD);
    expect(smallSingleArcs).toHaveLength(4);
    for (const arc of smallSingleArcs) {
      expect(arc.rx).toBeGreaterThan(0);
      expect(arc.rx).toBeLessThanOrEqual((20 - 2 * 3) * 0.5);
      expect(arc.rx).toBe(arc.ry);
    }

    // Small cellSize on L4: 4 tip corners adjacent to 14-unit edges clamp <= 7; concave/outer corners remain positive & non-inverted
    const smallL4D = buildPaneSvgPath(l4, { cellSize: 20, inset: 3, convexRadius: 16 });
    const smallL4Arcs = parseArcs(smallL4D);
    expect(smallL4Arcs).toHaveLength(6);
    expect(smallL4Arcs.filter((arc) => arc.rx <= (20 - 2 * 3) * 0.5)).toHaveLength(4);
    for (const arc of smallL4Arcs) {
      expect(arc.rx).toBeGreaterThan(0);
      expect(arc.rx).toBeLessThanOrEqual(16);
      expect(arc.rx).toBe(arc.ry);
    }

    // Invariant 0 <= inset < cellSize / 2
    expect(() => buildPaneSvgPath(l4, { cellSize: 100, inset: -1 })).toThrow(RangeError);
    expect(() => buildPaneSvgPath(l4, { cellSize: 100, inset: 50 })).toThrow(RangeError);
    expect(() => buildPaneSvgPath(l4, { cellSize: 100, inset: 55 })).toThrow(RangeError);
    expect(() => buildPaneSvgPath(l4, { cellSize: 0, inset: 0 })).toThrow(RangeError);
  });

  it('keeps src/core/paneGeometry.ts pure with zero DOM or Capacitor imports', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/core/paneGeometry.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]@capacitor\//);
    expect(src).not.toMatch(/\b(window|document|HTMLElement|SVGElement)\b/);
  });

  it('produces valid finite non-inverted arcs across all 511 3x3 subsets, 1x12 bars, 4x4 checkerboard, and extreme insets', () => {
    const extremeConfigs = [
      { cellSize: 10, inset: 0, convexRadius: 0 },
      { cellSize: 10, inset: 4.9, convexRadius: 16 },
      { cellSize: 100, inset: 0.01, convexRadius: 16 },
      { cellSize: 100, inset: 49.9, convexRadius: 16 },
      { cellSize: 200, inset: 6, convexRadius: 32 }
    ];

    const checkPath = (cells: Coord[], opts: { cellSize: number; inset: number; convexRadius: number }) => {
      const loops = extractPaneLoops(cells, opts.cellSize);
      const d = buildPaneSvgPath(cells, opts);
      expect(d).not.toMatch(/NaN|Infinity|undefined/);
      expect(d.match(/\bM\s+/g)?.length ?? 0).toBe(loops.length);
      expect(d.match(/\bZ\b/g)?.length ?? 0).toBe(loops.length);

      const arcs = parseArcs(d);
      for (const arc of arcs) {
        expect(arc.rx).toBeGreaterThan(0);
        expect(arc.ry).toBe(arc.rx);
        expect(arc.xRot).toBe(0);
        expect(arc.largeArc).toBe(0);
        expect(Number.isFinite(arc.x)).toBe(true);
        expect(Number.isFinite(arc.y)).toBe(true);
      }
    };

    // All 511 non-empty 3x3 cell subsets (covers holes, pinches, disjoint islands, L/T/S/P/U)
    for (let mask = 1; mask < 512; mask++) {
      const cells: Coord[] = [];
      for (let bit = 0; bit < 9; bit++) {
        if (mask & (1 << bit)) cells.push({ r: Math.floor(bit / 3), c: bit % 3 });
      }
      for (const cfg of extremeConfigs) {
        checkPath(cells, cfg);
      }
    }

    // Thin 1x12 / 12x1 bars & 4x4 checkerboard
    const bar1x12 = Array.from({ length: 12 }, (_, c) => ({ r: 0, c }));
    const bar12x1 = Array.from({ length: 12 }, (_, r) => ({ r, c: 0 }));
    const checkerboard = Array.from({ length: 16 }, (_, i) => ({ r: Math.floor(i / 4), c: i % 4 })).filter(
      (p) => (p.r + p.c) % 2 === 0
    );
    for (const shape of [bar1x12, bar12x1, checkerboard]) {
      for (const cfg of extremeConfigs) {
        checkPath(shape, cfg);
      }
    }
  });
});
