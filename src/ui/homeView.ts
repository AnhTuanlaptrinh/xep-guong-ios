import type { PuzzleDef, ShoreDef } from '../core/types';
import type { I18nStrings } from '../i18n/strings';
import type { Language } from '../storage/saveStore';
import {
  ICON_CHEVRON_RIGHT,
  ICON_COMPASS,
  ICON_EXPEDITION,
  ICON_FLAME,
  ICON_GALLERY,
  ICON_HELP,
  ICON_HINT,
  ICON_INFINITY,
  ICON_PLAY,
  ICON_QUICK_PLAY,
  ICON_SETTINGS,
  ICON_SUN_DIAL,
  renderLivingCrestSvg
} from './icons';
import type { GlassTheme } from './themes';

export interface HomeViewParams {
  strings: I18nStrings;
  theme: GlassTheme;
  lang: Language;
  totalSolved: number;
  totalBoards: number;
  shores: ShoreDef[];
  solvedIds: ReadonlySet<string>;
  resumeShore: ShoreDef;
  resumePuzzle: PuzzleDef;
  streak: number;
  dailyDone: boolean;
  hintBalance?: number;
  achievementsUnlocked?: number;
  achievementsTotal?: number;
  quickPlaySolvedCount?: number;
  dailyQuestsDone?: number;
  dailyQuestsTotal?: number;
  expeditionBadge?: string;
}

export function renderHomeHtml(p: HomeViewParams): string {
  const { strings, theme, lang } = p;
  const hintBalance = p.hintBalance ?? 5;
  const shoreName = lang === 'vi' ? p.resumeShore.nameVi : p.resumeShore.nameEn;
  const paneNum = (p.resumePuzzle.indexInShore ?? 0) + 1;

  const shoreDots = p.shores
    .map((shore) => {
      const ids = shore.puzzleIds ?? shore.puzzles.map((pz) => pz.id);
      const done = ids.filter((id) => p.solvedIds.has(id)).length;
      const totalCount = ids.length;
      const ratio = totalCount > 0 ? Math.min(1, Math.max(0, done / totalCount)) : 0;
      return `<span class="seg-track"><i style="--progress:${ratio.toFixed(4)};background:${shore.accentColor}"></i></span>`;
    })
    .join('');

  return `
    <header class="home-topbar">
      <button class="icon-circle-btn pressable" data-open-help="1" type="button" aria-label="${strings.howToPlay}" title="${strings.howToPlay}">
        ${ICON_HELP}
      </button>
      <div class="home-topbar-pills">
        <span class="home-counter-pill">${strings.panesLit(p.totalSolved, p.totalBoards)}</span>
        <span class="home-hint-pill" aria-label="${strings.hintCountAria(hintBalance)}">${ICON_HINT}<span>${hintBalance}</span></span>
      </div>
      <button class="icon-circle-btn pressable" data-nav="settings" type="button" aria-label="${strings.settingsTitle}" title="${strings.settingsTitle}">
        ${ICON_SETTINGS}
      </button>
    </header>

    <section class="home-hero">
      <div class="stained-crest">${renderLivingCrestSvg(p.totalSolved, p.totalBoards, theme)}</div>
      <h1 class="home-title">${strings.appName}</h1>
      <p class="home-tagline">${strings.appTagline}</p>
    </section>

    <section class="home-bento">
      <button class="hero-action-card pressable" data-nav="continue" type="button">
        <div class="hero-action-meta">
          <span class="hero-kicker">${strings.continuePlay}</span>
          <span class="hero-sub">${shoreName} • #${paneNum}</span>
        </div>
        <span class="hero-play-orb" aria-hidden="true">${ICON_PLAY}</span>
      </button>

      <div class="bento-row">
        <button class="bento-card pressable" data-nav="shores" type="button">
          <div class="bento-head">
            <span class="bento-glyph">${ICON_COMPASS}</span>
            <span class="bento-badge">${p.totalSolved}/${p.totalBoards}</span>
          </div>
          <div class="bento-title">${strings.campaignTitle}</div>
          <div class="bento-sub">${strings.campaignDesc}</div>
          <div class="shore-six-bars" aria-hidden="true">${shoreDots}</div>
        </button>

        <button class="bento-card pressable" data-nav="daily" type="button">
          <div class="bento-head">
            <span class="bento-glyph">${ICON_SUN_DIAL}</span>
            <span class="bento-badge streak-badge">${ICON_FLAME}<span>${p.streak}</span></span>
          </div>
          <div class="bento-title">${strings.dailyTitle}</div>
          <div class="bento-sub">${p.dailyDone ? strings.dailyDone : strings.dailyPending}</div>
        </button>
      </div>

      <button class="strip-card pressable" data-nav="endless" type="button">
        <span class="strip-glyph">${ICON_INFINITY}</span>
        <div class="strip-body">
          <div class="strip-title">${strings.endlessTitle}</div>
          <div class="strip-sub">${strings.endlessDesc}</div>
        </div>
        <span class="strip-arrow" aria-hidden="true">${ICON_CHEVRON_RIGHT}</span>
      </button>

      <button class="strip-card pressable" data-nav="expedition" type="button">
        <span class="strip-glyph">${ICON_EXPEDITION}</span>
        <div class="strip-body">
          <div class="strip-title">${strings.expeditionTitle}</div>
          <div class="strip-sub">${strings.expeditionDesc}</div>
        </div>
        ${p.expeditionBadge ? `<span class="bento-badge">${p.expeditionBadge}</span>` : ''}
        <span class="strip-arrow" aria-hidden="true">${ICON_CHEVRON_RIGHT}</span>
      </button>

      <div class="bento-row bento-row-mini">
        <button class="bento-card bento-card-mini pressable" data-nav="quick_play" type="button">
          <div class="bento-head">
            <span class="bento-glyph">${ICON_QUICK_PLAY}</span>
            <span class="bento-badge">${p.quickPlaySolvedCount ?? 0}</span>
          </div>
          <div class="bento-title">${strings.quickPlayTitle}</div>
          <div class="bento-sub">${strings.quickPlayDesc}</div>
        </button>

        <button class="bento-card bento-card-mini pressable" data-nav="gallery" type="button">
          <div class="bento-head">
            <span class="bento-glyph">${ICON_GALLERY}</span>
            <span class="bento-badge">${p.achievementsUnlocked ?? 0}/${p.achievementsTotal ?? 12}</span>
          </div>
          <div class="bento-title">${strings.galleryTitle}</div>
          <div class="bento-sub">${strings.galleryDesc}</div>
        </button>
      </div>
    </section>
  `;
}
