import type { PuzzleDef } from '../core/types';
import type { I18nStrings } from '../i18n/strings';
import { ICON_CLOSE, ICON_PLAY } from './icons';
import type { GlassTheme } from './themes';

export type GuideTabId = 'rect' | 'freeform' | 'edit-lock' | 'rules';

export function getGuideTabForPuzzle(puzzle: PuzzleDef): GuideTabId {
  const r = puzzle.rule;
  if (r.type === 'number_rect') return 'rect';
  if ((r.type === 'star' || r.type === 'sun_moon') && r.rectOnly === true) return 'rect';
  if (r.type === 'shape_fixed' || r.type === 'freeform_mix') return 'freeform';
  return 'rules';
}

export interface GestureGuideModalOptions {
  strings: I18nStrings;
  theme: GlassTheme;
  initialTab?: GuideTabId;
  zoomOrigin?: { x: string; y: string };
  onClose: () => void;
  onStartTutorial: () => void;
}

const GUIDE_TABS: GuideTabId[] = ['rect', 'freeform', 'edit-lock', 'rules'];

export class GestureGuideModal {
  private readonly container: HTMLElement;
  private readonly options: GestureGuideModalOptions;
  private activeTab: GuideTabId;
  private backdropEl!: HTMLElement;
  private stageEl!: HTMLElement;
  private videoEl!: HTMLVideoElement;
  private canvasEl!: HTMLCanvasElement;
  private captionEl!: HTMLElement;
  private rafId: number | null = null;
  private animStartMs = 0;
  private videoReady = false;
  private destroyed = false;

  private readonly handleVisibilityChange = (): void => {
    if (this.destroyed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.stopCanvasLoop();
    } else if (!this.videoReady) {
      this.startCanvasLoop();
    }
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.close();
    }
  };

  constructor(container: HTMLElement, options: GestureGuideModalOptions) {
    this.container = container;
    this.options = options;
    this.activeTab = options.initialTab ?? 'rect';

    this.render();
    this.syncTabContent();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('keydown', this.handleKeyDown);
    }
  }

  public getActiveTab(): GuideTabId {
    return this.activeTab;
  }

  public setTab(tab: GuideTabId): void {
    if (this.destroyed || this.activeTab === tab) return;
    this.activeTab = tab;
    this.syncTabContent();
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

  private getTabLabel(tab: GuideTabId): string {
    const { strings } = this.options;
    switch (tab) {
      case 'rect':
        return strings.guideTabRect;
      case 'freeform':
        return strings.guideTabFreeform;
      case 'edit-lock':
        return strings.guideTabEditLock;
      case 'rules':
        return strings.guideTabRules;
    }
  }

  private getTabCaption(tab: GuideTabId): string {
    const { strings } = this.options;
    switch (tab) {
      case 'rect':
        return strings.guideCaptionRect;
      case 'freeform':
        return strings.guideCaptionFreeform;
      case 'edit-lock':
        return strings.guideCaptionEditLock;
      case 'rules':
        return strings.guideCaptionRules;
    }
  }

  private render(): void {
    const { strings } = this.options;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'guide-title');
    backdrop.setAttribute('data-guide-modal', '1');
    if (this.options.zoomOrigin) {
      backdrop.style.setProperty('--zoom-origin-x', this.options.zoomOrigin.x);
      backdrop.style.setProperty('--zoom-origin-y', this.options.zoomOrigin.y);
    }

    const tabsHtml = GUIDE_TABS.map((tab) => {
      const selected = tab === this.activeTab;
      return `<button class="guide-tab-btn pressable${selected ? ' is-active' : ''}" type="button" role="tab" aria-selected="${selected}" data-guide-tab="${tab}">${this.getTabLabel(tab)}</button>`;
    }).join('');

    backdrop.innerHTML = `
      <div class="modal-card guide-card">
        <div class="guide-header">
          <h3 id="guide-title">${strings.guideTitle}</h3>
          <button class="icon-circle-btn icon-circle-sm guide-close-x pressable" type="button" data-guide-close="1" aria-label="${strings.guideClose}">
            ${ICON_CLOSE}
          </button>
        </div>

        <div class="guide-tabs" role="tablist" aria-label="${strings.guideTitle}">
          ${tabsHtml}
        </div>

        <div class="guide-media-stage is-canvas-fallback">
          <video class="guide-video" src="./videos/gesture-${this.activeTab}.webm" autoplay loop muted playsinline preload="auto" hidden></video>
          <canvas class="guide-fallback-canvas" width="480" height="320" aria-hidden="true"></canvas>
        </div>

        <p class="guide-caption">${this.getTabCaption(this.activeTab)}</p>

        <div class="guide-footer-actions">
          <button class="hero-action-card win-primary-btn guide-tut-btn pressable" type="button" data-open-interactive-tutorial="1">
            <span>${strings.guideReplayTutorial}</span>
            <span class="hero-play-orb" aria-hidden="true">${ICON_PLAY}</span>
          </button>
          <button class="ghost-btn guide-close-btn pressable" type="button" data-guide-close="1">
            ${strings.guideClose}
          </button>
        </div>
      </div>
    `;

    this.backdropEl = backdrop;
    this.stageEl = backdrop.querySelector('.guide-media-stage') as HTMLElement;
    this.videoEl = backdrop.querySelector('.guide-video') as HTMLVideoElement;
    this.canvasEl = backdrop.querySelector('.guide-fallback-canvas') as HTMLCanvasElement;
    this.captionEl = backdrop.querySelector('.guide-caption') as HTMLElement;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.close();
      }
    });

    backdrop.querySelectorAll('[data-guide-close="1"]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    backdrop.querySelectorAll('[data-guide-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).getAttribute('data-guide-tab') as GuideTabId | null;
        if (tab && GUIDE_TABS.includes(tab)) {
          this.setTab(tab);
        }
      });
    });

    backdrop.querySelector('[data-open-interactive-tutorial="1"]')?.addEventListener('click', () => {
      this.destroy();
      this.options.onStartTutorial();
    });

    this.attachVideoListeners();
    this.container.appendChild(backdrop);
  }

  private attachVideoListeners(): void {
    const activateVideoIfDecoded = (): void => {
      if (this.destroyed) return;
      if (this.videoEl.videoWidth > 0) {
        this.videoReady = true;
        this.videoEl.hidden = false;
        this.stageEl.classList.remove('is-canvas-fallback');
        this.stopCanvasLoop();
      }
    };

    const activateFallback = (): void => {
      if (this.destroyed) return;
      this.videoReady = false;
      this.videoEl.hidden = true;
      this.stageEl.classList.add('is-canvas-fallback');
      this.startCanvasLoop();
    };

    this.videoEl.addEventListener('loadeddata', activateVideoIfDecoded);
    this.videoEl.addEventListener('playing', activateVideoIfDecoded);
    this.videoEl.addEventListener('error', activateFallback);
    this.videoEl.addEventListener('stalled', () => {
      if (!this.videoReady) activateFallback();
    });
  }

  private syncTabContent(): void {
    this.backdropEl.querySelectorAll('[data-guide-tab]').forEach((btn) => {
      const tab = (btn as HTMLElement).getAttribute('data-guide-tab');
      const selected = tab === this.activeTab;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
    });

    this.captionEl.textContent = this.getTabCaption(this.activeTab);

    this.videoReady = false;
    this.videoEl.hidden = true;
    this.stageEl.classList.add('is-canvas-fallback');
    this.videoEl.setAttribute('src', `./videos/gesture-${this.activeTab}.webm`);
    try {
      this.videoEl.load?.();
      const playPromise = this.videoEl.play?.();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch {
      // Ignore synthetic DOM media errors; canvas fallback remains active
    }

    this.animStartMs = 0;
    this.drawCanvasFrame(0.45);
    this.startCanvasLoop();
  }

  private startCanvasLoop(): void {
    this.stopCanvasLoop();
    if (this.destroyed || this.videoReady) return;
    if (this.isReducedMotion() || typeof requestAnimationFrame !== 'function') {
      this.drawCanvasFrame(0.45);
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }

    const tick = (now: number): void => {
      if (this.destroyed || this.videoReady) {
        this.rafId = null;
        return;
      }
      if (this.animStartMs === 0) this.animStartMs = now;
      const durationMs = this.activeTab === 'rect' || this.activeTab === 'freeform' ? 3600 : 4000;
      const progress = ((now - this.animStartMs) % durationMs) / durationMs;
      this.drawCanvasFrame(progress);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopCanvasLoop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private drawCanvasFrame(t: number): void {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.canvasEl.getContext?.('2d') ?? null;
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const theme = this.options.theme;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = theme.bgBase;
    ctx.fillRect(0, 0, w, h);

    // Subtle caustic glow
    const grad = ctx.createRadialGradient(w * 0.28, h * 0.22, 12, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, theme.causticPrimary);
    grad.addColorStop(1, 'rgba(5, 11, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cols = 4;
    const rows = 3;
    const cell = 64;
    const gx = (w - cols * cell) / 2;
    const gy = (h - rows * cell) / 2;

    // Board frame
    ctx.fillStyle = theme.surfaceSolidCard;
    ctx.strokeStyle = theme.wallStroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect?.(gx - 8, gy - 8, cols * cell + 16, rows * cell + 16, 14);
    ctx.fill();
    ctx.stroke();

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.strokeRect(gx + c * cell, gy + r * cell, cell, cell);
      }
    }

    const drawPane = (cells: Array<[number, number]>, color: string, alpha = 0.75, brassLock = false) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      for (const [r, c] of cells) {
        ctx.fillRect(gx + c * cell + 4, gy + r * cell + 4, cell - 8, cell - 8);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = brassLock ? theme.wallHighlight : '#060b12';
      ctx.lineWidth = brassLock ? 3 : 2;
      for (const [r, c] of cells) {
        ctx.strokeRect(gx + c * cell + 4, gy + r * cell + 4, cell - 8, cell - 8);
      }
      ctx.restore();
    };

    const drawFinger = (x: number, y: number, pressed = true) => {
      ctx.save();
      ctx.strokeStyle = theme.wallHighlight;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, pressed ? 18 : 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.28;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (this.activeTab === 'rect') {
      // Golden wall on right of col 2
      ctx.strokeStyle = theme.wallStroke;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(gx + 3 * cell, gy + 4);
      ctx.lineTo(gx + 3 * cell, gy + 2 * cell - 4);
      ctx.stroke();

      const phase = t < 0.55 ? t / 0.55 : 1 - (t - 0.55) / 0.45;
      const spanC = phase > 0.3 ? 3 : 2;
      const spanR = phase > 0.15 ? 2 : 1;
      const cells: Array<[number, number]> = [];
      for (let r = 0; r < spanR; r++) {
        for (let c = 0; c < spanC; c++) cells.push([r, c]);
      }
      drawPane(cells, theme.paneColors[0], 0.72);
      const fx = gx + (0.5 + phase * 2.2) * cell;
      const fy = gy + (0.5 + Math.min(1, phase * 1.4)) * cell;
      drawFinger(fx, fy, true);
    } else if (this.activeTab === 'freeform') {
      const path: Array<[number, number]> = [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 2],
        [2, 2]
      ];
      const count = Math.max(1, Math.min(path.length, Math.ceil(t * path.length)));
      drawPane(path.slice(0, count), theme.paneColors[1], 0.78);
      const head = path[count - 1];
      drawFinger(gx + (head[1] + 0.5) * cell, gy + (head[0] + 0.5) * cell, true);
    } else if (this.activeTab === 'edit-lock') {
      const cells: Array<[number, number]> = t > 0.35 ? [[0, 1], [1, 1], [1, 2]] : [[0, 1], [1, 1]];
      const locked = t > 0.68;
      drawPane(cells, theme.paneColors[2], 0.8, locked);
      const fx = locked ? gx + 1.5 * cell : gx + (1.5 + Math.sin(t * Math.PI) * 0.8) * cell;
      const fy = gy + 1.5 * cell;
      drawFinger(fx, fy, true);
    } else {
      drawPane([[0, 0], [0, 1], [1, 0], [1, 1]], theme.paneColors[0], 0.75);
      drawPane([[0, 2], [1, 2], [2, 2]], theme.paneColors[3], 0.75);
      ctx.strokeStyle = theme.wallStroke;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(gx + 2 * cell, gy + 4);
      ctx.lineTo(gx + 2 * cell, gy + 2 * cell);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('4', gx + 0.5 * cell, gy + 0.5 * cell);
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
    this.close();
  }

  private close(): void {
    if (this.destroyed) return;
    this.spawnExitGhost();
    this.destroy();
    this.options.onClose();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopCanvasLoop();

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.removeEventListener('keydown', this.handleKeyDown);
    }

    try {
      this.videoEl?.pause?.();
      this.videoEl?.removeAttribute?.('src');
      this.videoEl?.load?.();
    } catch {
      // Ignore synthetic DOM media teardown errors
    }

    this.backdropEl?.remove?.();
  }
}
