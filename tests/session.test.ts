import { describe, expect, it } from 'vitest';
import {
  findFreeformBridgePath,
  getPuzzleDrawMode,
  PuzzleSession,
  type DrawMode
} from '../src/core/session';
import { canonicalShapeKey, coordKey, SHAPE_TEMPLATES } from '../src/core/shapes';
import type { PuzzleDef, RuleCard } from '../src/core/types';

function makeSamplePuzzle(): PuzzleDef {
  return {
    id: 'session-test',
    titleVi: 'Mẫu',
    titleEn: 'Sample',
    rows: 2,
    cols: 3,
    walls: ['v:0,0'], // wall between (0,0) and (0,1)
    clues: [
      { r: 0, c: 0, kind: 'number', value: 2 },
      { r: 0, c: 2, kind: 'number', value: 4 }
    ],
    rule: { type: 'number_rect' },
    solution: [
      [
        { r: 0, c: 0 },
        { r: 1, c: 0 }
      ],
      [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 1, c: 1 },
        { r: 1, c: 2 }
      ]
    ]
  };
}

describe('Slice C: 1-Finger Drawing Session, Undo/Redo & Smart Hint', () => {
  it('draws a Pane via Bounding-Box Drag, clamps against Fixed Wall, shrinks on reverse drag, and avoids invalid 1x1 placement or accidental delete', () => {
    const session = new PuzzleSession(makeSamplePuzzle());

    session.startStroke({ r: 0, c: 0 });
    // Cannot cross wall v:0,0 from (0,0) to (0,1); stays clamped at 1x1
    expect(session.extendStroke({ r: 0, c: 1 })).toEqual({ action: 'blocked', clamped: true });
    expect(session.getDraftCells()).toEqual([{ r: 0, c: 0 }]);

    // Drag down to (1,0) forms 2x1 rectangle
    expect(session.extendStroke({ r: 1, c: 0 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 }
    ]);

    // Drag to (1,1) clamps full 2x2 box to valid 2x1 along wall v:0,0
    expect(session.extendStroke({ r: 1, c: 1 })).toEqual({ action: 'blocked', clamped: true });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 }
    ]);

    // Drag back to (0,0) shrinks to 1x1
    expect(session.extendStroke({ r: 0, c: 0 })).toEqual({ action: 'shrink', clamped: false });
    expect(session.getDraftCells()).toEqual([{ r: 0, c: 0 }]);

    // Ending stroke after shrinking back to invalid 1x1 returns noop (no invalid pane placed)
    expect(session.endStroke()).toEqual({ action: 'noop' });
    expect(session.getPanes()).toHaveLength(0);

    // Drag (0,0)->(1,0) and endStroke places valid pane
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 0 })).toEqual({ action: 'add', clamped: false });
    const res = session.endStroke();
    expect(res.action).toBe('place');
    expect(session.getPanes()).toHaveLength(1);
    expect(session.evaluate().paneStatuses[session.getPanes()[0].id].valid).toBe(true);

    // Dragging out from an existing pane and shrinking back to 1x1 must NOT delete it
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 0 }).action).toBe('add');
    expect(session.extendStroke({ r: 0, c: 0 }).action).toBe('shrink');
    expect(session.endStroke()).toEqual({ action: 'noop' });
    expect(session.getPanes()).toHaveLength(1);
  });

  it('deletes a placed Pane on single tap and supports infinite Undo/Redo', () => {
    const session = new PuzzleSession(makeSamplePuzzle());

    session.startStroke({ r: 0, c: 0 });
    session.extendStroke({ r: 1, c: 0 });
    session.endStroke();
    expect(session.getPanes()).toHaveLength(1);

    // Tap without dragging on existing pane deletes it
    session.startStroke({ r: 1, c: 0 });
    const del = session.endStroke();
    expect(del.action).toBe('delete');
    expect(session.getPanes()).toHaveLength(0);

    expect(session.undo()).toBe(true);
    expect(session.getPanes()).toHaveLength(1);

    expect(session.redo()).toBe(true);
    expect(session.getPanes()).toHaveLength(0);
  });

  it('Smart Hint removes invalid/non-solution Pane first, then reveals a solution Pane', () => {
    const session = new PuzzleSession(makeSamplePuzzle());

    // Place a wrong pane (0,1)-(1,1) size 2 with no clue
    session.startStroke({ r: 0, c: 1 });
    session.extendStroke({ r: 1, c: 1 });
    session.endStroke();
    expect(session.getPanes()).toHaveLength(1);

    const h1 = session.applyHint();
    expect(h1.kind).toBe('removed_invalid');
    expect(session.getPanes()).toHaveLength(0);

    const h2 = session.applyHint();
    expect(h2.kind).toBe('revealed_pane');
    const h3 = session.applyHint();
    expect(h3.kind).toBe('revealed_pane');
    expect(session.evaluate().isSolved).toBe(true);
  });
});

function makeGridPuzzle(
  rule: RuleCard,
  rows = 4,
  cols = 4,
  walls: string[] = [],
  clues: PuzzleDef['clues'] = []
): PuzzleDef {
  return {
    id: `test-${rule.type}`,
    titleVi: 'Thử nghiệm',
    titleEn: 'Test',
    rows,
    cols,
    walls,
    clues,
    rule,
    solution: []
  };
}

describe('R1–R4: Mode Dispatch, Bounding-Box Clamp, Additive Freeform & Bridge Path', () => {
  it.each<{ label: string; rule: RuleCard; expected: DrawMode }>([
    { label: 'number_rect', rule: { type: 'number_rect' }, expected: 'rect' },
    {
      label: 'shape_fixed',
      rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.T4, allowFlip: true },
      expected: 'freeform'
    },
    {
      label: 'one_shape',
      rule: { type: 'one_shape', candidates: [SHAPE_TEMPLATES.T4, SHAPE_TEMPLATES.L4], allowFlip: true },
      expected: 'freeform'
    },
    { label: 'star (default)', rule: { type: 'star', pieceSize: 4 }, expected: 'freeform' },
    { label: 'star (rectOnly: false)', rule: { type: 'star', pieceSize: 4, rectOnly: false }, expected: 'freeform' },
    { label: 'star (rectOnly: true)', rule: { type: 'star', pieceSize: 4, rectOnly: true }, expected: 'rect' },
    { label: 'sun_moon (default)', rule: { type: 'sun_moon', pieceSize: 4 }, expected: 'freeform' },
    { label: 'sun_moon (rectOnly: false)', rule: { type: 'sun_moon', pieceSize: 4, rectOnly: false }, expected: 'freeform' },
    { label: 'sun_moon (rectOnly: true)', rule: { type: 'sun_moon', pieceSize: 4, rectOnly: true }, expected: 'rect' }
  ])('R1: dispatches drawMode=$expected for $label', ({ rule, expected }) => {
    const puzzle = makeGridPuzzle(rule);
    expect(getPuzzleDrawMode(puzzle)).toBe(expected);
    const session = new PuzzleSession(puzzle);
    expect(session.drawMode).toBe(expected);
    expect(session.getDrawMode()).toBe(expected);
  });

  it('R1: supports multi-row bounding-box drag (2x2, 2x3), reverse-corner drag, real-time shrink, and equal-area axis flip', () => {
    const session = new PuzzleSession(makeGridPuzzle({ type: 'number_rect' }, 4, 4));

    // Forward multi-row drag: (0,0) -> (1,1) [2x2] -> (1,2) [2x3]
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 1 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toHaveLength(4);
    expect(session.extendStroke({ r: 1, c: 2 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 1, c: 2 }
    ]);

    // Real-time shrink back toward startCell
    expect(session.extendStroke({ r: 1, c: 1 })).toEqual({ action: 'shrink', clamped: false });
    expect(session.getDraftCells()).toHaveLength(4);
    expect(session.extendStroke({ r: 0, c: 0 })).toEqual({ action: 'shrink', clamped: false });
    expect(session.getDraftCells()).toEqual([{ r: 0, c: 0 }]);
    session.cancelStroke();

    // Reverse-corner drag: (2,2) -> (0,1) produces 3x2 in canonical row-major order
    session.startStroke({ r: 2, c: 2 });
    expect(session.extendStroke({ r: 0, c: 1 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 1 },
      { r: 1, c: 2 },
      { r: 2, c: 1 },
      { r: 2, c: 2 }
    ]);
    session.cancelStroke();

    // Equal-area axis flip: 2x1 <-> 1x2 returns action 'add' with changed cell set
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 0 })).toEqual({ action: 'add', clamped: false });
    expect(session.extendStroke({ r: 0, c: 1 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 }
    ]);
    expect(session.extendStroke({ r: 1, c: 0 })).toEqual({ action: 'add', clamped: false });
    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 }
    ]);
  });

  it('R2: clamps rect drag along Fixed Wall, applies Manhattan tie-breaker on equal max-area, and handles fully walled 1x1', () => {
    // 1. Vertical wall v:0,0: dragging (0,0) -> (2,1) clamps smoothly to 3x1
    const slideSession = new PuzzleSession(makeGridPuzzle({ type: 'number_rect' }, 4, 4, ['v:0,0']));
    slideSession.startStroke({ r: 0, c: 0 });
    expect(slideSession.extendStroke({ r: 2, c: 1 })).toEqual({ action: 'add', clamped: true });
    expect(slideSession.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 }
    ]);

    // 2. Equal-area tie-breaker: walls ['h:1,0', 'v:1,1', 'h:0,2'] allow max area 4 as 2x2 (1,1) or 1x4 (0,3)
    const tiePuzzle = makeGridPuzzle({ type: 'star', rectOnly: true }, 4, 4, ['h:1,0', 'v:1,1', 'h:0,2']);
    const tieSession = new PuzzleSession(tiePuzzle);

    // Toward (3,3): 1x4 has Manhattan dist |0-3|+|3-3|=3 vs 2x2 dist |1-3|+|1-3|=4 -> 1x4 wins
    tieSession.startStroke({ r: 0, c: 0 });
    expect(tieSession.extendStroke({ r: 3, c: 3 })).toEqual({ action: 'add', clamped: true });
    expect(tieSession.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 }
    ]);
    tieSession.cancelStroke();

    // Toward (3,2): 2x2 has area 4 vs 1x3 area 3 -> 2x2 wins
    tieSession.startStroke({ r: 0, c: 0 });
    expect(tieSession.extendStroke({ r: 3, c: 2 })).toEqual({ action: 'add', clamped: true });
    expect(tieSession.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ]);

    // 3. Fully walled 1x1 corner clamp
    const boxed = new PuzzleSession(makeGridPuzzle({ type: 'number_rect' }, 3, 3, ['v:0,0', 'h:0,0']));
    boxed.startStroke({ r: 0, c: 0 });
    expect(boxed.extendStroke({ r: 1, c: 1 })).toEqual({ action: 'blocked', clamped: true });
    expect(boxed.getDraftCells()).toEqual([{ r: 0, c: 0 }]);
  });

  it('R3: freeform brush adds T4/T5/U5/P5 across rows with noop on revisit, blocks wall straddling, allows valid 1x1 tap, and supports Undo/Redo/Clear/Hint', () => {
    const drawPoly = (
      session: PuzzleSession,
      steps: Array<{ r: number; c: number; expected: 'add' | 'noop' | 'blocked' }>
    ) => {
      session.startStroke(steps[0]);
      for (let i = 1; i < steps.length; i++) {
        const s = steps[i];
        expect(session.extendStroke({ r: s.r, c: s.c }).action).toBe(s.expected);
      }
    };

    // T4, T5, U5, P5 with back-sweeps returning noop and zero branch loss
    const polyCases = [
      {
        template: SHAPE_TEMPLATES.T4,
        steps: [
          { r: 0, c: 0, expected: 'add' as const },
          { r: 0, c: 1, expected: 'add' as const },
          { r: 0, c: 2, expected: 'add' as const },
          { r: 0, c: 1, expected: 'noop' as const },
          { r: 1, c: 1, expected: 'add' as const }
        ]
      },
      {
        template: SHAPE_TEMPLATES.T5,
        steps: [
          { r: 0, c: 0, expected: 'add' as const },
          { r: 0, c: 1, expected: 'add' as const },
          { r: 0, c: 2, expected: 'add' as const },
          { r: 0, c: 1, expected: 'noop' as const },
          { r: 1, c: 1, expected: 'add' as const },
          { r: 0, c: 1, expected: 'noop' as const },
          { r: 1, c: 1, expected: 'noop' as const },
          { r: 2, c: 1, expected: 'add' as const }
        ]
      },
      {
        template: SHAPE_TEMPLATES.U5,
        steps: [
          { r: 0, c: 0, expected: 'add' as const },
          { r: 1, c: 0, expected: 'add' as const },
          { r: 1, c: 1, expected: 'add' as const },
          { r: 1, c: 2, expected: 'add' as const },
          { r: 0, c: 2, expected: 'add' as const },
          { r: 1, c: 2, expected: 'noop' as const },
          { r: 1, c: 1, expected: 'noop' as const }
        ]
      },
      {
        template: SHAPE_TEMPLATES.P5,
        steps: [
          { r: 0, c: 0, expected: 'add' as const },
          { r: 0, c: 1, expected: 'add' as const },
          { r: 1, c: 1, expected: 'add' as const },
          { r: 1, c: 0, expected: 'add' as const },
          { r: 0, c: 0, expected: 'noop' as const },
          { r: 1, c: 0, expected: 'noop' as const },
          { r: 2, c: 0, expected: 'add' as const }
        ]
      }
    ];

    for (const tc of polyCases) {
      const session = new PuzzleSession(
        makeGridPuzzle({ type: 'shape_fixed', template: tc.template, allowFlip: true }, 4, 4)
      );
      drawPoly(session, tc.steps);
      const end = session.endStroke();
      expect(end.action).toBe('place');
      if (end.action === 'place') {
        expect(end.valid).toBe(true);
        expect(canonicalShapeKey(end.pane.cells, true)).toBe(
          canonicalShapeKey(tc.template.cells, true)
        );
      }
    }

    // Wall-straddling is still blocked in freeform mode
    const walled = new PuzzleSession(
      makeGridPuzzle({ type: 'shape_fixed', template: SHAPE_TEMPLATES.O4, allowFlip: false }, 3, 3, ['v:0,0'])
    );
    walled.startStroke({ r: 0, c: 0 });
    expect(walled.extendStroke({ r: 0, c: 1 }).action).toBe('blocked');
    expect(walled.extendStroke({ r: 1, c: 0 }).action).toBe('add');
    expect(walled.extendStroke({ r: 1, c: 1 }).action).toBe('add');
    // (0,1) shares an internal wall v:0,0 with (0,0) already in draft
    expect(walled.extendStroke({ r: 0, c: 1 }).action).toBe('blocked');

    // Single-tap valid 1x1 placement (star pieceSize=1) + Undo/Redo/Clear/Hint
    const tapPuzzle: PuzzleDef = {
      id: 'tap-1x1',
      titleVi: '1x1',
      titleEn: '1x1',
      rows: 1,
      cols: 2,
      walls: [],
      clues: [
        { r: 0, c: 0, kind: 'star' },
        { r: 0, c: 1, kind: 'star' }
      ],
      rule: { type: 'star', pieceSize: 1 },
      solution: [[{ r: 0, c: 0 }], [{ r: 0, c: 1 }]]
    };
    const tapSession = new PuzzleSession(tapPuzzle);
    tapSession.startStroke({ r: 0, c: 0 });
    const placed1 = tapSession.endStroke();
    expect(placed1.action).toBe('place');
    if (placed1.action === 'place') expect(placed1.valid).toBe(true);

    expect(tapSession.undo()).toBe(true);
    expect(tapSession.getPanes()).toHaveLength(0);
    expect(tapSession.redo()).toBe(true);
    expect(tapSession.getPanes()).toHaveLength(1);
    expect(tapSession.clearBoard()).toBe(true);
    expect(tapSession.getPanes()).toHaveLength(0);
    expect(tapSession.applyHint().kind).toBe('revealed_pane');
    expect(tapSession.applyHint().kind).toBe('revealed_pane');
    expect(tapSession.evaluate().isSolved).toBe(true);
  });

  it('R4: findFreeformBridgePath bridges diagonals, prefers existing draftCells via DP, avoids walls & internal walls, reports blockedAt, and handles multi-row sweeps', () => {
    const emptyWalls = new Set<string>();

    // 1. Diagonal 1-step bridge
    const diag = findFreeformBridgePath({ r: 0, c: 0 }, { r: 1, c: 1 }, [{ r: 0, c: 0 }], emptyWalls, 4, 4);
    expect(diag.blockedAt).toBeNull();
    expect(diag.path).toHaveLength(2);
    expect(diag.path[diag.path.length - 1]).toEqual({ r: 1, c: 1 });

    // 2. Prefer existing draftCells (DP optimal: (0,2)->(0,1)->(1,1) adds only 1 new cell instead of 2)
    const draftT = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 }
    ];
    const dpPref = findFreeformBridgePath({ r: 0, c: 2 }, { r: 1, c: 1 }, draftT, emptyWalls, 4, 4);
    expect(dpPref).toEqual({
      path: [
        { r: 0, c: 1 },
        { r: 1, c: 1 }
      ],
      blockedAt: null
    });

    // Multi-step DP vs greedy: from (0,0) to (2,2) with draft [(0,0),(1,0),(2,0),(2,1)] adds only (2,2)
    const draftL = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 2, c: 1 }
    ];
    const multiDp = findFreeformBridgePath({ r: 0, c: 0 }, { r: 2, c: 2 }, draftL, emptyWalls, 4, 4);
    expect(multiDp).toEqual({
      path: [
        { r: 1, c: 0 },
        { r: 2, c: 0 },
        { r: 2, c: 1 },
        { r: 2, c: 2 }
      ],
      blockedAt: null
    });

    // 3. Wall avoidance on diagonal
    const wallH = new Set(['h:0,0']);
    expect(findFreeformBridgePath({ r: 0, c: 0 }, { r: 1, c: 1 }, [{ r: 0, c: 0 }], wallH, 4, 4)).toEqual({
      path: [
        { r: 0, c: 1 },
        { r: 1, c: 1 }
      ],
      blockedAt: null
    });

    // 4. hasNoInternalWall enforcement: (0,1) shares internal wall v:0,0 with (0,0) in draft
    const wallV = new Set(['v:0,0']);
    const draftWithWall = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    expect(
      findFreeformBridgePath({ r: 1, c: 1 }, { r: 0, c: 2 }, draftWithWall, wallV, 4, 4)
    ).toEqual({
      path: [
        { r: 1, c: 2 },
        { r: 0, c: 2 }
      ],
      blockedAt: null
    });
    expect(
      findFreeformBridgePath({ r: 1, c: 1 }, { r: 0, c: 1 }, draftWithWall, wallV, 4, 4)
    ).toEqual({
      path: [],
      blockedAt: { r: 0, c: 1 }
    });

    // 5. Straight-swipe wall stop
    const straightStop = findFreeformBridgePath(
      { r: 0, c: 0 },
      { r: 0, c: 3 },
      [{ r: 0, c: 0 }],
      new Set(['v:0,1']),
      4,
      4
    );
    expect(straightStop).toEqual({
      path: [{ r: 0, c: 1 }],
      blockedAt: { r: 0, c: 2 }
    });

    // 6. Multi-row/col fast sweep in open grid
    const fastSweep = findFreeformBridgePath({ r: 0, c: 0 }, { r: 2, c: 2 }, [{ r: 0, c: 0 }], emptyWalls, 4, 4);
    expect(fastSweep.blockedAt).toBeNull();
    expect(fastSweep.path).toHaveLength(4);
    expect(fastSweep.path.map(coordKey)[3]).toBe('2,2');
  });

  it('clears stale stroke state if startStroke is called out of bounds', () => {
    const session = new PuzzleSession(makeSamplePuzzle());
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 0 }).action).toBe('add');
    expect(session.getDraftCells()).toHaveLength(2);

    session.startStroke({ r: -1, c: 0 });
    expect(session.getDraftCells()).toEqual([]);
    expect(session.endStroke()).toEqual({ action: 'noop' });
  });
});

describe('R2: Lock Pane Protection & Selected Pane Free-Edit', () => {
  it('toggles lock, preserves locked state across Undo/Redo, blocks strokes/clearBoard, and prioritizes off-solution locked panes in applyHint', () => {
    const session = new PuzzleSession(makeSamplePuzzle());

    // Place pane 1 at (0,0)-(1,0) [valid clue=2]
    session.startStroke({ r: 0, c: 0 });
    session.extendStroke({ r: 1, c: 0 });
    const placed1 = session.endStroke();
    expect(placed1.action).toBe('place');
    const p1Id = placed1.action === 'place' ? placed1.pane.id : '';

    expect(session.isPaneLocked(p1Id)).toBe(false);
    expect(session.setPaneLocked(p1Id, true)).toBe(true);
    expect(session.setPaneLocked(p1Id, true)).toBe(false); // idempotent
    expect(session.isPaneLocked(p1Id)).toBe(true);
    expect(session.getPaneAt({ r: 0, c: 0 })?.locked).toBe(true);

    // Undo / Redo preserves locked flag
    expect(session.undo()).toBe(true);
    expect(session.isPaneLocked(p1Id)).toBe(false);
    expect(session.redo()).toBe(true);
    expect(session.isPaneLocked(p1Id)).toBe(true);

    // Starting or extending a normal stroke onto a locked cell is blocked
    session.startStroke({ r: 0, c: 0 });
    expect(session.extendStroke({ r: 1, c: 0 })).toEqual({
      action: 'blocked',
      clamped: true,
      blockedByLocked: true
    });
    expect(session.endStroke()).toEqual({ action: 'blocked_locked', paneId: p1Id });

    // Single tap on locked pane returns blocked_locked without deleting
    session.startStroke({ r: 1, c: 0 });
    expect(session.endStroke()).toEqual({ action: 'blocked_locked', paneId: p1Id });
    expect(session.getPanes()).toHaveLength(1);

    // Drawing from (0,1) -> (0,0) clamps away from locked pane (0,0)
    session.startStroke({ r: 0, c: 1 });
    expect(session.extendStroke({ r: 1, c: 1 }).action).toBe('add');
    const wrongPlaced = session.endStroke();
    expect(wrongPlaced.action).toBe('place');

    // clearBoard() keeps locked pane p1Id and removes only unlocked pane
    expect(session.clearBoard()).toBe(true);
    expect(session.getPanes().map((p) => p.id)).toEqual([p1Id]);
    // clearBoard() returns false when only locked panes exist
    expect(session.clearBoard()).toBe(false);

    // Freeform locked protection + togglePaneLock
    const freePuzzle = makeGridPuzzle({ type: 'star', pieceSize: 2 }, 2, 3, [], [
      { r: 0, c: 0, kind: 'star' },
      { r: 0, c: 2, kind: 'star' }
    ]);
    const freeSession = new PuzzleSession(freePuzzle);
    freeSession.startStroke({ r: 0, c: 0 });
    freeSession.extendStroke({ r: 1, c: 0 });
    const fp = freeSession.endStroke();
    const fpId = fp.action === 'place' ? fp.pane.id : '';
    expect(freeSession.togglePaneLock(fpId)).toEqual({ changed: true, locked: true });

    freeSession.startStroke({ r: 0, c: 1 });
    expect(freeSession.extendStroke({ r: 0, c: 0 })).toEqual({
      action: 'blocked',
      blockedByLocked: true
    });
    expect(freeSession.extendStroke({ r: 1, c: 1 }).action).toBe('add');
    freeSession.cancelStroke();

    // applyHint() one_shape_conflict priority: keeps on-solution locked pane, removes off-solution locked pane first
    const oneShapePuzzle: PuzzleDef = {
      id: 'one-shape-locked-hint',
      titleVi: 'OneShapeHint',
      titleEn: 'OneShapeHint',
      rows: 2,
      cols: 4,
      walls: [],
      clues: [],
      rule: {
        type: 'one_shape',
        candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4],
        allowFlip: true
      },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ],
        [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ]
      ]
    };
    const osSession = new PuzzleSession(oneShapePuzzle, [
      {
        id: 'sol-o4-locked',
        colorIndex: 0,
        locked: true,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      },
      {
        id: 'off-i4-locked',
        colorIndex: 1,
        locked: true,
        cells: [
          { r: 0, c: 2 },
          { r: 1, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 3 }
        ]
      }
    ]);
    // Replace second pane with an actual I4 shape across row 0? Let's make an actual I4 conflict on a 4x4 grid!
    expect(osSession.evaluate().isSolved).toBe(true);

    const conflictPuzzle: PuzzleDef = {
      id: 'one-shape-conflict-4x4',
      titleVi: 'Conflict',
      titleEn: 'Conflict',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [],
      rule: {
        type: 'one_shape',
        candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4],
        allowFlip: true
      },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ],
        [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ],
        [
          { r: 2, c: 0 },
          { r: 2, c: 1 },
          { r: 3, c: 0 },
          { r: 3, c: 1 }
        ],
        [
          { r: 2, c: 2 },
          { r: 2, c: 3 },
          { r: 3, c: 2 },
          { r: 3, c: 3 }
        ]
      ]
    };
    const conflictSession = new PuzzleSession(conflictPuzzle, [
      {
        id: 'good-locked',
        colorIndex: 0,
        locked: true,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      },
      {
        id: 'good-locked-2',
        colorIndex: 2,
        locked: true,
        cells: [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ]
      },
      {
        id: 'bad-i4-locked',
        colorIndex: 1,
        locked: true,
        cells: [
          { r: 2, c: 0 },
          { r: 2, c: 1 },
          { r: 2, c: 2 },
          { r: 2, c: 3 }
        ]
      }
    ]);
    // Both O4 and I4 locked panes show one_shape_conflict, and remaining solution panes overlap bad-i4-locked;
    // applyHint must remove the off-solution bad-i4-locked while keeping both on-solution locked panes!
    const hintRes = conflictSession.applyHint();
    expect(hintRes.kind).toBe('removed_invalid');
    if (hintRes.kind === 'removed_invalid') {
      expect(hintRes.wasLocked).toBe(true);
    }
    expect(conflictSession.getPanes().map((p) => p.id)).toEqual(['good-locked', 'good-locked-2']);
  });

  it('supports Selected Pane Free-Edit: freeform reshape/trim/articulation block, rect expand/shrink, no-op undo guard, and selection resets', () => {
    // 1. Freeform Free-Edit + articulation cell protection
    const freePuzzle = makeGridPuzzle({ type: 'star', pieceSize: 3 }, 3, 3, [], [
      { r: 0, c: 1, kind: 'star' }
    ]);
    const freeSession = new PuzzleSession(freePuzzle, [
      {
        id: 'pane-1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 }
        ]
      }
    ]);

    expect(freeSession.selectPane('missing')).toBe(false);
    expect(freeSession.selectPane('pane-1')).toBe(true);
    expect(freeSession.getSelectedPaneId()).toBe('pane-1');

    // Articulation middle cell (0,1) cannot be trimmed because it would split (0,0) and (0,2)
    expect(freeSession.trimSelectedCell({ r: 0, c: 1 })).toEqual({
      action: 'blocked',
      reason: 'would_disconnect'
    });
    expect(freeSession.getSelectedPane()?.cells).toHaveLength(3);

    // Outer endpoint (0,2) trims cleanly
    const trimEnd = freeSession.trimSelectedCell({ r: 0, c: 2 });
    expect(trimEnd.action).toBe('trimmed');
    expect(freeSession.getSelectedPane()?.cells).toHaveLength(2);

    // Reshape drag out to (1,1) adds cell; drag-and-back to same set is noop without pushing undo
    expect(freeSession.startReshapeStroke({ r: 0, c: 1 })).toBe(true);
    expect(freeSession.extendReshapeStroke({ r: 1, c: 1 }).action).toBe('add');
    const reshapeUpdated = freeSession.endReshapeStroke();
    expect(reshapeUpdated.action).toBe('updated');
    expect(freeSession.getSelectedPane()?.cells).toHaveLength(3);

    expect(freeSession.startReshapeStroke({ r: 0, c: 1 })).toBe(true);
    expect(freeSession.extendReshapeStroke({ r: 0, c: 1 }).action).toBe('noop');
    expect(freeSession.endReshapeStroke()).toEqual({ action: 'noop' });

    // Selection resets on undo/redo/clearBoard/applyHint/startStroke
    expect(freeSession.undo()).toBe(true);
    expect(freeSession.getSelectedPaneId()).toBeNull();
    expect(freeSession.redo()).toBe(true);
    expect(freeSession.getSelectedPaneId()).toBeNull();

    expect(freeSession.selectPane('pane-1')).toBe(true);
    freeSession.startStroke({ r: 2, c: 0 });
    expect(freeSession.getSelectedPaneId()).toBeNull();
    freeSession.cancelStroke();

    expect(freeSession.selectPane('pane-1')).toBe(true);
    expect(freeSession.setPaneLocked('pane-1', true)).toBe(true);
    expect(freeSession.getSelectedPaneId()).toBeNull();
    expect(freeSession.selectPane('pane-1')).toBe(false); // cannot select locked pane
    expect(freeSession.setPaneLocked('pane-1', false)).toBe(true);

    expect(freeSession.selectPane('pane-1')).toBe(true);
    expect(freeSession.deleteSelectedPane()).toBe(true);
    expect(freeSession.getPanes()).toHaveLength(0);
    expect(freeSession.getSelectedPaneId()).toBeNull();

    // 2. Rect Free-Edit: outward expand, inward edge/corner shrink, interior cell block, and 1-cell trim delete
    const rectSession = new PuzzleSession(makeGridPuzzle({ type: 'number_rect' }, 4, 4));
    rectSession.startStroke({ r: 0, c: 0 });
    rectSession.extendStroke({ r: 2, c: 2 });
    const rectPlaced = rectSession.endStroke();
    const rectId = rectPlaced.action === 'place' ? rectPlaced.pane.id : '';
    expect(rectSession.selectPane(rectId)).toBe(true);

    // Interior cell (1,1) of 3x3 cannot be trimmed
    expect(rectSession.trimSelectedCell({ r: 1, c: 1 })).toEqual({
      action: 'blocked',
      reason: 'would_disconnect'
    });

    // Edge midpoint (0,1) trims top row -> 2x3
    const trimTop = rectSession.trimSelectedCell({ r: 0, c: 1 });
    expect(trimTop.action).toBe('trimmed');
    if (trimTop.action === 'trimmed') {
      expect(trimTop.pane.cells).toHaveLength(6);
    }

    // Outward expand to (3,2) -> 3x3
    expect(rectSession.startReshapeStroke({ r: 2, c: 2 })).toBe(true);
    expect(rectSession.extendReshapeStroke({ r: 3, c: 2 }).action).toBe('add');
    const expanded = rectSession.endReshapeStroke();
    expect(expanded.action).toBe('updated');
    if (expanded.action === 'updated') {
      expect(expanded.pane.cells).toHaveLength(9);
    }

    // Inward shrink from right edge midpoint (2,2) -> (2,1) keeps rows [1..3] and shrinks cols to [0..1]
    expect(rectSession.startReshapeStroke({ r: 2, c: 2 })).toBe(true);
    expect(rectSession.extendReshapeStroke({ r: 2, c: 1 }).action).toBe('shrink');
    const shrunk = rectSession.endReshapeStroke();
    expect(shrunk.action).toBe('updated');
    if (shrunk.action === 'updated') {
      expect(shrunk.pane.cells).toHaveLength(6);
    }

    // applyHint resets selection
    expect(rectSession.selectPane(rectId)).toBe(true);
    rectSession.applyHint();
    expect(rectSession.getSelectedPaneId()).toBeNull();
  });
});
