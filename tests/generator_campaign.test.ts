import { describe, expect, it, vi } from 'vitest';
import { computeStreak, getDailyPuzzle } from '../src/core/daily';
import { evaluateBoard } from '../src/core/evaluator';
import { canTileGridWithShape, generatePuzzle, type Difficulty, type RuleCategory } from '../src/core/generator';
import { canonicalShapeKey, coordKey, isAxisAlignedRectangle } from '../src/core/shapes';
import type { Pane, PuzzleDef } from '../src/core/types';
import {
  CAMPAIGN_SHORES,
  PUZZLES_PER_SHORE,
  TOTAL_CAMPAIGN_BOARDS,
  TOTAL_CAMPAIGN_SHORES,
  getPuzzleById
} from '../src/data/campaign';

function assertValidPuzzle(puzzle: PuzzleDef): void {
  expect(puzzle.rows).toBeGreaterThanOrEqual(3);
  expect(puzzle.cols).toBeGreaterThanOrEqual(3);
  expect(puzzle.solution.length).toBeGreaterThan(0);

  // Verify exact partition of rows * cols
  const covered = new Set<string>();
  for (const group of puzzle.solution) {
    expect(group.length).toBeGreaterThan(0);
    for (const c of group) {
      expect(c.r).toBeGreaterThanOrEqual(0);
      expect(c.r).toBeLessThan(puzzle.rows);
      expect(c.c).toBeGreaterThanOrEqual(0);
      expect(c.c).toBeLessThan(puzzle.cols);
      const k = coordKey(c);
      expect(covered.has(k)).toBe(false);
      covered.add(k);
    }
  }
  expect(covered.size).toBe(puzzle.rows * puzzle.cols);

  // Verify evaluateBoard confirms solved
  const panes: Pane[] = puzzle.solution.map((cells, idx) => ({
    id: `sol-${idx}`,
    cells,
    colorIndex: idx % 6
  }));
  const evalRes = evaluateBoard(puzzle, panes);
  expect(evalRes.isSolved).toBe(true);

  // For shape_palette / shape_quota boards, prove >= 2 distinct shapes in solution
  if (puzzle.rule.type === 'shape_palette' || puzzle.rule.type === 'shape_quota') {
    const distinctShapes = new Set(puzzle.solution.map((g) => canonicalShapeKey(g, true)));
    expect(distinctShapes.size).toBeGreaterThanOrEqual(2);
  }

  // For freeform_mix boards, prove at least one pane is non-rectangular
  if (puzzle.rule.type === 'freeform_mix') {
    const emptyWalls = new Set<string>();
    expect(puzzle.solution.some((g) => !isAxisAlignedRectangle(g, emptyWalls))).toBe(true);
  }

  // For one_shape boards, prove ONLY ONE candidate can tile the grid
  if (puzzle.rule.type === 'one_shape') {
    const solvableCandidates = puzzle.rule.candidates.filter((cand) =>
      canTileGridWithShape(puzzle.rows, puzzle.cols, puzzle.walls, cand.cells, puzzle.rule.type === 'one_shape' ? puzzle.rule.allowFlip : true)
    );
    expect(solvableCandidates).toHaveLength(1);
  }
}

describe('Slice D: Generator, Daily Glass & 1,200-Level (80-Shore) Campaign Solvability Audit', () => {
  it('generates solvable Endless puzzles across all 8 rule types, difficulties (including 4★ master & 9x9), sizes, walls, and variants', () => {
    const types: RuleCategory[] = [
      'number_rect',
      'shape_fixed',
      'one_shape',
      'star',
      'sun_moon',
      'shape_palette',
      'shape_quota',
      'freeform_mix'
    ];
    const difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'master'];
    const emptyWalls = new Set<string>();

    // Default auto-sized Endless boards across all 8 rule types & 4 difficulties
    for (const ruleType of types) {
      for (let i = 0; i < difficulties.length; i++) {
        const puzzle = generatePuzzle({
          ruleType,
          difficulty: difficulties[i],
          seed: 1000 + i * 37 + ruleType.length * 13
        });
        expect(puzzle.difficulty).toBe(difficulties[i]);
        assertValidPuzzle(puzzle);
        if (ruleType === 'shape_palette' || ruleType === 'shape_quota') {
          const distinctShapes = new Set(puzzle.solution.map((g) => canonicalShapeKey(g, true)));
          expect(distinctShapes.size).toBeGreaterThanOrEqual(2);
        }
        if (ruleType === 'freeform_mix') {
          expect(puzzle.solution.some((g) => !isAxisAlignedRectangle(g, emptyWalls))).toBe(true);
        }
      }
    }

    // Explicit Sheet sizes (4x4 .. 9x9) x allowWalls (true/false) across all 8 rule types
    const sizes: [number, number][] = [
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
      [8, 8],
      [9, 9]
    ];
    for (const ruleType of types) {
      for (const [rows, cols] of sizes) {
        for (const allowWalls of [false, true]) {
          const puzzle = generatePuzzle({
            ruleType,
            difficulty: rows >= 9 ? 'master' : rows >= 6 ? 'hard' : rows === 5 ? 'medium' : 'easy',
            rows,
            cols,
            allowWalls,
            seed: 5000 + rows * 101 + cols * 31 + (allowWalls ? 7 : 0) + ruleType.length * 19
          });
          assertValidPuzzle(puzzle);
          if (ruleType === 'shape_fixed' || ruleType === 'one_shape') {
            // Never fall back to 1x1 panes on indivisible sizes (5x5 / 7x7)
            expect(puzzle.solution.every((g) => g.length >= 2)).toBe(true);
            expect(puzzle.rows).toBeGreaterThanOrEqual(4);
            expect(puzzle.cols).toBeGreaterThanOrEqual(4);
          }
          if (ruleType === 'shape_palette' || ruleType === 'shape_quota') {
            const distinctShapes = new Set(puzzle.solution.map((g) => canonicalShapeKey(g, true)));
            expect(distinctShapes.size).toBeGreaterThanOrEqual(2);
          }
          if (ruleType === 'freeform_mix') {
            expect(puzzle.solution.some((g) => !isAxisAlignedRectangle(g, emptyWalls))).toBe(true);
          }
          if (ruleType === 'number_rect' && !allowWalls) {
            expect(puzzle.walls).toHaveLength(0);
          }
        }
      }
    }

    // rectOnly, pieceSize, and maxArea variants
    const starRect = generatePuzzle({
      ruleType: 'star',
      difficulty: 'medium',
      rows: 6,
      cols: 6,
      pieceSize: 4,
      rectOnly: true,
      allowWalls: true,
      seed: 9101
    });
    assertValidPuzzle(starRect);
    expect(starRect.rule.type).toBe('star');
    if (starRect.rule.type === 'star') {
      expect(starRect.rule.rectOnly).toBe(true);
      expect(starRect.rule.pieceSize).toBe(4);
    }

    const starPoly = generatePuzzle({
      ruleType: 'star',
      difficulty: 'hard',
      rows: 6,
      cols: 6,
      pieceSize: 4,
      rectOnly: false,
      allowWalls: true,
      seed: 9102
    });
    assertValidPuzzle(starPoly);
    if (starPoly.rule.type === 'star') {
      expect(starPoly.rule.rectOnly).toBe(false);
    }

    const sunMoonRect = generatePuzzle({
      ruleType: 'sun_moon',
      difficulty: 'medium',
      rows: 6,
      cols: 6,
      pieceSize: 4,
      rectOnly: true,
      allowWalls: true,
      seed: 9103
    });
    assertValidPuzzle(sunMoonRect);
    expect(sunMoonRect.rule.type).toBe('sun_moon');
    if (sunMoonRect.rule.type === 'sun_moon') {
      expect(sunMoonRect.rule.rectOnly).toBe(true);
    }

    const pentominoFixed = generatePuzzle({
      ruleType: 'shape_fixed',
      difficulty: 'medium',
      rows: 5,
      cols: 5,
      pieceSize: 5,
      allowWalls: true,
      seed: 9104
    });
    assertValidPuzzle(pentominoFixed);
    expect(pentominoFixed.rows).toBe(5);
    expect(pentominoFixed.cols).toBe(5);
    expect(pentominoFixed.solution.every((g) => g.length === 5)).toBe(true);

    const largeNumberRect = generatePuzzle({
      ruleType: 'number_rect',
      difficulty: 'hard',
      rows: 8,
      cols: 8,
      maxArea: 12,
      allowWalls: true,
      seed: 9105
    });
    assertValidPuzzle(largeNumberRect);
  });

  it('verifies all 1,200 Campaign puzzles across 80 Shores are 100% solvable, one-shape unique, follow the 1★–4★ wave curve, and interleave multi-shape boards', () => {
    expect(TOTAL_CAMPAIGN_SHORES).toBe(80);
    expect(PUZZLES_PER_SHORE).toBe(15);
    expect(TOTAL_CAMPAIGN_BOARDS).toBe(1200);
    expect(CAMPAIGN_SHORES).toHaveLength(80);
    let total = 0;

    const earlyMultiCounts = { shape_palette: 0, shape_quota: 0, freeform_mix: 0 };
    const lateMultiCounts = { shape_palette: 0, shape_quota: 0, freeform_mix: 0 };
    const ruleSet = new Set<RuleCategory>();

    for (let sIdx = 0; sIdx < CAMPAIGN_SHORES.length; sIdx++) {
      const shore = CAMPAIGN_SHORES[sIdx];
      expect(shore.id).toBe(sIdx + 1);
      expect(shore.unlockRequired).toBe(sIdx === 0 ? 0 : 8);
      expect(shore.primaryRule).toBeDefined();
      expect(shore.puzzleIds).toHaveLength(15);
      expect(shore.puzzles).toHaveLength(15);
      expect(shore.puzzles[0].rule.type).toBe(shore.primaryRule);

      let hasMaster = false;
      let hasHard = false;
      let hasMedium = false;

      for (let pIdx = 0; pIdx < shore.puzzles.length; pIdx++) {
        const puzzle = shore.puzzles[pIdx];
        expect(puzzle.id).toBe(`shore-${shore.id}-${pIdx + 1}`);
        expect(shore.puzzleIds![pIdx]).toBe(puzzle.id);
        expect(puzzle.shoreId).toBe(shore.id);
        expect(puzzle.indexInShore).toBe(pIdx);
        expect(puzzle.difficulty).toBeDefined();
        ruleSet.add(puzzle.rule.type);
        if (pIdx < 2) {
          expect(['easy', 'medium']).toContain(puzzle.difficulty);
        } else {
          expect(['medium', 'hard', 'master']).toContain(puzzle.difficulty);
          if (puzzle.difficulty === 'medium') hasMedium = true;
          if (puzzle.difficulty === 'hard') hasHard = true;
          if (puzzle.difficulty === 'master') hasMaster = true;
        }
        assertValidPuzzle(puzzle);

        if (
          puzzle.rule.type === 'shape_palette' ||
          puzzle.rule.type === 'shape_quota' ||
          puzzle.rule.type === 'freeform_mix'
        ) {
          if (sIdx < 16) earlyMultiCounts[puzzle.rule.type]++;
          else lateMultiCounts[puzzle.rule.type]++;
        }

        total++;
      }

      expect(hasMedium).toBe(true);
      expect(hasHard).toBe(true);
      expect(hasMaster).toBe(true);
    }
    expect(total).toBe(1200);
    expect(ruleSet.size).toBe(8);

    // Multi-shape puzzles must be interleaved across both Shores 1–16 and Shores 17–80
    expect(earlyMultiCounts.shape_palette).toBeGreaterThan(0);
    expect(earlyMultiCounts.shape_quota).toBeGreaterThan(0);
    expect(earlyMultiCounts.freeform_mix).toBeGreaterThan(0);
    expect(lateMultiCounts.shape_palette).toBeGreaterThan(0);
    expect(lateMultiCounts.shape_quota).toBeGreaterThan(0);
    expect(lateMultiCounts.freeform_mix).toBeGreaterThan(0);

    // Every puzzle in Shore 3 (One-Shape Hollow) and Shore 8 (Mirror Strait) must genuinely use one_shape with >= 2 candidates
    for (const shoreIndex of [2, 7]) {
      for (const p of CAMPAIGN_SHORES[shoreIndex].puzzles) {
        expect(p.rule.type).toBe('one_shape');
        if (p.rule.type === 'one_shape') {
          expect(p.rule.candidates.length).toBeGreaterThanOrEqual(2);
        }
      }
    }

    // Fast-path lookup works across early, mid, and late shores
    expect(getPuzzleById('shore-1-1')?.id).toBe('shore-1-1');
    expect(getPuzzleById('shore-40-15')?.id).toBe('shore-40-15');
    expect(getPuzzleById('shore-80-15')?.id).toBe('shore-80-15');
    expect(getPuzzleById('shore-81-1')).toBeUndefined();
  });

  it('cold-imports Campaign in < 300ms with primaryRule populated lazily, and hydrates all 80 Shores (1,200 puzzles) within < 8000ms budget', async () => {
    vi.resetModules();
    const importStart = performance.now();
    const mod = await import('../src/data/campaign');
    const coldImportMs = performance.now() - importStart;
    expect(mod.TOTAL_CAMPAIGN_SHORES).toBe(80);
    expect(mod.TOTAL_CAMPAIGN_BOARDS).toBe(1200);
    expect(mod.CAMPAIGN_SHORES).toHaveLength(80);
    expect(coldImportMs).toBeLessThan(300);

    // Inspect metadata (primaryRule & puzzleIds) WITHOUT touching shore.puzzles getter
    for (let i = 0; i < mod.CAMPAIGN_SHORES.length; i++) {
      const shore = mod.CAMPAIGN_SHORES[i];
      const puzzlesDescriptor = Object.getOwnPropertyDescriptor(shore, 'puzzles');
      expect(typeof puzzlesDescriptor?.get).toBe('function');
      expect(shore.primaryRule).toBeDefined();
      expect(shore.puzzleIds).toHaveLength(15);
      expect(shore.puzzleIds![0]).toBe(`shore-${i + 1}-1`);
    }

    const hydrateStart = performance.now();
    let hydratedCount = 0;
    for (const shore of mod.CAMPAIGN_SHORES) {
      hydratedCount += shore.puzzles.length;
    }
    const hydrateMs = performance.now() - hydrateStart;
    expect(hydratedCount).toBe(1200);
    expect(hydrateMs).toBeLessThan(8000);
  });

  it('generates 30 consecutive Daily Glass puzzles (including Sunday master) and calculates Streak accurately', () => {
    let sawMaster = false;
    for (let day = 1; day <= 30; day++) {
      const dd = String(day).padStart(2, '0');
      const puzzle = getDailyPuzzle(`2026-12-${dd}`);
      if (puzzle.difficulty === 'master') sawMaster = true;
      assertValidPuzzle(puzzle);
    }
    expect(sawMaster).toBe(true);

    expect(computeStreak([], '2026-12-16')).toBe(0);
    expect(computeStreak(['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-16')).toBe(3);
    // Still preserves streak if yesterday is completed and today isn't yet
    expect(computeStreak(['2026-12-14', '2026-12-15'], '2026-12-16')).toBe(2);
    // Broken streak
    expect(computeStreak(['2026-12-12', '2026-12-13'], '2026-12-16')).toBe(0);
  });

  it('handles rectangular Endless sizes (4x6, 5x8, 6x8, 7x8) across all 8 rule types without singletons or stalls', () => {
    const types: RuleCategory[] = [
      'number_rect',
      'shape_fixed',
      'one_shape',
      'star',
      'sun_moon',
      'shape_palette',
      'shape_quota',
      'freeform_mix'
    ];
    const rectSizes: [number, number][] = [
      [4, 6],
      [5, 8],
      [6, 8],
      [7, 8]
    ];

    for (const ruleType of types) {
      for (const [rows, cols] of rectSizes) {
        for (const allowWalls of [false, true]) {
          const t0 = performance.now();
          const puzzle = generatePuzzle({
            ruleType,
            difficulty: 'hard',
            rows,
            cols,
            allowWalls,
            seed: 7000 + rows * 41 + cols * 17 + (allowWalls ? 3 : 0) + ruleType.length * 11
          });
          expect(performance.now() - t0).toBeLessThan(500);
          assertValidPuzzle(puzzle);
          if (ruleType === 'sun_moon' || ruleType === 'shape_fixed' || ruleType === 'one_shape') {
            expect(puzzle.solution.every((g) => g.length >= 2)).toBe(true);
          }
        }
      }
    }
  });
});
