import { soundEngine } from '../audio/soundEngine';
import { ACHIEVEMENTS, type AchievementStats } from '../core/achievements';
import { TRAIL_EFFECTS, type TrailEffectId } from '../core/trails';
import type { ShoreDef } from '../core/types';
import { haptics } from '../haptics/haptics';
import type { I18nStrings } from '../i18n/strings';
import type { Language, ThemeId } from '../storage/saveStore';
import {
  ICON_CHECK,
  ICON_CHEST,
  ICON_CLOSE,
  ICON_GALLERY,
  ICON_LOCK,
  ICON_PLAY,
  ICON_SPARKLE,
  ICON_TRAIL,
  ICON_TROPHY
} from './icons';
import { renderShoreWindowSvg } from './shoreView';
import { GLASS_THEMES, type GlassTheme } from './themes';

export interface GalleryRecordsData {
  totalSolved: number;
  totalStars: number;
  threeStarCount: number;
  bestStreak: number;
  currentStreak: number;
  fastestTimeSec: number | null;
  masterSolved: number;
  noHintSolved: number;
  expeditionClears: number;
  endlessSolved: number;
  quickPlaySolved: number;
  nextChestMilestone: number;
  nextChestRemaining: number;
}

export interface GalleryViewOptions {
  strings: I18nStrings;
  lang: Language;
  theme: GlassTheme;
  shores: ShoreDef[];
  solvedIds: ReadonlySet<string>;
  unlockedAchievements: ReadonlySet<string>;
  stats: AchievementStats;
  unlockedThemes: ReadonlySet<ThemeId>;
  activeTheme: ThemeId;
  unlockedTrails?: ReadonlySet<TrailEffectId>;
  activeTrail?: TrailEffectId;
  records?: GalleryRecordsData;
  onSelectTheme: (themeId: ThemeId) => void;
  onSelectTrail?: (trailId: TrailEffectId) => void;
  onOpenShore: (shoreId: number) => void;
  onNotify: (msg: string) => void;
}

type GalleryTab = 'achievements' | 'windows' | 'records';

const RARE_THEME_IDS: ThemeId[] = ['ruby', 'aurora'];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class GalleryView {
  private readonly container: HTMLElement;
  private readonly opts: GalleryViewOptions;
  private activeTab: GalleryTab = 'achievements';
  private backlightOn = false;
  private showcaseShoreId: number | null = null;
  private showcaseZoomOrigin: { x: string; y: string } = { x: '50%', y: '50%' };
  private destroyed = false;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (e.key === 'Escape' && this.hasOpenModal()) {
      e.stopPropagation();
      this.closeOpenModal();
    }
  };

  constructor(container: HTMLElement, opts: GalleryViewOptions) {
    this.container = container;
    this.opts = opts;

    this.render();

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', this.handleKeyDown);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.handleKeyDown);
    }
  }

  public hasOpenModal(): boolean {
    return this.showcaseShoreId !== null;
  }

  public closeOpenModal(): boolean {
    if (this.showcaseShoreId === null) return false;
    this.spawnModalExitGhost();
    this.showcaseShoreId = null;
    this.render();
    return true;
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

  private spawnModalExitGhost(): void {
    if (
      this.isReducedMotion() ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      return;
    }
    const backdrop = this.container.querySelector('[data-gallery-modal="1"]') as HTMLElement | null;
    if (!backdrop || typeof backdrop.cloneNode !== 'function') return;
    const ghost = backdrop.cloneNode(true) as HTMLElement;
    ghost.className = 'modal-backdrop-ghost is-closing';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.setProperty('--zoom-origin-x', this.showcaseZoomOrigin.x);
    ghost.style.setProperty('--zoom-origin-y', this.showcaseZoomOrigin.y);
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

  private renderAchievementsTab(): string {
    const { strings, lang, unlockedAchievements, stats, unlockedThemes, activeTheme } = this.opts;

    const rareThemeCardsHtml = RARE_THEME_IDS.map((tid) => {
      const t = GLASS_THEMES[tid];
      const unlocked = unlockedThemes.has(tid);
      const isCurrent = activeTheme === tid;
      const reqAch = ACHIEVEMENTS.find((a) => a.unlockTheme === tid);
      const reqDesc = reqAch ? (lang === 'vi' ? reqAch.descVi : reqAch.descEn) : '';
      const name = lang === 'vi' ? t.nameVi : t.nameEn;

      return `
        <div class="shore-card gallery-theme-card ${unlocked ? '' : 'is-locked'} ${isCurrent ? 'is-active' : ''}">
          <span class="theme-swatch" aria-hidden="true">
            ${t.paneColors
              .slice(0, 4)
              .map((c) => `<i style="background:${c}"></i>`)
              .join('')}
          </span>
          <div class="shore-card-body">
            <div class="shore-card-title">${escapeHtml(name)} <span class="theme-rare-badge">${strings.rareThemeBadge}</span></div>
            <div class="shore-card-sub">${unlocked ? (isCurrent ? strings.editDoneBtn : strings.themeLabel) : escapeHtml(strings.themeLockedHint(reqDesc))}</div>
          </div>
          ${
            unlocked
              ? `<button class="gallery-equip-btn pressable${isCurrent ? ' is-active' : ''}" data-gallery-equip-theme="${tid}" type="button" aria-pressed="${isCurrent}">
                  ${isCurrent ? ICON_CHECK : ICON_SPARKLE}
                </button>`
              : `<span class="gallery-lock-pill" aria-hidden="true">${ICON_LOCK}</span>`
          }
        </div>
      `;
    }).join('');

    const achCardsHtml = ACHIEVEMENTS.map((ach) => {
      const unlocked = unlockedAchievements.has(ach.id);
      const cur = Math.min(ach.target, Math.max(0, ach.progress(stats)));
      const ratio = ach.target > 0 ? Math.min(1, cur / ach.target) : 0;
      const title = lang === 'vi' ? ach.titleVi : ach.titleEn;
      const desc = lang === 'vi' ? ach.descVi : ach.descEn;

      return `
        <div class="shore-card gallery-ach-card ${unlocked ? 'is-unlocked' : ''}">
          <div class="shore-card-badge" style="--shore-accent:${this.opts.theme.accent}">
            <span class="shore-emblem">${unlocked ? ICON_TROPHY : ICON_LOCK}</span>
          </div>
          <div class="shore-card-body">
            <div class="shore-card-title">${escapeHtml(title)}</div>
            <div class="shore-card-sub">${escapeHtml(desc)}</div>
            <div class="gallery-ach-meta">
              <span class="bento-badge">+${ach.hintReward} ${strings.hint}</span>
              <span class="gallery-progress-num">${cur}/${ach.target}</span>
            </div>
            <div class="shore-mini-bar">
              <div class="shore-mini-fill" style="--progress:${ratio.toFixed(4)};background:${this.opts.theme.accent}"></div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="gallery-rare-themes">
        <h3 class="section-label">${strings.themeLabel} (${strings.rareThemeBadge})</h3>
        <div class="gallery-themes-list">${rareThemeCardsHtml}</div>
      </div>
      <div class="gallery-ach-list">${achCardsHtml}</div>
    `;
  }

  private renderWindowsTab(): string {
    const { strings, lang, shores, solvedIds } = this.opts;

    const cardsHtml = shores
      .map((shore) => {
        const ids = shore.puzzleIds ?? shore.puzzles.map((p) => p.id);
        const doneCount = ids.filter((id) => solvedIds.has(id)).length;
        const totalCount = ids.length;
        const ratio = totalCount > 0 ? doneCount / totalCount : 0;
        const name = lang === 'vi' ? shore.nameVi : shore.nameEn;
        const isComplete = totalCount > 0 && doneCount === totalCount;

        return `
          <button class="shore-card gallery-window-card pressable${isComplete ? ' is-complete' : ''}" data-gallery-shore="${shore.id}" type="button">
            <div class="shore-card-badge" style="--shore-accent:${shore.accentColor}">
              <span class="shore-emblem">${ICON_GALLERY}</span>
              <span class="shore-num">${shore.id}</span>
            </div>
            <div class="shore-card-body">
              <div class="shore-card-title">${escapeHtml(name)}</div>
              <div class="shore-card-progress">${strings.panesLit(doneCount, totalCount)}</div>
            </div>
            <div class="shore-mini-bar">
              <div class="shore-mini-fill" style="--progress:${ratio.toFixed(4)};background:${shore.accentColor}"></div>
            </div>
          </button>
        `;
      })
      .join('');

    return `
      <div class="gallery-windows-bar">
        <button class="gallery-backlight-btn pressable${this.backlightOn ? ' is-active' : ''}" data-gallery-backlight="1" type="button" aria-pressed="${this.backlightOn}">
          ${ICON_SPARKLE}<span>${strings.galleryBacklightToggle}</span>
        </button>
      </div>
      <div class="gallery-windows-grid${this.backlightOn ? ' is-backlit' : ''}">
        ${cardsHtml}
      </div>
    `;
  }

  private captureModalOrigin(btn: HTMLElement, ev?: MouseEvent): { x: string; y: string } {
    const fallback = { x: '50%', y: '50%' };
    const hostRect = this.container.getBoundingClientRect?.();
    if (!hostRect || hostRect.width <= 0 || hostRect.height <= 0) return fallback;
    let cx: number | null = null;
    let cy: number | null = null;
    if (ev && Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX !== 0 || ev.clientY !== 0)) {
      cx = ev.clientX;
      cy = ev.clientY;
    } else if (typeof btn.getBoundingClientRect === 'function') {
      const r = btn.getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0)) {
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
      }
    }
    if (cx === null || cy === null) return fallback;
    const px = Math.min(95, Math.max(5, ((cx - hostRect.left) / hostRect.width) * 100));
    const py = Math.min(95, Math.max(5, ((cy - hostRect.top) / hostRect.height) * 100));
    return { x: `${px.toFixed(1)}%`, y: `${py.toFixed(1)}%` };
  }

  private renderRecordsTab(): string {
    const { strings, lang, stats, theme } = this.opts;
    const rec: GalleryRecordsData = this.opts.records ?? {
      totalSolved: stats.totalSolved,
      totalStars: stats.threeStarCount * 3,
      threeStarCount: stats.threeStarCount,
      bestStreak: stats.dailyStreak,
      currentStreak: stats.dailyStreak,
      fastestTimeSec: null,
      masterSolved: stats.masterSolved,
      noHintSolved: stats.noHintSolved,
      expeditionClears: stats.expeditionsCleared,
      endlessSolved: 0,
      quickPlaySolved: 0,
      nextChestMilestone: 25,
      nextChestRemaining: 25
    };

    const fastestStr =
      rec.fastestTimeSec !== null
        ? `${String(Math.floor(rec.fastestTimeSec / 60)).padStart(2, '0')}:${String(rec.fastestTimeSec % 60).padStart(2, '0')}`
        : strings.recordsNoTimeYet;

    const chestRatio =
      rec.nextChestMilestone > 0 ? Math.min(1, rec.totalStars / rec.nextChestMilestone) : 0;

    const statItems: Array<{ label: string; value: string }> = [
      { label: strings.recordsTotalSolved, value: String(rec.totalSolved) },
      { label: strings.recordsTotalStars, value: String(rec.totalStars) },
      { label: strings.recordsThreeStarCount, value: String(rec.threeStarCount) },
      { label: strings.recordsBestStreak, value: `${rec.bestStreak} ${strings.daysUnit}` },
      { label: strings.recordsCurrentStreak, value: `${rec.currentStreak} ${strings.daysUnit}` },
      { label: strings.recordsFastestTime, value: fastestStr },
      { label: strings.recordsMasterSolves, value: String(rec.masterSolved) },
      { label: strings.recordsNoHintSolves, value: String(rec.noHintSolved) },
      { label: strings.recordsExpeditionClears, value: String(rec.expeditionClears) },
      { label: strings.recordsEndlessSolves, value: String(rec.endlessSolved) },
      { label: strings.recordsQuickPlaySolves, value: String(rec.quickPlaySolved) }
    ];

    const unlockedTrails = this.opts.unlockedTrails ?? new Set<TrailEffectId>(['mirror']);
    const activeTrail = this.opts.activeTrail ?? 'mirror';

    const trailCardsHtml = TRAIL_EFFECTS.map((tr) => {
      const unlocked = tr.requiredStars === 0 || unlockedTrails.has(tr.id);
      const isCurrent = activeTrail === tr.id;
      const name = lang === 'vi' ? tr.nameVi : tr.nameEn;
      const desc = lang === 'vi' ? tr.descVi : tr.descEn;

      return `
        <div class="shore-card gallery-trail-card ${unlocked ? '' : 'is-locked'} ${isCurrent ? 'is-active' : ''}">
          <span class="trail-swatch" style="width:54px;flex-shrink:0" aria-hidden="true">
            ${tr.previewColors.map((c) => `<i style="background:${c}"></i>`).join('')}
          </span>
          <div class="shore-card-body">
            <div class="shore-card-title">${escapeHtml(name)}</div>
            <div class="shore-card-sub">${escapeHtml(desc)}</div>
          </div>
          ${
            unlocked
              ? `<button class="gallery-equip-btn pressable${isCurrent ? ' is-active' : ''}" data-gallery-equip-trail="${tr.id}" type="button" aria-pressed="${isCurrent}">
                  ${isCurrent ? ICON_CHECK : ICON_TRAIL}
                </button>`
              : `<span class="gallery-lock-pill" aria-hidden="true">${ICON_LOCK}</span>`
          }
        </div>
      `;
    }).join('');

    return `
      <div class="records-chest-card">
        <div class="records-chest-icon" aria-hidden="true">${ICON_CHEST}</div>
        <div class="records-chest-body">
          <div class="records-chest-title">${strings.starChestLabel}</div>
          <div class="records-chest-sub">${strings.starChestProgress(rec.totalStars, rec.nextChestMilestone)}</div>
          <div class="daily-quest-bar" aria-hidden="true">
            <div class="daily-quest-fill" style="--progress:${chestRatio.toFixed(4)};background:${theme.accent}"></div>
          </div>
        </div>
      </div>

      <div class="records-grid">
        ${statItems
          .map(
            (item) => `
            <div class="record-stat-card">
              <span class="record-stat-val">${escapeHtml(item.value)}</span>
              <span class="record-stat-label">${escapeHtml(item.label)}</span>
            </div>
          `
          )
          .join('')}
      </div>

      <div class="gallery-trails-section">
        <h3 class="section-label">${strings.trailLabel}</h3>
        <div class="gallery-themes-list">${trailCardsHtml}</div>
      </div>
    `;
  }

  private renderShowcaseModalHtml(): string {
    if (this.showcaseShoreId === null) return '';
    const shore = this.opts.shores.find((s) => s.id === this.showcaseShoreId);
    if (!shore) return '';

    const { strings, lang, solvedIds, theme } = this.opts;
    const name = lang === 'vi' ? shore.nameVi : shore.nameEn;
    const sub = lang === 'vi' ? shore.subtitleVi : shore.subtitleEn;
    const doneCount = (shore.puzzleIds ?? shore.puzzles.map((p) => p.id)).filter((id) =>
      solvedIds.has(id)
    ).length;
    const totalCount = shore.puzzleIds?.length ?? shore.puzzles.length;

    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gallery-modal-title" data-gallery-modal="1" style="--zoom-origin-x:${this.showcaseZoomOrigin.x};--zoom-origin-y:${this.showcaseZoomOrigin.y}">
        <div class="modal-card gallery-showcase-modal${this.backlightOn ? ' is-backlit' : ''}">
          <div class="guide-header">
            <div>
              <h3 id="gallery-modal-title">${escapeHtml(name)}</h3>
              <p class="modal-body-text">${escapeHtml(sub)} • ${strings.panesLit(doneCount, totalCount)}</p>
            </div>
            <button class="icon-circle-btn icon-circle-sm pressable" type="button" data-gallery-close-modal="1" aria-label="${strings.guideClose}">
              ${ICON_CLOSE}
            </button>
          </div>
          <div class="gallery-showcase-stage${this.backlightOn ? ' is-backlit' : ''}">
            ${renderShoreWindowSvg(shore, solvedIds, theme, strings)}
          </div>
          <div class="modal-actions-row">
            <button class="ghost-btn pressable" type="button" data-gallery-backlight="1" aria-pressed="${this.backlightOn}">
              ${ICON_SPARKLE}<span>${strings.galleryBacklightToggle}</span>
            </button>
            <button class="hero-action-card win-primary-btn pressable" type="button" data-gallery-open-shore="${shore.id}">
              <span>${strings.backToShore}</span>
              <span class="hero-play-orb" aria-hidden="true">${ICON_PLAY}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private render(): void {
    const { strings, unlockedAchievements } = this.opts;
    const unlockedCount = ACHIEVEMENTS.filter((a) => unlockedAchievements.has(a.id)).length;

    this.container.innerHTML = `
      <div class="scroll-area gallery-area">
        <div class="gallery-top-summary">
          <span class="stat-pill">${strings.achievementsUnlocked(unlockedCount, ACHIEVEMENTS.length)}</span>
        </div>

        <div class="guide-tabs gallery-tabs" role="tablist" aria-label="${strings.galleryTitle}">
          <button class="guide-tab-btn pressable${this.activeTab === 'achievements' ? ' is-active' : ''}" data-gallery-tab="achievements" type="button" role="tab" aria-selected="${this.activeTab === 'achievements'}">
            ${strings.galleryAchievementsTab}
          </button>
          <button class="guide-tab-btn pressable${this.activeTab === 'windows' ? ' is-active' : ''}" data-gallery-tab="windows" type="button" role="tab" aria-selected="${this.activeTab === 'windows'}">
            ${strings.galleryWindowsTab}
          </button>
          <button class="guide-tab-btn pressable${this.activeTab === 'records' ? ' is-active' : ''}" data-gallery-tab="records" type="button" role="tab" aria-selected="${this.activeTab === 'records'}">
            ${strings.galleryRecordsTab}
          </button>
        </div>

        ${
          this.activeTab === 'achievements'
            ? this.renderAchievementsTab()
            : this.activeTab === 'windows'
              ? this.renderWindowsTab()
              : this.renderRecordsTab()
        }
      </div>
      ${this.renderShowcaseModalHtml()}
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.container.querySelectorAll('[data-gallery-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).getAttribute('data-gallery-tab') as GalleryTab | null;
        if (tab !== 'achievements' && tab !== 'windows' && tab !== 'records') return;
        if (this.activeTab === tab) return;
        this.activeTab = tab;
        void haptics.tapLight();
        this.render();
      });
    });

    this.container.querySelectorAll('[data-gallery-equip-trail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = (btn as HTMLElement).getAttribute('data-gallery-equip-trail') as TrailEffectId | null;
        if (!tid) return;
        const unlockedTrails = this.opts.unlockedTrails ?? new Set<TrailEffectId>(['mirror']);
        const tr = TRAIL_EFFECTS.find((item) => item.id === tid);
        if (tr && tr.requiredStars > 0 && !unlockedTrails.has(tid)) {
          this.opts.onNotify(this.opts.strings.trailLockedHint(tr.requiredStars));
          soundEngine.playErrorTap();
          return;
        }
        soundEngine.playPlace(true);
        void haptics.tapLight();
        this.opts.onSelectTrail?.(tid);
      });
    });

    this.container.querySelectorAll('[data-gallery-equip-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = (btn as HTMLElement).getAttribute('data-gallery-equip-theme') as ThemeId | null;
        if (!tid) return;
        if (!this.opts.unlockedThemes.has(tid)) {
          const ach = ACHIEVEMENTS.find((a) => a.unlockTheme === tid);
          const reqDesc = ach ? (this.opts.lang === 'vi' ? ach.descVi : ach.descEn) : '';
          this.opts.onNotify(this.opts.strings.themeLockedHint(reqDesc));
          return;
        }
        soundEngine.playPlace(true);
        void haptics.tapLight();
        this.opts.onSelectTheme(tid);
      });
    });

    this.container.querySelectorAll('[data-gallery-backlight="1"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.backlightOn = !this.backlightOn;
        void haptics.tapLight();
        this.render();
      });
    });

    this.container.querySelectorAll('[data-gallery-shore]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const shoreId = Number((btn as HTMLElement).getAttribute('data-gallery-shore'));
        if (!Number.isInteger(shoreId)) return;
        this.showcaseZoomOrigin = this.captureModalOrigin(btn as HTMLElement, e as MouseEvent);
        void haptics.tapLight();
        this.showcaseShoreId = shoreId;
        this.render();
      });
    });

    const modalEl = this.container.querySelector('[data-gallery-modal="1"]');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) {
        this.closeOpenModal();
      }
    });

    this.container.querySelectorAll('[data-gallery-close-modal="1"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.closeOpenModal();
      });
    });

    this.container.querySelectorAll('[data-gallery-open-shore]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const shoreId = Number((btn as HTMLElement).getAttribute('data-gallery-open-shore'));
        if (!Number.isInteger(shoreId)) return;
        this.showcaseShoreId = null;
        this.opts.onOpenShore(shoreId);
      });
    });
  }
}
