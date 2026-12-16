import type { PuzzleDef } from '../core/types';
import type { I18nStrings } from '../i18n/strings';
import type { ExpeditionProgress, Language } from '../storage/saveStore';
import {
  ICON_CHEVRON_RIGHT,
  ICON_CLOSE,
  ICON_EXPEDITION,
  ICON_PLAY,
  ICON_SPARKLE,
  ICON_TROPHY,
  getRuleIcon,
  renderDifficultyStars
} from './icons';

export interface ExpeditionViewParams {
  strings: I18nStrings;
  lang: Language;
  activeExpedition: ExpeditionProgress | null;
  clearsCount: number;
  currentStagePuzzle?: PuzzleDef;
}

export function renderExpeditionHtml(p: ExpeditionViewParams): string {
  const { strings, lang, activeExpedition, clearsCount, currentStagePuzzle } = p;

  const activeCardHtml = activeExpedition
    ? (() => {
        const dots = Array.from({ length: activeExpedition.tier }, (_, idx) => {
          const cls =
            idx < activeExpedition.currentIndex
              ? 'is-done'
              : idx === activeExpedition.currentIndex
                ? 'is-current'
                : 'is-upcoming';
          return `<span class="expedition-stage-dot ${cls}" aria-hidden="true">${idx + 1}</span>`;
        }).join('');

        const stagePreview = currentStagePuzzle
          ? `
            <div class="expedition-stage-preview">
              <span class="rule-icon-chip">${getRuleIcon(currentStagePuzzle.rule)}</span>
              <div class="expedition-stage-meta">
                <span class="expedition-stage-title">${
                  lang === 'vi' ? currentStagePuzzle.titleVi : currentStagePuzzle.titleEn
                }</span>
                <span class="expedition-stage-sub">${currentStagePuzzle.rows}×${
                  currentStagePuzzle.cols
                } • ${renderDifficultyStars(currentStagePuzzle.difficulty, true, strings)}</span>
              </div>
            </div>
          `
          : '';

        return `
          <div class="shore-card expedition-active-card">
            <div class="expedition-active-head">
              <span class="bento-glyph">${ICON_EXPEDITION}</span>
              <div class="expedition-active-titles">
                <div class="shore-card-title">${strings.expeditionStageProgress(
                  activeExpedition.currentIndex + 1,
                  activeExpedition.tier
                )}</div>
                <div class="shore-card-sub">${
                  activeExpedition.tier === 5 ? strings.expeditionTier5 : strings.expeditionTier3
                }</div>
              </div>
              <button class="icon-circle-btn icon-circle-sm pressable" data-expedition-abandon="1" type="button" aria-label="${strings.confirmCancel}">
                ${ICON_CLOSE}
              </button>
            </div>
            <div class="expedition-dots-row">${dots}</div>
            ${stagePreview}
            <button class="hero-action-card pressable" data-expedition-continue="1" type="button">
              <div class="hero-action-meta">
                <span class="hero-kicker">${strings.expeditionContinue}</span>
                <span class="hero-sub">${strings.expeditionStageProgress(
                  activeExpedition.currentIndex + 1,
                  activeExpedition.tier
                )}</span>
              </div>
              <span class="hero-play-orb" aria-hidden="true">${ICON_PLAY}</span>
            </button>
          </div>
        `;
      })()
    : '';

  return `
    <div class="scroll-area expedition-area">
      <div class="stat-pill expedition-clears-pill">
        ${ICON_TROPHY}<span>${clearsCount}</span>
      </div>

      ${activeCardHtml}

      <h3 class="section-label">${strings.expeditionStartNew}</h3>
      <div class="expedition-tiers">
        <button class="strip-card expedition-tier-card pressable" data-expedition-start="3" type="button">
          <span class="strip-glyph">${ICON_EXPEDITION}</span>
          <div class="strip-body">
            <div class="strip-title">${strings.expeditionTier3}</div>
            <div class="strip-sub">${strings.expeditionDesc}</div>
          </div>
          <span class="bento-badge">+2 ${strings.hint}</span>
          <span class="strip-arrow" aria-hidden="true">${ICON_CHEVRON_RIGHT}</span>
        </button>

        <button class="strip-card expedition-tier-card pressable" data-expedition-start="5" type="button">
          <span class="strip-glyph">${ICON_SPARKLE}</span>
          <div class="strip-body">
            <div class="strip-title">${strings.expeditionTier5}</div>
            <div class="strip-sub">${strings.expeditionDesc}</div>
          </div>
          <span class="bento-badge">+4 ${strings.hint}</span>
          <span class="strip-arrow" aria-hidden="true">${ICON_CHEVRON_RIGHT}</span>
        </button>
      </div>
    </div>
  `;
}
