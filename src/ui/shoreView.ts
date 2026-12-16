import type { ShoreDef } from '../core/types';
import type { I18nStrings } from '../i18n/strings';
import type { Language } from '../storage/saveStore';
import { getRuleIcon, ICON_LOCK, ICON_STAR_FILLED, renderDifficultyStars } from './icons';
import type { GlassTheme } from './themes';

export type ShoreClusterFilter = '1-20' | '21-40' | '41-60' | '61-80' | 'open_incomplete';

const ARCH_PANES: { d: string; cx: number; cy: number }[] = [
  { d: 'M130 16 L88 50 L130 74 L172 50 Z', cx: 130, cy: 46 },
  { d: 'M85 52 C59 70 42 96 36 124 L94 124 L126 77 Z', cx: 79, cy: 93 },
  { d: 'M175 52 L134 77 L166 124 L224 124 C218 96 201 70 175 52 Z', cx: 181, cy: 93 },
  { d: 'M35 128 L92 128 L92 178 L35 178 Z', cx: 63, cy: 153 },
  { d: 'M96 128 L130 80 L164 128 L164 178 L96 178 Z', cx: 130, cy: 143 },
  { d: 'M168 128 L225 128 L225 178 L168 178 Z', cx: 197, cy: 153 },
  { d: 'M35 182 L92 182 L92 230 L35 230 Z', cx: 63, cy: 206 },
  { d: 'M96 182 L164 182 L164 230 L96 230 Z', cx: 130, cy: 206 },
  { d: 'M168 182 L225 182 L225 230 L168 230 Z', cx: 197, cy: 206 },
  { d: 'M35 234 L92 234 L92 282 L35 282 Z', cx: 63, cy: 258 },
  { d: 'M96 234 L164 234 L164 282 L96 282 Z', cx: 130, cy: 258 },
  { d: 'M168 234 L225 234 L225 282 L168 282 Z', cx: 197, cy: 258 },
  { d: 'M35 286 L92 286 L92 330 L35 330 Z', cx: 63, cy: 308 },
  { d: 'M96 286 L164 286 L164 330 L96 330 Z', cx: 130, cy: 308 },
  { d: 'M168 286 L225 286 L225 330 L168 330 Z', cx: 197, cy: 308 }
];

export function renderShoreWindowSvg(
  shore: ShoreDef,
  solvedSet: ReadonlySet<string>,
  theme: GlassTheme,
  strings?: I18nStrings
): string {
  const firstUnsolvedIdx = shore.puzzles.findIndex((p) => !solvedSet.has(p.id));
  const doneCount = shore.puzzles.filter((p) => solvedSet.has(p.id)).length;
  const isComplete = shore.puzzles.length > 0 && doneCount === shore.puzzles.length;

  const defs = theme.paneColors
    .map(
      (col, i) => `
      <linearGradient id="paneGrad${i}" x1="12%" y1="4%" x2="88%" y2="96%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>
        <stop offset="22%" stop-color="${col}" stop-opacity="0.98"/>
        <stop offset="72%" stop-color="${col}" stop-opacity="0.82"/>
        <stop offset="100%" stop-color="#050b12" stop-opacity="0.45"/>
      </linearGradient>`
    )
    .join('');

  const frameGrad = `
    <linearGradient id="archFrameGlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.wallHighlight}" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="${shore.accentColor}" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="${theme.wallStroke}" stop-opacity="0.95"/>
    </linearGradient>
    <radialGradient id="archRoseGlow" cx="50%" cy="14%" r="48%">
      <stop offset="0%" stop-color="${theme.wallHighlight}" stop-opacity="${isComplete ? 0.36 : 0.14}"/>
      <stop offset="100%" stop-color="${shore.accentColor}" stop-opacity="0"/>
    </radialGradient>
  `;

  const panesSvg = shore.puzzles
    .map((puzzle, idx) => {
      const geom = ARCH_PANES[idx];
      const solved = solvedSet.has(puzzle.id);
      const isNext = !solved && idx === firstUnsolvedIdx;
      const fill = solved ? `url(#paneGrad${idx % theme.paneColors.length})` : 'rgba(148, 163, 184, 0.11)';
      const stroke = isNext ? theme.wallStroke : '#070d16';
      const strokeW = isNext ? '3.4' : '3.2';
      const labelColor = solved ? '#06101a' : isNext ? '#fef3c7' : 'rgba(226, 232, 240, 0.78)';
      const aria = strings ? strings.paneAriaLabel(idx + 1, solved) : `Pane ${idx + 1}`;

      return `
        <g class="arch-pane ${solved ? 'is-solved' : ''} ${isNext ? 'is-next' : ''}" data-puzzle-id="${
          puzzle.id
        }" role="button" tabindex="0" aria-label="${aria}">
          <path class="arch-pane-glass" d="${geom.d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
          ${
            solved
              ? `<path class="arch-pane-sheen" d="${geom.d}" fill="none" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1" stroke-linejoin="round" />`
              : ''
          }
          ${
            isNext
              ? `<path class="arch-pane-beacon" d="${geom.d}" fill="${theme.accent}" fill-opacity="0.14" stroke="${theme.wallHighlight}" stroke-width="1.6" stroke-linejoin="round" />`
              : ''
          }
          <text x="${geom.cx}" y="${geom.cy + 1}" text-anchor="middle" fill="${labelColor}" font-size="13.5" font-weight="800">${
            idx + 1
          }</text>
          <foreignObject class="arch-pane-stars-fo" x="${geom.cx - 22}" y="${geom.cy + 5}" width="44" height="14" pointer-events="none">
            <div xmlns="http://www.w3.org/1999/xhtml" class="arch-pane-stars-wrap">${renderDifficultyStars(puzzle.difficulty, true, strings)}</div>
          </foreignObject>
        </g>
      `;
    })
    .join('');

  return `
    <svg class="shore-window-svg ${isComplete ? 'is-shore-complete' : ''}" viewBox="0 0 260 344" role="img" aria-label="${shore.nameEn}">
      <defs>${defs}${frameGrad}</defs>
      <path class="arch-outer-frame" d="M24 336 L24 130 C24 62 72 8 130 8 C188 8 236 62 236 130 L236 336 Z"
        fill="rgba(6, 12, 20, 0.9)" stroke="${isComplete ? 'url(#archFrameGlow)' : theme.borderBrass}" stroke-width="${
          isComplete ? '3.4' : '2.5'
        }" />
      <path class="arch-rose-aura" d="M24 336 L24 130 C24 62 72 8 130 8 C188 8 236 62 236 130 L236 336 Z"
        fill="url(#archRoseGlow)" pointer-events="none" />
      ${panesSvg}
      ${
        isComplete
          ? `<circle class="arch-keystone-gem" cx="130" cy="16" r="4.5" fill="${theme.wallHighlight}" stroke="#070d16" stroke-width="1.5" />`
          : ''
      }
    </svg>
  `;
}

export function renderShoresGridHtml(
  shores: ShoreDef[],
  solvedIds: string[],
  lang: Language,
  strings: I18nStrings,
  theme: GlassTheme,
  filter: ShoreClusterFilter = '1-20',
  puzzleStars?: Record<string, 1 | 2 | 3>
): string {
  const solvedSet = new Set(solvedIds);

  const filterDefs: { id: ShoreClusterFilter; label: string }[] = [
    { id: '1-20', label: strings.shoreFilter1To20 },
    { id: '21-40', label: strings.shoreFilter21To40 },
    { id: '41-60', label: strings.shoreFilter41To60 },
    { id: '61-80', label: strings.shoreFilter61To80 },
    { id: 'open_incomplete', label: strings.shoreFilterOpenIncomplete }
  ];

  const filterBarHtml = `
    <div class="shore-filter-bar" role="group" aria-label="${strings.shoresTitle}">
      ${filterDefs
        .map(
          (f) =>
            `<button class="shore-filter-pill pressable${filter === f.id ? ' is-active' : ''}" data-shore-filter="${
              f.id
            }" type="button" aria-pressed="${filter === f.id}">${f.label}</button>`
        )
        .join('')}
    </div>
  `;

  const computed = shores.map((shore, idx) => {
    const prevShore = idx > 0 ? shores[idx - 1] : null;
    const prevIds = prevShore ? (prevShore.puzzleIds ?? prevShore.puzzles.map((p) => p.id)) : [];
    const prevSolvedCount = prevShore ? prevIds.filter((id) => solvedSet.has(id)).length : 0;
    const unlocked = idx === 0 || prevSolvedCount >= shore.unlockRequired;
    const ids = shore.puzzleIds ?? shore.puzzles.map((p) => p.id);
    const doneCount = ids.filter((id) => solvedSet.has(id)).length;
    const totalCount = ids.length;
    let earnedStars = 0;
    if (puzzleStars) {
      for (const id of ids) {
        earnedStars += puzzleStars[id] ?? 0;
      }
    }
    return {
      shore,
      idx,
      prevSolvedCount,
      unlocked,
      doneCount,
      totalCount,
      earnedStars,
      maxStars: totalCount * 3
    };
  });

  let filtered = computed.filter((item) => {
    switch (filter) {
      case '1-20':
        return item.shore.id >= 1 && item.shore.id <= 20;
      case '21-40':
        return item.shore.id >= 21 && item.shore.id <= 40;
      case '41-60':
        return item.shore.id >= 41 && item.shore.id <= 60;
      case '61-80':
        return item.shore.id >= 61 && item.shore.id <= 80;
      case 'open_incomplete':
        return item.unlocked && item.doneCount < item.totalCount;
    }
  });

  if (filtered.length === 0 && computed.length > 0) {
    filtered = [computed[0]];
  }

  const cards = filtered
    .map(({ shore, idx, prevSolvedCount, unlocked, doneCount, totalCount, earnedStars, maxStars }) => {
      const name = lang === 'vi' ? shore.nameVi : shore.nameEn;
      const sub = lang === 'vi' ? shore.subtitleVi : shore.subtitleEn;
      const ruleRef = shore.primaryRule ?? shore.puzzles[0].rule;
      const emblem = unlocked ? getRuleIcon(ruleRef) : ICON_LOCK;

      return `
        <button class="pressable shore-card ${unlocked ? '' : 'is-locked'}" data-shore-id="${shore.id}" type="button">
          <div class="shore-card-badge" style="--shore-accent: ${shore.accentColor}">
            <span class="shore-emblem">${emblem}</span>
            <span class="shore-num">${idx + 1}</span>
          </div>
          <div class="shore-card-body">
            <div class="shore-card-title">${name}</div>
            <div class="shore-card-sub">${sub}</div>
            <div class="shore-card-progress-row">
              <div class="shore-card-progress">
                ${
                  unlocked
                    ? strings.panesLit(doneCount, totalCount)
                    : strings.unlockedNeed(prevSolvedCount, shore.unlockRequired)
                }
              </div>
              <span class="shore-stars-badge">${ICON_STAR_FILLED}<span>${strings.shoreStarsCount(earnedStars, maxStars)}</span></span>
            </div>
          </div>
          <div class="shore-mini-bar">
            <div class="shore-mini-fill" style="--progress:${(totalCount > 0 ? doneCount / totalCount : 0).toFixed(4)};background:${
              unlocked ? shore.accentColor : theme.accent
            }"></div>
          </div>
        </button>
      `;
    })
    .join('');

  return `${filterBarHtml}<div class="shores-list">${cards}</div>`;
}
