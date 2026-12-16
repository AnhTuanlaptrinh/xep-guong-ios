import { soundEngine } from '../audio/soundEngine';
import {
  ACHIEVEMENTS,
  evaluateNewlyUnlockedAchievements,
  type AchievementStats
} from '../core/achievements';
import { computeStreak, formatLocalDateKey, getDailyPuzzle } from '../core/daily';
import { getDailyQuestsForDate } from '../core/dailyQuests';
import {
  generatePuzzle,
  type Difficulty,
  type EndlessSizePreset,
  type GeneratePuzzleOptions,
  type RuleCategory
} from '../core/generator';
import { buildQuickPlayPuzzle } from '../core/quickPlay';
import { PuzzleSession } from '../core/session';
import { computePuzzleStars, getParTimeSec } from '../core/stars';
import { TRAIL_EFFECTS, type TrailEffectId } from '../core/trails';
import type { PuzzleDef, ShoreDef } from '../core/types';
import { CAMPAIGN_SHORES, TOTAL_CAMPAIGN_BOARDS, getPuzzleById } from '../data/campaign';
import { haptics } from '../haptics/haptics';
import { getStrings } from '../i18n/strings';
import { SaveStore, type ExpeditionProgress, type ThemeId } from '../storage/saveStore';
import { BoardView } from './boardView';
import { renderDailyHtml } from './dailyView';
import { renderEndlessHtml, type EndlessWallMode } from './endlessView';
import { renderExpeditionHtml } from './expeditionView';
import { GalleryView } from './galleryView';
import { GestureGuideModal, getGuideTabForPuzzle, type GuideTabId } from './guideModal';
import { renderHomeHtml } from './homeView';
import {
  ICON_BACK,
  ICON_CHEST,
  ICON_HELP,
  ICON_HINT,
  ICON_SPARKLE,
  ICON_STAR_FILLED,
  ICON_STAR_OUTLINE
} from './icons';
import { renderSettingsHtml } from './settingsView';
import { renderShoreWindowSvg, renderShoresGridHtml, type ShoreClusterFilter } from './shoreView';
import { GLASS_THEMES } from './themes';
import { InteractiveTutorialOverlay } from './tutorialOverlay';

export interface ZoomOrigin {
  x: string;
  y: string;
}

type Screen =
  | { kind: 'home' }
  | { kind: 'shores' }
  | { kind: 'shore_detail'; shoreId: number }
  | { kind: 'daily' }
  | { kind: 'endless' }
  | { kind: 'settings' }
  | { kind: 'gallery' }
  | { kind: 'expedition' }
  | {
      kind: 'play';
      mode: 'campaign' | 'daily' | 'endless' | 'expedition' | 'quick_play';
      puzzle: PuzzleDef;
      shoreId?: number;
      dateStr?: string;
      stageIndex?: number;
      totalStages?: number;
      expeditionReward?: number;
    };

const EXPEDITION_RULES: RuleCategory[] = [
  'number_rect',
  'shape_palette',
  'star',
  'freeform_mix',
  'sun_moon',
  'shape_quota',
  'one_shape',
  'shape_fixed'
];

function stripGhostAttributes(el: HTMLElement): void {
  el.removeAttribute('id');
  if (el.attributes) {
    const names: string[] = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const name = el.attributes[i].name;
      if (name === 'id' || name.startsWith('data-')) {
        names.push(name);
      }
    }
    for (const name of names) {
      el.removeAttribute(name);
    }
  }
  if (el.children) {
    for (let i = 0; i < el.children.length; i++) {
      stripGhostAttributes(el.children[i] as HTMLElement);
    }
  }
}

export class GlassIsleApp {
  private readonly root: HTMLElement;
  public readonly store: SaveStore;
  private screen: Screen = { kind: 'home' };
  private screenStack: Array<{ screen: Screen; zoomOrigin: ZoomOrigin }> = [];
  private currentZoomOrigin: ZoomOrigin = { x: '50%', y: '50%' };
  private resetModalOrigin: ZoomOrigin = { x: '50%', y: '50%' };
  private boardView: BoardView | null = null;
  private galleryView: GalleryView | null = null;
  private guideModal: GestureGuideModal | null = null;
  private tutorialOverlay: InteractiveTutorialOverlay | null = null;
  private timerInterval: number | null = null;
  private appToastTimer: number | null = null;
  private shoreToastTimer: number | null = null;
  private ghostTimer: number | null = null;
  private modalGhostTimer: number | null = null;
  private elapsedSec = 0;
  private playStartedAtMs = 0;
  private usedHintInPlay = false;
  private hintCountInPlay = 0;
  private shoreFilter: ShoreClusterFilter = '1-20';
  private endlessRule: RuleCategory = 'number_rect';
  private endlessDiff: Difficulty = 'medium';
  private endlessSize: EndlessSizePreset = 'auto';
  private endlessWalls: EndlessWallMode = 'auto';
  private navDirection: 'forward' | 'back' | 'none' = 'none';
  private showResetModal = false;
  private suppressPopStateCount = 0;
  private inPopState = false;
  private lastBackPressAtMs: number | null = null;
  private edgeSwipeState: { pointerId: number; startX: number; startY: number; triggered: boolean } | null = null;
  private destroyed = false;

  private readonly handleVisibilityChange = (): void => {
    if (this.destroyed || typeof document === 'undefined') return;
    this.root.classList.toggle('is-app-hidden', document.hidden);
    if (document.hidden) {
      soundEngine.stopAmbient();
      return;
    }
    if (this.store.getSettings().music) {
      soundEngine.startAmbient();
    }
    const today = formatLocalDateKey();
    this.store.syncDailyQuests(today);
    const granted = this.store.checkAndGrantDailyHints(today);
    if (granted > 0) {
      this.handleDailyHintsGranted(granted);
    }
  };

  private readonly handleCordovaBack = (e: Event): void => {
    if (this.destroyed) return;
    if (this.handleSystemBack()) {
      e.preventDefault?.();
    }
  };

  private readonly handlePopState = (): void => {
    if (this.destroyed) return;
    if (this.suppressPopStateCount > 0) {
      this.suppressPopStateCount -= 1;
      return;
    }
    this.inPopState = true;
    let absorbed = false;
    try {
      absorbed = this.handleSystemBack();
    } finally {
      this.inPopState = false;
    }
    if (absorbed && (this.screen.kind !== 'home' || this.hasAnyModalOpen())) {
      this.syncHistoryStateAfterPop();
    }
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (e.key === 'Escape' && (this.screen.kind !== 'home' || this.hasAnyModalOpen())) {
      e.preventDefault?.();
      this.handleSystemBack();
    }
  };

  private readonly handleWindowPointerDown = (e: PointerEvent): void => {
    if (this.destroyed) return;
    soundEngine.unlockAndSync();

    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.clientX > 22) {
      this.edgeSwipeState = null;
      return;
    }
    if (this.screen.kind === 'home' && !this.hasAnyModalOpen()) {
      this.edgeSwipeState = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest('.glass-grid-wrap, .suggestion-tray, .shape-bank, input, [role="slider"]')
    ) {
      this.edgeSwipeState = null;
      return;
    }

    this.edgeSwipeState = {
      pointerId: e.pointerId ?? 0,
      startX: e.clientX,
      startY: e.clientY,
      triggered: false
    };
  };

  private readonly handleWindowPointerMove = (e: PointerEvent): void => {
    const swipe = this.edgeSwipeState;
    if (!swipe || swipe.triggered) return;
    if (swipe.pointerId !== (e.pointerId ?? 0)) return;

    const dx = e.clientX - swipe.startX;
    const dy = Math.abs(e.clientY - swipe.startY);
    if (dy > 44 && dx < 32) {
      this.edgeSwipeState = null;
      return;
    }
    if (dx >= 64 && dy <= 48) {
      swipe.triggered = true;
      this.handleSystemBack();
    }
  };

  private readonly handleWindowPointerUpOrCancel = (e: PointerEvent): void => {
    if (!this.edgeSwipeState) return;
    if (this.edgeSwipeState.pointerId === (e.pointerId ?? 0)) {
      this.edgeSwipeState = null;
    }
  };

  constructor(root: HTMLElement, store: SaveStore = new SaveStore()) {
    this.root = root;
    this.store = store;
    this.syncAudioAndTheme();

    const dailyGranted = this.store.checkAndGrantDailyHints(formatLocalDateKey());
    this.render();

    if (dailyGranted > 0) {
      this.handleDailyHintsGranted(dailyGranted);
    }

    if (!this.store.getState().tutorialSeen) {
      this.openTutorialOverlay();
    }

    if (typeof window !== 'undefined') {
      (window as unknown as { __glassIsleHandleBack?: () => boolean }).__glassIsleHandleBack = () =>
        !this.destroyed && this.handleSystemBack();

      if (this.hasBrowserHistory()) {
        try {
          window.history.replaceState({ glassIsleIdx: 0 }, '');
        } catch {
          // Ignore restricted history API errors
        }
      }

      window.addEventListener?.('popstate', this.handlePopState);
      window.addEventListener?.('keydown', this.handleKeyDown);
      window.addEventListener?.('pointerdown', this.handleWindowPointerDown);
      window.addEventListener?.('pointermove', this.handleWindowPointerMove);
      window.addEventListener?.('pointerup', this.handleWindowPointerUpOrCancel);
      window.addEventListener?.('pointercancel', this.handleWindowPointerUpOrCancel);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('backbutton', this.handleCordovaBack);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopTimer();
    this.clearAppTimers();
    this.clearGhostTimers();
    this.destroyActiveViews();
    this.closeActiveModals();

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.removeEventListener('backbutton', this.handleCordovaBack);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener?.('popstate', this.handlePopState);
      window.removeEventListener?.('keydown', this.handleKeyDown);
      window.removeEventListener?.('pointerdown', this.handleWindowPointerDown);
      window.removeEventListener?.('pointermove', this.handleWindowPointerMove);
      window.removeEventListener?.('pointerup', this.handleWindowPointerUpOrCancel);
      window.removeEventListener?.('pointercancel', this.handleWindowPointerUpOrCancel);
      this.edgeSwipeState = null;
      delete (window as unknown as { __glassIsleHandleBack?: () => boolean }).__glassIsleHandleBack;
    }
  }

  private hasBrowserHistory(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.history !== 'undefined' &&
      typeof window.history.pushState === 'function' &&
      typeof window.history.replaceState === 'function'
    );
  }

  private syncHistoryStateAfterPop(): void {
    if (!this.hasBrowserHistory()) return;
    try {
      const currentIdx = (window.history.state as { glassIsleIdx?: number } | null)?.glassIsleIdx;
      const expectedIdx = this.screenStack.length;
      if (typeof currentIdx !== 'number' || currentIdx < expectedIdx) {
        window.history.pushState({ glassIsleIdx: expectedIdx }, '');
      } else if (currentIdx > expectedIdx) {
        window.history.replaceState({ glassIsleIdx: expectedIdx }, '');
      }
    } catch {
      // Ignore history API restrictions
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

  private clearAppTimers(): void {
    if (this.appToastTimer !== null) {
      window.clearTimeout(this.appToastTimer);
      this.appToastTimer = null;
    }
    if (this.shoreToastTimer !== null) {
      window.clearTimeout(this.shoreToastTimer);
      this.shoreToastTimer = null;
    }
  }

  private clearGhostTimers(): void {
    if (this.ghostTimer !== null) {
      window.clearTimeout(this.ghostTimer);
      this.ghostTimer = null;
    }
    if (this.modalGhostTimer !== null) {
      window.clearTimeout(this.modalGhostTimer);
      this.modalGhostTimer = null;
    }
  }

  private destroyActiveViews(): void {
    this.boardView?.destroy();
    this.boardView = null;
    this.galleryView?.destroy();
    this.galleryView = null;
  }

  private captureZoomOrigin(
    target?: EventTarget | HTMLElement | null,
    clientPt?: { x: number; y: number }
  ): ZoomOrigin {
    const fallback: ZoomOrigin = { x: '50%', y: '50%' };
    const host =
      this.root.querySelector<HTMLElement>('.screen') ??
      this.root.querySelector<HTMLElement>('.atelier-backdrop') ??
      this.root;
    const hostRect = host?.getBoundingClientRect?.();
    if (!hostRect || hostRect.width <= 0 || hostRect.height <= 0) {
      return fallback;
    }

    let cx: number | null = null;
    let cy: number | null = null;
    if (
      clientPt &&
      Number.isFinite(clientPt.x) &&
      Number.isFinite(clientPt.y) &&
      (clientPt.x !== 0 || clientPt.y !== 0)
    ) {
      cx = clientPt.x;
      cy = clientPt.y;
    } else if (target && typeof (target as HTMLElement).getBoundingClientRect === 'function') {
      const r = (target as HTMLElement).getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0)) {
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
      }
    }

    if (cx === null || cy === null) {
      return fallback;
    }

    const px = Math.min(95, Math.max(5, ((cx - hostRect.left) / hostRect.width) * 100));
    const py = Math.min(95, Math.max(5, ((cy - hostRect.top) / hostRect.height) * 100));
    return { x: `${px.toFixed(1)}%`, y: `${py.toFixed(1)}%` };
  }

  private captureOriginFromEvent(ev: Event | undefined, el: HTMLElement | null): ZoomOrigin {
    const me = ev as MouseEvent | undefined;
    const pt =
      me && typeof me.clientX === 'number' && typeof me.clientY === 'number'
        ? { x: me.clientX, y: me.clientY }
        : undefined;
    return this.captureZoomOrigin(el, pt);
  }

  private closeActiveModals(): void {
    this.guideModal?.destroy();
    this.guideModal = null;
    this.tutorialOverlay?.destroy();
    this.tutorialOverlay = null;
  }

  private closeGuideModalAnimated(): void {
    const modal = this.guideModal as (GestureGuideModal & { closeAnimated?: () => void }) | null;
    if (!modal) return;
    this.guideModal = null;
    if (typeof modal.closeAnimated === 'function') {
      modal.closeAnimated();
    } else {
      modal.destroy();
    }
  }

  private closeTutorialOverlayAnimated(): void {
    const tut = this.tutorialOverlay as (InteractiveTutorialOverlay & { closeAnimated?: () => void }) | null;
    if (!tut) return;
    this.tutorialOverlay = null;
    if (typeof tut.closeAnimated === 'function') {
      tut.closeAnimated();
    } else {
      tut.destroy();
    }
  }

  private closeResetModalAnimated(): void {
    const backdrop = this.root.querySelector<HTMLElement>('.modal-backdrop[data-reset-modal="1"]');
    const canAnimate =
      Boolean(backdrop) &&
      !this.isReducedMotion() &&
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function';

    let ghost: HTMLElement | null = null;
    if (canAnimate && backdrop && typeof backdrop.cloneNode === 'function') {
      ghost = backdrop.cloneNode(true) as HTMLElement;
      stripGhostAttributes(ghost);
      ghost.classList.remove('modal-backdrop');
      ghost.classList.add('modal-backdrop-ghost', 'is-closing');
      ghost.setAttribute('aria-hidden', 'true');
    }

    this.showResetModal = false;
    this.render();

    if (ghost) {
      ghost.style.setProperty('--zoom-origin-x', this.resetModalOrigin.x);
      ghost.style.setProperty('--zoom-origin-y', this.resetModalOrigin.y);
      const host = this.root.querySelector<HTMLElement>('.screen') ?? this.root;
      host.appendChild(ghost);
      if (this.modalGhostTimer !== null) {
        window.clearTimeout(this.modalGhostTimer);
      }
      this.modalGhostTimer = window.setTimeout(() => {
        this.modalGhostTimer = null;
        ghost?.remove();
      }, 160);
    }
  }

  private hasAnyModalOpen(): boolean {
    if (this.tutorialOverlay || this.guideModal || this.showResetModal) return true;
    if (this.galleryView?.hasOpenModal()) return true;
    if (this.screen.kind === 'play') {
      const winOverlay = this.root.querySelector<HTMLElement>('.win-overlay');
      if (winOverlay && !winOverlay.hidden) return true;
      if (this.boardView?.hasActiveSelection()) return true;
    }
    return false;
  }

  public handleSystemBack(): boolean {
    if (this.destroyed) return false;

    // 1. Interactive Tutorial overlay
    if (this.tutorialOverlay) {
      this.closeTutorialOverlayAnimated();
      this.store.markTutorialSeen();
      return true;
    }

    // 2. Gesture Guide modal
    if (this.guideModal) {
      this.closeGuideModalAnimated();
      return true;
    }

    // 3. Settings reset confirmation modal
    if (this.showResetModal) {
      this.closeResetModalAnimated();
      return true;
    }

    // 4. Gallery modal
    if (this.galleryView?.hasOpenModal()) {
      this.galleryView.closeOpenModal();
      return true;
    }

    // 6. Visible Win overlay in Play
    if (this.screen.kind === 'play') {
      const winOverlay = this.root.querySelector<HTMLElement>('.win-overlay');
      if (winOverlay && !winOverlay.hidden) {
        winOverlay.hidden = true;
        this.goBack();
        return true;
      }

      // 7. Active pane selection in Play
      if (this.boardView?.hasActiveSelection()) {
        this.boardView.clearActiveSelection();
        return true;
      }

      // 7b. Active ghost candidate preview in Play
      if (this.boardView?.hasGhostPreview()) {
        this.boardView.clearGhostPreview();
        return true;
      }
    }

    // 8. Sub-screen -> parent screen
    if (this.screen.kind !== 'home') {
      this.goBack();
      return true;
    }

    // 9. Root Home -> double-back within 2000ms to exit
    const now = Date.now();
    if (this.lastBackPressAtMs === null || now - this.lastBackPressAtMs > 2000) {
      this.lastBackPressAtMs = now;
      const strings = getStrings(this.store.getSettings().lang);
      this.showAppToast(strings.pressBackAgainToExit);
      return true;
    }
    return false;
  }

  private resolveFallbackParent(screen: Screen): Screen {
    switch (screen.kind) {
      case 'play':
        if (screen.mode === 'campaign' && screen.shoreId) {
          return { kind: 'shore_detail', shoreId: screen.shoreId };
        }
        if (screen.mode === 'daily') return { kind: 'daily' };
        if (screen.mode === 'endless') return { kind: 'endless' };
        if (screen.mode === 'expedition') return { kind: 'expedition' };
        return { kind: 'home' };
      case 'shore_detail':
        return { kind: 'shores' };
      case 'shores':
      case 'daily':
      case 'endless':
      case 'settings':
      case 'gallery':
      case 'expedition':
      case 'home':
      default:
        return { kind: 'home' };
    }
  }

  private goBack(): void {
    if (this.screen.kind === 'home') return;
    const popped = this.screenStack.pop();
    const prev = popped ? popped.screen : this.resolveFallbackParent(this.screen);
    const backOrigin = popped?.zoomOrigin ?? this.currentZoomOrigin;
    this.navigate(prev, 'back', backOrigin);

    if (!this.inPopState && this.hasBrowserHistory()) {
      try {
        const curIdx = (window.history.state as { glassIsleIdx?: number } | null)?.glassIsleIdx;
        if (typeof curIdx === 'number' && curIdx > this.screenStack.length && typeof window.history.back === 'function') {
          this.suppressPopStateCount += 1;
          window.history.back();
        }
      } catch {
        // Ignore history restrictions
      }
    }
  }

  private showAppToast(msg: string): void {
    const toastEl = this.root.querySelector<HTMLElement>('.app-toast');
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    if (this.appToastTimer !== null) window.clearTimeout(this.appToastTimer);
    this.appToastTimer = window.setTimeout(() => {
      this.appToastTimer = null;
      toastEl.classList.remove('is-visible');
    }, 2800);
  }

  private handleDailyHintsGranted(granted: number): void {
    const strings = getStrings(this.store.getSettings().lang);
    soundEngine.playHintReward();
    if (this.screen.kind === 'play' && this.boardView) {
      this.boardView.setHintBalance(this.store.getHintBalance());
      this.boardView.triggerHintFlyBadge(`+${granted}`);
      return;
    }
    const homeHintSpan = this.root.querySelector<HTMLElement>('.home-hint-pill span');
    if (homeHintSpan) {
      homeHintSpan.textContent = String(this.store.getHintBalance());
    }
    this.showAppToast(strings.hintDailyGrantedToast(granted));
  }

  private getAchievementStats(): AchievementStats {
    const state = this.store.getState();
    const today = formatLocalDateKey();
    return {
      totalSolved:
        state.solvedIds.length +
        state.dailyCompletedDates.length +
        state.endlessSolvedCount +
        state.quickPlaySolvedCount,
      dailyStreak: computeStreak(state.dailyCompletedDates, today),
      multiShapeSolved: state.multiShapeSolveCount,
      masterSolved: state.masterSolveCount,
      threeStarCount: this.store.getThreeStarCount(),
      expeditionsCleared: state.expeditionClears,
      noHintSolved: state.noHintSolveCount
    };
  }

  private evaluateAchievements(): boolean {
    const state = this.store.getState();
    const stats = this.getAchievementStats();
    const newlyUnlocked = evaluateNewlyUnlockedAchievements(stats, state.unlockedAchievements);
    if (newlyUnlocked.length === 0) return false;

    const lang = this.store.getSettings().lang;
    const strings = getStrings(lang);
    for (const ach of newlyUnlocked) {
      this.store.unlockAchievement(ach.id, ach.hintReward, ach.unlockTheme);
    }
    const first = newlyUnlocked[0];
    const title = lang === 'vi' ? first.titleVi : first.titleEn;
    this.showAppToast(strings.achievementUnlockedToast(title, first.hintReward));
    soundEngine.playHintReward();
    if (this.screen.kind === 'play' && this.boardView) {
      this.boardView.setHintBalance(this.store.getHintBalance());
    }
    return true;
  }

  private openGuideModal(initialTab: GuideTabId = 'rect', zoomOrigin?: ZoomOrigin): void {
    if (this.destroyed) return;
    this.closeActiveModals();
    const settings = this.store.getSettings();
    const strings = getStrings(settings.lang);
    const theme = GLASS_THEMES[settings.theme];
    const host = this.root.querySelector<HTMLElement>('.screen') ?? this.root;
    this.guideModal = new GestureGuideModal(host, {
      strings,
      theme,
      initialTab,
      zoomOrigin,
      onClose: () => {
        this.guideModal = null;
      },
      onStartTutorial: () => {
        this.guideModal = null;
        this.openTutorialOverlay(zoomOrigin);
      }
    });
  }

  private openTutorialOverlay(zoomOrigin?: ZoomOrigin): void {
    if (this.destroyed) return;
    this.closeActiveModals();
    const settings = this.store.getSettings();
    const strings = getStrings(settings.lang);
    const theme = GLASS_THEMES[settings.theme];
    const host = this.root.querySelector<HTMLElement>('.screen') ?? this.root;
    this.tutorialOverlay = new InteractiveTutorialOverlay(host, {
      strings,
      theme,
      lang: settings.lang,
      zoomOrigin,
      onComplete: () => {
        this.tutorialOverlay = null;
        this.store.markTutorialSeen();
      }
    });
  }

  private bindHelpButton(initialTab: GuideTabId = 'rect'): void {
    const btn = this.root.querySelector<HTMLElement>('[data-open-help="1"]');
    btn?.addEventListener('click', (e) => {
      const origin = this.captureOriginFromEvent(e, btn);
      this.openGuideModal(initialTab, origin);
    });
  }

  private syncAudioAndTheme(): void {
    const s = this.store.getSettings();
    const t = GLASS_THEMES[s.theme];
    soundEngine.setConfig(s.sfx, s.music);
    haptics.setEnabled(s.haptics);

    const vars: Record<string, string> = {
      '--bg-base': t.bgBase,
      '--app-bg': t.bgGradient,
      '--caustic-1': t.causticPrimary,
      '--caustic-2': t.causticSecondary,
      '--surface-card': t.surfaceCard,
      '--surface-elevated': t.surfaceElevated,
      '--surface-solid-card': t.surfaceSolidCard,
      '--surface-solid-elevated': t.surfaceSolidElevated,
      '--border-subtle': t.borderSubtle,
      '--border-brass': t.borderBrass,
      '--accent': t.accent,
      '--accent-soft': t.accentSoft,
      '--accent-ink': t.accentInk,
      '--wall-gold': t.wallStroke,
      '--wall-highlight': t.wallHighlight
    };
    for (const [k, v] of Object.entries(vars)) {
      this.root.style.setProperty(k, v);
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', t.bgBase);
  }

  private stopTimer(): void {
    if (this.timerInterval !== null) {
      window.clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private getResumeTarget(): { shore: ShoreDef; puzzle: PuzzleDef } {
    const solved = new Set(this.store.getState().solvedIds);
    for (const shore of CAMPAIGN_SHORES) {
      const ids = shore.puzzleIds ?? [];
      for (const id of ids) {
        if (!solved.has(id)) {
          const p = getPuzzleById(id);
          if (p) return { shore, puzzle: p };
        }
      }
      if (ids.length === 0) {
        for (const p of shore.puzzles) {
          if (!solved.has(p.id)) {
            return { shore, puzzle: p };
          }
        }
      }
    }
    const first = CAMPAIGN_SHORES[0];
    return {
      shore: first,
      puzzle: getPuzzleById(first.puzzleIds?.[0] ?? 'shore-1-1') ?? first.puzzles[0]
    };
  }

  private navigate(
    next: Screen,
    direction: 'forward' | 'back' = 'forward',
    origin?: ZoomOrigin
  ): void {
    this.stopTimer();
    this.clearAppTimers();
    this.closeActiveModals();
    this.destroyActiveViews();
    this.showResetModal = false;

    if (next.kind === 'home') {
      this.screenStack = [];
    } else if (direction === 'forward') {
      const zoomOrigin = origin ?? { x: '50%', y: '50%' };
      const replacingPlay = this.screen.kind === 'play' && next.kind === 'play';
      if (!replacingPlay) {
        this.screenStack.push({ screen: { ...this.screen }, zoomOrigin });
        if (this.hasBrowserHistory()) {
          try {
            window.history.pushState({ glassIsleIdx: this.screenStack.length }, '');
          } catch {
            // Ignore history restrictions
          }
        }
      }
      this.currentZoomOrigin = zoomOrigin;
    } else if (direction === 'back' && origin) {
      this.currentZoomOrigin = origin;
    }

    this.navDirection = direction;
    this.screen = next;
    this.render();
  }

  private buildEndlessGenerateOptions(seed: number): GeneratePuzzleOptions {
    const opts: GeneratePuzzleOptions = {
      id: `endless-${seed >>> 0}`,
      ruleType: this.endlessRule,
      difficulty: this.endlessDiff,
      seed
    };
    if (this.endlessSize !== 'auto') {
      const [r, c] = this.endlessSize.split('x').map(Number);
      if (Number.isFinite(r) && Number.isFinite(c)) {
        opts.rows = r;
        opts.cols = c;
      }
    }
    if (this.endlessWalls === 'on') opts.allowWalls = true;
    else if (this.endlessWalls === 'off') opts.allowWalls = false;
    return opts;
  }

  private buildExpeditionPuzzle(tier: 3 | 5, stageIndex: number, seed: number): PuzzleDef {
    const strings = getStrings(this.store.getSettings().lang);
    const diffs: Difficulty[] =
      tier === 3 ? ['easy', 'medium', 'hard'] : ['easy', 'medium', 'medium', 'hard', 'master'];
    const difficulty = diffs[Math.min(stageIndex, diffs.length - 1)];
    const ruleType = EXPEDITION_RULES[(seed + stageIndex) % EXPEDITION_RULES.length];
    const stageLabel = strings.expeditionStageProgress(stageIndex + 1, tier);

    return generatePuzzle({
      id: `expedition-${tier}-${stageIndex + 1}-${seed >>> 0}`,
      titleVi: `${strings.expeditionTitle} • ${stageLabel}`,
      titleEn: `${strings.expeditionTitle} • ${stageLabel}`,
      ruleType,
      difficulty,
      seed: seed >>> 0
    });
  }

  private startExpedition(tier: 3 | 5, origin?: ZoomOrigin): void {
    const seeds = Array.from({ length: tier }, (_, idx) =>
      (Date.now() ^ ((this.store.nextEndlessSeed() + idx) * 2654435761)) >>> 0
    );
    const progress: ExpeditionProgress = {
      tier,
      currentIndex: 0,
      seeds,
      startedAt: new Date().toISOString()
    };
    this.store.setExpeditionState(progress);
    const puzzle = this.buildExpeditionPuzzle(tier, 0, seeds[0]);
    this.openPuzzle(
      'expedition',
      puzzle,
      {
        stageIndex: 0,
        totalStages: tier,
        expeditionReward: tier === 3 ? 2 : 4
      },
      origin
    );
  }

  private openExpeditionStage(exp: ExpeditionProgress, origin?: ZoomOrigin): void {
    const stageIndex = Math.max(0, Math.min(exp.currentIndex, exp.tier - 1));
    const seed = exp.seeds[stageIndex] ?? 1;
    const puzzle = this.buildExpeditionPuzzle(exp.tier, stageIndex, seed);
    this.openPuzzle(
      'expedition',
      puzzle,
      {
        stageIndex,
        totalStages: exp.tier,
        expeditionReward: exp.tier === 3 ? 2 : 4
      },
      origin
    );
  }

  private openPuzzle(
    mode: 'campaign' | 'daily' | 'endless' | 'expedition' | 'quick_play',
    puzzle: PuzzleDef,
    extra?: {
      shoreId?: number;
      dateStr?: string;
      stageIndex?: number;
      totalStages?: number;
      expeditionReward?: number;
    },
    origin?: ZoomOrigin
  ): void {
    this.elapsedSec = 0;
    this.playStartedAtMs = Date.now();
    this.usedHintInPlay = false;
    this.hintCountInPlay = 0;
    this.navigate(
      {
        kind: 'play',
        mode,
        puzzle,
        shoreId: extra?.shoreId,
        dateStr: extra?.dateStr,
        stageIndex: extra?.stageIndex,
        totalStages: extra?.totalStages,
        expeditionReward: extra?.expeditionReward
      },
      'forward',
      origin
    );
  }

  public render(): void {
    this.closeActiveModals();
    this.destroyActiveViews();
    const settings = this.store.getSettings();
    const strings = getStrings(settings.lang);
    const theme = GLASS_THEMES[settings.theme];

    switch (this.screen.kind) {
      case 'home':
        this.renderHome(strings, theme);
        break;
      case 'shores':
        this.renderShores(strings, theme);
        break;
      case 'shore_detail':
        this.renderShoreDetail(this.screen.shoreId, strings, theme);
        break;
      case 'daily':
        this.renderDaily(strings, theme);
        break;
      case 'endless':
        this.renderEndless(strings);
        break;
      case 'settings':
        this.renderSettings(strings);
        break;
      case 'gallery':
        this.renderGallery(strings, theme);
        break;
      case 'expedition':
        this.renderExpedition(strings, theme);
        break;
      case 'play':
        this.renderPlay(this.screen, strings, theme);
        break;
    }
  }

  private wrapShell(inner: string, extraClass = ''): void {
    const dir = this.navDirection;
    this.navDirection = 'none';

    const shouldAnimateGhost =
      dir !== 'none' &&
      !this.isReducedMotion() &&
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function';

    let ghostEl: HTMLElement | null = null;
    if (shouldAnimateGhost) {
      const prevScreen = this.root.querySelector<HTMLElement>('.screen');
      if (prevScreen && typeof prevScreen.cloneNode === 'function') {
        ghostEl = prevScreen.cloneNode(true) as HTMLElement;
        stripGhostAttributes(ghostEl);
        ghostEl.classList.remove('screen', 'screen-enter-forward', 'screen-enter-back');
        ghostEl.classList.add('screen-layer-ghost', `screen-exit-${dir}`);
        ghostEl.setAttribute('aria-hidden', 'true');
        ghostEl.style.setProperty('--zoom-origin-x', this.currentZoomOrigin.x);
        ghostEl.style.setProperty('--zoom-origin-y', this.currentZoomOrigin.y);
      }
    }

    if (this.ghostTimer !== null) {
      window.clearTimeout(this.ghostTimer);
      this.ghostTimer = null;
    }

    const dirClass =
      dir === 'forward'
        ? 'screen-enter-forward'
        : dir === 'back'
          ? 'screen-enter-back'
          : '';

    this.root.innerHTML = `
      <div class="atelier-backdrop">
        <main class="screen ${extraClass} ${dirClass}">
          ${inner}
          <div class="app-toast" role="status" aria-live="polite"></div>
        </main>
      </div>
    `;

    const activeScreen = this.root.querySelector<HTMLElement>('.screen');
    if (activeScreen) {
      activeScreen.style.setProperty('--zoom-origin-x', this.currentZoomOrigin.x);
      activeScreen.style.setProperty('--zoom-origin-y', this.currentZoomOrigin.y);
    }

    if (ghostEl) {
      const backdrop = this.root.querySelector<HTMLElement>('.atelier-backdrop');
      if (backdrop) {
        backdrop.appendChild(ghostEl);
        this.ghostTimer = window.setTimeout(() => {
          this.ghostTimer = null;
          ghostEl?.remove();
        }, 220);
      }
    }
  }

  private renderHome(strings: ReturnType<typeof getStrings>, theme: (typeof GLASS_THEMES)['jade']): void {
    const state = this.store.getState();
    const today = formatLocalDateKey();
    const streak = computeStreak(state.dailyCompletedDates, today);
    const dailyDone = state.dailyCompletedDates.includes(today);
    const solvedSet = new Set(state.solvedIds);
    const totalBoards = TOTAL_CAMPAIGN_BOARDS;
    const totalSolved = CAMPAIGN_SHORES.reduce(
      (acc, s) => acc + (s.puzzleIds ?? []).filter((id) => solvedSet.has(id)).length,
      0
    );
    const resume = this.getResumeTarget();
    const expeditionBadge = state.expeditionState
      ? strings.expeditionStageProgress(
          state.expeditionState.currentIndex + 1,
          state.expeditionState.tier
        )
      : undefined;

    const body = renderHomeHtml({
      strings,
      theme,
      lang: this.store.getSettings().lang,
      totalSolved,
      totalBoards,
      shores: CAMPAIGN_SHORES,
      solvedIds: solvedSet,
      resumeShore: resume.shore,
      resumePuzzle: resume.puzzle,
      streak,
      dailyDone,
      hintBalance: state.hintBalance,
      achievementsUnlocked: state.unlockedAchievements.length,
      achievementsTotal: ACHIEVEMENTS.length,
      quickPlaySolvedCount: state.quickPlaySolvedCount,
      expeditionBadge
    });

    this.wrapShell(body, 'screen-home');

    const navEl = (sel: string) => this.root.querySelector<HTMLElement>(sel);

    navEl('[data-nav="continue"]')?.addEventListener('click', (e) => {
      this.openPuzzle(
        'campaign',
        resume.puzzle,
        { shoreId: resume.shore.id },
        this.captureOriginFromEvent(e, navEl('[data-nav="continue"]'))
      );
    });
    navEl('[data-nav="shores"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'shores' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="shores"]')));
    });
    navEl('[data-nav="daily"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'daily' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="daily"]')));
    });
    navEl('[data-nav="endless"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'endless' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="endless"]')));
    });
    navEl('[data-nav="settings"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'settings' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="settings"]')));
    });
    navEl('[data-nav="expedition"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'expedition' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="expedition"]')));
    });
    navEl('[data-nav="quick_play"]')?.addEventListener('click', (e) => {
      const st = this.store.getState();
      const total =
        st.solvedIds.length +
        st.dailyCompletedDates.length +
        st.endlessSolvedCount +
        st.quickPlaySolvedCount;
      const seed = Date.now() ^ (this.store.nextEndlessSeed() * 2654435761);
      const puzzle = buildQuickPlayPuzzle(total, seed);
      this.openPuzzle(
        'quick_play',
        puzzle,
        undefined,
        this.captureOriginFromEvent(e, navEl('[data-nav="quick_play"]'))
      );
    });
    navEl('[data-nav="gallery"]')?.addEventListener('click', (e) => {
      this.navigate({ kind: 'gallery' }, 'forward', this.captureOriginFromEvent(e, navEl('[data-nav="gallery"]')));
    });
    this.bindHelpButton('rect');
  }

  private renderShores(strings: ReturnType<typeof getStrings>, theme: (typeof GLASS_THEMES)['jade']): void {
    const state = this.store.getState();
    const solvedSet = new Set(state.solvedIds);

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.shoresTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      <div class="scroll-area">
        ${renderShoresGridHtml(
          CAMPAIGN_SHORES,
          state.solvedIds,
          this.store.getSettings().lang,
          strings,
          theme,
          this.shoreFilter,
          state.puzzleStars
        )}
        <div class="shore-toast" role="status" aria-live="polite"></div>
      </div>
    `);

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rect');

    this.root.querySelectorAll<HTMLElement>('[data-shore-filter]').forEach((pill) => {
      pill.addEventListener('click', () => {
        const next = pill.getAttribute('data-shore-filter') as ShoreClusterFilter | null;
        if (!next || next === this.shoreFilter) return;
        this.shoreFilter = next;
        void haptics.tapLight();
        this.render();
      });
    });

    const toastEl = this.root.querySelector('.shore-toast')!;
    this.root.querySelectorAll<HTMLElement>('.shore-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        const id = Number(card.dataset.shoreId);
        const idx = CAMPAIGN_SHORES.findIndex((s) => s.id === id);
        if (idx < 0) return;
        const shore = CAMPAIGN_SHORES[idx];
        if (idx > 0) {
          const prev = CAMPAIGN_SHORES[idx - 1];
          const prevIds = prev.puzzleIds ?? [];
          const prevDone =
            prevIds.length > 0
              ? prevIds.filter((pid) => solvedSet.has(pid)).length
              : prev.puzzles.filter((p) => solvedSet.has(p.id)).length;
          if (prevDone < shore.unlockRequired) {
            const prevName = this.store.getSettings().lang === 'vi' ? prev.nameVi : prev.nameEn;
            toastEl.textContent = strings.shoreLockedHint(prevName, shore.unlockRequired);
            toastEl.classList.add('is-visible');
            if (this.shoreToastTimer !== null) window.clearTimeout(this.shoreToastTimer);
            this.shoreToastTimer = window.setTimeout(() => {
              this.shoreToastTimer = null;
              toastEl.classList.remove('is-visible');
            }, 2500);
            return;
          }
        }
        this.navigate(
          { kind: 'shore_detail', shoreId: id },
          'forward',
          this.captureOriginFromEvent(e, card)
        );
      });
    });
  }

  private renderShoreDetail(
    shoreId: number,
    strings: ReturnType<typeof getStrings>,
    theme: (typeof GLASS_THEMES)['jade']
  ): void {
    const shore: ShoreDef = CAMPAIGN_SHORES.find((s) => s.id === shoreId) ?? CAMPAIGN_SHORES[0];
    const state = this.store.getState();
    const solvedSet = new Set(state.solvedIds);
    const ids = shore.puzzleIds ?? shore.puzzles.map((p) => p.id);
    const doneCount = ids.filter((id) => solvedSet.has(id)).length;
    let earnedStars = 0;
    for (const id of ids) {
      earnedStars += state.puzzleStars[id] ?? 0;
    }
    const maxStars = ids.length * 3;
    const lang = this.store.getSettings().lang;

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="shores" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${lang === 'vi' ? shore.nameVi : shore.nameEn}</h2>
        <div class="top-right-tools">
          <span class="top-badge">${doneCount}/15</span>
          <span class="top-badge shore-stars-badge">${ICON_STAR_FILLED}<span>${earnedStars}/${maxStars}</span></span>
          <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
            ${ICON_HELP}
          </button>
        </div>
      </header>
      <div class="shore-detail-body">
        <p class="shore-detail-sub">${lang === 'vi' ? shore.subtitleVi : shore.subtitleEn}</p>
        <div class="shore-window-wrap">
          ${renderShoreWindowSvg(shore, solvedSet, theme, strings)}
        </div>
      </div>
    `);

    this.root.querySelector('[data-back="shores"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rect');

    this.root.querySelectorAll<HTMLElement>('.arch-pane').forEach((paneEl) => {
      const openPane = (ev?: Event) => {
        const pid = paneEl.dataset.puzzleId!;
        const puzzle = getPuzzleById(pid);
        if (puzzle) {
          this.openPuzzle(
            'campaign',
            puzzle,
            { shoreId: shore.id },
            this.captureOriginFromEvent(ev, paneEl)
          );
        }
      };
      paneEl.addEventListener('click', (e) => openPane(e));
      paneEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPane(e);
        }
      });
    });
  }

  private renderDaily(strings: ReturnType<typeof getStrings>, theme: (typeof GLASS_THEMES)['jade']): void {
    const today = formatLocalDateKey();
    this.store.syncDailyQuests(today);
    const state = this.store.getState();
    const streak = computeStreak(state.dailyCompletedDates, today);
    const quests = getDailyQuestsForDate(today);

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.dailyTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      ${renderDailyHtml({
        strings,
        theme,
        today,
        streak,
        completedDates: state.dailyCompletedDates,
        lang: this.store.getSettings().lang,
        quests,
        questState: state.dailyQuests
      })}
    `);

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rect');
    const playTodayBtn = this.root.querySelector<HTMLElement>('[data-play-today="1"]');
    playTodayBtn?.addEventListener('click', (e) => {
      this.openPuzzle(
        'daily',
        getDailyPuzzle(today),
        { dateStr: today },
        this.captureOriginFromEvent(e, playTodayBtn)
      );
    });
    this.root.querySelectorAll<HTMLButtonElement>('.cal-cell[data-date]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const d = btn.dataset.date!;
        this.openPuzzle(
          'daily',
          getDailyPuzzle(d),
          { dateStr: d },
          this.captureOriginFromEvent(e, btn)
        );
      });
    });
  }

  private renderEndless(strings: ReturnType<typeof getStrings>): void {
    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.endlessTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      ${renderEndlessHtml({
        strings,
        solvedCount: this.store.getState().endlessSolvedCount,
        selectedRule: this.endlessRule,
        selectedDiff: this.endlessDiff,
        selectedSize: this.endlessSize,
        selectedWalls: this.endlessWalls
      })}
    `);

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rect');
    this.root.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.endlessRule = btn.dataset.rule as RuleCategory;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.endlessDiff = btn.dataset.diff as Difficulty;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.endlessSize = btn.dataset.size as EndlessSizePreset;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-walls]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.endlessWalls = btn.dataset.walls as EndlessWallMode;
        this.render();
      });
    });
    const startBtn = this.root.querySelector<HTMLElement>('[data-start-endless="1"]');
    startBtn?.addEventListener('click', (e) => {
      const seed = Date.now() ^ (this.store.nextEndlessSeed() * 2654435761);
      const puzzle = generatePuzzle(this.buildEndlessGenerateOptions(seed));
      this.openPuzzle('endless', puzzle, undefined, this.captureOriginFromEvent(e, startBtn));
    });
  }

  private renderExpedition(
    strings: ReturnType<typeof getStrings>,
    _theme: (typeof GLASS_THEMES)['jade']
  ): void {
    const state = this.store.getState();
    const activeExp = state.expeditionState;
    const currentStagePuzzle = activeExp
      ? this.buildExpeditionPuzzle(
          activeExp.tier,
          activeExp.currentIndex,
          activeExp.seeds[activeExp.currentIndex] ?? 1
        )
      : undefined;

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.expeditionTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      ${renderExpeditionHtml({
        strings,
        lang: this.store.getSettings().lang,
        activeExpedition: activeExp,
        clearsCount: state.expeditionClears,
        currentStagePuzzle
      })}
    `);

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rules');

    this.root.querySelectorAll<HTMLButtonElement>('[data-expedition-start]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const tier = Number(btn.dataset.expeditionStart) === 5 ? 5 : 3;
        this.startExpedition(tier, this.captureOriginFromEvent(e, btn));
      });
    });

    const expContinueBtn = this.root.querySelector<HTMLElement>('[data-expedition-continue="1"]');
    expContinueBtn?.addEventListener('click', (e) => {
      const exp = this.store.getExpeditionState();
      if (exp) {
        this.openExpeditionStage(exp, this.captureOriginFromEvent(e, expContinueBtn));
      }
    });

    this.root.querySelector('[data-expedition-abandon="1"]')?.addEventListener('click', () => {
      this.store.setExpeditionState(null);
      this.render();
    });
  }

  private renderGallery(
    strings: ReturnType<typeof getStrings>,
    theme: (typeof GLASS_THEMES)['jade']
  ): void {
    const state = this.store.getState();
    const today = formatLocalDateKey();
    const currentStreak = computeStreak(state.dailyCompletedDates, today);
    const times = Object.values(state.bestTimesSec);
    const fastestTimeSec = times.length > 0 ? Math.min(...times) : null;
    const chestInfo = this.store.getNextStarChestInfo();

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.galleryTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      <div class="gallery-mount"></div>
    `);

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rules');

    const host = this.root.querySelector<HTMLElement>('.gallery-mount')!;
    this.galleryView = new GalleryView(host, {
      strings,
      lang: this.store.getSettings().lang,
      theme,
      shores: CAMPAIGN_SHORES,
      solvedIds: new Set(state.solvedIds),
      unlockedAchievements: new Set(state.unlockedAchievements),
      stats: this.getAchievementStats(),
      unlockedThemes: new Set(this.store.getUnlockedThemes()),
      activeTheme: state.settings.theme,
      unlockedTrails: new Set(this.store.getUnlockedTrails()),
      activeTrail: state.settings.trailEffect ?? 'mirror',
      records: {
        totalSolved:
          state.solvedIds.length +
          state.dailyCompletedDates.length +
          state.endlessSolvedCount +
          state.quickPlaySolvedCount,
        totalStars: chestInfo.totalStars,
        threeStarCount: this.store.getThreeStarCount(),
        bestStreak: Math.max(state.bestStreak, currentStreak),
        currentStreak,
        fastestTimeSec,
        masterSolved: state.masterSolveCount,
        noHintSolved: state.noHintSolveCount,
        expeditionClears: state.expeditionClears,
        endlessSolved: state.endlessSolvedCount,
        quickPlaySolved: state.quickPlaySolvedCount,
        nextChestMilestone: chestInfo.nextMilestone,
        nextChestRemaining: chestInfo.remaining
      },
      onSelectTheme: (themeId) => {
        if (!this.store.isThemeUnlocked(themeId)) {
          const ach = ACHIEVEMENTS.find((a) => a.unlockTheme === themeId);
          const reqDesc = ach
            ? this.store.getSettings().lang === 'vi'
              ? ach.descVi
              : ach.descEn
            : strings.rareThemeBadge;
          this.showAppToast(strings.themeLockedHint(reqDesc));
          soundEngine.playErrorTap();
          return;
        }
        this.store.updateSettings({ theme: themeId });
        this.syncAudioAndTheme();
        this.render();
      },
      onSelectTrail: (trailId) => {
        if (!this.store.isTrailUnlocked(trailId)) {
          const tr = TRAIL_EFFECTS.find((t) => t.id === trailId);
          this.showAppToast(strings.trailLockedHint(tr?.requiredStars ?? 0));
          soundEngine.playErrorTap();
          return;
        }
        this.store.updateSettings({ trailEffect: trailId });
        const tr = TRAIL_EFFECTS.find((t) => t.id === trailId);
        const name = tr ? (this.store.getSettings().lang === 'vi' ? tr.nameVi : tr.nameEn) : trailId;
        this.showAppToast(strings.trailEquippedToast(name));
        this.render();
      },
      onOpenShore: (shoreId) => {
        this.navigate({ kind: 'shore_detail', shoreId });
      },
      onNotify: (msg) => {
        this.showAppToast(msg);
      }
    });
  }

  private renderSettings(strings: ReturnType<typeof getStrings>): void {
    const s = this.store.getSettings();
    const unlockedThemes = new Set(this.store.getUnlockedThemes());
    const unlockedTrails = new Set(this.store.getUnlockedTrails());

    this.wrapShell(`
      <header class="top-bar">
        <button class="icon-back-btn" data-back="home" type="button" aria-label="${strings.back}">
          ${ICON_BACK}<span>${strings.back}</span>
        </button>
        <h2 class="top-title">${strings.settingsTitle}</h2>
        <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
          ${ICON_HELP}
        </button>
      </header>
      ${renderSettingsHtml(s, strings, this.showResetModal, unlockedThemes, unlockedTrails)}
    `);

    if (this.showResetModal) {
      const resetBackdrop = this.root.querySelector<HTMLElement>('.modal-backdrop[data-reset-modal="1"]');
      if (resetBackdrop) {
        resetBackdrop.style.setProperty('--zoom-origin-x', this.resetModalOrigin.x);
        resetBackdrop.style.setProperty('--zoom-origin-y', this.resetModalOrigin.y);
      }
    }

    this.root.querySelector('[data-back="home"]')?.addEventListener('click', () => {
      this.goBack();
    });
    this.bindHelpButton('rect');

    this.root.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.updateSettings({ lang: btn.dataset.lang as 'vi' | 'en' });
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.theme as ThemeId;
        if (!this.store.isThemeUnlocked(themeId)) {
          const ach = ACHIEVEMENTS.find((a) => a.unlockTheme === themeId);
          const reqDesc = ach
            ? s.lang === 'vi'
              ? ach.descVi
              : ach.descEn
            : strings.rareThemeBadge;
          this.showAppToast(strings.themeLockedHint(reqDesc));
          soundEngine.playErrorTap();
          return;
        }
        this.store.updateSettings({ theme: themeId });
        this.syncAudioAndTheme();
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-trail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trailId = btn.dataset.trail as TrailEffectId;
        if (!this.store.isTrailUnlocked(trailId)) {
          const tr = TRAIL_EFFECTS.find((t) => t.id === trailId);
          this.showAppToast(strings.trailLockedHint(tr?.requiredStars ?? 0));
          soundEngine.playErrorTap();
          return;
        }
        this.store.updateSettings({ trailEffect: trailId });
        const tr = TRAIL_EFFECTS.find((t) => t.id === trailId);
        const name = tr ? (s.lang === 'vi' ? tr.nameVi : tr.nameEn) : trailId;
        this.showAppToast(strings.trailEquippedToast(name));
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = input.dataset.toggle as keyof typeof s;
        input.setAttribute('aria-checked', String(input.checked));
        this.store.updateSettings({ [key]: input.checked });
        this.syncAudioAndTheme();
        if (key === 'music' && input.checked) {
          soundEngine.startAmbient();
        }
      });
    });

    const openResetBtn = this.root.querySelector<HTMLElement>('[data-open-reset="1"]');
    openResetBtn?.addEventListener('click', (e) => {
      this.resetModalOrigin = this.captureOriginFromEvent(e, openResetBtn);
      this.showResetModal = true;
      this.render();
      this.root.querySelector<HTMLButtonElement>('[data-cancel-reset="1"]')?.focus();
    });

    this.root.querySelector('[data-cancel-reset="1"]')?.addEventListener('click', () => {
      this.closeResetModalAnimated();
    });

    this.root.querySelector('[data-confirm-reset="1"]')?.addEventListener('click', () => {
      this.showResetModal = false;
      this.store.resetProgress();
      this.syncAudioAndTheme();
      this.navigate({ kind: 'home' }, 'back');
      if (this.hasBrowserHistory()) {
        try {
          window.history.replaceState({ glassIsleIdx: 0 }, '');
        } catch {
          // Ignore history restrictions
        }
      }
    });
  }

  private renderPlay(
    screen: Extract<Screen, { kind: 'play' }>,
    strings: ReturnType<typeof getStrings>,
    theme: (typeof GLASS_THEMES)['jade']
  ): void {
    const settings = this.store.getSettings();
    const puzzle = screen.puzzle;
    const title = settings.lang === 'vi' ? puzzle.titleVi : puzzle.titleEn;

    this.wrapShell(
      `
      <header class="top-bar">
        <button class="icon-back-btn" data-back-play="1" type="button" aria-label="${strings.back}">
          ${ICON_BACK}
        </button>
        <h2 class="top-title">${title}</h2>
        <div class="top-right-tools">
          ${settings.showTimer ? `<span class="timer-pill">00:00</span>` : ''}
          <button class="icon-circle-btn icon-circle-sm" data-open-help="1" type="button" aria-label="${strings.howToPlay}">
            ${ICON_HELP}
          </button>
        </div>
      </header>
      <div class="board-mount"></div>
      <div class="win-overlay" role="dialog" aria-modal="true" aria-labelledby="win-title" hidden></div>
    `,
      'screen-play'
    );

    if (this.playStartedAtMs === 0) {
      this.playStartedAtMs = Date.now();
    }

    const timerEl = this.root.querySelector<HTMLElement>('.timer-pill');
    if (settings.showTimer && timerEl) {
      this.timerInterval = window.setInterval(() => {
        this.elapsedSec++;
        const mm = String(Math.floor(this.elapsedSec / 60)).padStart(2, '0');
        const ss = String(this.elapsedSec % 60).padStart(2, '0');
        timerEl.textContent = `${mm}:${ss}`;
      }, 1000);
    }

    const savedDraft = this.store.getValidDraft(puzzle);
    const session = new PuzzleSession(puzzle, savedDraft);
    const mountEl = this.root.querySelector<HTMLElement>('.board-mount')!;
    const winOverlay = this.root.querySelector<HTMLElement>('.win-overlay')!;

    this.boardView = new BoardView(mountEl, session, settings, theme, strings, {
      playMode: screen.mode,
      initialHintBalance: this.store.getHintBalance(),
      canUseHint: () => this.store.getHintBalance() > 0,
      onConsumeHint: () => {
        this.usedHintInPlay = true;
        this.hintCountInPlay += 1;
        this.store.consumeHint();
        this.boardView?.setHintBalance(this.store.getHintBalance());
      },
      onChange: (panes) => {
        this.store.saveDraft(puzzle.id, panes);
      },
      onSolved: () => {
        this.stopTimer();
        const solveSec = Math.max(
          this.elapsedSec,
          Math.max(0, Math.round((Date.now() - this.playStartedAtMs) / 1000))
        );
        const parTimeSec = getParTimeSec(puzzle);
        const earnedStars = computePuzzleStars({
          usedHintCount: this.hintCountInPlay,
          elapsedSec: solveSec,
          parTimeSec
        });

        let hintAwarded = false;
        let expeditionCompleted = false;
        let expeditionReward = 0;

        if (screen.mode === 'campaign') {
          hintAwarded = this.store.markSolved(puzzle.id, solveSec);
        } else if (screen.mode === 'daily' && screen.dateStr) {
          const prevBest = this.store.getState().bestTimesSec[puzzle.id];
          if (prevBest === undefined || solveSec < prevBest) {
            this.store.getState().bestTimesSec[puzzle.id] = solveSec;
          }
          hintAwarded = this.store.markDailyCompleted(screen.dateStr);
          this.store.saveDraft(puzzle.id, []);
        } else if (screen.mode === 'endless') {
          const endlessRes = this.store.markEndlessSolved(puzzle.id);
          hintAwarded = endlessRes.hintGranted;
          this.store.saveDraft(puzzle.id, []);
        } else if (screen.mode === 'quick_play') {
          const qpRes = this.store.markQuickPlaySolved(puzzle.id);
          hintAwarded = qpRes.hintGranted;
          this.store.saveDraft(puzzle.id, []);
        } else if (screen.mode === 'expedition') {
          this.store.saveDraft(puzzle.id, []);
          const exp = this.store.getExpeditionState();
          const stageIdx = screen.stageIndex ?? exp?.currentIndex ?? 0;
          const totalStages = screen.totalStages ?? exp?.tier ?? 3;
          const reward = screen.expeditionReward ?? (totalStages === 5 ? 4 : 2);
          if (stageIdx + 1 < totalStages) {
            if (exp) {
              this.store.setExpeditionState({ ...exp, currentIndex: stageIdx + 1 });
            }
          } else {
            this.store.completeExpedition(reward);
            expeditionCompleted = true;
            expeditionReward = reward;
          }
        }

        let newlyClaimedChests: number[] = [];
        let chestHintsGranted = 0;
        if (screen.mode === 'campaign' || screen.mode === 'daily') {
          const starRes = this.store.recordPuzzleStars(puzzle.id, earnedStars);
          newlyClaimedChests = starRes.newlyClaimedChests;
          chestHintsGranted = starRes.hintsGranted;
          this.store.syncUnlockedTrails(starRes.totalStars);
        }

        const today = formatLocalDateKey();
        const questRes = this.store.recordDailyQuestProgress(
          {
            usedHintCount: this.hintCountInPlay,
            noHint: this.hintCountInPlay === 0,
            stars: earnedStars,
            difficulty: puzzle.difficulty
          },
          today
        );

        this.store.recordSolveStats({
          multiShape:
            puzzle.rule.type === 'shape_palette' ||
            puzzle.rule.type === 'shape_quota' ||
            puzzle.rule.type === 'freeform_mix',
          master: puzzle.difficulty === 'master',
          usedHint: this.usedHintInPlay
        });

        const badgeDelta =
          (expeditionCompleted ? expeditionReward : hintAwarded ? 1 : 0) +
          chestHintsGranted +
          questRes.hintsGranted;
        if (badgeDelta > 0) {
          this.boardView?.setHintBalance(this.store.getHintBalance());
          this.boardView?.triggerHintFlyBadge(`+${badgeDelta}`);
          soundEngine.playHintReward();
        }

        const achUnlocked = this.evaluateAchievements();
        if (!achUnlocked) {
          if (newlyClaimedChests.length > 0) {
            const lastMilestone = newlyClaimedChests[newlyClaimedChests.length - 1];
            this.showAppToast(strings.starChestClaimedToast(lastMilestone, chestHintsGranted));
          } else if (questRes.completedQuests.length > 0) {
            const firstQuest = questRes.completedQuests[0];
            const qTitle =
              this.store.getSettings().lang === 'vi' ? firstQuest.titleVi : firstQuest.titleEn;
            this.showAppToast(strings.dailyQuestClaimedToast(qTitle, firstQuest.hintReward));
          }
        }

        this.showWinOverlay(winOverlay, screen, strings, {
          hintAwarded,
          expeditionCompleted,
          expeditionReward,
          earnedStars,
          solveSec,
          chestHintsGranted
        });
      }
    });

    this.root.querySelector('[data-back-play="1"]')?.addEventListener('click', () => {
      this.boardView?.clearGhostPreview();
      this.goBack();
    });

    this.bindHelpButton(getGuideTabForPuzzle(puzzle));
  }

  private showWinOverlay(
    overlay: HTMLElement,
    screen: Extract<Screen, { kind: 'play' }>,
    strings: ReturnType<typeof getStrings>,
    opts: {
      hintAwarded?: boolean;
      expeditionCompleted?: boolean;
      expeditionReward?: number;
      earnedStars?: 1 | 2 | 3;
      solveSec?: number;
      chestHintsGranted?: number;
    } = {}
  ): void {
    const {
      hintAwarded = false,
      expeditionCompleted = false,
      expeditionReward = 0,
      earnedStars = 3,
      solveSec = this.elapsedSec,
      chestHintsGranted = 0
    } = opts;
    const nextCampaignPuzzle = this.findNextCampaignPuzzle(screen);

    let titleText = strings.mosaicLitTitle;
    let subtitleText = strings.mosaicLitSubtitle;
    let primaryLabel = strings.backToShore;
    let rewardText = hintAwarded ? strings.hintSolveRewardToast(1) : '';

    if (screen.mode === 'expedition') {
      if (expeditionCompleted) {
        titleText = strings.expeditionCompleteTitle;
        subtitleText = strings.expeditionCompleteDesc(expeditionReward);
        primaryLabel = strings.expeditionTitle;
        rewardText = `+${expeditionReward} ${strings.hint}`;
      } else {
        const curStage = (screen.stageIndex ?? 0) + 1;
        const totalStages = screen.totalStages ?? 3;
        subtitleText = strings.expeditionStageProgress(curStage, totalStages);
        primaryLabel = strings.expeditionNextStage;
      }
    } else if (screen.mode === 'endless') {
      primaryLabel = strings.newEndlessBoard;
    } else if (screen.mode === 'quick_play') {
      primaryLabel = strings.quickPlayAnother;
    } else if (nextCampaignPuzzle) {
      primaryLabel = strings.nextPuzzle;
    }

    const starsHtml = `
      <div class="win-stars-row" aria-label="${strings.starsEarnedLabel(earnedStars)}">
        ${[1, 2, 3]
          .map(
            (n) =>
              `<span class="win-star-icon ${n <= earnedStars ? 'is-earned' : ''}">${
                n <= earnedStars ? ICON_STAR_FILLED : ICON_STAR_OUTLINE
              }</span>`
          )
          .join('')}
      </div>
    `;

    const mm = String(Math.floor(solveSec / 60)).padStart(2, '0');
    const ss = String(solveSec % 60).padStart(2, '0');
    const timePill = this.store.getSettings().showTimer ? `<div class="win-time">${mm}:${ss}</div>` : '';
    const rewardPill = rewardText
      ? `<div class="win-hint-reward">${ICON_HINT}<span>${rewardText}</span></div>`
      : '';
    const chestPill =
      chestHintsGranted > 0
        ? `<div class="win-chest-pill">${ICON_CHEST}<span>${strings.starChestBadge(chestHintsGranted)}</span></div>`
        : '';

    overlay.hidden = false;
    overlay.innerHTML = `
      <div class="win-card">
        <div class="win-sparkle" aria-hidden="true">${ICON_SPARKLE}</div>
        <h3 id="win-title">${titleText}</h3>
        ${starsHtml}
        <p>${subtitleText}</p>
        ${timePill}
        ${rewardPill}
        ${chestPill}
        <div class="win-actions">
          <button class="hero-action-card win-primary-btn" data-win-primary="1" type="button">
            <span class="hero-kicker">${primaryLabel}</span>
          </button>
          <button class="ghost-btn" data-win-back="1" type="button">${strings.back}</button>
        </div>
      </div>
    `;

    overlay.querySelector<HTMLButtonElement>('[data-win-primary="1"]')?.focus();
    overlay.querySelector('[data-win-primary="1"]')?.addEventListener('click', () => {
      if (screen.mode === 'expedition') {
        const exp = this.store.getExpeditionState();
        if (!expeditionCompleted && exp) {
          this.openExpeditionStage(exp);
        } else {
          this.goBack();
        }
      } else if (screen.mode === 'endless') {
        const seed = Date.now() ^ (this.store.nextEndlessSeed() * 2654435761);
        const nextP = generatePuzzle(this.buildEndlessGenerateOptions(seed));
        this.openPuzzle('endless', nextP);
      } else if (screen.mode === 'quick_play') {
        const st = this.store.getState();
        const total =
          st.solvedIds.length +
          st.dailyCompletedDates.length +
          st.endlessSolvedCount +
          st.quickPlaySolvedCount;
        const seed = Date.now() ^ (this.store.nextEndlessSeed() * 2654435761);
        const nextQp = buildQuickPlayPuzzle(total, seed);
        this.openPuzzle('quick_play', nextQp);
      } else if (nextCampaignPuzzle) {
        this.openPuzzle('campaign', nextCampaignPuzzle.puzzle, { shoreId: nextCampaignPuzzle.shoreId });
      } else {
        this.goBack();
      }
    });

    overlay.querySelector('[data-win-back="1"]')?.addEventListener('click', () => {
      this.goBack();
    });
  }

  private findNextCampaignPuzzle(
    screen: Extract<Screen, { kind: 'play' }>
  ): { shoreId: number; puzzle: PuzzleDef } | null {
    if (screen.mode !== 'campaign' || !screen.shoreId) return null;
    const shoreIdx = CAMPAIGN_SHORES.findIndex((s) => s.id === screen.shoreId);
    if (shoreIdx < 0) return null;
    const shore = CAMPAIGN_SHORES[shoreIdx];
    const ids = shore.puzzleIds ?? [];
    if (ids.length > 0) {
      const pIdx = ids.indexOf(screen.puzzle.id);
      if (pIdx >= 0 && pIdx + 1 < ids.length) {
        const nextP = getPuzzleById(ids[pIdx + 1]);
        if (nextP) return { shoreId: shore.id, puzzle: nextP };
      }
      if (shoreIdx + 1 < CAMPAIGN_SHORES.length) {
        const nextShore = CAMPAIGN_SHORES[shoreIdx + 1];
        const solvedInCurr = ids.filter((id) => this.store.isSolved(id)).length;
        if (solvedInCurr >= nextShore.unlockRequired) {
          const nextFirstId = nextShore.puzzleIds?.[0];
          const nextFirst = nextFirstId ? getPuzzleById(nextFirstId) : nextShore.puzzles[0];
          if (nextFirst) return { shoreId: nextShore.id, puzzle: nextFirst };
        }
      }
      return null;
    }

    const pIdx = shore.puzzles.findIndex((p) => p.id === screen.puzzle.id);
    if (pIdx >= 0 && pIdx + 1 < shore.puzzles.length) {
      return { shoreId: shore.id, puzzle: shore.puzzles[pIdx + 1] };
    }
    if (shoreIdx + 1 < CAMPAIGN_SHORES.length) {
      const nextShore = CAMPAIGN_SHORES[shoreIdx + 1];
      const solvedInCurr = shore.puzzles.filter((p) => this.store.isSolved(p.id)).length;
      if (solvedInCurr >= nextShore.unlockRequired) {
        return { shoreId: nextShore.id, puzzle: nextShore.puzzles[0] };
      }
    }
    return null;
  }

  public getBoardView(): BoardView | null {
    return this.boardView;
  }
}
