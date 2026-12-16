import { describe, expect, it } from 'vitest';
import {
  SHAPE_TEMPLATES,
  areAdjacentOpen,
  canonicalShapeKey,
  hasNoInternalWall,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls,
  wallKeyBetween
} from '../src/core/shapes';

describe('Slice A: Geometry, Walls & Shape Footprints', () => {
  it('computes canonical wall keys between orthogonally adjacent cells', () => {
    expect(wallKeyBetween({ r: 1, c: 2 }, { r: 2, c: 2 })).toBe('h:1,2');
    expect(wallKeyBetween({ r: 2, c: 2 }, { r: 1, c: 2 })).toBe('h:1,2');
    expect(wallKeyBetween({ r: 1, c: 2 }, { r: 1, c: 3 })).toBe('v:1,2');
    expect(wallKeyBetween({ r: 1, c: 3 }, { r: 1, c: 2 })).toBe('v:1,2');
  });

  it('rejects movement across a Fixed Wall and rejects U-turn Panes straddling an internal wall', () => {
    const walls = new Set<string>(['v:0,0']); // wall between (0,0) and (0,1)

    expect(areAdjacentOpen({ r: 0, c: 0 }, { r: 0, c: 1 }, walls)).toBe(false);
    expect(areAdjacentOpen({ r: 0, c: 0 }, { r: 1, c: 0 }, walls)).toBe(true);

    // 2x2 rectangle containing (0,0), (0,1), (1,0), (1,1):
    // Cells are connected via (0,0)-(1,0)-(1,1)-(0,1) U-turn,
    // BUT there is an internal Fixed Wall between (0,0) and (0,1), so it MUST be invalid!
    const uTurnSquare = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    expect(isConnectedRespectingWalls(uTurnSquare, walls)).toBe(true);
    expect(hasNoInternalWall(uTurnSquare, walls)).toBe(false);
    expect(isAxisAlignedRectangle(uTurnSquare, walls)).toBe(false);
  });

  it('validates clean axis-aligned rectangles and rejects L-shapes as rectangles', () => {
    const emptyWalls = new Set<string>();
    const rect2x3 = [
      { r: 1, c: 1 },
      { r: 1, c: 2 },
      { r: 1, c: 3 },
      { r: 2, c: 1 },
      { r: 2, c: 2 },
      { r: 2, c: 3 }
    ];
    expect(isAxisAlignedRectangle(rect2x3, emptyWalls)).toBe(true);

    const lShape = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    expect(isAxisAlignedRectangle(lShape, emptyWalls)).toBe(false);
  });

  it('normalizes Shape Footprints with rotation and optional reflection', () => {
    // L4 vs J4 (reflection of L4)
    const l4 = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 2, c: 1 }
    ];
    const l4Rotated90 = [
      { r: 0, c: 2 },
      { r: 0, c: 1 },
      { r: 0, c: 0 },
      { r: 1, c: 0 }
    ];
    const j4Mirrored = [
      { r: 0, c: 1 },
      { r: 1, c: 1 },
      { r: 2, c: 1 },
      { r: 2, c: 0 }
    ];

    expect(canonicalShapeKey(l4, false)).toBe(canonicalShapeKey(l4Rotated90, false));
    expect(canonicalShapeKey(l4, false)).not.toBe(canonicalShapeKey(j4Mirrored, false));
    expect(canonicalShapeKey(l4, true)).toBe(canonicalShapeKey(j4Mirrored, true));
    expect(SHAPE_TEMPLATES.L4.cells.length).toBe(4);
    expect(SHAPE_TEMPLATES.T4.cells.length).toBe(4);
  });
});
