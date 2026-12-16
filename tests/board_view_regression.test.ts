import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPaneSvgPath } from '../src/core/paneGeometry';
import { PuzzleSession } from '../src/core/session';
import { canonicalShapeKey, SHAPE_TEMPLATES } from '../src/core/shapes';
import type { BoardEvaluation, Pane, PuzzleDef } from '../src/core/types';
import { haptics } from '../src/haptics/haptics';
import { getStrings } from '../src/i18n/strings';
import { DEFAULT_SETTINGS } from '../src/storage/saveStore';
import { BoardView } from '../src/ui/boardView';
import { GLASS_THEMES } from '../src/ui/themes';

class MockClassList {
  private readonly set = new Set<string>();
  add(...tokens: string[]) {
    tokens.forEach((t) => this.set.add(t));
  }
  remove(...tokens: string[]) {
    tokens.forEach((t) => this.set.delete(t));
  }
  toggle(token: string, force?: boolean) {
    if (force === undefined) {
      if (this.set.has(token)) {
        this.set.delete(token);
        return false;
      }
      this.set.add(token);
      return true;
    }
    if (force) this.set.add(token);
    else this.set.delete(token);
    return force;
  }
  contains(token: string) {
    return this.set.has(token);
  }
  toString() {
    return [...this.set].join(' ');
  }
}

class MockDomElement {
  tagName: string;
  children: MockDomElement[] = [];
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  style = {
    props: new Map<string, string>(),
    setProperty: (k: string, v: string) => this.style.props.set(k, v)
  };
  classList = new MockClassList();
  listeners = new Map<string, ((e: unknown) => void)[]>();
  hidden = false;
  disabled = false;
  textContent = '';
  private _innerHTML = '';

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  set className(val: string) {
    this.classList = new MockClassList();
    val
      .split(/\s+/)
      .filter(Boolean)
      .forEach((c) => this.classList.add(c));
    this.attrs.set('class', val);
  }
  get className() {
    return this.classList.toString();
  }

  set innerHTML(val: string) {
    this._innerHTML = val;
    this.children = [];
    if (val.includes('rule-card')) {
      const mk = (tag: string, cls: string, act?: string) => {
        const el = new MockDomElement(tag);
        if (cls) el.className = cls;
        if (act) el.attrs.set('data-act', act);
        return el;
      };
      const draftBadge = mk('span', 'draft-badge');
      draftBadge.hidden = true;
      this.children.push(
        mk('div', 'rule-extras'),
        draftBadge,
        mk('div', 'rule-progress-fill'),
        mk('div', 'board-toast'),
        mk('div', 'glass-grid-wrap'),
        mk('div', 'glass-grid'),
        mk('button', 'dock-btn', 'undo'),
        mk('button', 'dock-btn', 'redo'),
        mk('button', 'dock-btn', 'hint'),
        mk('button', 'dock-btn', 'clear')
      );
    } else if (val.includes('panes-paths')) {
      const g = new MockDomElement('g');
      g.className = 'panes-paths';
      const draft = new MockDomElement('path');
      draft.className = 'draft-shape';
      draft.setAttribute('d', '');
      this.children.push(g, draft);
    }
  }
  get innerHTML() {
    return this._innerHTML;
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  appendChild(el: MockDomElement) {
    this.children.push(el);
    return el;
  }
  querySelector(sel: string): MockDomElement | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
  querySelectorAll(sel: string): MockDomElement[] {
    const match = (el: MockDomElement): boolean => {
      if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
      const attrMatch = /^\[([a-zA-Z0-9-]+)="([^"]*)"\]$/.exec(sel);
      if (attrMatch) {
        return el.attrs.get(attrMatch[1]) === attrMatch[2];
      }
      return el.tagName === sel.toLowerCase();
    };
    const out: MockDomElement[] = [];
    const walk = (node: MockDomElement) => {
      for (const c of node.children) {
        if (match(c)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatchEvent(type: string, e: unknown) {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(e);
    }
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 };
  }
  setPointerCapture() {}
  get offsetWidth() {
    return 400;
  }
}

describe('BoardView Fast-Jump PointerMove Regression', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
  });

  it('keeps .draft-shape SVG path and .draft-badge synced when fast pointermove adds mid-cell then hits a Fixed Wall', () => {
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new MockDomElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockDomElement(tag)
    };
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {}
    };

    const puzzle: PuzzleDef = {
      id: 'bv-regression-1',
      titleVi: 'Regression',
      titleEn: 'Regression',
      rows: 4,
      cols: 4,
      walls: ['v:0,1'],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 4 },
        { r: 0, c: 2, kind: 'number', value: 4 },
        { r: 2, c: 0, kind: 'number', value: 8 },
        { r: 2, c: 2, kind: 'number', value: 4 }
      ],
      rule: { type: 'number_rect' },
      solution: []
    };

    const container = new MockDomElement('div');
    const session = new PuzzleSession(puzzle);
    const bv = new BoardView(
      container as unknown as HTMLElement,
      session,
      { ...DEFAULT_SETTINGS },
      GLASS_THEMES.jade,
      getStrings('vi'),
      { onChange: () => {}, onSolved: () => {} }
    );

    const gridEl = container.querySelector('.glass-grid')!;
    const draftPathEl = container.querySelector('.draft-shape')!;
    const draftBadgeEl = container.querySelector('.draft-badge')!;
    const pt = (r: number, c: number) => ({ clientX: c * 100 + 50, clientY: r * 100 + 50, pointerId: 1 });

    // Start at (0,0), then jump fast to (0,2): mid-cell (0,1) is added, then (0,2) is blocked by wall v:0,1
    gridEl.dispatchEvent('pointerdown', pt(0, 0));
    gridEl.dispatchEvent('pointermove', pt(0, 2));

    expect(session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 }
    ]);
    expect(draftPathEl.getAttribute('d')).toBe(
      buildPaneSvgPath(session.getDraftCells(), { cellSize: 100, inset: 3, convexRadius: 16 })
    );
    expect(draftBadgeEl.textContent).toBe(getStrings('vi').draftCellsCount(2));

    bv.destroy();
  });
});

describe('BoardView R1–R4 Regression: Dead-Zone Removal, Multi-Row Rect/Clamp & Freeform Bridging', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
  });

  function setupBoardView(
    puzzle: PuzzleDef,
    callbacks: {
      onChange?: (panes: Pane[], evalResult: BoardEvaluation) => void;
      onSolved?: (panes: Pane[]) => void;
      canUseHint?: () => boolean;
      onConsumeHint?: () => void;
      initialHintBalance?: number;
    } = {},
    windowOverrides: Partial<{
      addEventListener: (t: string, fn: unknown) => void;
      removeEventListener: (t: string, fn: unknown) => void;
      setTimeout: (cb: () => void, ms: number) => number;
      clearTimeout: (id: number) => void;
    }> = {}
  ) {
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new MockDomElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockDomElement(tag)
    };
    (globalThis as { window?: unknown }).window = {
      addEventListener: windowOverrides.addEventListener ?? (() => {}),
      removeEventListener: windowOverrides.removeEventListener ?? (() => {}),
      setTimeout: windowOverrides.setTimeout ?? ((cb: () => void, ms: number) => setTimeout(cb, ms)),
      clearTimeout: windowOverrides.clearTimeout ?? ((id: number) => clearTimeout(id))
    };

    const container = new MockDomElement('div');
    const session = new PuzzleSession(puzzle);
    const bv = new BoardView(
      container as unknown as HTMLElement,
      session,
      { ...DEFAULT_SETTINGS },
      GLASS_THEMES.jade,
      getStrings('vi'),
      {
        onChange: callbacks.onChange ?? (() => {}),
        onSolved: callbacks.onSolved ?? (() => {}),
        canUseHint: callbacks.canUseHint,
        onConsumeHint: callbacks.onConsumeHint,
        initialHintBalance: callbacks.initialHintBalance
      }
    );
    const cellW = 400 / puzzle.cols;
    const cellH = 400 / puzzle.rows;
    const ptAt = (r: number, c: number, fx = 0.5, fy = 0.5) => ({
      clientX: (c + fx) * cellW,
      clientY: (r + fy) * cellH,
      pointerId: 1
    });

    return {
      bv,
      container,
      session,
      ptAt,
      gridWrapEl: container.querySelector('.glass-grid-wrap')!,
      gridEl: container.querySelector('.glass-grid')!,
      panesPathsEl: container.querySelector('.panes-paths')!,
      selectionOutlineEl: container.querySelector('.pane-selection-outline')!,
      draftPathEl: container.querySelector('.draft-shape')!,
      draftBadgeEl: container.querySelector('.draft-badge')!,
      toastEl: container.querySelector('.board-toast')!,
      editToolbarEl: container.querySelector('.edit-toolbar')!,
      hintBtnEl: container.querySelector('[data-act="hint"]')!
    };
  }

  it('removes corner dead-zone so diagonal pointermove at fx=0.04/0.96 transitions cells cleanly in both rect and freeform modes', () => {
    // 1. Rect mode
    const rectPuzzle: PuzzleDef = {
      id: 'dz-rect',
      titleVi: 'Rect DZ',
      titleEn: 'Rect DZ',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [],
      rule: { type: 'number_rect' },
      solution: []
    };
    const rectView = setupBoardView(rectPuzzle);
    rectView.gridEl.dispatchEvent('pointerdown', rectView.ptAt(0, 0));
    rectView.gridEl.dispatchEvent('pointermove', rectView.ptAt(1, 1, 0.04, 0.04));
    expect(rectView.session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ]);
    rectView.gridEl.dispatchEvent('pointermove', rectView.ptAt(0, 0, 0.96, 0.96));
    expect(rectView.session.getDraftCells()).toEqual([{ r: 0, c: 0 }]);
    rectView.gridEl.dispatchEvent('pointerup', rectView.ptAt(0, 0, 0.96, 0.96));
    rectView.bv.destroy();

    // 2. Freeform mode
    const freePuzzle: PuzzleDef = {
      id: 'dz-free',
      titleVi: 'Free DZ',
      titleEn: 'Free DZ',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [],
      rule: { type: 'star' },
      solution: []
    };
    const freeView = setupBoardView(freePuzzle);
    freeView.gridEl.dispatchEvent('pointerdown', freeView.ptAt(0, 0));
    freeView.gridEl.dispatchEvent('pointermove', freeView.ptAt(1, 1, 0.04, 0.04));
    expect(freeView.session.getDraftCells()).toHaveLength(3);
    expect(freeView.session.getDraftCells()[2]).toEqual({ r: 1, c: 1 });

    freeView.gridEl.dispatchEvent('pointermove', freeView.ptAt(2, 2, 0.04, 0.04));
    expect(freeView.session.getDraftCells()).toHaveLength(5);
    expect(freeView.session.getDraftCells()[4]).toEqual({ r: 2, c: 2 });

    // Diagonal backtrack into corner fx=0.96, fy=0.96 is noop without dropping any cell
    freeView.gridEl.dispatchEvent('pointermove', freeView.ptAt(1, 1, 0.96, 0.96));
    expect(freeView.session.getDraftCells()).toHaveLength(5);
    freeView.bv.destroy();
  });

  it('supports number_rect and rectOnly multi-row 2x3 drag, reverse shrink to 1x1, and wall-clamp .is-wall-blocked with single haptic', () => {
    const viStrings = getStrings('vi');

    // 1. number_rect 2x3 drag and reverse drag (1,1)->(0,0)->(1,1)
    const numPuzzle: PuzzleDef = {
      id: 'bv-rect-multi',
      titleVi: 'Multi',
      titleEn: 'Multi',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [{ r: 0, c: 0, kind: 'number', value: 6 }],
      rule: { type: 'number_rect' },
      solution: []
    };
    const numView = setupBoardView(numPuzzle);
    numView.gridEl.dispatchEvent('pointerdown', numView.ptAt(0, 0));
    numView.gridEl.dispatchEvent('pointermove', numView.ptAt(1, 2));
    expect(numView.session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 1, c: 2 }
    ]);
    expect(numView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(6));
    expect(numView.draftPathEl.getAttribute('d')).toBe(
      buildPaneSvgPath(numView.session.getDraftCells(), { cellSize: 100, inset: 3, convexRadius: 16 })
    );
    numView.gridEl.dispatchEvent('pointerup', numView.ptAt(1, 2));
    expect(numView.session.getPanes()).toHaveLength(1);

    // Reverse drag (2,2)->(1,1)->(2,2) shrinks back to 1x1 without placing invalid pane
    numView.gridEl.dispatchEvent('pointerdown', numView.ptAt(2, 2));
    numView.gridEl.dispatchEvent('pointermove', numView.ptAt(1, 1));
    expect(numView.session.getDraftCells()).toHaveLength(4);
    expect(numView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(4));
    numView.gridEl.dispatchEvent('pointermove', numView.ptAt(2, 2));
    expect(numView.session.getDraftCells()).toEqual([{ r: 2, c: 2 }]);
    expect(numView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(1));
    numView.gridEl.dispatchEvent('pointerup', numView.ptAt(2, 2));
    expect(numView.session.getPanes()).toHaveLength(1);
    numView.bv.destroy();

    // 2. rectOnly wall-clamp: triggers .is-wall-blocked and emits single light haptic (no double haptic)
    const tapSpy = vi.spyOn(haptics, 'tapLight').mockResolvedValue(undefined);
    const rectOnlyPuzzle: PuzzleDef = {
      id: 'bv-rectonly-clamp',
      titleVi: 'Clamp',
      titleEn: 'Clamp',
      rows: 4,
      cols: 4,
      walls: ['v:0,0'],
      clues: [{ r: 0, c: 0, kind: 'star' }],
      rule: { type: 'star', pieceSize: 3, rectOnly: true },
      solution: []
    };
    const clampView = setupBoardView(rectOnlyPuzzle);
    clampView.gridEl.dispatchEvent('pointerdown', clampView.ptAt(0, 0));
    tapSpy.mockClear();

    clampView.gridEl.dispatchEvent('pointermove', clampView.ptAt(2, 1));
    expect(clampView.session.getDraftCells()).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 }
    ]);
    expect(clampView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(3));
    expect(clampView.gridWrapEl.classList.contains('is-wall-blocked')).toBe(true);
    expect(tapSpy).toHaveBeenCalledTimes(1);
    clampView.bv.destroy();
  });

  it('draws T4, T5, and U5 across rows via freeform diagonal/multi-row pointer sweeps, syncs SVG/badge, and triggers solve callbacks', () => {
    vi.useFakeTimers();
    const viStrings = getStrings('vi');

    // 1. Draw T5 via pointer sweep + back-sweep on shape_fixed puzzle
    const t5Puzzle: PuzzleDef = {
      id: 'bv-free-t5',
      titleVi: 'T5',
      titleEn: 'T5',
      rows: 3,
      cols: 4,
      walls: [],
      clues: [],
      rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.T5, allowFlip: true },
      solution: []
    };
    const t5View = setupBoardView(t5Puzzle);
    t5View.gridEl.dispatchEvent('pointerdown', t5View.ptAt(0, 0));
    t5View.gridEl.dispatchEvent('pointermove', t5View.ptAt(0, 2)); // fast row sweep -> adds (0,1),(0,2)
    t5View.gridEl.dispatchEvent('pointermove', t5View.ptAt(1, 1)); // diagonal -> routes via (0,1)->(1,1) without adding (1,2)
    t5View.gridEl.dispatchEvent('pointermove', t5View.ptAt(2, 1)); // extends stem -> T5
    expect(t5View.session.getDraftCells()).toHaveLength(5);
    expect(t5View.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(5));
    expect(t5View.draftPathEl.getAttribute('d')).toBe(
      buildPaneSvgPath(t5View.session.getDraftCells(), { cellSize: 100, inset: 3, convexRadius: 16 })
    );
    t5View.gridEl.dispatchEvent('pointerup', t5View.ptAt(2, 1));
    expect(t5View.session.getPanes()).toHaveLength(1);
    expect(canonicalShapeKey(t5View.session.getPanes()[0].cells, true)).toBe(
      canonicalShapeKey(SHAPE_TEMPLATES.T5.cells, true)
    );
    t5View.bv.destroy();

    // 2. Solve a 3x3 star puzzle using T4 + U5 pointer sweeps and verify onChange / onSolved
    const onChangeCalls: Array<{ panes: Pane[]; evalResult: BoardEvaluation }> = [];
    let solvedPanes: Pane[] | null = null;
    const solvePuzzle: PuzzleDef = {
      id: 'bv-free-solve',
      titleVi: 'T4+U5',
      titleEn: 'T4+U5',
      rows: 3,
      cols: 3,
      walls: [],
      clues: [
        { r: 0, c: 1, kind: 'star' },
        { r: 2, c: 1, kind: 'star' }
      ],
      rule: { type: 'star' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 1, c: 1 }
        ],
        [
          { r: 1, c: 0 },
          { r: 2, c: 0 },
          { r: 2, c: 1 },
          { r: 2, c: 2 },
          { r: 1, c: 2 }
        ]
      ]
    };
    const solveView = setupBoardView(solvePuzzle, {
      onChange: (panes, evalResult) => onChangeCalls.push({ panes, evalResult }),
      onSolved: (panes) => {
        solvedPanes = panes;
      }
    });

    // Draw T4: (0,0) -> (0,2) -> diagonal (1,1)
    solveView.gridEl.dispatchEvent('pointerdown', solveView.ptAt(0, 0));
    solveView.gridEl.dispatchEvent('pointermove', solveView.ptAt(0, 2));
    solveView.gridEl.dispatchEvent('pointermove', solveView.ptAt(1, 1));
    expect(solveView.session.getDraftCells()).toHaveLength(4);
    expect(solveView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(4));
    expect(solveView.draftPathEl.getAttribute('d')).toBe(
      buildPaneSvgPath(solveView.session.getDraftCells(), { cellSize: 100, inset: 3, convexRadius: 16 })
    );
    solveView.gridEl.dispatchEvent('pointerup', solveView.ptAt(1, 1));

    // Draw U5: (1,0) -> (2,0) -> fast sweep (2,2) -> (1,2)
    solveView.gridEl.dispatchEvent('pointerdown', solveView.ptAt(1, 0));
    solveView.gridEl.dispatchEvent('pointermove', solveView.ptAt(2, 0));
    solveView.gridEl.dispatchEvent('pointermove', solveView.ptAt(2, 2));
    solveView.gridEl.dispatchEvent('pointermove', solveView.ptAt(1, 2));
    expect(solveView.session.getDraftCells()).toHaveLength(5);
    expect(solveView.draftBadgeEl.textContent).toBe(viStrings.draftCellsCount(5));
    expect(solveView.draftPathEl.getAttribute('d')).toBe(
      buildPaneSvgPath(solveView.session.getDraftCells(), { cellSize: 100, inset: 3, convexRadius: 16 })
    );
    solveView.gridEl.dispatchEvent('pointerup', solveView.ptAt(1, 2));

    expect(onChangeCalls).toHaveLength(2);
    expect(onChangeCalls[1].evalResult.isSolved).toBe(true);
    vi.advanceTimersByTime(620);
    expect(solvedPanes).toHaveLength(2);
    solveView.bv.destroy();
  });

  it('supports long-press (>=320ms, <=8px) lock/unlock without 1x1 draft flash, tap-to-select + edit-toolbar, reshape vs quick-tap trim, tap-outside deselect, 0-hint guard, and destroy cleanup', () => {
    vi.useFakeTimers();
    const viStrings = getStrings('vi');
    let hintBalance = 0;
    const onConsumeHint = vi.fn(() => {
      hintBalance--;
    });
    const addWinSpy = vi.fn();
    const removeWinSpy = vi.fn();
    const clearTimeoutSpy = vi.fn((id: number) => clearTimeout(id));

    const puzzle: PuzzleDef = {
      id: 'bv-free-edit-lock',
      titleVi: 'EditLock',
      titleEn: 'EditLock',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [
        { r: 0, c: 1, kind: 'star' },
        { r: 3, c: 0, kind: 'star' }
      ],
      rule: { type: 'star' },
      solution: []
    };

    const view = setupBoardView(
      puzzle,
      {
        initialHintBalance: 0,
        canUseHint: () => hintBalance > 0,
        onConsumeHint
      },
      {
        addEventListener: addWinSpy,
        removeEventListener: removeWinSpy,
        clearTimeout: clearTimeoutSpy
      }
    );
    expect(addWinSpy).toHaveBeenCalledWith('resize', expect.any(Function));

    // Place a 3-cell horizontal pane (0,0)-(0,1)-(0,2)
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(0, 2));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 2));
    expect(view.session.getPanes()).toHaveLength(1);
    const paneId = view.session.getPanes()[0].id;

    // 1. Long-press (>=320ms, <=8px jitter) locks pane without flashing 1x1 draft
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1, 0.5, 0.5));
    expect(view.draftPathEl.getAttribute('d')).toBe('');
    view.gridEl.dispatchEvent('pointermove', {
      clientX: view.ptAt(0, 1, 0.5, 0.5).clientX + 4,
      clientY: view.ptAt(0, 1, 0.5, 0.5).clientY + 3,
      pointerId: 1
    });
    vi.advanceTimersByTime(325);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1, 0.5, 0.5));
    expect(view.session.isPaneLocked(paneId)).toBe(true);
    expect(view.panesPathsEl.innerHTML).toContain('pane-lock-outline');
    expect(view.toastEl.textContent).toBe(viStrings.paneLockedToast);

    // Quick-tapping locked pane shows blocked toast & does not select or delete
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getSelectedPaneId()).toBeNull();
    expect(view.toastEl.textContent).toBe(viStrings.paneLockedBlockedToast);

    // Long-press again unlocks
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(325);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.isPaneLocked(paneId)).toBe(false);
    expect(view.toastEl.textContent).toBe(viStrings.paneUnlockedToast);

    // 2. Quick tap selects unlocked pane and opens .edit-toolbar
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getSelectedPaneId()).toBe(paneId);
    expect(view.editToolbarEl.hidden).toBe(false);
    expect(view.selectionOutlineEl.getAttribute('d')).not.toBe('');

    // Quick-tap middle articulation cell (0,1) blocks split with toast
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.toastEl.textContent).toBe(viStrings.trimBlockedSplitToast);
    expect(view.session.getSelectedPane()?.cells).toHaveLength(3);

    // Quick-tap edge cell (0,2) trims it cleanly -> 2 cells
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 2));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 2));
    expect(view.session.getSelectedPane()?.cells).toHaveLength(2);

    // Drag-and-back over existing cell inside selected pane is a no-op (does not push undo)
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(0, 1));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getSelectedPane()?.cells).toHaveLength(2);
    expect(view.session.undo()).toBe(true);
    expect(view.session.getPanes()[0].cells).toHaveLength(3); // undo reverted the trim directly, proving drag-and-back pushed no undo
    expect(view.session.redo()).toBe(true);
    // Re-select after undo/redo reset
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getSelectedPaneId()).toBe(paneId);

    // Reshape drag outward to (1,1) adds 3rd cell
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(1, 1));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(1, 1));
    expect(view.session.getSelectedPane()?.cells).toHaveLength(3);

    // Tap outside selected pane deselects cleanly without placing 1x1
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(3, 3));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(3, 3));
    expect(view.session.getSelectedPaneId()).toBeNull();
    expect(view.editToolbarEl.hidden).toBe(true);
    expect(view.session.getPanes()).toHaveLength(1);

    // 3. Edit-toolbar actions: Khóa (Lock), Xong (Done), Xóa mảnh (Delete)
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getSelectedPaneId()).toBe(paneId);

    const doneBtn = view.container.querySelector('[data-edit-act="done"]')!;
    doneBtn.dispatchEvent('click', {});
    expect(view.session.getSelectedPaneId()).toBeNull();
    expect(view.editToolbarEl.hidden).toBe(true);

    // Re-select and click Khóa
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    const lockBtn = view.container.querySelector('[data-edit-act="lock"]')!;
    lockBtn.dispatchEvent('click', {});
    expect(view.session.isPaneLocked(paneId)).toBe(true);
    expect(view.session.getSelectedPaneId()).toBeNull();

    // Unlock, re-select, and click Xóa mảnh
    view.session.setPaneLocked(paneId, false);
    view.bv.updateBoard();
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 1));
    vi.advanceTimersByTime(60);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    const deleteBtn = view.container.querySelector('[data-edit-act="delete"]')!;
    deleteBtn.dispatchEvent('click', {});
    expect(view.session.getPanes()).toHaveLength(0);

    // 4. 0-hint guard: clicking Hint when balance=0 prevents mutation, shakes button & shows toast
    view.hintBtnEl.dispatchEvent('click', {});
    expect(onConsumeHint).not.toHaveBeenCalled();
    expect(view.session.getPanes()).toHaveLength(0);
    expect(view.toastEl.textContent).toBe(viStrings.hintEmptyToast);
    expect(view.hintBtnEl.classList.contains('is-shaking')).toBe(true);

    // 5. destroy() cleans up timers and removes window resize listener
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(3, 0));
    clearTimeoutSpy.mockClear();
    view.bv.destroy();
    expect(removeWinSpy).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it('Gate 2 regression: 9px same-cell jitter selects unlocked pane without deleting it, and fast freeform swipe bridges around locked pane', () => {
    // 1. 9px same-cell jitter on 3x3 star board (300x300 grid) selects unlocked pane [(0,0),(0,1)]
    const jitterPuzzle: PuzzleDef = {
      id: 'bv-jitter-select',
      titleVi: 'Jitter',
      titleEn: 'Jitter',
      rows: 3,
      cols: 3,
      walls: [],
      clues: [{ r: 0, c: 0, kind: 'star' }],
      rule: { type: 'star' },
      solution: []
    };
    const jView = setupBoardView(jitterPuzzle);
    jView.gridEl.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 300,
      height: 300,
      right: 300,
      bottom: 300
    });

    // Place unlocked pane at [(0,0), (0,1)]
    jView.gridEl.dispatchEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 1 });
    jView.gridEl.dispatchEvent('pointermove', { clientX: 150, clientY: 50, pointerId: 1 });
    jView.gridEl.dispatchEvent('pointerup', { clientX: 150, clientY: 50, pointerId: 1 });
    expect(jView.session.getPanes()).toHaveLength(1);
    const pane = jView.session.getPanes()[0];
    expect(jView.session.getSelectedPaneId()).toBeNull();

    // 9px same-cell jitter: pointerdown(50,50) -> pointermove(59,50) -> pointerup(59,50)
    jView.gridEl.dispatchEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 2 });
    jView.gridEl.dispatchEvent('pointermove', { clientX: 59, clientY: 50, pointerId: 2 });
    jView.gridEl.dispatchEvent('pointerup', { clientX: 59, clientY: 50, pointerId: 2 });
    expect(jView.session.getPanes()).toHaveLength(1);
    expect(jView.session.getSelectedPaneId()).toBe(pane.id);
    jView.bv.destroy();

    // 2. Normal freeform fast-swipe bridges around locked pane at [(0,1)]
    const bridgePuzzle: PuzzleDef = {
      id: 'bv-freeform-locked-bridge',
      titleVi: 'LockedBridge',
      titleEn: 'LockedBridge',
      rows: 3,
      cols: 3,
      walls: [],
      clues: [
        { r: 0, c: 1, kind: 'star' },
        { r: 1, c: 1, kind: 'star' }
      ],
      rule: { type: 'star', pieceSize: 1 },
      solution: []
    };
    const bView = setupBoardView(bridgePuzzle);
    bView.gridEl.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 300,
      height: 300,
      right: 300,
      bottom: 300
    });

    // Place 1-cell pane at (0,1) and lock it
    bView.gridEl.dispatchEvent('pointerdown', { clientX: 150, clientY: 50, pointerId: 1 });
    bView.gridEl.dispatchEvent('pointerup', { clientX: 150, clientY: 50, pointerId: 1 });
    expect(bView.session.getPanes()).toHaveLength(1);
    const lockedId = bView.session.getPanes()[0].id;
    expect(bView.session.setPaneLocked(lockedId, true)).toBe(true);
    bView.bv.updateBoard();

    // Fast-swipe from (0,0) (50,50) -> (1,2) (250,150) bridges around (0,1) via (1,0)->(1,1)->(1,2)
    bView.gridEl.dispatchEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 2 });
    bView.gridEl.dispatchEvent('pointermove', { clientX: 250, clientY: 150, pointerId: 2 });
    bView.gridEl.dispatchEvent('pointerup', { clientX: 250, clientY: 150, pointerId: 2 });

    const panesAfter = bView.session.getPanes();
    expect(panesAfter).toHaveLength(2);
    const lockedAfter = panesAfter.find((p) => p.id === lockedId)!;
    expect(lockedAfter.locked).toBe(true);
    expect(lockedAfter.cells).toEqual([{ r: 0, c: 1 }]);

    const newPane = panesAfter.find((p) => p.id !== lockedId)!;
    expect(newPane.cells).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 1, c: 2 }
    ]);
    bView.bv.destroy();
  });

  it('R5 regression: pre-allocates 8-element .finger-trail-dot pool without pointermove DOM allocations/reflows, respects reduced motion & trailEffect', () => {
    let reducedMotion = false;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new MockDomElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockDomElement(tag)
    };
    (globalThis as { window?: unknown }).window = {
      matchMedia: () => ({ matches: reducedMotion }),
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
      clearTimeout: (id: number) => clearTimeout(id)
    };

    const puzzle: PuzzleDef = {
      id: 'bv-trail-pool',
      titleVi: 'Trail',
      titleEn: 'Trail',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
      rule: { type: 'number_rect' },
      solution: []
    };

    const container = new MockDomElement('div');
    const session = new PuzzleSession(puzzle);
    const bv = new BoardView(
      container as unknown as HTMLElement,
      session,
      { ...DEFAULT_SETTINGS, trailEffect: 'prism' },
      GLASS_THEMES.jade,
      getStrings('vi'),
      { onChange: () => {}, onSolved: () => {} }
    );

    const gridEl = container.querySelector('.glass-grid')!;
    const dots = gridEl.querySelectorAll('.finger-trail-dot');
    expect(dots).toHaveLength(8);
    expect(dots.every((d) => d.hidden && d.getAttribute('aria-hidden') === 'true')).toBe(true);

    // Instrument createElement, appendChild & offsetWidth on dots during pointermove
    const createSpy = vi.spyOn(
      (globalThis as { document: { createElement: (t: string) => unknown } }).document,
      'createElement'
    );
    const appendSpy = vi.spyOn(gridEl, 'appendChild');
    let dotOffsetWidthReads = 0;
    for (const dot of dots) {
      Object.defineProperty(dot, 'offsetWidth', {
        configurable: true,
        get: () => {
          dotOffsetWidthReads++;
          return 10;
        }
      });
    }

    gridEl.dispatchEvent('pointerdown', { clientX: 20, clientY: 20, pointerId: 1 });
    for (let i = 1; i <= 10; i++) {
      gridEl.dispatchEvent('pointermove', { clientX: 20 + i * 16, clientY: 20 + i * 12, pointerId: 1 });
    }
    gridEl.dispatchEvent('pointerup', { clientX: 180, clientY: 140, pointerId: 1 });

    expect(createSpy).not.toHaveBeenCalled();
    expect(appendSpy).not.toHaveBeenCalled();
    expect(dotOffsetWidthReads).toBe(0);
    // All 8 dots recycled cleanly across 10 moves >= 10px, with transform translate3d + prism + alternating a/b classes
    expect(dots.every((d) => !d.hidden)).toBe(true);
    expect(dots.every((d) => d.classList.contains('is-trail-prism'))).toBe(true);
    expect(dots[0].style.props.get('transform')).toMatch(/^translate3d\(/);
    expect(dots[0].classList.contains('is-active-a') || dots[0].classList.contains('is-active-b')).toBe(true);
    expect(dots[0].classList.contains('is-active-a') && dots[0].classList.contains('is-active-b')).toBe(false);
    bv.destroy();

    // Reduced-motion keeps all 8 trail dots hidden during pointermove
    reducedMotion = true;
    const rmContainer = new MockDomElement('div');
    const rmBv = new BoardView(
      rmContainer as unknown as HTMLElement,
      new PuzzleSession(puzzle),
      { ...DEFAULT_SETTINGS, trailEffect: 'emerald' },
      GLASS_THEMES.jade,
      getStrings('vi'),
      { onChange: () => {}, onSolved: () => {} }
    );
    const rmGrid = rmContainer.querySelector('.glass-grid')!;
    const rmDots = rmGrid.querySelectorAll('.finger-trail-dot');
    expect(rmDots).toHaveLength(8);
    rmGrid.dispatchEvent('pointerdown', { clientX: 20, clientY: 20, pointerId: 1 });
    rmGrid.dispatchEvent('pointermove', { clientX: 140, clientY: 120, pointerId: 1 });
    expect(rmDots.every((d) => d.hidden)).toBe(true);
    rmBv.destroy();
  });

  it('R5 regression: BoardView.triggerHint() captures pre-hint panesBefore and displays describeHintReason toast without raw emoji', () => {
    const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;
    const puzzle: PuzzleDef = {
      id: 'bv-hint-reason',
      titleVi: 'HintReason',
      titleEn: 'HintReason',
      rows: 2,
      cols: 4,
      walls: [],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 4 },
        { r: 0, c: 2, kind: 'number', value: 4 }
      ],
      rule: { type: 'number_rect' },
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

    const view = setupBoardView(puzzle, {
      initialHintBalance: 5,
      canUseHint: () => true,
      onConsumeHint: () => {}
    });

    // Place an invalid 1x2 pane over clue 4 -> triggerHint must explain wrong_size using panesBefore
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(0, 1));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 1));
    expect(view.session.getPanes()).toHaveLength(1);

    view.bv.triggerHint();
    expect(view.session.getPanes()).toHaveLength(0);
    expect(view.toastEl.textContent).toContain('Diện tích mảnh gương');
    expect(view.toastEl.textContent).not.toMatch(EMOJI_PATTERN);

    // Trigger Hint again on empty board -> reveals first solution pane and explains clue + corner
    view.bv.triggerHint();
    expect(view.session.getPanes()).toHaveLength(1);
    expect(view.toastEl.textContent).toContain('số 4');
    expect(view.toastEl.textContent).toContain('góc bàn');
    expect(view.toastEl.textContent).not.toMatch(EMOJI_PATTERN);
    view.bv.destroy();
  });
});
