import { evaluateBoard } from './evaluator';
import {
  areAdjacentOpen,
  coordKey,
  hasNoInternalWall,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls
} from './shapes';
import type { BoardEvaluation, Coord, Pane, PuzzleDef } from './types';

export type DrawMode = 'rect' | 'freeform';

export function getPuzzleDrawMode(puzzle: PuzzleDef): DrawMode {
  const r = puzzle.rule;
  if (r.type === 'number_rect') return 'rect';
  if ((r.type === 'star' || r.type === 'sun_moon') && r.rectOnly === true) return 'rect';
  return 'freeform';
}

export type StrokeExtendResult =
  | { action: 'noop'; clamped?: boolean; blockedByLocked?: boolean }
  | { action: 'blocked'; clamped?: boolean; blockedByLocked?: boolean }
  | { action: 'shrink'; clamped?: boolean }
  | { action: 'add'; clamped?: boolean };

export interface FreeformBridgeResult {
  path: Coord[];
  blockedAt: Coord | null;
}

export type StrokeEndResult =
  | { action: 'noop' }
  | { action: 'delete'; removedId: string }
  | { action: 'blocked_locked'; paneId: string }
  | { action: 'place'; pane: Pane; valid: boolean };

export type HintResult =
  | { kind: 'already_solved' }
  | { kind: 'removed_invalid'; paneCells: Coord[]; wasLocked?: boolean }
  | { kind: 'revealed_pane'; pane: Pane };

export type TrimCellResult =
  | { action: 'trimmed'; pane: Pane }
  | { action: 'deleted'; removedId: string }
  | { action: 'blocked'; reason: 'not_selected' | 'locked' | 'not_in_pane' | 'would_disconnect' | 'not_rectangle' };

export type ReshapeEndResult =
  | { action: 'noop' }
  | { action: 'updated'; pane: Pane; valid: boolean };

const PALETTE_SIZE = 6;

function clonePanes(panes: Pane[]): Pane[] {
  return panes.map((p) => {
    const cloned: Pane = {
      id: p.id,
      colorIndex: p.colorIndex,
      cells: p.cells.map((c) => ({ r: c.r, c: c.c }))
    };
    if (p.locked) cloned.locked = true;
    return cloned;
  });
}

function canonicalCellSetKey(cells: Coord[]): string {
  return cells
    .map(coordKey)
    .sort()
    .join(';');
}

function pickHarmoniousColor(cells: Coord[], existingPanes: Pane[]): number {
  const cellKeys = new Set(cells.map(coordKey));
  const usedByNeighbors = new Set<number>();

  for (const pane of existingPanes) {
    let touches = false;
    for (const pc of pane.cells) {
      const neighbors = [
        `${pc.r - 1},${pc.c}`,
        `${pc.r + 1},${pc.c}`,
        `${pc.r},${pc.c - 1}`,
        `${pc.r},${pc.c + 1}`
      ];
      if (neighbors.some((nk) => cellKeys.has(nk))) {
        touches = true;
        break;
      }
    }
    if (touches) {
      usedByNeighbors.add(pane.colorIndex);
    }
  }

  for (let i = 0; i < PALETTE_SIZE; i++) {
    if (!usedByNeighbors.has(i)) return i;
  }
  return existingPanes.length % PALETTE_SIZE;
}

interface BridgeNode {
  coord: Coord;
  newCells: number;
  steps: number;
  parentKey: string | null;
}

export function findFreeformBridgePath(
  from: Coord,
  to: Coord,
  draftCells: Coord[],
  wallSet: ReadonlySet<string>,
  rows: number,
  cols: number,
  blockedCells?: ReadonlySet<string>
): FreeformBridgeResult {
  const inGrid = (c: Coord): boolean => c.r >= 0 && c.r < rows && c.c >= 0 && c.c < cols;
  if (!inGrid(from) || !inGrid(to) || (from.r === to.r && from.c === to.c)) {
    return { path: [], blockedAt: null };
  }

  const minR = Math.min(from.r, to.r);
  const maxR = Math.max(from.r, to.r);
  const minC = Math.min(from.c, to.c);
  const maxC = Math.max(from.c, to.c);
  const drStep = Math.sign(to.r - from.r);
  const dcStep = Math.sign(to.c - from.c);

  const stepDeltas: Array<{ dr: number; dc: number }> = [];
  if (Math.abs(to.r - from.r) >= Math.abs(to.c - from.c)) {
    if (drStep !== 0) stepDeltas.push({ dr: drStep, dc: 0 });
    if (dcStep !== 0) stepDeltas.push({ dr: 0, dc: dcStep });
  } else {
    if (dcStep !== 0) stepDeltas.push({ dr: 0, dc: dcStep });
    if (drStep !== 0) stepDeltas.push({ dr: drStep, dc: 0 });
  }

  const draftSet = new Set(draftCells.map(coordKey));
  const canStep = (cur: Coord, next: Coord): boolean => {
    const nextKey = coordKey(next);
    if (blockedCells?.has(nextKey)) return false;
    if (!areAdjacentOpen(cur, next, wallSet)) return false;
    if (draftSet.has(nextKey)) return true;
    return hasNoInternalWall([...draftCells, cur, next], wallSet);
  };

  const fromKey = coordKey(from);
  const nodes = new Map<string, BridgeNode>();
  nodes.set(fromKey, {
    coord: { r: from.r, c: from.c },
    newCells: 0,
    steps: 0,
    parentKey: null
  });

  let currentLayer: string[] = [fromKey];
  while (currentLayer.length > 0) {
    const nextLayer: string[] = [];
    const nextLayerSet = new Set<string>();

    for (const curKey of currentLayer) {
      const curNode = nodes.get(curKey)!;
      const cur = curNode.coord;

      for (const step of stepDeltas) {
        const nr = cur.r + step.dr;
        const nc = cur.c + step.dc;
        if (nr < minR || nr > maxR || nc < minC || nc > maxC) continue;

        const next: Coord = { r: nr, c: nc };
        if (!canStep(cur, next)) continue;

        const nextKey = coordKey(next);
        const nextNewCells = curNode.newCells + (draftSet.has(nextKey) ? 0 : 1);
        const nextSteps = curNode.steps + 1;
        const existing = nodes.get(nextKey);

        if (!existing) {
          nodes.set(nextKey, {
            coord: next,
            newCells: nextNewCells,
            steps: nextSteps,
            parentKey: curKey
          });
          if (!nextLayerSet.has(nextKey)) {
            nextLayerSet.add(nextKey);
            nextLayer.push(nextKey);
          }
        } else if (
          nextNewCells < existing.newCells ||
          (nextNewCells === existing.newCells && nextSteps < existing.steps)
        ) {
          existing.newCells = nextNewCells;
          existing.steps = nextSteps;
          existing.parentKey = curKey;
        }
      }
    }

    currentLayer = nextLayer;
  }

  const buildPath = (targetKey: string): Coord[] => {
    const reversed: Coord[] = [];
    let curKey: string | null = targetKey;
    while (curKey !== null) {
      const node = nodes.get(curKey);
      if (!node || node.parentKey === null) break;
      reversed.push({ r: node.coord.r, c: node.coord.c });
      curKey = node.parentKey;
    }
    reversed.reverse();
    return reversed;
  };

  const toKey = coordKey(to);
  if (nodes.has(toKey)) {
    return { path: buildPath(toKey), blockedAt: null };
  }

  let bestKey = fromKey;
  let bestDist = Infinity;
  let bestNewCells = Infinity;
  for (const [key, node] of nodes.entries()) {
    const dist = Math.abs(node.coord.r - to.r) + Math.abs(node.coord.c - to.c);
    if (dist < bestDist || (dist === bestDist && node.newCells < bestNewCells)) {
      bestKey = key;
      bestDist = dist;
      bestNewCells = node.newCells;
    }
  }

  const bestEnd = nodes.get(bestKey)!.coord;
  let blockedAt: Coord | null = null;
  for (const step of stepDeltas) {
    const nr = bestEnd.r + step.dr;
    const nc = bestEnd.c + step.dc;
    if (nr < minR || nr > maxR || nc < minC || nc > maxC) continue;
    const candidate: Coord = { r: nr, c: nc };
    if (!canStep(bestEnd, candidate)) {
      blockedAt = candidate;
      break;
    }
  }

  return { path: buildPath(bestKey), blockedAt };
}

export class PuzzleSession {
  public readonly puzzle: PuzzleDef;
  public readonly drawMode: DrawMode;
  private readonly wallSet: Set<string>;
  private panes: Pane[] = [];
  private draftCells: Coord[] = [];
  private undoStack: Pane[][] = [];
  private redoStack: Pane[][] = [];
  private startedOnPaneId: string | null = null;
  private startCell: Coord | null = null;
  private didDrag = false;
  private selectedPaneId: string | null = null;
  private reshapeDraftCells: Coord[] = [];
  private reshapeStartCell: Coord | null = null;
  private didReshapeDrag = false;
  private nextPaneCounter = 1;
  private cellMarks = new Set<string>();

  constructor(puzzle: PuzzleDef, initialPanes: Pane[] = []) {
    this.puzzle = puzzle;
    this.drawMode = getPuzzleDrawMode(puzzle);
    this.wallSet = new Set(puzzle.walls);
    this.panes = clonePanes(initialPanes);
    let maxNum = this.panes.length;
    for (const p of this.panes) {
      const m = /^pane-(\d+)$/.exec(p.id);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    this.nextPaneCounter = maxNum + 1;
  }

  private lockedCellSet(): Set<string> {
    const set = new Set<string>();
    for (const p of this.panes) {
      if (p.locked) {
        for (const c of p.cells) set.add(coordKey(c));
      }
    }
    return set;
  }

  private clearSelectionAndReshape(): void {
    this.selectedPaneId = null;
    this.cancelReshapeStroke();
  }

  private inBounds(c: Coord): boolean {
    return c.r >= 0 && c.r < this.puzzle.rows && c.c >= 0 && c.c < this.puzzle.cols;
  }

  private cellHasPlacedPane(c: Coord): boolean {
    const key = coordKey(c);
    return this.panes.some((p) => p.cells.some((pc) => coordKey(pc) === key));
  }

  private removeCellMarksIn(cells: Coord[]): void {
    for (const c of cells) {
      this.cellMarks.delete(coordKey(c));
    }
  }

  public getCellMarks(): Coord[] {
    const out: Coord[] = [];
    for (const key of this.cellMarks) {
      const [rStr, cStr] = key.split(',');
      out.push({ r: Number(rStr), c: Number(cStr) });
    }
    return out.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
  }

  public hasCellMark(c: Coord): boolean {
    return this.cellMarks.has(coordKey(c));
  }

  public toggleCellMark(c: Coord): boolean {
    if (!this.inBounds(c)) return false;
    const key = coordKey(c);
    if (this.cellMarks.has(key)) {
      this.cellMarks.delete(key);
      return false;
    }
    if (this.cellHasPlacedPane(c)) {
      return false;
    }
    this.cellMarks.add(key);
    return true;
  }

  public setCellMark(c: Coord, marked: boolean): boolean {
    if (!this.inBounds(c)) return false;
    const key = coordKey(c);
    if (!marked) {
      if (!this.cellMarks.has(key)) return false;
      this.cellMarks.delete(key);
      return true;
    }
    if (this.cellHasPlacedPane(c) || this.cellMarks.has(key)) {
      return false;
    }
    this.cellMarks.add(key);
    return true;
  }

  public clearCellMarks(): boolean {
    if (this.cellMarks.size === 0) return false;
    this.cellMarks.clear();
    return true;
  }

  private pushUndo(): void {
    this.undoStack.push(clonePanes(this.panes));
    this.redoStack = [];
  }

  public getDrawMode(): DrawMode {
    return this.drawMode;
  }

  public getWallSet(): ReadonlySet<string> {
    return this.wallSet;
  }

  public getPanes(): Pane[] {
    return clonePanes(this.panes);
  }

  public getDraftCells(): Coord[] {
    return this.draftCells.map((c) => ({ r: c.r, c: c.c }));
  }

  public getReshapeDraftCells(): Coord[] {
    return this.reshapeDraftCells.map((c) => ({ r: c.r, c: c.c }));
  }

  public isReshapeDragging(): boolean {
    return this.didReshapeDrag;
  }

  public getPaneAt(cell: Coord): Pane | undefined {
    const key = coordKey(cell);
    const found = this.panes.find((p) => p.cells.some((c) => coordKey(c) === key));
    return found ? clonePanes([found])[0] : undefined;
  }

  public isPaneLocked(paneId: string): boolean {
    return Boolean(this.panes.find((p) => p.id === paneId)?.locked);
  }

  public setPaneLocked(paneId: string, locked: boolean): boolean {
    const idx = this.panes.findIndex((p) => p.id === paneId);
    if (idx === -1) return false;
    const curLocked = Boolean(this.panes[idx].locked);
    if (curLocked === locked) return false;

    this.pushUndo();
    if (locked) {
      this.panes[idx] = { ...this.panes[idx], locked: true };
      if (this.selectedPaneId === paneId) {
        this.clearSelectionAndReshape();
      }
    } else {
      const next = { ...this.panes[idx] };
      delete next.locked;
      this.panes[idx] = next;
    }
    return true;
  }

  public togglePaneLock(paneId: string): { changed: boolean; locked: boolean } {
    const pane = this.panes.find((p) => p.id === paneId);
    if (!pane) return { changed: false, locked: false };
    const nextLocked = !Boolean(pane.locked);
    const changed = this.setPaneLocked(paneId, nextLocked);
    return { changed, locked: nextLocked };
  }

  public getSelectedPaneId(): string | null {
    return this.selectedPaneId;
  }

  public getSelectedPane(): Pane | null {
    if (!this.selectedPaneId) return null;
    const found = this.panes.find((p) => p.id === this.selectedPaneId && !p.locked);
    return found ? clonePanes([found])[0] : null;
  }

  public selectPane(paneId: string): boolean {
    const pane = this.panes.find((p) => p.id === paneId);
    if (!pane || pane.locked) return false;
    if (this.selectedPaneId !== paneId) {
      this.cancelReshapeStroke();
    }
    this.selectedPaneId = paneId;
    return true;
  }

  public deselectPane(): void {
    this.clearSelectionAndReshape();
  }

  public deleteSelectedPane(): boolean {
    if (!this.selectedPaneId) return false;
    const pane = this.panes.find((p) => p.id === this.selectedPaneId);
    if (!pane || pane.locked) {
      this.clearSelectionAndReshape();
      return false;
    }
    this.pushUndo();
    this.panes = this.panes.filter((p) => p.id !== pane.id);
    this.clearSelectionAndReshape();
    return true;
  }

  public trimSelectedCell(cell: Coord): TrimCellResult {
    if (!this.selectedPaneId) {
      return { action: 'blocked', reason: 'not_selected' };
    }
    const paneIdx = this.panes.findIndex((p) => p.id === this.selectedPaneId);
    if (paneIdx === -1) {
      this.clearSelectionAndReshape();
      return { action: 'blocked', reason: 'not_selected' };
    }
    const pane = this.panes[paneIdx];
    if (pane.locked) {
      return { action: 'blocked', reason: 'locked' };
    }
    const targetKey = coordKey(cell);
    if (!pane.cells.some((c) => coordKey(c) === targetKey)) {
      return { action: 'blocked', reason: 'not_in_pane' };
    }

    if (pane.cells.length === 1) {
      const removedId = pane.id;
      this.pushUndo();
      this.panes = this.panes.filter((p) => p.id !== removedId);
      this.clearSelectionAndReshape();
      return { action: 'deleted', removedId };
    }

    if (this.drawMode === 'freeform') {
      const remaining = pane.cells
        .filter((c) => coordKey(c) !== targetKey)
        .map((c) => ({ r: c.r, c: c.c }));
      if (
        !isConnectedRespectingWalls(remaining, this.wallSet) ||
        !hasNoInternalWall(remaining, this.wallSet)
      ) {
        return { action: 'blocked', reason: 'would_disconnect' };
      }
      this.pushUndo();
      this.panes[paneIdx] = { ...pane, cells: remaining };
      this.cancelReshapeStroke();
      return { action: 'trimmed', pane: clonePanes([this.panes[paneIdx]])[0] };
    }

    // 'rect' mode
    let minR = Infinity;
    let maxR = -Infinity;
    let minC = Infinity;
    let maxC = -Infinity;
    for (const c of pane.cells) {
      if (c.r < minR) minR = c.r;
      if (c.r > maxR) maxR = c.r;
      if (c.c < minC) minC = c.c;
      if (c.c > maxC) maxC = c.c;
    }

    const buildRect = (r0: number, r1: number, c0: number, c1: number): Coord[] => {
      const cells: Coord[] = [];
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          cells.push({ r, c });
        }
      }
      return cells;
    };

    let remaining: Coord[] | null = null;
    if (minR === maxR) {
      // Horizontal 1D strip
      if (cell.c !== minC && cell.c !== maxC) {
        return { action: 'blocked', reason: 'would_disconnect' };
      }
      remaining = buildRect(minR, maxR, cell.c === minC ? minC + 1 : minC, cell.c === maxC ? maxC - 1 : maxC);
    } else if (minC === maxC) {
      // Vertical 1D strip
      if (cell.r !== minR && cell.r !== maxR) {
        return { action: 'blocked', reason: 'would_disconnect' };
      }
      remaining = buildRect(cell.r === minR ? minR + 1 : minR, cell.r === maxR ? maxR - 1 : maxR, minC, maxC);
    } else {
      // 2D rectangle
      const onTop = cell.r === minR;
      const onBottom = cell.r === maxR;
      const onLeft = cell.c === minC;
      const onRight = cell.c === maxC;
      if (!onTop && !onBottom && !onLeft && !onRight) {
        return { action: 'blocked', reason: 'would_disconnect' };
      }
      if ((onTop || onBottom) && (onLeft || onRight)) {
        const colRect = buildRect(minR, maxR, onLeft ? minC + 1 : minC, onRight ? maxC - 1 : maxC);
        const rowRect = buildRect(onTop ? minR + 1 : minR, onBottom ? maxR - 1 : maxR, minC, maxC);
        const colOk = isAxisAlignedRectangle(colRect, this.wallSet);
        const rowOk = isAxisAlignedRectangle(rowRect, this.wallSet);
        if (colOk && rowOk) {
          remaining = colRect.length >= rowRect.length ? colRect : rowRect;
        } else if (colOk) {
          remaining = colRect;
        } else if (rowOk) {
          remaining = rowRect;
        } else {
          return { action: 'blocked', reason: 'not_rectangle' };
        }
      } else if (onTop || onBottom) {
        remaining = buildRect(onTop ? minR + 1 : minR, onBottom ? maxR - 1 : maxR, minC, maxC);
      } else {
        remaining = buildRect(minR, maxR, onLeft ? minC + 1 : minC, onRight ? maxC - 1 : maxC);
      }
    }

    if (!remaining || !isAxisAlignedRectangle(remaining, this.wallSet)) {
      return { action: 'blocked', reason: 'not_rectangle' };
    }

    this.pushUndo();
    this.panes[paneIdx] = { ...pane, cells: remaining };
    this.cancelReshapeStroke();
    return { action: 'trimmed', pane: clonePanes([this.panes[paneIdx]])[0] };
  }

  public startReshapeStroke(startCell: Coord): boolean {
    if (!this.selectedPaneId || !this.inBounds(startCell)) return false;
    const pane = this.panes.find((p) => p.id === this.selectedPaneId);
    if (!pane || pane.locked) return false;
    const startKey = coordKey(startCell);
    if (!pane.cells.some((c) => coordKey(c) === startKey)) return false;

    this.reshapeDraftCells = pane.cells.map((c) => ({ r: c.r, c: c.c }));
    this.reshapeStartCell = { r: startCell.r, c: startCell.c };
    this.didReshapeDrag = false;
    return true;
  }

  public extendReshapeStroke(targetCell: Coord): StrokeExtendResult {
    if (
      !this.selectedPaneId ||
      !this.reshapeStartCell ||
      this.reshapeDraftCells.length === 0 ||
      !this.inBounds(targetCell)
    ) {
      return { action: 'noop' };
    }
    const pane = this.panes.find((p) => p.id === this.selectedPaneId);
    if (!pane || pane.locked) {
      return { action: 'noop' };
    }

    if (targetCell.r !== this.reshapeStartCell.r || targetCell.c !== this.reshapeStartCell.c) {
      this.didReshapeDrag = true;
    }

    const lockedSet = this.lockedCellSet();

    if (this.drawMode === 'freeform') {
      const targetKey = coordKey(targetCell);
      if (this.reshapeDraftCells.some((c) => coordKey(c) === targetKey)) {
        return { action: 'noop' };
      }
      if (lockedSet.has(targetKey)) {
        return { action: 'blocked', blockedByLocked: true };
      }

      if (this.reshapeDraftCells.some((d) => areAdjacentOpen(d, targetCell, this.wallSet))) {
        if (!hasNoInternalWall([...this.reshapeDraftCells, targetCell], this.wallSet)) {
          return { action: 'blocked' };
        }
        this.reshapeDraftCells.push({ r: targetCell.r, c: targetCell.c });
        return { action: 'add' };
      }

      // Bridge from nearest cell in reshapeDraftCells
      let fromCell = this.reshapeDraftCells[this.reshapeDraftCells.length - 1];
      let bestDist = Infinity;
      for (const d of this.reshapeDraftCells) {
        const dist = Math.abs(d.r - targetCell.r) + Math.abs(d.c - targetCell.c);
        if (dist < bestDist) {
          bestDist = dist;
          fromCell = d;
        }
      }
      const bridge = findFreeformBridgePath(
        fromCell,
        targetCell,
        this.reshapeDraftCells,
        this.wallSet,
        this.puzzle.rows,
        this.puzzle.cols,
        lockedSet
      );
      const draftKeySet = new Set(this.reshapeDraftCells.map(coordKey));
      let added = 0;
      for (const stepCell of bridge.path) {
        const sk = coordKey(stepCell);
        if (draftKeySet.has(sk)) continue;
        if (lockedSet.has(sk)) break;
        if (!this.reshapeDraftCells.some((d) => areAdjacentOpen(d, stepCell, this.wallSet))) break;
        if (!hasNoInternalWall([...this.reshapeDraftCells, stepCell], this.wallSet)) break;
        this.reshapeDraftCells.push({ r: stepCell.r, c: stepCell.c });
        draftKeySet.add(sk);
        added++;
      }
      if (added > 0) {
        return { action: 'add' };
      }
      const hitLocked = bridge.blockedAt !== null && lockedSet.has(coordKey(bridge.blockedAt));
      return hitLocked ? { action: 'blocked', blockedByLocked: true } : { action: 'blocked' };
    }

    // 'rect' reshape mode
    let selMinR = Infinity;
    let selMaxR = -Infinity;
    let selMinC = Infinity;
    let selMaxC = -Infinity;
    for (const c of pane.cells) {
      if (c.r < selMinR) selMinR = c.r;
      if (c.r > selMaxR) selMaxR = c.r;
      if (c.c < selMinC) selMinC = c.c;
      if (c.c > selMaxC) selMaxC = c.c;
    }

    const isOutside =
      targetCell.r < selMinR ||
      targetCell.r > selMaxR ||
      targetCell.c < selMinC ||
      targetCell.c > selMaxC;

    let bestCells: Coord[] = pane.cells.map((c) => ({ r: c.r, c: c.c }));
    let wasClamped = false;
    let sawLockedBlock = false;

    if (isOutside) {
      const wantMinR = Math.min(selMinR, targetCell.r);
      const wantMaxR = Math.max(selMaxR, targetCell.r);
      const wantMinC = Math.min(selMinC, targetCell.c);
      const wantMaxC = Math.max(selMaxC, targetCell.c);
      const fullArea = (wantMaxR - wantMinR + 1) * (wantMaxC - wantMinC + 1);
      const preferRowAxis =
        Math.abs(targetCell.r - (targetCell.r < selMinR ? selMinR : selMaxR)) >=
        Math.abs(targetCell.c - (targetCell.c < selMinC ? selMinC : selMaxC));

      let bestArea = -1;
      let bestDist = Infinity;
      let bestSecondary = Infinity;

      for (let r0 = selMinR; r0 >= wantMinR; r0--) {
        for (let r1 = selMaxR; r1 <= wantMaxR; r1++) {
          for (let c0 = selMinC; c0 >= wantMinC; c0--) {
            for (let c1 = selMaxC; c1 <= wantMaxC; c1++) {
              const rectCells: Coord[] = [];
              let hitsLocked = false;
              for (let r = r0; r <= r1 && !hitsLocked; r++) {
                for (let c = c0; c <= c1; c++) {
                  const coord = { r, c };
                  if (lockedSet.has(coordKey(coord))) {
                    hitsLocked = true;
                    break;
                  }
                  rectCells.push(coord);
                }
              }
              if (hitsLocked) {
                sawLockedBlock = true;
                continue;
              }
              if (!isAxisAlignedRectangle(rectCells, this.wallSet)) continue;

              const area = rectCells.length;
              const dr = (r0 - wantMinR) + (wantMaxR - r1);
              const dc = (c0 - wantMinC) + (wantMaxC - c1);
              const dist = dr + dc;
              const secondary = preferRowAxis ? dr : dc;

              const isBetter =
                area > bestArea ||
                (area === bestArea &&
                  (dist < bestDist || (dist === bestDist && secondary < bestSecondary)));

              if (isBetter) {
                bestCells = rectCells;
                bestArea = area;
                bestDist = dist;
                bestSecondary = secondary;
              }
            }
          }
        }
      }
      wasClamped = bestCells.length < fullArea;
    } else {
      // Dragging inward inside selectedBounds from reshapeStartCell
      const s = this.reshapeStartCell;
      const onTop = s.r === selMinR;
      const onBottom = s.r === selMaxR;
      const onLeft = s.c === selMinC;
      const onRight = s.c === selMaxC;

      let r0 = selMinR;
      let r1 = selMaxR;
      let c0 = selMinC;
      let c1 = selMaxC;

      if (selMinR === selMaxR && selMinC < selMaxC) {
        if (onLeft && !onRight) c0 = Math.min(targetCell.c, selMaxC);
        else if (onRight && !onLeft) c1 = Math.max(targetCell.c, selMinC);
      } else if (selMinC === selMaxC && selMinR < selMaxR) {
        if (onTop && !onBottom) r0 = Math.min(targetCell.r, selMaxR);
        else if (onBottom && !onTop) r1 = Math.max(targetCell.r, selMinR);
      } else if (selMinR < selMaxR && selMinC < selMaxC) {
        if (!onTop && !onBottom && (onLeft || onRight)) {
          // Left/right edge midpoint: keep [selMinR..selMaxR] intact, shrink columns only
          if (onLeft) c0 = Math.min(targetCell.c, selMaxC);
          else c1 = Math.max(targetCell.c, selMinC);
        } else if (!onLeft && !onRight && (onTop || onBottom)) {
          // Top/bottom edge midpoint: keep [selMinC..selMaxC] intact, shrink rows only
          if (onTop) r0 = Math.min(targetCell.r, selMaxR);
          else r1 = Math.max(targetCell.r, selMinR);
        } else if ((onTop || onBottom) && (onLeft || onRight)) {
          const oppR = onTop ? selMaxR : selMinR;
          const oppC = onLeft ? selMaxC : selMinC;
          r0 = Math.min(oppR, targetCell.r);
          r1 = Math.max(oppR, targetCell.r);
          c0 = Math.min(oppC, targetCell.c);
          c1 = Math.max(oppC, targetCell.c);
        }
      }

      const shrunk: Coord[] = [];
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          shrunk.push({ r, c });
        }
      }
      if (
        !shrunk.some((c) => lockedSet.has(coordKey(c))) &&
        isAxisAlignedRectangle(shrunk, this.wallSet)
      ) {
        bestCells = shrunk;
      }
    }

    const prevLen = this.reshapeDraftCells.length;
    const prevKeys = new Set(this.reshapeDraftCells.map(coordKey));
    const sameSet =
      bestCells.length === prevKeys.size && bestCells.every((c) => prevKeys.has(coordKey(c)));

    if (sameSet) {
      if (wasClamped) {
        return sawLockedBlock
          ? { action: 'blocked', clamped: true, blockedByLocked: true }
          : { action: 'blocked', clamped: true };
      }
      return { action: 'noop' };
    }

    this.reshapeDraftCells = bestCells;
    if (bestCells.length < prevLen) {
      return { action: 'shrink', clamped: wasClamped };
    }
    return { action: 'add', clamped: wasClamped };
  }

  public cancelReshapeStroke(): void {
    this.reshapeDraftCells = [];
    this.reshapeStartCell = null;
    this.didReshapeDrag = false;
  }

  public endReshapeStroke(): ReshapeEndResult {
    if (!this.selectedPaneId || this.reshapeDraftCells.length === 0) {
      this.cancelReshapeStroke();
      return { action: 'noop' };
    }
    const pane = this.panes.find((p) => p.id === this.selectedPaneId);
    const nextCells = this.reshapeDraftCells.map((c) => ({ r: c.r, c: c.c }));
    this.cancelReshapeStroke();

    if (!pane || pane.locked) {
      return { action: 'noop' };
    }

    if (canonicalCellSetKey(nextCells) === canonicalCellSetKey(pane.cells)) {
      return { action: 'noop' };
    }

    const lockedSet = this.lockedCellSet();
    if (nextCells.some((c) => lockedSet.has(coordKey(c)))) {
      return { action: 'noop' };
    }

    const nextKeys = new Set(nextCells.map(coordKey));
    this.pushUndo();
    this.panes = this.panes
      .filter((p) => p.id === pane.id || p.locked || !p.cells.some((c) => nextKeys.has(coordKey(c))))
      .map((p) => (p.id === pane.id ? { ...p, cells: nextCells } : p));
    this.removeCellMarksIn(nextCells);

    const updated = this.panes.find((p) => p.id === pane.id)!;
    const evalAfter = this.evaluate();
    return {
      action: 'updated',
      pane: clonePanes([updated])[0],
      valid: Boolean(evalAfter.paneStatuses[updated.id]?.valid)
    };
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public evaluate(): BoardEvaluation {
    return evaluateBoard(this.puzzle, this.panes);
  }

  public startStroke(cell: Coord): void {
    this.clearSelectionAndReshape();
    if (!this.inBounds(cell)) {
      this.cancelStroke();
      return;
    }
    const key = coordKey(cell);
    const hit = this.panes.find((p) => p.cells.some((c) => coordKey(c) === key));
    this.startedOnPaneId = hit ? hit.id : null;
    this.startCell = { r: cell.r, c: cell.c };
    this.draftCells = [{ r: cell.r, c: cell.c }];
    this.didDrag = false;
  }

  public extendStroke(cell: Coord): StrokeExtendResult {
    if (this.drawMode === 'rect') {
      return this.extendRectStroke(cell);
    }
    return this.extendFreeformStroke(cell);
  }

  private extendRectStroke(targetCell: Coord): StrokeExtendResult {
    if (!this.inBounds(targetCell) || this.draftCells.length === 0 || !this.startCell) {
      return { action: 'noop' };
    }

    const lockedSet = this.lockedCellSet();
    if (lockedSet.has(coordKey(this.startCell))) {
      return { action: 'blocked', clamped: true, blockedByLocked: true };
    }

    const r0 = this.startCell.r;
    const c0 = this.startCell.c;
    const r1 = targetCell.r;
    const c1 = targetCell.c;
    const fullArea = (Math.abs(r1 - r0) + 1) * (Math.abs(c1 - c0) + 1);
    const preferRowAxis = Math.abs(r1 - r0) >= Math.abs(c1 - c0);

    const rStep = r1 >= r0 ? 1 : -1;
    const cStep = c1 >= c0 ? 1 : -1;

    let bestCells: Coord[] = [{ r: r0, c: c0 }];
    let bestArea = -1;
    let bestDist = Infinity;
    let bestSecondary = Infinity;
    let sawLockedBlock = false;

    for (let rEnd = r0; rStep > 0 ? rEnd <= r1 : rEnd >= r1; rEnd += rStep) {
      for (let cEnd = c0; cStep > 0 ? cEnd <= c1 : cEnd >= c1; cEnd += cStep) {
        const minR = Math.min(r0, rEnd);
        const maxR = Math.max(r0, rEnd);
        const minC = Math.min(c0, cEnd);
        const maxC = Math.max(c0, cEnd);

        const rectCells: Coord[] = [];
        let hitsLocked = false;
        for (let r = minR; r <= maxR && !hitsLocked; r++) {
          for (let c = minC; c <= maxC; c++) {
            const coord = { r, c };
            if (lockedSet.has(coordKey(coord))) {
              hitsLocked = true;
              break;
            }
            rectCells.push(coord);
          }
        }
        if (hitsLocked) {
          sawLockedBlock = true;
          continue;
        }

        if (!isAxisAlignedRectangle(rectCells, this.wallSet)) continue;

        const area = rectCells.length;
        const dist = Math.abs(rEnd - r1) + Math.abs(cEnd - c1);
        const secondary = preferRowAxis ? Math.abs(rEnd - r1) : Math.abs(cEnd - c1);

        const isBetter =
          area > bestArea ||
          (area === bestArea &&
            (dist < bestDist || (dist === bestDist && secondary < bestSecondary)));

        if (isBetter) {
          bestCells = rectCells;
          bestArea = area;
          bestDist = dist;
          bestSecondary = secondary;
        }
      }
    }

    const wasClamped = bestCells.length < fullArea;
    const prevLen = this.draftCells.length;
    const prevKeys = new Set(this.draftCells.map(coordKey));
    const sameSet =
      bestCells.length === prevKeys.size && bestCells.every((c) => prevKeys.has(coordKey(c)));

    if (sameSet) {
      if (wasClamped) {
        return sawLockedBlock
          ? { action: 'blocked', clamped: true, blockedByLocked: true }
          : { action: 'blocked', clamped: true };
      }
      return { action: 'noop' };
    }

    this.draftCells = bestCells;
    if (bestCells.length > 1) {
      this.didDrag = true;
    }

    if (bestCells.length < prevLen) {
      return { action: 'shrink', clamped: wasClamped };
    }

    this.didDrag = true;
    return { action: 'add', clamped: wasClamped };
  }

  private extendFreeformStroke(cell: Coord): StrokeExtendResult {
    if (!this.inBounds(cell) || this.draftCells.length === 0) {
      return { action: 'noop' };
    }

    // Additive Freeform Brush: revisiting any cell already in draft is noop (never pops branches)
    const key = coordKey(cell);
    if (this.draftCells.some((c) => coordKey(c) === key)) {
      return { action: 'noop' };
    }

    const lockedSet = this.lockedCellSet();
    if (lockedSet.has(key) || this.draftCells.some((d) => lockedSet.has(coordKey(d)))) {
      return { action: 'blocked', blockedByLocked: true };
    }

    // Must be orthogonally adjacent via an open edge to at least one cell in draft
    if (!this.draftCells.some((d) => areAdjacentOpen(d, cell, this.wallSet))) {
      return { action: 'blocked' };
    }

    // Must not straddle any Fixed Wall with any existing cell in draft
    if (!hasNoInternalWall([...this.draftCells, cell], this.wallSet)) {
      return { action: 'blocked' };
    }

    this.draftCells.push({ r: cell.r, c: cell.c });
    this.didDrag = true;
    return { action: 'add' };
  }

  public cancelStroke(): void {
    this.draftCells = [];
    this.startedOnPaneId = null;
    this.startCell = null;
    this.didDrag = false;
  }

  public endStroke(): StrokeEndResult {
    const draft = this.draftCells;
    const hitId = this.startedOnPaneId;
    const wasDrag = this.didDrag;
    this.cancelStroke();

    if (draft.length === 0) {
      return { action: 'noop' };
    }

    if (draft.length === 1) {
      if (!wasDrag && hitId) {
        const hitPane = this.panes.find((p) => p.id === hitId);
        if (hitPane?.locked) {
          return { action: 'blocked_locked', paneId: hitId };
        }
        this.pushUndo();
        this.panes = this.panes.filter((p) => p.id !== hitId);
        return { action: 'delete', removedId: hitId };
      }

      // Allow single-cell placement only if a 1-cell Pane would be valid right here
      const probe: Pane = { id: '__probe', cells: draft, colorIndex: 0 };
      const probeEval = evaluateBoard(this.puzzle, [probe]);
      if (!probeEval.paneStatuses.__probe?.valid) {
        return { action: 'noop' };
      }
    }

    const lockedSet = this.lockedCellSet();
    if (draft.some((c) => lockedSet.has(coordKey(c)))) {
      return { action: 'noop' };
    }

    const draftKeys = new Set(draft.map(coordKey));
    const remaining = this.panes.filter(
      (p) => p.locked || !p.cells.some((c) => draftKeys.has(coordKey(c)))
    );
    const newPane: Pane = {
      id: `pane-${this.nextPaneCounter++}`,
      cells: draft.map((c) => ({ r: c.r, c: c.c })),
      colorIndex: pickHarmoniousColor(draft, remaining)
    };

    this.pushUndo();
    this.panes = [...remaining, newPane];
    this.removeCellMarksIn(newPane.cells);
    const evalAfter = this.evaluate();
    return {
      action: 'place',
      pane: clonePanes([newPane])[0],
      valid: Boolean(evalAfter.paneStatuses[newPane.id]?.valid)
    };
  }

  public undo(): boolean {
    this.clearSelectionAndReshape();
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(clonePanes(this.panes));
    this.panes = prev;
    return true;
  }

  public redo(): boolean {
    this.clearSelectionAndReshape();
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(clonePanes(this.panes));
    this.panes = next;
    return true;
  }

  public clearBoard(): boolean {
    this.clearSelectionAndReshape();
    if (!this.panes.some((p) => !p.locked)) return false;
    this.pushUndo();
    this.panes = this.panes.filter((p) => Boolean(p.locked));
    return true;
  }

  public applyHint(): HintResult {
    this.clearSelectionAndReshape();
    const evaluation = this.evaluate();
    if (evaluation.isSolved) {
      return { kind: 'already_solved' };
    }

    const solutionKeys = new Set(this.puzzle.solution.map(canonicalCellSetKey));

    // 1. Remove an unlocked invalid or off-solution pane first
    const badUnlocked = this.panes.find(
      (p) =>
        !p.locked &&
        (!evaluation.paneStatuses[p.id]?.valid || !solutionKeys.has(canonicalCellSetKey(p.cells)))
    );
    if (badUnlocked) {
      this.pushUndo();
      this.panes = this.panes.filter((p) => p.id !== badUnlocked.id);
      return {
        kind: 'removed_invalid',
        paneCells: badUnlocked.cells.map((c) => ({ r: c.r, c: c.c })),
        wasLocked: false
      };
    }

    // 2. Reveal the first missing solution pane that does not overlap any locked pane
    const lockedSet = this.lockedCellSet();
    const placedKeys = new Set(this.panes.map((p) => canonicalCellSetKey(p.cells)));
    const nextSolutionCells = this.puzzle.solution.find(
      (sol) => !placedKeys.has(canonicalCellSetKey(sol)) && !sol.some((c) => lockedSet.has(coordKey(c)))
    );
    if (nextSolutionCells) {
      const solCellKeys = new Set(nextSolutionCells.map(coordKey));
      const remaining = this.panes.filter(
        (p) => p.locked || !p.cells.some((c) => solCellKeys.has(coordKey(c)))
      );
      const revealed: Pane = {
        id: `pane-${this.nextPaneCounter++}`,
        cells: nextSolutionCells.map((c) => ({ r: c.r, c: c.c })),
        colorIndex: pickHarmoniousColor(nextSolutionCells, remaining)
      };

      this.pushUndo();
      this.panes = [...remaining, revealed];
      this.removeCellMarksIn(revealed.cells);
      return { kind: 'revealed_pane', pane: clonePanes([revealed])[0] };
    }

    // 3. Only if a locked pane blocks solving, prefer removing an off-solution locked pane first
    const offSolutionLocked = this.panes.find(
      (p) => p.locked && !solutionKeys.has(canonicalCellSetKey(p.cells))
    );
    const badLocked =
      offSolutionLocked ?? this.panes.find((p) => p.locked && !evaluation.paneStatuses[p.id]?.valid);
    if (badLocked) {
      this.pushUndo();
      this.panes = this.panes.filter((p) => p.id !== badLocked.id);
      return {
        kind: 'removed_invalid',
        paneCells: badLocked.cells.map((c) => ({ r: c.r, c: c.c })),
        wasLocked: true
      };
    }

    return { kind: 'already_solved' };
  }
}
