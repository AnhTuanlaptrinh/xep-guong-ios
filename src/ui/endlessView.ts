import type { Difficulty, EndlessSizePreset, RuleCategory } from '../core/generator';
import type { I18nStrings } from '../i18n/strings';
import { getRuleIcon, ICON_SPARKLE, renderDifficultyStars } from './icons';

export type EndlessWallMode = 'auto' | 'on' | 'off';

export interface EndlessViewParams {
  strings: I18nStrings;
  solvedCount: number;
  selectedRule: RuleCategory;
  selectedDiff: Difficulty;
  selectedSize?: EndlessSizePreset;
  selectedWalls?: EndlessWallMode;
}

export function renderEndlessHtml(p: EndlessViewParams): string {
  const {
    strings,
    solvedCount,
    selectedRule,
    selectedDiff,
    selectedSize = 'auto',
    selectedWalls = 'auto'
  } = p;

  const rules: { id: RuleCategory; label: string }[] = [
    { id: 'number_rect', label: strings.ruleOptNumber },
    { id: 'shape_fixed', label: strings.ruleOptShape },
    { id: 'one_shape', label: strings.ruleOptOneShape },
    { id: 'shape_palette', label: strings.ruleOptShapePalette },
    { id: 'shape_quota', label: strings.ruleOptShapeQuota },
    { id: 'freeform_mix', label: strings.ruleOptFreeformMix },
    { id: 'star', label: strings.ruleOptStar },
    { id: 'sun_moon', label: strings.ruleOptSunMoon }
  ];

  const diffs: { id: Difficulty; label: string; hint: string }[] = [
    { id: 'easy', label: strings.difficultyEasy, hint: strings.difficultyEasyHint },
    { id: 'medium', label: strings.difficultyMedium, hint: strings.difficultyMediumHint },
    { id: 'hard', label: strings.difficultyHard, hint: strings.difficultyHardHint },
    { id: 'master', label: strings.difficultyMaster, hint: strings.difficultyMasterHint }
  ];

  const sizes: { id: EndlessSizePreset; label: string }[] = [
    { id: 'auto', label: strings.sizeAuto },
    { id: '4x4', label: '4×4' },
    { id: '5x5', label: '5×5' },
    { id: '6x6', label: '6×6' },
    { id: '7x7', label: '7×7' },
    { id: '8x8', label: '8×8' },
    { id: '9x9', label: '9×9' }
  ];

  const wallOpts: { id: EndlessWallMode; label: string }[] = [
    { id: 'auto', label: strings.wallOptAuto },
    { id: 'on', label: strings.wallOptOn },
    { id: 'off', label: strings.wallOptOff }
  ];

  const sizeLabel =
    selectedSize === 'auto'
      ? diffs.find((x) => x.id === selectedDiff)?.hint ?? ''
      : sizes.find((x) => x.id === selectedSize)?.label ?? '';

  return `
    <div class="scroll-area endless-area">
      <div class="stat-pill">${strings.endlessSolvedStat(solvedCount)}</div>

      <h3 class="section-label">${strings.endlessSelectRule}</h3>
      <div class="rule-picker-grid">
        ${rules
          .map(
            (r) => `
            <button class="rule-pick-card pressable ${selectedRule === r.id ? 'is-selected' : ''}" data-rule="${
              r.id
            }" type="button" aria-pressed="${selectedRule === r.id}">
              <span class="rule-pick-icon">${getRuleIcon(r.id)}</span>
              <span class="rule-pick-label">${r.label}</span>
            </button>`
          )
          .join('')}
      </div>

      <h3 class="section-label">${strings.endlessSelectDifficulty}</h3>
      <div class="diff-grid">
        ${diffs
          .map(
            (d) => `
            <button class="diff-card pressable ${selectedDiff === d.id ? 'is-selected' : ''}" data-diff="${
              d.id
            }" type="button" aria-pressed="${selectedDiff === d.id}">
              <span class="diff-title">${d.label}</span>
              ${renderDifficultyStars(d.id, true, strings)}
              <span class="diff-hint">${d.hint}</span>
            </button>`
          )
          .join('')}
      </div>

      <h3 class="section-label">${strings.endlessSelectSize}</h3>
      <div class="size-grid">
        ${sizes
          .map(
            (sz) => `
            <button class="size-card pressable ${selectedSize === sz.id ? 'is-selected' : ''}" data-size="${
              sz.id
            }" type="button" aria-pressed="${selectedSize === sz.id}">
              <span class="size-label">${sz.label}</span>
            </button>`
          )
          .join('')}
      </div>

      <h3 class="section-label">${strings.endlessSelectWalls}</h3>
      <div class="wall-grid">
        ${wallOpts
          .map(
            (w) => `
            <button class="wall-card pressable ${selectedWalls === w.id ? 'is-selected' : ''}" data-walls="${
              w.id
            }" type="button" aria-pressed="${selectedWalls === w.id}">
              <span class="wall-label">${w.label}</span>
            </button>`
          )
          .join('')}
      </div>

      <button class="hero-action-card start-endless-btn pressable" data-start-endless="1" type="button">
        <div class="hero-action-meta">
          <span class="hero-kicker">${strings.startPuzzle}</span>
          <span class="hero-sub">${rules.find((x) => x.id === selectedRule)?.label ?? ''} • ${sizeLabel}</span>
        </div>
        <span class="hero-play-orb" aria-hidden="true">${ICON_SPARKLE}</span>
      </button>
    </div>
  `;
}
