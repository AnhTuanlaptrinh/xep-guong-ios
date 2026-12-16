import { soundEngine } from '../audio/soundEngine';
import { describeHintReason } from '../core/hintReason';
import { buildPaneSvgPath } from '../core/paneGeometry';
import { PuzzleSession, findFreeformBridgePath } from '../core/session';
import {
  extractSuggestedShapes,
  findCandidatePlacementsForClueCell,
  findCandidatePlacementsForShape,
  shouldShowShapeSuggestionTray,
  type PlayMode,
  type SuggestedShapeItem
} from '../core/shapeSuggestions';
import { coordKey, SHAPE_TEMPLATES } from '../core/shapes';
import type { BoardEvaluation, Coord, Pane, PuzzleDef } from '../core/types';
import { haptics } from '../haptics/haptics';
import type { I18nStrings } from '../i18n/strings';
import type { GameSettings } from '../storage/saveStore';
import {
  ICON_CHECK,
  ICON_CLEAR,
  ICON_CLOSE,
  ICON_HINT,
  ICON_LOCK,
  ICON_PENCIL_MARK,
  ICON_REDO,
  ICON_UNDO,
  ICON_UNLOCK,
  ICON_WALL,
  MOON_SVG,
  STAR_SVG,
  SUN_SVG,
  getRuleIcon,
  renderDifficultyStars,
  renderMiniShapeSvg
} from './icons';
import type { GlassTheme } from './themes';

export interface BoardViewCallbacks {
  onChange: (panes: Pane[], evalResult: BoardEvaluation) => void;
  onSolved: (panes: Pane[]) => void;
  canUseHint?: () => boolean;
  onConsumeHint?: () => void;
  initialHintBalance?: number;
  playMode?: PlayMode;
}

interface SuggestChipRef {
  btn: HTMLButtonElement;
  svgSlot: HTMLElement;
  metaEl: HTMLElement;
  countEl: HTMLElement | null;
  lastSvgState: 'normal' | 'active' | 'dimmed' | null;
  lastLabel: string;
  lastCountText: string;
}

const PANE_PATH_OPTS = { cellSize: 100, inset: 3, convexRadius: 16 } as const;
const SVG_NS = 'http://www.w3.org/2000/svg';

function ruleDescription(puzzle: PuzzleDef, settings: GameSettings, strings: I18nStrings): string {
  const r = puzzle.rule;
  switch (r.type) {
    case 'number_rect':
      return strings.ruleNumberRect;
    case 'shape_fixed':
      return strings.ruleShapeFixed(settings.lang === 'vi' ? r.template.labelVi : r.template.labelEn);
    case 'one_shape':
      return strings.ruleOneShape;
    case 'star':
      return strings.ruleStar(r.pieceSize, r.rectOnly);
    case 'sun_moon':
      return strings.ruleSunMoon(r.pieceSize, r.rectOnly);
    case 'shape_palette':
      return strings.ruleShapePalette;
    case 'shape_quota':
      return strings.ruleShapeQuota;
    case 'freeform_mix':
      return r.variant === 'hybrid_clues'
        ? strings.ruleFreeformMixHybrid
        : strings.ruleFreeformMixArea;
  }
}

export class BoardView {
  private readonly container: HTMLElement;
  private readonly session: PuzzleSession;
  private settings: GameSettings;
  private theme: GlassTheme;
  private strings: I18nStrings;
  private readonly callbacks: BoardViewCallbacks;
  private readonly playMode: PlayMode;

  private gridWrapEl!: HTMLElement;
  private gridEl!: HTMLElement;
  private panesPathsEl!: SVGGElement;
  private selectionOutlineEl!: SVGPathElement;
  private ghostPathEl: SVGPathElement | null = null;
  private draftPathEl!: SVGPathElement;
  private cellsEls: HTMLElement[][] = [];
  private ruleExtrasEl!: HTMLElement;
  private ghostBadgeEl: HTMLElement | null = null;
  private draftBadgeEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private noteBtn: HTMLButtonElement | null = null;
  private hintBtn!: HTMLButtonElement;
  private hintBalancePillEl!: HTMLElement;
  private hintFlyBadgeEl!: HTMLElement;
  private pointerHaloEl!: HTMLElement;
  private trailPool: HTMLElement[] = [];
  private trailHead = 0;
  private trailToggleA = true;
  private lastTrailClient: { x: number; y: number } | null = null;
  private editToolbarEl!: HTMLElement;
  private editLockBtn!: HTMLButtonElement;
  private editDeleteBtn!: HTMLButtonElement;
  private editDoneBtn!: HTMLButtonElement;

  private hintBalance = 5;
  private noteMode = false;
  private markPaintValue: boolean | null = null;
  private activePointerId: number | null = null;
  private lastPointerCell: Coord | null = null;
  private pointerDownClient: { x: number; y: number } | null = null;
  private pointerDownTimeMs = 0;
  private didPointerMovePastThreshold = false;
  private didPointerChangeCell = false;
  private pendingTapPaneId: string | null = null;
  private pendingTapPaneLocked = false;
  private reshapingActive = false;
  private longPressTriggered = false;
  private cachedGridRect: DOMRect | null = null;
  private lastRuleExtrasSig: string | null = null;
  private ruleExtrasInitKey: string | null = null;
  private lastRuleExtrasPuzzleId: string | null = null;
  private trayEl: HTMLElement | null = null;
  private trayToggleBtn: HTMLButtonElement | null = null;
  private ruleExtrasScrollEl: HTMLElement | null = null;
  private suggestChipRefs: Map<string, SuggestChipRef> = new Map();
  private trayScrollLeft = 0;
  private trayScrollRafId: number | null = null;
  private selectedSuggestShapeId: string | null = null;
  private lastBlockedCoordKey: string | null = null;
  private justPlacedPaneId: string | null = null;
  private justLockedPaneId: string | null = null;
  private toastTimer: number | null = null;
  private wallPulseTimer: number | null = null;
  private solvedTimer: number | null = null;
  private longPressTimer: number | null = null;
  private springTimer: number | null = null;
  private hintFlyTimer: number | null = null;
  private lockAnimTimer: number | null = null;
  private hintShakeTimer: number | null = null;
  private solvedFired = false;
  private suggestionsCollapsed = false;
  private ghostSource:
    | { kind: 'shape'; shapeId: string; cells: Coord[]; allowFlip: boolean }
    | { kind: 'clue'; cell: Coord }
    | null = null;
  private ghostCandidates: Coord[][] = [];
  private ghostIndex = 0;
  private cachedSuggestedItems: SuggestedShapeItem[] = [];

  private readonly handleResize = (): void => {
    this.cachedGridRect = null;
    this.lastPointerCell = null;
  };

  constructor(
    container: HTMLElement,
    session: PuzzleSession,
    settings: GameSettings,
    theme: GlassTheme,
    strings: I18nStrings,
    callbacks: BoardViewCallbacks
  ) {
    this.container = container;
    this.session = session;
    this.settings = settings;
    this.theme = theme;
    this.strings = strings;
    this.callbacks = callbacks;
    this.playMode = callbacks.playMode ?? 'campaign';
    if (callbacks.initialHintBalance !== undefined) {
      this.hintBalance = callbacks.initialHintBalance;
    }

    this.renderShell();
    this.updateBoard();

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResize);
    }
  }

  public destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
    }
    this.clearLongPressTimer();
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.wallPulseTimer !== null) {
      window.clearTimeout(this.wallPulseTimer);
      this.wallPulseTimer = null;
    }
    if (this.solvedTimer !== null) {
      window.clearTimeout(this.solvedTimer);
      this.solvedTimer = null;
    }
    if (this.springTimer !== null) {
      window.clearTimeout(this.springTimer);
      this.springTimer = null;
    }
    if (this.hintFlyTimer !== null) {
      window.clearTimeout(this.hintFlyTimer);
      this.hintFlyTimer = null;
    }
    if (this.lockAnimTimer !== null) {
      window.clearTimeout(this.lockAnimTimer);
      this.lockAnimTimer = null;
    }
    if (this.hintShakeTimer !== null) {
      window.clearTimeout(this.hintShakeTimer);
      this.hintShakeTimer = null;
    }
    if (this.trayScrollRafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.trayScrollRafId);
      }
      this.trayScrollRafId = null;
    }
    this.activePointerId = null;
    this.markPaintValue = null;
    this.cachedGridRect = null;
    this.lastPointerCell = null;
    this.pointerDownClient = null;
    this.lastTrailClient = null;
    this.resetGhostStateAndDom();
    this.selectedSuggestShapeId = null;
    this.trayScrollLeft = 0;
    this.ruleExtrasInitKey = null;
    this.lastRuleExtrasPuzzleId = null;
    this.lastRuleExtrasSig = null;
    this.trayEl = null;
    this.trayToggleBtn = null;
    this.ruleExtrasScrollEl = null;
    this.suggestChipRefs.clear();
    this.cachedSuggestedItems = [];
    this.ghostPathEl = null;
    this.ghostBadgeEl = null;
    this.trailPool = [];
    this.cellsEls = [];
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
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

  public setHintBalance(balance: number): void {
    this.hintBalance = Math.max(0, Math.floor(balance));
    if (this.hintBalancePillEl) {
      this.hintBalancePillEl.textContent = String(this.hintBalance);
    }
    if (this.hintBtn) {
      this.hintBtn.setAttribute('aria-label', `${this.strings.hint} (${this.strings.hintCountAria(this.hintBalance)})`);
    }
  }

  public triggerHintFlyBadge(deltaText: string): void {
    if (!this.hintFlyBadgeEl) return;
    this.hintFlyBadgeEl.textContent = deltaText;
    this.hintFlyBadgeEl.hidden = false;
    this.hintFlyBadgeEl.classList.remove('is-flying');
    void this.hintFlyBadgeEl.offsetWidth;
    this.hintFlyBadgeEl.classList.add('is-flying');
    if (this.hintFlyTimer !== null) window.clearTimeout(this.hintFlyTimer);
    this.hintFlyTimer = window.setTimeout(() => {
      this.hintFlyTimer = null;
      this.hintFlyBadgeEl.classList.remove('is-flying');
      this.hintFlyBadgeEl.hidden = true;
    }, 920);
  }

  private triggerMicroSpring(cells: Coord[]): void {
    if (this.isReducedMotion() || cells.length === 0) return;
    for (const c of cells) {
      const el = this.cellsEls[c.r]?.[c.c];
      if (!el) continue;
      el.classList.remove('is-micro-spring');
      void el.offsetWidth;
      el.classList.add('is-micro-spring');
    }
    if (this.springTimer !== null) window.clearTimeout(this.springTimer);
    this.springTimer = window.setTimeout(() => {
      this.springTimer = null;
      for (const row of this.cellsEls) {
        for (const el of row) {
          el.classList.remove('is-micro-spring');
        }
      }
    }, 220);
  }

  private updatePointerHalo(clientX: number, clientY: number): void {
    if (!this.pointerHaloEl || this.isReducedMotion()) return;
    const rect = this.cachedGridRect ?? this.gridEl.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.pointerHaloEl.hidden = false;
    this.pointerHaloEl.style.setProperty('transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);
  }

  private hidePointerHalo(): void {
    if (this.pointerHaloEl) {
      this.pointerHaloEl.hidden = true;
    }
    this.lastTrailClient = null;
  }

  private emitFingerTrail(clientX: number, clientY: number): void {
    if (this.trailPool.length === 0 || this.isReducedMotion()) return;
    if (this.lastTrailClient) {
      const dist = Math.hypot(clientX - this.lastTrailClient.x, clientY - this.lastTrailClient.y);
      if (dist < 10) return;
    }
    this.lastTrailClient = { x: clientX, y: clientY };

    const rect = this.cachedGridRect ?? this.gridEl.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const dot = this.trailPool[this.trailHead];
    this.trailHead = (this.trailHead + 1) % this.trailPool.length;
    this.trailToggleA = !this.trailToggleA;

    const trailId = this.settings.trailEffect ?? 'mirror';
    dot.hidden = false;
    dot.style.setProperty('--trail-x', `${x.toFixed(1)}px`);
    dot.style.setProperty('--trail-y', `${y.toFixed(1)}px`);
    dot.style.setProperty('transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);
    dot.classList.remove(
      'is-trail-mirror',
      'is-trail-stardust',
      'is-trail-emerald',
      'is-trail-prism',
      'is-active-a',
      'is-active-b'
    );
    dot.classList.add(`is-trail-${trailId}`, this.trailToggleA ? 'is-active-a' : 'is-active-b');
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2100);
  }

  public getSelectedSuggestShapeId(): string | null {
    return this.selectedSuggestShapeId;
  }

  public hasGhostPreview(): boolean {
    return this.ghostSource !== null && this.ghostCandidates.length > 0;
  }

  private resetGhostStateAndDom(): boolean {
    if (this.ghostSource === null && this.ghostCandidates.length === 0) return false;
    this.ghostSource = null;
    this.ghostCandidates = [];
    this.ghostIndex = 0;
    if (this.ghostPathEl) {
      this.ghostPathEl.setAttribute('d', '');
      this.ghostPathEl.classList.remove('is-visible');
    }
    if (this.ghostBadgeEl) {
      this.ghostBadgeEl.textContent = '';
      this.ghostBadgeEl.hidden = true;
    }
    return true;
  }

  public clearGhostPreview(): void {
    if (this.ghostSource === null && this.ghostCandidates.length === 0) return;
    this.resetGhostStateAndDom();
    this.syncRuleExtras(this.session.evaluate(), this.session.getPanes().length);
  }

  private renderGhostOverlay(): void {
    const candidate = this.ghostCandidates[this.ghostIndex];
    if (!candidate || candidate.length === 0) {
      this.clearGhostPreview();
      return;
    }
    if (this.ghostPathEl) {
      this.ghostPathEl.setAttribute('d', buildPaneSvgPath(candidate, PANE_PATH_OPTS));
      this.ghostPathEl.classList.add('is-visible');
    }
    if (this.ghostBadgeEl) {
      this.ghostBadgeEl.textContent = this.strings.ghostPreviewBadge(this.ghostIndex + 1, this.ghostCandidates.length);
      this.ghostBadgeEl.hidden = false;
    }
  }

  private triggerShapeGhostPreview(item: SuggestedShapeItem): void {
    if (this.solvedFired) return;
    this.selectedSuggestShapeId = item.id;
    const puzzle = this.session.puzzle;
    if (
      this.ghostSource?.kind === 'shape' &&
      this.ghostSource.shapeId === item.id &&
      this.ghostCandidates.length > 0
    ) {
      this.ghostIndex = (this.ghostIndex + 1) % this.ghostCandidates.length;
    } else {
      const candidates = findCandidatePlacementsForShape(
        puzzle,
        this.session.getPanes(),
        item.template.cells,
        item.allowFlip
      );
      if (candidates.length === 0) {
        this.resetGhostStateAndDom();
        this.syncRuleExtras(this.session.evaluate(), this.session.getPanes().length);
        soundEngine.playErrorTap();
        void haptics.tapMedium();
        this.showToast(this.strings.ghostNoCandidateToast);
        return;
      }
      this.ghostSource = {
        kind: 'shape',
        shapeId: item.id,
        cells: item.template.cells,
        allowFlip: item.allowFlip
      };
      this.ghostCandidates = candidates;
      this.ghostIndex = 0;
    }
    soundEngine.playStep(1, false);
    void haptics.tapLight();
    this.renderGhostOverlay();
    this.syncRuleExtras(this.session.evaluate(), this.session.getPanes().length);
  }

  private triggerClueGhostPreview(coord: Coord): void {
    if (this.solvedFired) return;
    const puzzle = this.session.puzzle;
    if (
      this.ghostSource?.kind === 'clue' &&
      this.ghostSource.cell.r === coord.r &&
      this.ghostSource.cell.c === coord.c &&
      this.ghostCandidates.length > 0
    ) {
      this.ghostIndex = (this.ghostIndex + 1) % this.ghostCandidates.length;
    } else {
      const candidates = findCandidatePlacementsForClueCell(puzzle, this.session.getPanes(), coord);
      if (candidates.length === 0) {
        this.clearGhostPreview();
        soundEngine.playErrorTap();
        void haptics.tapMedium();
        this.showToast(this.strings.ghostClueNoCandidateToast);
        return;
      }
      this.ghostSource = { kind: 'clue', cell: { r: coord.r, c: coord.c } };
      this.ghostCandidates = candidates;
      this.ghostIndex = 0;
    }
    soundEngine.playStep(1, false);
    void haptics.tapLight();
    this.renderGhostOverlay();
    this.syncRuleExtras(this.session.evaluate(), this.session.getPanes().length);
  }

  public triggerUndo(): void {
    this.clearGhostPreview();
    if (this.session.undo()) {
      soundEngine.playStep(2, true);
      void haptics.tapLight();
      this.syncAfterEdit();
    }
  }

  public triggerRedo(): void {
    this.clearGhostPreview();
    if (this.session.redo()) {
      soundEngine.playStep(4, false);
      void haptics.tapLight();
      this.syncAfterEdit();
    }
  }

  public hasActiveSelection(): boolean {
    return Boolean(this.session.getSelectedPaneId());
  }

  public clearActiveSelection(): boolean {
    if (!this.session.getSelectedPaneId()) return false;
    this.session.deselectPane();
    this.renderBoardState(this.session.evaluate());
    return true;
  }

  public isNoteMode(): boolean {
    return this.noteMode;
  }

  public setNoteMode(enabled: boolean): void {
    this.clearGhostPreview();
    this.noteMode = enabled;
    if (enabled && this.session.getSelectedPaneId()) {
      this.session.deselectPane();
      this.session.cancelStroke();
      this.session.cancelReshapeStroke();
      this.renderBoardState(this.session.evaluate());
    }
    if (this.noteBtn) {
      this.noteBtn.classList.toggle('is-active', enabled);
      this.noteBtn.setAttribute('aria-pressed', String(enabled));
    }
  }

  private syncCellMarksDom(): void {
    const puzzle = this.session.puzzle;
    for (let r = 0; r < puzzle.rows; r++) {
      for (let c = 0; c < puzzle.cols; c++) {
        const el = this.cellsEls[r]?.[c];
        if (el) {
          el.classList.toggle('has-note', this.session.hasCellMark({ r, c }));
        }
      }
    }
  }

  public triggerClear(): void {
    this.clearGhostPreview();
    if (this.session.clearBoard()) {
      soundEngine.playDelete();
      void haptics.tapMedium();
      this.syncAfterEdit();
    } else if (this.session.clearCellMarks()) {
      soundEngine.playDelete();
      void haptics.tapLight();
      this.syncCellMarksDom();
    }
  }

  public triggerHint(): void {
    this.clearGhostPreview();
    const canUse = this.callbacks.canUseHint ? this.callbacks.canUseHint() : true;
    if (!canUse) {
      soundEngine.playErrorTap();
      void haptics.tapMedium();
      this.showToast(this.strings.hintEmptyToast);
      if (this.hintBtn) {
        this.hintBtn.classList.remove('is-shaking');
        void this.hintBtn.offsetWidth;
        this.hintBtn.classList.add('is-shaking');
        if (this.hintShakeTimer !== null) window.clearTimeout(this.hintShakeTimer);
        this.hintShakeTimer = window.setTimeout(() => {
          this.hintShakeTimer = null;
          this.hintBtn.classList.remove('is-shaking');
        }, 320);
      }
      return;
    }

    const panesBefore = this.session.getPanes();
    const res = this.session.applyHint();
    if (res.kind === 'already_solved') {
      return;
    }

    this.callbacks.onConsumeHint?.();
    const reasonToast = describeHintReason(this.session.puzzle, panesBefore, res, this.settings.lang);

    if (res.kind === 'removed_invalid') {
      soundEngine.playDelete();
      void haptics.tapMedium();
      this.showToast(reasonToast);
      this.syncAfterEdit();
    } else if (res.kind === 'revealed_pane') {
      this.justPlacedPaneId = res.pane.id;
      this.triggerMicroSpring(res.pane.cells);
      soundEngine.playPlace(true);
      void haptics.tapLight();
      this.showToast(reasonToast);
      this.syncAfterEdit();
    }
  }

  private renderShell(): void {
    const puzzle = this.session.puzzle;
    const ruleText = ruleDescription(puzzle, this.settings, this.strings);
    const hasWalls = puzzle.walls.length > 0;

    this.container.innerHTML = `
      <div class="rule-card">
        <div class="rule-card-head">
          <div class="rule-head-left">
            <span class="rule-icon-chip">${getRuleIcon(puzzle.rule)}</span>
            <span class="rule-badge">${this.strings.ruleLabel}</span>
          </div>
          <div class="rule-head-right">
            <span class="ghost-preview-badge" hidden></span>
            <span class="draft-badge" hidden></span>
            ${renderDifficultyStars(puzzle.difficulty, true, this.strings)}
            <span class="rule-dims">${puzzle.rows}×${puzzle.cols}</span>
          </div>
        </div>
        <p class="rule-text">${ruleText}</p>
        ${hasWalls ? `<p class="wall-note">${ICON_WALL}<span>${this.strings.wallNotice}</span></p>` : ''}
        <div class="rule-extras"></div>
        <div class="rule-progress-track" aria-hidden="true"><div class="rule-progress-fill"></div></div>
      </div>

      <div class="board-stage">
        <div class="glass-grid-wrap" style="--rows:${puzzle.rows};--cols:${puzzle.cols};--aspect:${puzzle.cols} / ${puzzle.rows}">
          <div class="glass-grid" style="--rows:${puzzle.rows};--cols:${puzzle.cols}"></div>
          ${this.renderWallsSvg(puzzle)}
        </div>
        <div class="board-toast" role="status" aria-live="polite"></div>
      </div>

      <div class="action-dock">
        <button class="dock-btn pressable" data-act="undo" type="button" aria-label="${this.strings.undo}">
          ${ICON_UNDO}<span>${this.strings.undo}</span>
        </button>
        <button class="dock-btn pressable" data-act="redo" type="button" aria-label="${this.strings.redo}">
          ${ICON_REDO}<span>${this.strings.redo}</span>
        </button>
        <button class="dock-btn dock-note pressable" data-act="note" type="button" aria-pressed="false" aria-label="${this.strings.noteToolBtn}">
          ${ICON_PENCIL_MARK}<span>${this.strings.noteToolBtn}</span>
        </button>
        <button class="dock-btn dock-hint pressable" data-act="hint" type="button" aria-label="${this.strings.hint}">
          ${ICON_HINT}<span>${this.strings.hint}</span>
        </button>
        <button class="dock-btn dock-clear pressable" data-act="clear" type="button" aria-label="${this.strings.clear}">
          ${ICON_CLEAR}<span>${this.strings.clear}</span>
        </button>
      </div>
    `;

    this.ruleExtrasEl = this.container.querySelector('.rule-extras')!;
    this.ghostBadgeEl = this.container.querySelector('.ghost-preview-badge');
    this.draftBadgeEl = this.container.querySelector('.draft-badge')!;
    this.progressFillEl = this.container.querySelector('.rule-progress-fill')!;
    this.toastEl = this.container.querySelector('.board-toast')!;
    this.gridWrapEl = this.container.querySelector('.glass-grid-wrap')!;
    this.gridEl = this.container.querySelector('.glass-grid')!;
    this.undoBtn = this.container.querySelector('[data-act="undo"]')!;
    this.redoBtn = this.container.querySelector('[data-act="redo"]')!;
    this.noteBtn = this.container.querySelector('[data-act="note"]');
    this.hintBtn = this.container.querySelector('[data-act="hint"]')!;

    this.hintBalancePillEl = document.createElement('span');
    this.hintBalancePillEl.className = 'hint-balance-pill';
    this.hintBalancePillEl.textContent = String(this.hintBalance);
    this.hintBtn.appendChild(this.hintBalancePillEl);

    this.hintFlyBadgeEl = document.createElement('span');
    this.hintFlyBadgeEl.className = 'hint-fly-badge';
    this.hintFlyBadgeEl.hidden = true;
    this.hintFlyBadgeEl.setAttribute('aria-hidden', 'true');
    this.hintBtn.appendChild(this.hintFlyBadgeEl);

    this.editToolbarEl = document.createElement('div');
    this.editToolbarEl.className = 'edit-toolbar';
    this.editToolbarEl.hidden = true;
    this.editToolbarEl.setAttribute('role', 'toolbar');

    this.editLockBtn = document.createElement('button');
    this.editLockBtn.className = 'edit-tool-btn';
    this.editLockBtn.type = 'button';
    this.editLockBtn.setAttribute('data-edit-act', 'lock');
    this.editLockBtn.innerHTML = `${ICON_LOCK}<span>${this.strings.editLockBtn}</span>`;

    this.editDeleteBtn = document.createElement('button');
    this.editDeleteBtn.className = 'edit-tool-btn is-danger';
    this.editDeleteBtn.type = 'button';
    this.editDeleteBtn.setAttribute('data-edit-act', 'delete');
    this.editDeleteBtn.innerHTML = `${ICON_CLEAR}<span>${this.strings.editDeleteBtn}</span>`;

    this.editDoneBtn = document.createElement('button');
    this.editDoneBtn.className = 'edit-tool-btn is-done';
    this.editDoneBtn.type = 'button';
    this.editDoneBtn.setAttribute('data-edit-act', 'done');
    this.editDoneBtn.innerHTML = `${ICON_CHECK}<span>${this.strings.editDoneBtn}</span>`;

    this.editToolbarEl.appendChild(this.editLockBtn);
    this.editToolbarEl.appendChild(this.editDeleteBtn);
    this.editToolbarEl.appendChild(this.editDoneBtn);
    const stageHost = this.container.querySelector('.board-stage') ?? this.container;
    stageHost.appendChild(this.editToolbarEl);

    this.editLockBtn.addEventListener('click', () => {
      this.clearGhostPreview();
      const selId = this.session.getSelectedPaneId();
      if (!selId) return;
      const res = this.session.togglePaneLock(selId);
      if (res.changed) {
        if (res.locked) {
          this.justLockedPaneId = selId;
        }
        soundEngine.playLock(res.locked);
        void haptics.tapMedium();
        this.showToast(res.locked ? this.strings.paneLockedToast : this.strings.paneUnlockedToast);
        this.syncAfterEdit();
      }
    });

    this.editDeleteBtn.addEventListener('click', () => {
      this.clearGhostPreview();
      if (this.session.deleteSelectedPane()) {
        soundEngine.playDelete();
        void haptics.tapMedium();
        this.syncAfterEdit();
      }
    });

    this.editDoneBtn.addEventListener('click', () => {
      this.clearGhostPreview();
      this.session.deselectPane();
      void haptics.tapLight();
      this.renderBoardState(this.session.evaluate());
    });

    this.undoBtn.addEventListener('click', () => this.triggerUndo());
    this.redoBtn.addEventListener('click', () => this.triggerRedo());
    this.noteBtn?.addEventListener('click', () => {
      const next = !this.noteMode;
      this.setNoteMode(next);
      soundEngine.playStep(next ? 3 : 2, !next);
      void haptics.tapLight();
      if (next) {
        this.showToast(this.strings.noteToolActiveToast);
      }
    });
    this.hintBtn.addEventListener('click', () => this.triggerHint());
    this.container.querySelector('[data-act="clear"]')!.addEventListener('click', () => this.triggerClear());

    this.buildCellsAndOverlay();
    this.attachPointerListeners();
  }

  private renderWallsSvg(puzzle: PuzzleDef): string {
    if (puzzle.walls.length === 0) return '';
    const w = puzzle.cols * 100;
    const h = puzzle.rows * 100;
    const coordsList = puzzle.walls.map((wk) => {
      const [kind, coords] = wk.split(':');
      const [r, c] = coords.split(',').map(Number);
      if (kind === 'h') {
        const y = (r + 1) * 100;
        return { x1: c * 100, y1: y, x2: (c + 1) * 100, y2: y };
      }
      const x = (c + 1) * 100;
      return { x1: x, y1: r * 100, x2: x, y2: (r + 1) * 100 };
    });

    const beds = coordsList
      .map((l) => `<line class="wall-bed" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" />`)
      .join('');
    const golds = coordsList
      .map((l) => `<line class="wall-brass" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" />`)
      .join('');

    return `<svg class="walls-overlay" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${beds}${golds}</svg>`;
  }

  private buildPanesOverlayDefs(): string {
    const colorGrads = this.theme.paneColors
      .map(
        (col, i) => `
        <linearGradient id="paneGlass${i}" x1="8%" y1="6%" x2="92%" y2="94%">
          <stop offset="0%" stop-color="${col}" stop-opacity="0.96"/>
          <stop offset="55%" stop-color="${col}" stop-opacity="0.86"/>
          <stop offset="100%" stop-color="${col}" stop-opacity="0.66"/>
        </linearGradient>`
      )
      .join('');

    return `
      <defs>
        ${colorGrads}
        <linearGradient id="draftGlassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${this.theme.accent}" stop-opacity="0.62"/>
          <stop offset="100%" stop-color="${this.theme.accent}" stop-opacity="0.38"/>
        </linearGradient>
        <pattern id="invalidHatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="6" height="16" fill="rgba(254, 202, 202, 0.28)"/>
        </pattern>
      </defs>
      <g class="panes-paths"></g>
      <path class="draft-shape" d="" fill-rule="evenodd" />
    `;
  }

  private buildCellsAndOverlay(): void {
    const puzzle = this.session.puzzle;
    const clueMap = new Map<string, string>();
    for (const clue of puzzle.clues) {
      let html = '';
      if (clue.kind === 'number') html = `<span class="clue-num">${clue.value}</span>`;
      else if (clue.kind === 'star') html = STAR_SVG;
      else if (clue.kind === 'sun') html = SUN_SVG;
      else if (clue.kind === 'moon') html = MOON_SVG;
      clueMap.set(`${clue.r},${clue.c}`, html);
    }

    this.cellsEls = [];
    this.gridEl.innerHTML = '';

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'panes-overlay');
    svg.setAttribute('viewBox', `0 0 ${puzzle.cols * 100} ${puzzle.rows * 100}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = this.buildPanesOverlayDefs();
    this.gridEl.appendChild(svg);

    this.panesPathsEl = svg.querySelector('.panes-paths') as SVGGElement;
    this.draftPathEl = svg.querySelector('.draft-shape') as SVGPathElement;

    this.selectionOutlineEl = document.createElementNS(SVG_NS, 'path') as SVGPathElement;
    this.selectionOutlineEl.setAttribute('class', 'pane-selection-outline');
    this.selectionOutlineEl.setAttribute('d', '');
    this.selectionOutlineEl.setAttribute('fill', 'none');
    svg.appendChild(this.selectionOutlineEl);

    this.ghostPathEl = document.createElementNS(SVG_NS, 'path') as SVGPathElement;
    this.ghostPathEl.setAttribute('class', 'ghost-preview-shape');
    this.ghostPathEl.setAttribute('d', '');
    this.ghostPathEl.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(this.ghostPathEl);

    for (let r = 0; r < puzzle.rows; r++) {
      const rowEls: HTMLElement[] = [];
      for (let c = 0; c < puzzle.cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'glass-cell';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.innerHTML = `<div class="cell-content">${
          clueMap.get(`${r},${c}`) ?? ''
        }</div><span class="cell-note-mark" aria-hidden="true">×</span><span class="cell-x" aria-hidden="true">${ICON_CLOSE}</span><span class="cell-lock-badge" aria-hidden="true">${ICON_LOCK}</span>`;
        this.gridEl.appendChild(cell);
        rowEls.push(cell);
      }
      this.cellsEls.push(rowEls);
    }

    this.pointerHaloEl = document.createElement('div');
    this.pointerHaloEl.className = 'pointer-halo';
    this.pointerHaloEl.hidden = true;
    this.pointerHaloEl.setAttribute('aria-hidden', 'true');
    this.gridEl.appendChild(this.pointerHaloEl);

    this.trailPool = [];
    this.trailHead = 0;
    this.trailToggleA = true;
    this.lastTrailClient = null;
    for (let i = 0; i < 8; i++) {
      const dot = document.createElement('span');
      dot.className = 'finger-trail-dot';
      dot.hidden = true;
      dot.setAttribute('aria-hidden', 'true');
      this.gridEl.appendChild(dot);
      this.trailPool.push(dot);
    }
  }

  private coordFromClientPoint(clientX: number, clientY: number): Coord | null {
    const rect = this.cachedGridRect ?? this.gridEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const puzzle = this.session.puzzle;
    const cellW = rect.width / puzzle.cols;
    const cellH = rect.height / puzzle.rows;

    const relX = (clientX - rect.left) / cellW;
    const relY = (clientY - rect.top) / cellH;

    const c = Math.floor(relX);
    const r = Math.floor(relY);
    if (r < 0 || r >= puzzle.rows || c < 0 || c >= puzzle.cols) return null;

    return { r, c };
  }

  private pulseWallBlocked(coord: Coord): void {
    const key = coordKey(coord);
    if (this.lastBlockedCoordKey === key) return;
    this.lastBlockedCoordKey = key;
    void haptics.tapLight();
    this.gridWrapEl.classList.remove('is-wall-blocked');
    // Force class re-trigger only on rare blocked event, never on normal pointermove
    void this.gridWrapEl.offsetWidth;
    this.gridWrapEl.classList.add('is-wall-blocked');
    if (this.wallPulseTimer !== null) window.clearTimeout(this.wallPulseTimer);
    this.wallPulseTimer = window.setTimeout(() => {
      this.gridWrapEl.classList.remove('is-wall-blocked');
      this.wallPulseTimer = null;
    }, 240);
  }

  private attachPointerListeners(): void {
    const startLongPress = (pointerId: number, paneId: string): void => {
      this.clearLongPressTimer();
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        if (this.activePointerId !== pointerId || this.didPointerMovePastThreshold || this.solvedFired) {
          return;
        }
        this.longPressTriggered = true;
        this.reshapingActive = false;
        this.pendingTapPaneId = null;
        this.session.cancelStroke();
        this.session.cancelReshapeStroke();
        this.updateDraftOverlay();

        const res = this.session.togglePaneLock(paneId);
        if (res.changed) {
          if (res.locked) {
            this.justLockedPaneId = paneId;
          }
          soundEngine.playLock(res.locked);
          void haptics.tapMedium();
          this.showToast(res.locked ? this.strings.paneLockedToast : this.strings.paneUnlockedToast);
          this.syncAfterEdit();
        }
      }, 320);
    };

    this.gridEl.addEventListener('pointerdown', (e) => {
      if (this.solvedFired) return;
      soundEngine.unlockAndSync();
      this.cachedGridRect = this.gridEl.getBoundingClientRect();
      this.lastBlockedCoordKey = null;

      const coord = this.coordFromClientPoint(e.clientX, e.clientY);
      if (!coord) {
        this.cachedGridRect = null;
        this.lastPointerCell = null;
        return;
      }

      this.activePointerId = e.pointerId;
      this.lastPointerCell = coord;
      this.pointerDownClient = { x: e.clientX, y: e.clientY };
      this.pointerDownTimeMs = Date.now();
      this.didPointerMovePastThreshold = false;
      this.didPointerChangeCell = false;
      this.longPressTriggered = false;
      this.pendingTapPaneId = null;
      this.pendingTapPaneLocked = false;
      this.reshapingActive = false;

      try {
        this.gridEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in synthetic environments
      }

      if (this.noteMode) {
        const nextVal = this.session.toggleCellMark(coord);
        this.markPaintValue = nextVal;
        soundEngine.playStep(nextVal ? 3 : 2, !nextVal);
        void haptics.tapLight();
        this.updatePointerHalo(e.clientX, e.clientY);
        this.syncCellMarksDom();
        return;
      }

      const selectedPane = this.session.getSelectedPane();
      if (selectedPane) {
        const inSelected = selectedPane.cells.some((c) => c.r === coord.r && c.c === coord.c);
        if (!inSelected) {
          // Tap outside selected pane: deselect cleanly without placing 1x1 or deleting another pane
          this.session.deselectPane();
          this.session.cancelStroke();
          this.activePointerId = null;
          this.lastPointerCell = null;
          this.pointerDownClient = null;
          this.hidePointerHalo();
          this.renderBoardState(this.session.evaluate());
          return;
        }
        this.reshapingActive = true;
        this.session.startReshapeStroke(coord);
        startLongPress(e.pointerId, selectedPane.id);
        this.updatePointerHalo(e.clientX, e.clientY);
        return;
      }

      const hitPane = this.session.getPaneAt(coord);
      if (hitPane) {
        this.pendingTapPaneId = hitPane.id;
        this.pendingTapPaneLocked = Boolean(hitPane.locked);
        startLongPress(e.pointerId, hitPane.id);
        this.updatePointerHalo(e.clientX, e.clientY);
        if (!hitPane.locked) {
          this.session.startStroke(coord);
          soundEngine.playStep(1, false);
          void haptics.tapLight();
        } else {
          void haptics.tapLight();
        }
        return;
      }

      this.session.startStroke(coord);
      soundEngine.playStep(1, false);
      void haptics.tapLight();
      this.updatePointerHalo(e.clientX, e.clientY);
      this.updateDraftOverlay();
    });

    this.gridEl.addEventListener('pointermove', (e) => {
      if (this.activePointerId !== e.pointerId || this.solvedFired) return;
      this.updatePointerHalo(e.clientX, e.clientY);
      this.emitFingerTrail(e.clientX, e.clientY);

      if (this.pointerDownClient) {
        const dist = Math.hypot(e.clientX - this.pointerDownClient.x, e.clientY - this.pointerDownClient.y);
        if (dist > 8) {
          this.didPointerMovePastThreshold = true;
          this.clearLongPressTimer();
          this.clearGhostPreview();
        }
      }

      const coord = this.coordFromClientPoint(e.clientX, e.clientY);
      if (!coord) return;

      if (
        this.lastPointerCell &&
        this.lastPointerCell.r === coord.r &&
        this.lastPointerCell.c === coord.c
      ) {
        return;
      }

      this.didPointerMovePastThreshold = true;
      this.didPointerChangeCell = true;
      this.clearLongPressTimer();
      this.clearGhostPreview();
      const prevCell = this.lastPointerCell;
      this.lastPointerCell = coord;

      if (this.noteMode && this.markPaintValue !== null) {
        if (this.session.setCellMark(coord, this.markPaintValue)) {
          soundEngine.playStep(this.markPaintValue ? 3 : 2, !this.markPaintValue);
          void haptics.tapLight();
          this.syncCellMarksDom();
        }
        return;
      }

      if (this.reshapingActive) {
        const res = this.session.extendReshapeStroke(coord);
        if (res.action === 'add' || res.action === 'shrink') {
          if (!res.clamped) {
            this.lastBlockedCoordKey = null;
          }
          soundEngine.playStep(this.session.getReshapeDraftCells().length, res.action === 'shrink');
          if (!res.clamped) {
            void haptics.tapLight();
          }
          this.updateReshapeDraftOverlay();
        } else if (res.action === 'blocked' || res.clamped) {
          this.pulseWallBlocked(coord);
        }
        return;
      }

      if (this.pendingTapPaneLocked) {
        return;
      }

      if (this.session.getDrawMode() === 'rect') {
        const res = this.session.extendStroke(coord);
        if (res.action === 'add' || res.action === 'shrink') {
          if (!res.clamped) {
            this.lastBlockedCoordKey = null;
          }
          soundEngine.playStep(this.session.getDraftCells().length, res.action === 'shrink');
          if (!res.clamped) {
            void haptics.tapLight();
          }
          this.updateDraftOverlay();
        }
        if (res.action === 'blocked' || res.clamped) {
          this.pulseWallBlocked(coord);
        }
        return;
      }

      const draft = this.session.getDraftCells();
      if (draft.length === 0) return;

      const draftKeys = new Set(draft.map(coordKey));
      if (draftKeys.has(coordKey(coord))) {
        this.session.extendStroke(coord);
        this.lastBlockedCoordKey = null;
        return;
      }

      let fromCell: Coord;
      if (prevCell && draftKeys.has(coordKey(prevCell))) {
        fromCell = prevCell;
      } else {
        fromCell = draft[draft.length - 1];
        let bestDist = Infinity;
        for (let i = draft.length - 1; i >= 0; i--) {
          const cell = draft[i];
          const dist = Math.abs(cell.r - coord.r) + Math.abs(cell.c - coord.c);
          if (dist < bestDist) {
            bestDist = dist;
            fromCell = cell;
          }
        }
      }

      let steps: Coord[];
      let blockedAt: Coord | null = null;
      if (Math.abs(fromCell.r - coord.r) + Math.abs(fromCell.c - coord.c) === 1) {
        steps = [coord];
      } else {
        const lockedCellSet = new Set<string>();
        for (const pane of this.session.getPanes()) {
          if (pane.locked) {
            for (const cell of pane.cells) lockedCellSet.add(coordKey(cell));
          }
        }
        const bridge = findFreeformBridgePath(
          fromCell,
          coord,
          draft,
          this.session.getWallSet(),
          this.session.puzzle.rows,
          this.session.puzzle.cols,
          lockedCellSet
        );
        steps = bridge.path;
        blockedAt = bridge.blockedAt;
      }

      let mutated = false;
      let blockedCoord: Coord | null = null;
      for (const step of steps) {
        const res = this.session.extendStroke(step);
        if (res.action === 'add') {
          mutated = true;
        } else if (res.action === 'blocked') {
          blockedCoord = step;
          break;
        }
      }
      if (!blockedCoord && blockedAt) {
        blockedCoord = blockedAt;
      }

      if (mutated) {
        if (!blockedCoord) {
          this.lastBlockedCoordKey = null;
        }
        soundEngine.playStep(this.session.getDraftCells().length, false);
        void haptics.tapLight();
        this.updateDraftOverlay();
      }
      if (blockedCoord) {
        this.pulseWallBlocked(blockedCoord);
      }
    });

    const finish = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.clearLongPressTimer();
      this.hidePointerHalo();

      const upCoord = this.coordFromClientPoint(e.clientX, e.clientY) ?? this.lastPointerCell;
      const elapsed = Date.now() - this.pointerDownTimeMs;
      const wasLongPress = this.longPressTriggered;
      const movedPast = this.didPointerMovePastThreshold;
      const changedCell = this.didPointerChangeCell;
      const tapPaneId = this.pendingTapPaneId;
      const tapPaneLocked = this.pendingTapPaneLocked;
      const wasReshaping = this.reshapingActive;
      const wasNotePaint = this.markPaintValue !== null || this.noteMode;

      this.activePointerId = null;
      this.markPaintValue = null;
      this.lastPointerCell = null;
      this.pointerDownClient = null;
      this.cachedGridRect = null;
      this.lastBlockedCoordKey = null;
      this.didPointerMovePastThreshold = false;
      this.didPointerChangeCell = false;
      this.pendingTapPaneId = null;
      this.pendingTapPaneLocked = false;
      this.reshapingActive = false;
      this.longPressTriggered = false;

      if (wasLongPress || wasNotePaint) {
        return;
      }

      if (wasReshaping) {
        if (!this.session.isReshapeDragging() && !changedCell && elapsed < 320 && upCoord) {
          this.session.cancelReshapeStroke();
          const trimRes = this.session.trimSelectedCell(upCoord);
          if (trimRes.action === 'trimmed') {
            soundEngine.playStep(trimRes.pane.cells.length, true);
            void haptics.tapLight();
            this.triggerMicroSpring([upCoord]);
            this.syncAfterEdit();
          } else if (trimRes.action === 'deleted') {
            soundEngine.playDelete();
            void haptics.tapMedium();
            this.syncAfterEdit();
          } else if (trimRes.action === 'blocked') {
            soundEngine.playErrorTap();
            void haptics.tapMedium();
            if (trimRes.reason === 'would_disconnect' || trimRes.reason === 'not_rectangle') {
              this.showToast(this.strings.trimBlockedSplitToast);
            }
            this.renderBoardState(this.session.evaluate());
          }
          return;
        }

        const res = this.session.endReshapeStroke();
        if (res.action === 'updated') {
          this.justPlacedPaneId = res.pane.id;
          this.triggerMicroSpring(res.pane.cells);
          soundEngine.playPlace(res.valid);
          void (res.valid ? haptics.tapLight() : haptics.tapMedium());
          this.syncAfterEdit();
        } else {
          this.renderBoardState(this.session.evaluate());
        }
        return;
      }

      if (tapPaneId && (!movedPast || !changedCell)) {
        this.clearGhostPreview();
        this.session.cancelStroke();
        this.updateDraftOverlay();
        if (tapPaneLocked) {
          soundEngine.playErrorTap();
          void haptics.tapMedium();
          this.showToast(this.strings.paneLockedBlockedToast);
          return;
        }
        if (this.session.selectPane(tapPaneId)) {
          void haptics.tapLight();
          this.renderBoardState(this.session.evaluate());
        }
        return;
      }

      if (tapPaneLocked) {
        return;
      }

      if (!movedPast && !changedCell && upCoord && !this.session.getPaneAt(upCoord)) {
        const puzzle = this.session.puzzle;
        const clue = puzzle.clues.find((cl) => cl.r === upCoord.r && cl.c === upCoord.c);
        if (clue) {
          const allowsExplicit1x1 =
            (clue.kind === 'number' && clue.value === 1) ||
            (puzzle.rule.type === 'star' && puzzle.rule.pieceSize === 1);
          if (!allowsExplicit1x1) {
            this.session.cancelStroke();
            this.updateDraftOverlay();
            this.triggerClueGhostPreview(upCoord);
            return;
          }
        }
      }

      this.clearGhostPreview();
      const res = this.session.endStroke();
      if (res.action === 'place') {
        this.justPlacedPaneId = res.pane.id;
        this.triggerMicroSpring(res.pane.cells);
        soundEngine.playPlace(res.valid);
        void (res.valid ? haptics.tapLight() : haptics.tapMedium());
      } else if (res.action === 'delete') {
        soundEngine.playDelete();
        void haptics.tapLight();
      } else if (res.action === 'blocked_locked') {
        soundEngine.playErrorTap();
        void haptics.tapMedium();
        this.showToast(this.strings.paneLockedBlockedToast);
      }
      this.syncAfterEdit();
    };

    this.gridEl.addEventListener('pointerup', finish);
    this.gridEl.addEventListener('pointercancel', (e) => {
      if (this.activePointerId !== e.pointerId) return;
      this.clearLongPressTimer();
      this.hidePointerHalo();
      this.activePointerId = null;
      this.markPaintValue = null;
      this.lastPointerCell = null;
      this.pointerDownClient = null;
      this.cachedGridRect = null;
      this.lastBlockedCoordKey = null;
      this.didPointerMovePastThreshold = false;
      this.didPointerChangeCell = false;
      this.pendingTapPaneId = null;
      this.pendingTapPaneLocked = false;
      this.reshapingActive = false;
      this.longPressTriggered = false;
      this.session.cancelStroke();
      this.session.cancelReshapeStroke();
      this.updateDraftOverlay();
    });
    this.gridEl.addEventListener('lostpointercapture', (e) => {
      if (this.activePointerId === e.pointerId || this.activePointerId === null) {
        this.lastPointerCell = null;
      }
    });
  }

  private updateReshapeDraftOverlay(): void {
    const draft = this.session.getReshapeDraftCells();
    if (draft.length > 0) {
      this.draftPathEl.setAttribute('d', buildPaneSvgPath(draft, PANE_PATH_OPTS));
      this.draftBadgeEl.hidden = false;
      this.draftBadgeEl.textContent = this.strings.draftCellsCount(draft.length);
    } else {
      this.draftPathEl.setAttribute('d', '');
      this.draftBadgeEl.hidden = true;
    }
  }

  /**
   * 60fps pointermove fast-path: updates ONLY the active SVG draft path and badge,
   * avoiding evaluation, placed pane SVG rebuilds, ruleExtras rewrites, and cell DOM mutations.
   */
  private updateDraftOverlay(): void {
    const draft = this.session.getDraftCells();
    if (draft.length > 0) {
      this.draftPathEl.setAttribute('d', buildPaneSvgPath(draft, PANE_PATH_OPTS));
      this.draftBadgeEl.hidden = false;
      this.draftBadgeEl.textContent = this.strings.draftCellsCount(draft.length);
    } else {
      this.draftPathEl.setAttribute('d', '');
      this.draftBadgeEl.hidden = true;
    }
  }

  private syncAfterEdit(): void {
    this.resetGhostStateAndDom();
    const evalResult = this.session.evaluate();
    this.renderBoardState(evalResult);
    this.callbacks.onChange(this.session.getPanes(), evalResult);

    if (evalResult.isSolved && !this.solvedFired) {
      this.solvedFired = true;
      this.gridEl.classList.add('is-solved-mosaic');
      soundEngine.playSolvedFanfare();
      void haptics.success();
      this.solvedTimer = window.setTimeout(() => {
        this.solvedTimer = null;
        this.callbacks.onSolved(this.session.getPanes());
      }, 620);
    }
  }

  public updateBoard(): void {
    this.renderBoardState(this.session.evaluate());
  }

  private formatSuggestChipLabel(item: SuggestedShapeItem): string {
    if (item.isRectangle) {
      return `${item.rows}×${item.cols}`;
    }
    if (SHAPE_TEMPLATES[item.template.id]) {
      return item.template.id;
    }
    return this.strings.draftCellsCount(item.cellCount);
  }

  private syncRuleExtras(evalResult: BoardEvaluation, panesCount: number): void {
    const puzzle = this.session.puzzle;
    const panes = this.session.getPanes();
    const items = extractSuggestedShapes(puzzle, panes);
    this.cachedSuggestedItems = items;

    if (this.lastRuleExtrasPuzzleId !== puzzle.id) {
      this.lastRuleExtrasPuzzleId = puzzle.id;
      this.trayScrollLeft = 0;
      this.selectedSuggestShapeId = null;
    }

    const showSuggestionTray = shouldShowShapeSuggestionTray(puzzle, this.playMode) && items.length > 0;
    let kind: 'bank' | 'quota' | 'tray' | 'none' = 'none';
    if (
      puzzle.rule.type === 'shape_fixed' ||
      puzzle.rule.type === 'one_shape' ||
      puzzle.rule.type === 'shape_palette'
    ) {
      kind = 'bank';
    } else if (puzzle.rule.type === 'shape_quota') {
      kind = 'quota';
    } else if (showSuggestionTray) {
      kind = 'tray';
    }

    const activeGhostKey = this.ghostSource?.kind === 'shape' ? `shape:${this.ghostSource.shapeId}` : 'none';
    const selectedKey = this.selectedSuggestShapeId ?? 'none';
    const itemsSig = items
      .map(
        (it) =>
          `${it.id}:${it.placedCount}/${it.requiredCount ?? 'u'}:${it.completed ? 1 : 0}:${it.dimmed ? 1 : 0}`
      )
      .join(',');
    const paneIdsSig = panes.map((p) => p.id).join(',');

    let sig = 'none';
    if (puzzle.rule.type === 'shape_fixed') {
      sig = `fixed:${puzzle.id}:${this.playMode}:${activeGhostKey}:${selectedKey}:${itemsSig}:${paneIdsSig}`;
    } else if (puzzle.rule.type === 'one_shape') {
      const ids = panesCount === 0 ? 'empty' : (evalResult.activeCandidateIds ?? []).join(',');
      sig = `one:${puzzle.id}:${this.playMode}:${activeGhostKey}:${selectedKey}:${ids}:${itemsSig}:${paneIdsSig}`;
    } else if (puzzle.rule.type === 'shape_palette') {
      const ids = (evalResult.activeCandidateIds ?? []).join(',');
      sig = `palette:${puzzle.id}:${this.playMode}:${activeGhostKey}:${selectedKey}:${ids}:${itemsSig}:${paneIdsSig}`;
    } else if (puzzle.rule.type === 'shape_quota') {
      sig = `quota:${puzzle.id}:${this.playMode}:${activeGhostKey}:${selectedKey}:${itemsSig}:${paneIdsSig}`;
    } else if (showSuggestionTray) {
      sig = `tray:${puzzle.id}:${this.playMode}:${this.suggestionsCollapsed ? 1 : 0}:${activeGhostKey}:${selectedKey}:${itemsSig}:${paneIdsSig}`;
    }

    if (sig === this.lastRuleExtrasSig) return;
    this.lastRuleExtrasSig = sig;

    const initKey = `${puzzle.id}:${this.playMode}:${kind}`;
    const itemsOrderSig = items.map((it) => it.id).join(',');
    const fullInitKey = `${initKey}:${itemsOrderSig}`;

    if (this.ruleExtrasInitKey !== fullInitKey) {
      this.ruleExtrasInitKey = fullInitKey;
      this.suggestChipRefs.clear();
      this.trayEl = null;
      this.trayToggleBtn = null;
      this.ruleExtrasScrollEl = null;
      if (this.trayScrollRafId !== null) {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.trayScrollRafId);
        }
        this.trayScrollRafId = null;
      }

      if (kind === 'none') {
        this.ruleExtrasEl.innerHTML = '';
        return;
      }

      let rootEl: HTMLElement;
      let scroller: HTMLElement;

      if (kind === 'tray') {
        const trayEl = document.createElement('div');
        trayEl.className = 'suggestion-tray';

        const headEl = document.createElement('div');
        headEl.className = 'suggestion-tray-head';

        const titleEl = document.createElement('span');
        titleEl.className = 'suggestion-tray-title';
        titleEl.textContent = this.strings.suggestionTrayTitle;

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('type', 'button');
        toggleBtn.className = 'suggestion-toggle-btn';
        toggleBtn.setAttribute('data-toggle-suggestions', '1');
        toggleBtn.addEventListener('click', () => {
          this.suggestionsCollapsed = !this.suggestionsCollapsed;
          void haptics.tapLight();
          this.syncRuleExtras(this.session.evaluate(), this.session.getPanes().length);
        });

        headEl.appendChild(titleEl);
        headEl.appendChild(toggleBtn);

        scroller = document.createElement('div');
        scroller.className = 'suggestion-tray-chips';

        trayEl.appendChild(headEl);
        trayEl.appendChild(scroller);

        this.trayEl = trayEl;
        this.trayToggleBtn = toggleBtn;
        rootEl = trayEl;
      } else {
        scroller = document.createElement('div');
        scroller.className = kind === 'bank' ? 'shape-bank' : 'quota-bank';
        rootEl = scroller;
      }

      this.ruleExtrasScrollEl = scroller;

      for (const item of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('type', 'button');
        btn.setAttribute('data-suggest-shape', item.id);

        const svgSlot = document.createElement('span');
        svgSlot.className = 'suggest-chip-svg';
        svgSlot.setAttribute('aria-hidden', 'true');

        const metaEl = document.createElement('span');
        metaEl.className =
          kind === 'bank'
            ? 'shape-chip-meta'
            : kind === 'quota'
              ? 'quota-label'
              : 'suggestion-chip-label';

        btn.appendChild(svgSlot);
        btn.appendChild(metaEl);

        let countEl: HTMLElement | null = null;
        if (kind === 'quota') {
          countEl = document.createElement('span');
          countEl.className = 'quota-count';
          btn.appendChild(countEl);
        }

        const shapeId = item.id;
        btn.addEventListener('click', () => {
          const found = this.cachedSuggestedItems.find((it) => it.id === shapeId);
          if (found) {
            this.triggerShapeGhostPreview(found);
          }
        });

        scroller.appendChild(btn);
        this.suggestChipRefs.set(item.id, {
          btn,
          svgSlot,
          metaEl,
          countEl,
          lastSvgState: null,
          lastLabel: '',
          lastCountText: ''
        });
      }

      scroller.addEventListener(
        'scroll',
        () => {
          const left = Number((scroller as { scrollLeft?: number }).scrollLeft);
          if (Number.isFinite(left) && left >= 0) {
            this.trayScrollLeft = left;
          }
        },
        { passive: true }
      );

      this.ruleExtrasEl.innerHTML = '';
      this.ruleExtrasEl.appendChild(rootEl);
    }

    if (kind === 'none') {
      return;
    }

    const scroller = this.ruleExtrasScrollEl;
    if (!scroller) return;

    if (!scroller.hidden) {
      const currentScroll = Number((scroller as { scrollLeft?: number }).scrollLeft);
      if (Number.isFinite(currentScroll) && currentScroll > 0 && this.trayScrollLeft === 0) {
        this.trayScrollLeft = currentScroll;
      }
    }

    if (kind === 'tray') {
      this.trayEl?.classList.toggle('is-collapsed', this.suggestionsCollapsed);
      if (this.trayToggleBtn) {
        this.trayToggleBtn.setAttribute('aria-expanded', String(!this.suggestionsCollapsed));
        this.trayToggleBtn.textContent = this.suggestionsCollapsed
          ? this.strings.suggestionTrayExpand
          : this.strings.suggestionTrayCollapse;
      }
      scroller.hidden = this.suggestionsCollapsed;
    }

    const activeShapeId = this.ghostSource?.kind === 'shape' ? this.ghostSource.shapeId : null;
    const activeIds = new Set(evalResult.activeCandidateIds ?? []);
    const nonePlaced = panesCount === 0;

    for (const item of items) {
      const ref = this.suggestChipRefs.get(item.id);
      if (!ref) continue;

      const isSelected = this.selectedSuggestShapeId === item.id;
      const isGhostActive = activeShapeId === item.id;
      const label = this.formatSuggestChipLabel(item);
      let svgState: 'normal' | 'active' | 'dimmed';

      if (kind === 'bank') {
        ref.btn.className = [
          'shape-chip',
          'is-interactive',
          item.dimmed ? 'is-dimmed' : '',
          isSelected ? 'is-selected-chip' : '',
          isGhostActive ? 'is-ghost-active' : ''
        ]
          .filter(Boolean)
          .join(' ');
        if (puzzle.rule.type === 'one_shape') {
          svgState = isGhostActive
            ? 'active'
            : item.dimmed
              ? 'dimmed'
              : isSelected || (!nonePlaced && activeIds.has(item.id))
                ? 'active'
                : 'normal';
        } else {
          svgState = isGhostActive || isSelected ? 'active' : 'normal';
        }
      } else if (kind === 'quota') {
        const placed = item.placedCount;
        const required = item.requiredCount ?? 0;
        ref.btn.className = [
          'quota-chip',
          'is-interactive',
          placed === required ? 'is-met is-completed' : placed > required ? 'is-over' : '',
          isSelected ? 'is-selected-chip' : '',
          isGhostActive ? 'is-ghost-active' : ''
        ]
          .filter(Boolean)
          .join(' ');
        svgState = isGhostActive
          ? 'active'
          : item.completed
            ? 'dimmed'
            : isSelected || placed > 0
              ? 'active'
              : 'normal';
      } else {
        ref.btn.className = [
          'suggestion-chip',
          isSelected ? 'is-selected-chip' : '',
          isGhostActive ? 'is-ghost-active' : ''
        ]
          .filter(Boolean)
          .join(' ');
        svgState = isGhostActive || isSelected ? 'active' : 'normal';
      }

      if (svgState !== ref.lastSvgState) {
        ref.lastSvgState = svgState;
        ref.svgSlot.innerHTML = renderMiniShapeSvg(item.template, this.theme.accent, svgState);
      }
      if (label !== ref.lastLabel) {
        ref.lastLabel = label;
        ref.metaEl.textContent = label;
      }
      if (kind === 'quota' && ref.countEl) {
        const countText = this.strings.quotaProgressLabel(item.placedCount, item.requiredCount ?? 0);
        if (countText !== ref.lastCountText) {
          ref.lastCountText = countText;
          ref.countEl.textContent = countText;
        }
      }
      const aria = this.strings.suggestionChipAria(label, item.placedCount, item.requiredCount);
      ref.btn.setAttribute('aria-label', aria);
    }

    if (!scroller.hidden) {
      (scroller as { scrollLeft?: number }).scrollLeft = this.trayScrollLeft;
      if (typeof requestAnimationFrame === 'function' && this.trayScrollLeft > 0) {
        if (this.trayScrollRafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.trayScrollRafId);
        }
        const targetScroll = this.trayScrollLeft;
        this.trayScrollRafId = requestAnimationFrame(() => {
          this.trayScrollRafId = null;
          if (this.ruleExtrasScrollEl === scroller && !scroller.hidden) {
            (scroller as { scrollLeft?: number }).scrollLeft = targetScroll;
          }
        });
      }
    }
  }

  private renderBoardState(evalResult: BoardEvaluation): void {
    const puzzle = this.session.puzzle;
    const panes = this.session.getPanes();

    this.undoBtn.disabled = !this.session.canUndo();
    this.redoBtn.disabled = !this.session.canRedo();

    this.updateDraftOverlay();

    const ratio = evalResult.totalCells > 0 ? Math.min(1, Math.max(0, evalResult.coveredCount / evalResult.totalCells)) : 0;
    this.progressFillEl.style.setProperty('--progress', ratio.toFixed(4));

    this.syncRuleExtras(evalResult, panes.length);

    const paletteLen = this.theme.paneColors.length;
    const badgeCells = new Set<string>();
    const lockedCells = new Set<string>();
    const pathsHtml: string[] = [];
    const selectedPane = this.session.getSelectedPane();

    for (const pane of panes) {
      const valid = evalResult.paneStatuses[pane.id]?.valid ?? false;
      const showInvalid = !valid && this.settings.instantError;
      const colorIdx = ((pane.colorIndex % paletteLen) + paletteLen) % paletteLen;
      const d = buildPaneSvgPath(pane.cells, PANE_PATH_OPTS);
      if (!d) continue;

      const settledClass = pane.id === this.justPlacedPaneId ? ' is-just-placed' : '';
      const lockedClass = pane.locked ? ' is-locked' : '';
      const justLockedClass = pane.id === this.justLockedPaneId ? ' is-just-locked' : '';
      const statusClass = valid ? 'is-valid' : showInvalid ? 'is-invalid' : 'is-neutral';

      pathsHtml.push(
        `<path class="pane-shape ${statusClass}${settledClass}${lockedClass}${justLockedClass}" data-pane-id="${pane.id}" d="${d}" fill="url(#paneGlass${colorIdx})" fill-rule="evenodd" />`
      );
      if (pane.locked) {
        pathsHtml.push(
          `<path class="pane-lock-outline" d="${d}" fill="none" fill-rule="evenodd" />`
        );
        let topLeft = pane.cells[0];
        for (const c of pane.cells) {
          if (c.r < topLeft.r || (c.r === topLeft.r && c.c < topLeft.c)) {
            topLeft = c;
          }
        }
        lockedCells.add(coordKey(topLeft));
      }
      if (pane.id === this.justPlacedPaneId && !this.isReducedMotion()) {
        pathsHtml.push(
          `<path class="pane-refract-sweep" d="${d}" fill="rgba(255,255,255,0.28)" fill-rule="evenodd" />`
        );
      }
      if (showInvalid) {
        pathsHtml.push(
          `<path class="pane-hatch" d="${d}" fill="url(#invalidHatch)" fill-rule="evenodd" />`
        );

        let badgeCell = pane.cells[0];
        for (const c of pane.cells) {
          if (c.r < badgeCell.r || (c.r === badgeCell.r && c.c < badgeCell.c)) {
            badgeCell = c;
          }
        }
        badgeCells.add(coordKey(badgeCell));
      }
    }

    this.justPlacedPaneId = null;
    if (this.justLockedPaneId) {
      this.justLockedPaneId = null;
      if (this.lockAnimTimer !== null) window.clearTimeout(this.lockAnimTimer);
      this.lockAnimTimer = window.setTimeout(() => {
        this.lockAnimTimer = null;
      }, 220);
    }
    this.panesPathsEl.innerHTML = pathsHtml.join('');

    if (this.selectionOutlineEl) {
      this.selectionOutlineEl.setAttribute(
        'd',
        selectedPane ? buildPaneSvgPath(selectedPane.cells, PANE_PATH_OPTS) : ''
      );
    }

    if (this.editToolbarEl) {
      this.editToolbarEl.hidden = !selectedPane;
      if (selectedPane && this.editLockBtn) {
        this.editLockBtn.innerHTML = selectedPane.locked
          ? `${ICON_UNLOCK}<span>${this.strings.editUnlockBtn}</span>`
          : `${ICON_LOCK}<span>${this.strings.editLockBtn}</span>`;
      }
    }

    for (let r = 0; r < puzzle.rows; r++) {
      for (let c = 0; c < puzzle.cols; c++) {
        const el = this.cellsEls[r][c];
        const key = `${r},${c}`;
        el.classList.toggle('show-x', badgeCells.has(key));
        el.classList.toggle('is-locked-cell', lockedCells.has(key));
        el.classList.toggle('has-note', this.session.hasCellMark({ r, c }));
      }
    }
  }
}
