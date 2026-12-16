import { soundEngine } from '../audio/soundEngine';
import { buildPaneSvgPath } from '../core/paneGeometry';
import { PuzzleSession, findFreeformBridgePath } from '../core/session';
import type { Coord, Pane, PuzzleDef } from '../core/types';
import { haptics } from '../haptics/haptics';
import type { I18nStrings } from '../i18n/strings';
import type { Language } from '../storage/saveStore';
import {
  ICON_CHECK,
  ICON_HAND_GUIDE,
  ICON_HINT,
  ICON_LOCK,
  ICON_SKIP,
  ICON_UNLOCK,
  MOON_SVG,
  STAR_SVG,
  SUN_SVG
} from './icons';
import type { GlassTheme } from './themes';

export interface InteractiveTutorialOptions {
  strings: I18nStrings;
  theme: GlassTheme;
  lang?: Language;
  zoomOrigin?: { x: string; y: string };
  onComplete: () => void;
}

const STEP_1_PUZZLE: PuzzleDef = {
  id: 'tut-step-1',
  titleVi: 'Bước 1',
  titleEn: 'Step 1',
  rows: 3,
  cols: 3,
  walls: [],
  clues: [
    { r: 0, c: 0, kind: 'number', value: 4 },
    { r: 0, c: 2, kind: 'number', value: 2 },
    { r: 2, c: 0, kind: 'number', value: 3 }
  ],
  rule: { type: 'number_rect' },
  solution: [
    [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }],
    [{ r: 0, c: 2 }, { r: 1, c: 2 }],
    [{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }]
  ]
};

const STEP_2_PUZZLE: PuzzleDef = {
  id: 'tut-step-2',
  titleVi: 'Bước 2',
  titleEn: 'Step 2',
  rows: 3,
  cols: 3,
  walls: [],
  clues: [
    { r: 0, c: 0, kind: 'star' },
    { r: 0, c: 2, kind: 'star' },
    { r: 2, c: 1, kind: 'star' }
  ],
  rule: { type: 'star', pieceSize: 3 },
  solution: [
    [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }],
    [{ r: 0, c: 2 }, { r: 1, c: 1 }, { r: 1, c: 2 }],
    [{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }]
  ]
};

const STEP_3_PUZZLE: PuzzleDef = {
  id: 'tut-step-3',
  titleVi: 'Bước 3',
  titleEn: 'Step 3',
  rows: 2,
  cols: 2,
  walls: [],
  clues: [
    { r: 0, c: 0, kind: 'number', value: 2 },
    { r: 1, c: 0, kind: 'number', value: 2 }
  ],
  rule: { type: 'number_rect' },
  solution: [
    [{ r: 0, c: 0 }, { r: 0, c: 1 }],
    [{ r: 1, c: 0 }, { r: 1, c: 1 }]
  ]
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const PANE_OPTS = { cellSize: 100, inset: 4, convexRadius: 16 } as const;

export class InteractiveTutorialOverlay {
  private readonly container: HTMLElement;
  private readonly options: InteractiveTutorialOptions;
  private step: 1 | 2 | 3 = 1;
  private session!: PuzzleSession;

  private backdropEl!: HTMLElement;
  private stepPillEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private gridEl!: HTMLElement;
  private panesPathsEl!: SVGGElement;
  private draftPathEl!: SVGPathElement;
  private selectionPathEl!: SVGPathElement;
  private handEl!: HTMLElement;
  private editBarEl!: HTMLElement;
  private hintBarEl!: HTMLElement;
  private flyBadgeEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private autoBtnEl!: HTMLButtonElement;
  private finishBtnEl!: HTMLButtonElement;

  private activePointerId: number | null = null;
  private pointerDownClient: { x: number; y: number } | null = null;
  private lastCell: Coord | null = null;
  private didMove = false;
  private longPressTriggered = false;
  private stepCompleted = false;
  private destroyed = false;

  private longPressTimer: number | null = null;
  private advanceTimer: number | null = null;
  private flyTimer: number | null = null;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.complete();
    }
  };

  constructor(container: HTMLElement, options: InteractiveTutorialOptions) {
    this.container = container;
    this.options = options;

    this.renderShell();
    this.loadStep(1);

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', this.handleKeyDown);
    }
  }

  public getStep(): 1 | 2 | 3 {
    return this.step;
  }

  private isReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  private clearTimers(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
    if (this.advanceTimer !== null) {
      window.clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
    if (this.flyTimer !== null) {
      window.clearTimeout(this.flyTimer);
      this.flyTimer = null;
    }
  }

  private renderShell(): void {
    const { strings } = this.options;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'tut-title');
    backdrop.setAttribute('data-tutorial-modal', '1');
    if (this.options.zoomOrigin) {
      backdrop.style.setProperty('--zoom-origin-x', this.options.zoomOrigin.x);
      backdrop.style.setProperty('--zoom-origin-y', this.options.zoomOrigin.y);
    }

    backdrop.innerHTML = `
      <div class="modal-card tutorial-card">
        <div class="tut-header">
          <span class="tut-step-pill">${strings.tutorialStepLabel(1, 3)}</span>
          <button class="ghost-btn tut-skip-btn pressable" type="button" data-skip-tutorial="1" aria-label="${strings.tutorialSkip}">
            ${ICON_SKIP}<span>${strings.tutorialSkip}</span>
          </button>
        </div>

        <h3 id="tut-title" class="tut-title"></h3>
        <p class="tut-prompt"></p>

        <div class="tut-board-stage">
          <div class="glass-grid-wrap tut-grid-wrap">
            <div class="glass-grid tut-grid"></div>
            <div class="tutorial-hand-guide" aria-hidden="true">${ICON_HAND_GUIDE}</div>
          </div>
          <div class="tut-edit-bar" hidden>
            <button class="tut-tool-btn pressable" type="button" data-tut-lock="1" aria-label="${strings.editLockBtn}">
              ${ICON_LOCK}<span>${strings.editLockBtn}</span>
            </button>
          </div>
          <div class="tut-hint-bar" hidden>
            <button class="dock-btn dock-hint tut-hint-btn pressable" type="button" data-tut-hint="1" aria-label="${strings.hint}">
              ${ICON_HINT}
              <span>${strings.hint}</span>
              <span class="hint-balance-pill">5</span>
            </button>
            <span class="tut-hint-fly-badge" hidden>+1</span>
          </div>
        </div>

        <p class="tut-status" role="status" aria-live="polite" hidden></p>

        <div class="tut-footer">
          <button class="ghost-btn tut-auto-btn pressable" type="button" data-tut-auto="1">${strings.tutorialAutoComplete}</button>
          <button class="hero-action-card win-primary-btn tut-finish-btn pressable" type="button" data-tut-finish="1" hidden>
            <span>${strings.tutorialFinish}</span>
          </button>
        </div>
      </div>
    `;

    this.backdropEl = backdrop;
    this.stepPillEl = backdrop.querySelector('.tut-step-pill') as HTMLElement;
    this.titleEl = backdrop.querySelector('.tut-title') as HTMLElement;
    this.promptEl = backdrop.querySelector('.tut-prompt') as HTMLElement;
    this.gridEl = backdrop.querySelector('.tut-grid') as HTMLElement;
    this.handEl = backdrop.querySelector('.tutorial-hand-guide') as HTMLElement;
    this.editBarEl = backdrop.querySelector('.tut-edit-bar') as HTMLElement;
    this.hintBarEl = backdrop.querySelector('.tut-hint-bar') as HTMLElement;
    this.flyBadgeEl = backdrop.querySelector('.tut-hint-fly-badge') as HTMLElement;
    this.statusEl = backdrop.querySelector('.tut-status') as HTMLElement;
    this.autoBtnEl = backdrop.querySelector('[data-tut-auto="1"]') as HTMLButtonElement;
    this.finishBtnEl = backdrop.querySelector('[data-tut-finish="1"]') as HTMLButtonElement;

    if (this.isReducedMotion()) {
      this.backdropEl.classList.add('is-reduced-motion');
    }

    backdrop.querySelector('[data-skip-tutorial="1"]')?.addEventListener('click', () => {
      this.complete();
    });

    backdrop.querySelector('[data-tut-lock="1"]')?.addEventListener('click', () => {
      this.handleLockButton();
    });

    backdrop.querySelector('[data-tut-hint="1"]')?.addEventListener('click', () => {
      this.handleHintButton();
    });

    this.autoBtnEl.addEventListener('click', () => {
      this.runAutoStep();
    });

    this.finishBtnEl.addEventListener('click', () => {
      this.complete();
    });

    this.attachBoardPointerListeners();
    this.container.appendChild(backdrop);
  }

  private loadStep(step: 1 | 2 | 3): void {
    this.clearTimers();
    this.step = step;
    this.stepCompleted = false;
    this.activePointerId = null;
    this.pointerDownClient = null;
    this.lastCell = null;
    this.didMove = false;
    this.longPressTriggered = false;

    const { strings } = this.options;
    this.stepPillEl.textContent = strings.tutorialStepLabel(step, 3);
    this.titleEl.textContent = strings.tutorialStepTitles[step - 1] ?? '';
    this.promptEl.textContent = strings.tutorialStepPrompts[step - 1] ?? '';
    this.statusEl.hidden = true;
    this.statusEl.textContent = '';
    this.flyBadgeEl.hidden = true;
    this.flyBadgeEl.classList.remove('is-flying');
    this.autoBtnEl.hidden = false;
    this.finishBtnEl.hidden = true;
    this.editBarEl.hidden = true;
    this.hintBarEl.hidden = step !== 3;

    if (step === 1) {
      this.session = new PuzzleSession(STEP_1_PUZZLE);
    } else if (step === 2) {
      this.session = new PuzzleSession(STEP_2_PUZZLE, [this.createStep2InitialPane()]);
    } else {
      const initialPane: Pane = {
        id: 'tut-pane-1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 }
        ]
      };
      this.session = new PuzzleSession(STEP_3_PUZZLE, [initialPane]);
    }

    this.buildBoardDom();
    this.syncBoard();
    this.syncHandGuide();
  }

  private createStep2InitialPane(): Pane {
    return {
      id: 'tut-pane-1',
      colorIndex: 0,
      cells: [
        { r: 0, c: 0 },
        { r: 0, c: 1 }
      ]
    };
  }

  private ensureStep2Pane(): void {
    if (this.step !== 2 || this.session.getPanes().length > 0) return;
    this.session = new PuzzleSession(STEP_2_PUZZLE, [this.createStep2InitialPane()]);
  }

  private buildBoardDom(): void {
    const puzzle = this.session.puzzle;
    this.gridEl.style.setProperty('--rows', String(puzzle.rows));
    this.gridEl.style.setProperty('--cols', String(puzzle.cols));
    this.gridEl.innerHTML = '';

    const clueMap = new Map<string, string>();
    for (const clue of puzzle.clues) {
      if (clue.kind === 'number') clueMap.set(`${clue.r},${clue.c}`, `<span class="clue-num">${clue.value}</span>`);
      else if (clue.kind === 'star') clueMap.set(`${clue.r},${clue.c}`, STAR_SVG);
      else if (clue.kind === 'sun') clueMap.set(`${clue.r},${clue.c}`, SUN_SVG);
      else if (clue.kind === 'moon') clueMap.set(`${clue.r},${clue.c}`, MOON_SVG);
    }

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'panes-overlay');
    svg.setAttribute('viewBox', `0 0 ${puzzle.cols * 100} ${puzzle.rows * 100}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const grads = this.options.theme.paneColors
      .map(
        (col, i) =>
          `<linearGradient id="tutPaneGrad${i}" x1="8%" y1="6%" x2="92%" y2="94%">
            <stop offset="0%" stop-color="${col}" stop-opacity="0.96"/>
            <stop offset="100%" stop-color="${col}" stop-opacity="0.72"/>
          </linearGradient>`
      )
      .join('');

    svg.innerHTML = `
      <defs>${grads}</defs>
      <g class="panes-paths"></g>
      <path class="pane-selection-outline" d="" fill="none" stroke="${this.options.theme.wallHighlight}" stroke-width="5" stroke-linejoin="round" />
      <path class="draft-shape" d="" fill-rule="evenodd" />
    `;
    this.gridEl.appendChild(svg);

    this.panesPathsEl = svg.querySelector('.panes-paths') as SVGGElement;
    this.selectionPathEl = svg.querySelector('.pane-selection-outline') as SVGPathElement;
    this.draftPathEl = svg.querySelector('.draft-shape') as SVGPathElement;

    for (let r = 0; r < puzzle.rows; r++) {
      for (let c = 0; c < puzzle.cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'glass-cell';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.innerHTML = `<div class="cell-content">${clueMap.get(`${r},${c}`) ?? ''}</div>`;
        this.gridEl.appendChild(cell);
      }
    }
  }

  private coordFromClientPoint(clientX: number, clientY: number): Coord | null {
    const rect = this.gridEl.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const { rows, cols } = this.session.puzzle;
    const c = Math.floor(((clientX - rect.left) / rect.width) * cols);
    const r = Math.floor(((clientY - rect.top) / rect.height) * rows);
    if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
    return { r, c };
  }

  private attachBoardPointerListeners(): void {
    this.gridEl.addEventListener('pointerdown', (e) => {
      if (this.destroyed || this.stepCompleted || this.step === 3) return;
      const coord = this.coordFromClientPoint(e.clientX, e.clientY);
      if (!coord) return;

      this.activePointerId = e.pointerId;
      this.pointerDownClient = { x: e.clientX, y: e.clientY };
      this.lastCell = coord;
      this.didMove = false;
      this.longPressTriggered = false;

      try {
        this.gridEl.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore in synthetic environments
      }

      if (this.step === 2) {
        this.ensureStep2Pane();
        const hitPane = this.session.getPaneAt(coord);
        if (hitPane && !hitPane.locked) {
          if (this.longPressTimer !== null) window.clearTimeout(this.longPressTimer);
          this.longPressTimer = window.setTimeout(() => {
            this.longPressTimer = null;
            if (this.destroyed || this.activePointerId !== e.pointerId || this.didMove) return;
            this.longPressTriggered = true;
            this.session.cancelStroke();
            this.session.cancelReshapeStroke();
            const toggled = this.session.togglePaneLock(hitPane.id);
            if (toggled.changed) {
              soundEngine.playLock(toggled.locked);
              void haptics.tapMedium();
              this.syncBoard();
              if (toggled.locked) {
                this.markStepSuccess();
              }
            }
          }, 320);
        }

        const selected = this.session.getSelectedPane();
        if (selected && selected.cells.some((c) => c.r === coord.r && c.c === coord.c)) {
          this.session.startReshapeStroke(coord);
          this.syncBoard();
          return;
        }
        if (selected) {
          return;
        }
      }

      if (this.step === 1) {
        this.session.startStroke(coord);
        this.syncDraftOnly();
      }
    });

    this.gridEl.addEventListener('pointermove', (e) => {
      if (this.destroyed || this.activePointerId !== e.pointerId || this.stepCompleted) return;
      if (this.pointerDownClient) {
        const dist = Math.hypot(e.clientX - this.pointerDownClient.x, e.clientY - this.pointerDownClient.y);
        if (dist > 8) {
          this.didMove = true;
          if (this.longPressTimer !== null) {
            window.clearTimeout(this.longPressTimer);
            this.longPressTimer = null;
          }
        }
      }

      const coord = this.coordFromClientPoint(e.clientX, e.clientY);
      if (!coord) return;
      if (this.lastCell && this.lastCell.r === coord.r && this.lastCell.c === coord.c) return;
      this.didMove = true;
      if (this.longPressTimer !== null) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      this.lastCell = coord;

      if (this.step === 2 && this.session.getSelectedPaneId()) {
        const selected = this.session.getSelectedPane();
        if (selected) {
          if (this.session.isReshapeDragging() || this.session.getReshapeDraftCells().length > 0) {
            this.session.extendReshapeStroke(coord);
            this.syncDraftOnly();
          }
        }
        return;
      }

      if (this.step === 1) {
        this.session.extendStroke(coord);
        this.syncDraftOnly();
      }
    });

    const handleEnd = (e: PointerEvent) => {
      if (this.destroyed || this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
      if (this.longPressTimer !== null) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }

      const coord = this.coordFromClientPoint(e.clientX, e.clientY) ?? this.lastCell;
      this.pointerDownClient = null;
      this.lastCell = null;

      if (this.longPressTriggered) {
        this.syncBoard();
        return;
      }

      if (this.step === 1) {
        const res = this.session.endStroke();
        this.syncBoard();
        if (res.action === 'place' && res.pane.cells.length === 4) {
          const evalRes = this.session.evaluate();
          if (evalRes.paneStatuses[res.pane.id]?.valid) {
            soundEngine.playPlace(true);
            void haptics.tapLight();
            this.markStepSuccess();
          }
        }
        return;
      }

      if (this.step === 2 && coord) {
        this.ensureStep2Pane();
        const selected = this.session.getSelectedPane();
        if (!selected) {
          const hit = this.session.getPaneAt(coord);
          if (hit && !hit.locked) {
            this.session.selectPane(hit.id);
            void haptics.tapLight();
            this.syncBoard();
            this.syncHandGuide();
          }
          return;
        }

        if (this.session.isReshapeDragging()) {
          const res = this.session.endReshapeStroke();
          if (res.action === 'updated') {
            soundEngine.playPlace(res.valid);
            void haptics.tapLight();
          }
          this.ensureStep2Pane();
          this.syncBoard();
          this.syncHandGuide();
          return;
        }

        this.session.cancelReshapeStroke();
        const inSelected = selected.cells.some((c) => c.r === coord.r && c.c === coord.c);
        if (inSelected) {
          if (selected.cells.length >= 2) {
            const trimRes = this.session.trimSelectedCell(coord);
            if (trimRes.action === 'trimmed') {
              soundEngine.playStep(selected.cells.length - 1, true);
              void haptics.tapLight();
            } else if (trimRes.action === 'blocked') {
              soundEngine.playErrorTap();
            }
          } else {
            soundEngine.playErrorTap();
          }
        } else {
          // Tap an adjacent empty cell while selected -> reshape to append that cell
          const anchor = selected.cells[0];
          const bridge = findFreeformBridgePath(
            anchor,
            coord,
            selected.cells,
            this.session.getWallSet(),
            this.session.puzzle.rows,
            this.session.puzzle.cols
          );
          if (bridge.path.length > 0 || selected.cells.some((d) => Math.abs(d.r - coord.r) + Math.abs(d.c - coord.c) === 1)) {
            this.session.startReshapeStroke(anchor);
            this.session.extendReshapeStroke(coord);
            const res = this.session.endReshapeStroke();
            if (res.action === 'updated') {
              soundEngine.playStep(res.pane.cells.length, false);
              void haptics.tapLight();
            }
          }
        }
        this.syncBoard();
        this.syncHandGuide();
      }
    };

    this.gridEl.addEventListener('pointerup', handleEnd);
    this.gridEl.addEventListener('pointercancel', (e) => {
      if (this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
      if (this.longPressTimer !== null) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      this.session.cancelStroke();
      this.session.cancelReshapeStroke();
      this.syncBoard();
    });
  }

  private handleLockButton(): void {
    if (this.destroyed || this.step !== 2 || this.stepCompleted) return;
    this.ensureStep2Pane();
    const selectedId = this.session.getSelectedPaneId() ?? this.session.getPanes()[0]?.id;
    if (!selectedId) return;
    const res = this.session.togglePaneLock(selectedId);
    if (res.changed) {
      soundEngine.playLock(res.locked);
      void haptics.tapMedium();
      this.syncBoard();
      if (res.locked) {
        this.markStepSuccess();
      }
    }
  }

  private handleHintButton(): void {
    if (this.destroyed || this.step !== 3 || this.stepCompleted) return;
    const res = this.session.applyHint();
    if (res.kind === 'revealed_pane') {
      soundEngine.playHintReward();
      void haptics.success();
      this.syncBoard();
      this.showFlyingHintPreview();
      this.markStepSuccess();
    }
  }

  private showFlyingHintPreview(): void {
    this.flyBadgeEl.hidden = false;
    this.flyBadgeEl.classList.remove('is-flying');
    void this.flyBadgeEl.offsetWidth;
    this.flyBadgeEl.classList.add('is-flying');
    if (this.flyTimer !== null) window.clearTimeout(this.flyTimer);
    this.flyTimer = window.setTimeout(() => {
      this.flyTimer = null;
      if (!this.destroyed) {
        this.flyBadgeEl.classList.remove('is-flying');
      }
    }, 900);
  }

  private runAutoStep(): void {
    if (this.destroyed || this.stepCompleted) return;

    if (this.step === 1) {
      this.session.startStroke({ r: 0, c: 0 });
      this.session.extendStroke({ r: 1, c: 1 });
      this.session.endStroke();
      soundEngine.playPlace(true);
      this.syncBoard();
      this.markStepSuccess();
      return;
    }

    if (this.step === 2) {
      this.ensureStep2Pane();
      const pane = this.session.getPanes()[0];
      if (pane) {
        this.session.selectPane(pane.id);
        this.session.startReshapeStroke({ r: 0, c: 0 });
        this.session.extendReshapeStroke({ r: 1, c: 0 });
        this.session.endReshapeStroke();
        this.session.setPaneLocked(pane.id, true);
        soundEngine.playLock(true);
        this.syncBoard();
        this.markStepSuccess();
      }
      return;
    }

    if (this.step === 3) {
      this.handleHintButton();
    }
  }

  private markStepSuccess(): void {
    if (this.stepCompleted || this.destroyed) return;
    this.stepCompleted = true;
    const { strings } = this.options;
    this.statusEl.textContent = strings.tutorialStepSuccess;
    this.statusEl.hidden = false;
    this.handEl.style.opacity = '0';

    if (this.step < 3) {
      const nextStep = (this.step + 1) as 2 | 3;
      this.advanceTimer = window.setTimeout(() => {
        this.advanceTimer = null;
        if (!this.destroyed) {
          this.loadStep(nextStep);
        }
      }, 650);
    } else {
      this.autoBtnEl.hidden = true;
      this.finishBtnEl.hidden = false;
      this.advanceTimer = window.setTimeout(() => {
        this.advanceTimer = null;
        if (!this.destroyed) {
          this.complete();
        }
      }, 1200);
    }
  }

  private syncDraftOnly(): void {
    const draft =
      this.step === 2 && this.session.getReshapeDraftCells().length > 0
        ? this.session.getReshapeDraftCells()
        : this.session.getDraftCells();
    this.draftPathEl.setAttribute('d', draft.length > 0 ? buildPaneSvgPath(draft, PANE_OPTS) : '');
  }

  private syncBoard(): void {
    const panes = this.session.getPanes();
    const selectedId = this.session.getSelectedPaneId();
    const paletteLen = this.options.theme.paneColors.length;

    const paths: string[] = [];
    for (const pane of panes) {
      const d = buildPaneSvgPath(pane.cells, PANE_OPTS);
      if (!d) continue;
      const colorIdx = ((pane.colorIndex % paletteLen) + paletteLen) % paletteLen;
      const lockedClass = pane.locked ? ' is-locked' : '';
      paths.push(
        `<path class="pane-shape is-valid${lockedClass}" data-pane-id="${pane.id}" d="${d}" fill="url(#tutPaneGrad${colorIdx})" fill-rule="evenodd" />`
      );
      if (pane.locked) {
        paths.push(
          `<path class="pane-lock-outline" d="${d}" fill="none" stroke="${this.options.theme.wallHighlight}" stroke-width="2.4" stroke-linejoin="round" />`
        );
      }
    }

    this.panesPathsEl.innerHTML = paths.join('');

    const selectedPane = panes.find((p) => p.id === selectedId && !p.locked);
    this.selectionPathEl.setAttribute(
      'd',
      selectedPane ? buildPaneSvgPath(selectedPane.cells, PANE_OPTS) : ''
    );

    this.syncDraftOnly();

    if (this.step === 2) {
      this.editBarEl.hidden = !selectedPane;
      const lockBtn = this.editBarEl.querySelector('[data-tut-lock="1"]');
      if (lockBtn) {
        const isLocked = panes[0]?.locked === true;
        lockBtn.innerHTML = isLocked
          ? `${ICON_UNLOCK}<span>${this.options.strings.editUnlockBtn}</span>`
          : `${ICON_LOCK}<span>${this.options.strings.editLockBtn}</span>`;
      }
    }

    if (this.step === 3 && this.stepCompleted) {
      const hintBtn = this.hintBarEl.querySelector('[data-tut-hint="1"]');
      if (hintBtn) {
        hintBtn.innerHTML = `${ICON_CHECK}<span>${this.options.strings.tutorialStepSuccess}</span>`;
      }
    }
  }

  private syncHandGuide(): void {
    this.handEl.classList.remove('is-step-1', 'is-step-2-tap', 'is-step-2-lock', 'is-step-3');
    this.handEl.style.opacity = '1';

    if (this.step === 1) {
      this.handEl.classList.add('is-step-1');
    } else if (this.step === 2) {
      this.handEl.classList.add(this.session.getSelectedPaneId() ? 'is-step-2-lock' : 'is-step-2-tap');
    } else {
      this.handEl.classList.add('is-step-3');
    }
  }

  private spawnExitGhost(): void {
    if (
      this.isReducedMotion() ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function' ||
      !this.backdropEl ||
      typeof this.backdropEl.cloneNode !== 'function'
    ) {
      return;
    }
    const ghost = this.backdropEl.cloneNode(true) as HTMLElement;
    ghost.className = 'modal-backdrop-ghost is-closing';
    ghost.setAttribute('aria-hidden', 'true');
    if (this.options.zoomOrigin) {
      ghost.style.setProperty('--zoom-origin-x', this.options.zoomOrigin.x);
      ghost.style.setProperty('--zoom-origin-y', this.options.zoomOrigin.y);
    }
    const stripDataAttrs = (el: Element): void => {
      for (const attr of [...(el.attributes ?? [])]) {
        if (attr.name.startsWith('data-') || attr.name === 'id') {
          el.removeAttribute(attr.name);
        }
      }
      for (const child of Array.from(el.children ?? [])) {
        stripDataAttrs(child);
      }
    };
    stripDataAttrs(ghost);
    this.container.appendChild(ghost);
    window.setTimeout(() => {
      ghost.remove?.();
    }, 165);
  }

  public closeAnimated(): void {
    this.complete();
  }

  private complete(): void {
    if (this.destroyed) return;
    this.spawnExitGhost();
    this.destroy();
    this.options.onComplete();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearTimers();

    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.handleKeyDown);
    }

    this.backdropEl?.remove?.();
  }
}
