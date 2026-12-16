import { difficultyStars } from '../core/generator';
import type { Coord, Difficulty, RuleCard, ShapeTemplate } from '../core/types';
import type { I18nStrings } from '../i18n/strings';
import type { GlassTheme } from './themes';

const SVG_ATTR =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICON_PLAY = `<svg class="ui-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 5.4a1 1 0 0 1 1.52-.85l10.2 6.6a1 1 0 0 1 0 1.7l-10.2 6.6a1 1 0 0 1-1.52-.85V5.4Z"/></svg>`;
export const ICON_COMPASS = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="12" cy="12" r="9"/><polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" fill="currentColor" fill-opacity="0.22"/></svg>`;
export const ICON_SUN_DIAL = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`;
export const ICON_INFINITY = `<svg class="ui-icon" ${SVG_ATTR}><path d="M18.18 8c-2.2 0-3.7 1.7-6.18 4-2.48-2.3-3.98-4-6.18-4A3.82 3.82 0 0 0 2 11.82 3.82 3.82 0 0 0 5.82 15.64c2.2 0 3.7-1.7 6.18-4 2.48 2.3 3.98 4 6.18 4A3.82 3.82 0 0 0 22 11.82 3.82 3.82 0 0 0 18.18 8Z"/></svg>`;
export const ICON_SETTINGS = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`;
export const ICON_BOOK = `<svg class="ui-icon" ${SVG_ATTR}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22V5.5Z"/></svg>`;
export const ICON_BACK = `<svg class="ui-icon" ${SVG_ATTR}><path d="M15 18l-6-6 6-6"/></svg>`;
export const ICON_CHEVRON_RIGHT = `<svg class="ui-icon" ${SVG_ATTR}><path d="M9 18l6-6-6-6"/></svg>`;
export const ICON_UNDO = `<svg class="ui-icon" ${SVG_ATTR}><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;
export const ICON_REDO = `<svg class="ui-icon" ${SVG_ATTR}><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>`;
export const ICON_HINT = `<svg class="ui-icon" ${SVG_ATTR}><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.2 1.4 1.3 2.4h5c.1-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3Z"/></svg>`;
export const ICON_CLEAR = `<svg class="ui-icon" ${SVG_ATTR}><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`;
export const ICON_LOCK = `<svg class="ui-icon" ${SVG_ATTR}><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
export const ICON_CHECK = `<svg class="ui-icon" ${SVG_ATTR}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
export const ICON_FLAME = `<svg class="ui-icon" ${SVG_ATTR}><path fill="currentColor" fill-opacity="0.22" d="M12 2.5c1.5 3.2 5.5 5.2 5.5 10.2A5.5 5.5 0 0 1 6.5 12.7c0-2.1 1-4.1 2.2-5.4.1 1.6 1.2 2.7 2.2 2.7.2-2.8 1.1-5.2 1.1-7.5Z"/></svg>`;
export const ICON_WALL = `<svg class="ui-icon" ${SVG_ATTR}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M3 12h9"/></svg>`;
export const ICON_SPARKLE = `<svg class="ui-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2Z"/><circle cx="19" cy="5" r="1.4"/><circle cx="5" cy="19" r="1.1"/></svg>`;
export const ICON_CLOSE = `<svg class="ui-icon" ${SVG_ATTR}><path d="M18 6L6 18M6 6l12 12"/></svg>`;
export const ICON_HELP = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="12" cy="12" r="9"/><path d="M9.5 9.4a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 2.1-2.5 3.8"/><circle cx="12" cy="17.2" r="0.6" fill="currentColor"/></svg>`;
export const ICON_UNLOCK = `<svg class="ui-icon" ${SVG_ATTR}><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>`;
export const ICON_SKIP = `<svg class="ui-icon" ${SVG_ATTR}><polygon points="5 5 14 12 5 19 5 5" fill="currentColor" fill-opacity="0.22"/><line x1="18" y1="5" x2="18" y2="19"/></svg>`;
export const ICON_STAR_FILLED = `<svg class="ui-icon ui-icon-star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.8 5.7 6.3.9-4.5 4.4 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.5-4.4 6.3-.9L12 2.6Z"/></svg>`;
export const ICON_HAND_GUIDE = `<svg class="ui-icon ui-icon-hand" ${SVG_ATTR}><path fill="currentColor" fill-opacity="0.18" d="M11 4.5a1.5 1.5 0 0 1 3 0v6.2l1.1-.4a1.5 1.5 0 0 1 1.9 1.1l.4 2.1a5.5 5.5 0 0 1-5.4 6.5h-1.2a5.5 5.5 0 0 1-5-3.2L4.2 13a1.4 1.4 0 0 1 2.2-1.7L9 13.5V4.5a1.5 1.5 0 0 1 2 0Z"/></svg>`;
export const ICON_GALLERY = `<svg class="ui-icon" ${SVG_ATTR}><path d="M5 20V10a7 7 0 0 1 14 0v10"/><path d="M3 20h18"/><path d="M12 3v17"/><path d="M5 13h14"/></svg>`;
export const ICON_EXPEDITION = `<svg class="ui-icon" ${SVG_ATTR}><path d="M9 19l1.2-9h3.6L15 19"/><path d="M10 10V7a2 2 0 0 1 4 0v3"/><path d="M16.5 7.5L20 6M16.5 9.5L20 11M7.5 7.5L4 6M7.5 9.5L4 11"/><path d="M4 20c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 4 0"/></svg>`;
export const ICON_TROPHY = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="12" cy="9.5" r="5.5"/><path d="M12 6.8l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 8.9l2-.3.9-1.8Z"/><path d="M9 14.3L7.5 21l4.5-2.2 4.5 2.2-1.5-6.7"/></svg>`;
export const ICON_PENCIL_MARK = `<svg class="ui-icon" ${SVG_ATTR}><path d="M15.5 4.5l4 4L9 19H5v-4L15.5 4.5Z"/><path d="M13 7l4 4"/><path d="M17.5 16.5l3 3M20.5 16.5l-3 3"/></svg>`;
export const ICON_QUICK_PLAY = `<svg class="ui-icon" ${SVG_ATTR}><polygon points="13 2.8 4.8 13.5 11.4 13.5 10.6 21.2 19.2 10.5 12.6 10.5 13 2.8" fill="currentColor" fill-opacity="0.2"/></svg>`;
export const ICON_CHEST = `<svg class="ui-icon" ${SVG_ATTR}><rect x="3.5" y="9" width="17" height="11" rx="2"/><path d="M3.5 12.5h17"/><path d="M5 9V7.5A3.5 3.5 0 0 1 8.5 4h7A3.5 3.5 0 0 1 19 7.5V9"/><rect x="10.2" y="10.8" width="3.6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.28"/></svg>`;
export const ICON_TRAIL = `<svg class="ui-icon" ${SVG_ATTR}><path d="M4 17c3.5-5.5 7.5-8 14-10"/><path d="M6.5 19.5c3-3.5 6.5-5.5 11-6.8" stroke-opacity="0.65"/><circle cx="18.5" cy="6.5" r="2" fill="currentColor"/></svg>`;
export const ICON_RECORDS = `<svg class="ui-icon" ${SVG_ATTR}><rect x="4" y="12.5" width="4" height="7.5" rx="1"/><rect x="10" y="6.5" width="4" height="13.5" rx="1"/><rect x="16" y="9.5" width="4" height="10.5" rx="1"/><path d="M12 3l.8 1.6 1.7.25-1.25 1.2.3 1.7L12 7l-1.55.75.3-1.7-1.25-1.2 1.7-.25L12 3Z" fill="currentColor" fill-opacity="0.3"/></svg>`;
export const ICON_QUEST = `<svg class="ui-icon" ${SVG_ATTR}><rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 9.5l1.6 1.6L12.5 8"/><path d="M14.5 9.5H17"/><path d="M8 14.5l1.6 1.6 2.9-3.1"/><path d="M14.5 14.5H17"/></svg>`;
export const ICON_STAR_OUTLINE = `<svg class="ui-icon ui-icon-star" ${SVG_ATTR}><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.2Z"/></svg>`;

export function renderDifficultyStars(
  difficulty?: Difficulty,
  compact = false,
  strings?: I18nStrings
): string {
  const count = difficultyStars(difficulty);
  const aria = strings ? strings.difficultyStarsAria(count) : `${count}-star difficulty`;
  const stars = Array.from({ length: count }, () => ICON_STAR_FILLED).join('');
  return `<span class="diff-stars${compact ? ' is-compact' : ''}" data-stars="${count}" aria-label="${aria}">${stars}</span>`;
}

export const ICON_RULE_RECT = `<svg class="ui-icon" ${SVG_ATTR}><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M11 5v14M4 12h7"/></svg>`;
export const ICON_RULE_SHAPE = `<svg class="ui-icon" ${SVG_ATTR}><path d="M6 4h5v10h7v6H6V4Z"/></svg>`;
export const ICON_RULE_ONESHAPE = `<svg class="ui-icon" ${SVG_ATTR}><rect x="3.5" y="4.5" width="7" height="7" rx="1.5"/><path d="M14 4.5h6v6h-3v4h-3v-10Z"/><path d="M4 15.5h8v4H4v-4Z"/></svg>`;
export const ICON_RULE_STAR = `<svg class="ui-icon" ${SVG_ATTR}><path d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.5Z"/></svg>`;
export const ICON_RULE_SUNMOON = `<svg class="ui-icon" ${SVG_ATTR}><circle cx="8.5" cy="9" r="3.2"/><path d="M19 14.5A5.2 5.2 0 0 1 12.5 8a5.2 5.2 0 1 0 6.5 6.5Z"/></svg>`;
export const ICON_RULE_PALETTE = `<svg class="ui-icon" ${SVG_ATTR}><path d="M4 4h6v3H7v3H4V4Z"/><path d="M14 4h6v6h-3V7h-3V4Z"/><path d="M4 14h4v3h4v3H4v-6Z"/><rect x="15" y="14" width="5" height="6" rx="1"/></svg>`;
export const ICON_RULE_QUOTA = `<svg class="ui-icon" ${SVG_ATTR}><path d="M4 5h6v6H7v4H4V5Z"/><circle cx="17" cy="8" r="3.5"/><path d="M14 16h6M14 19h4"/></svg>`;
export const ICON_RULE_FREEFORM = `<svg class="ui-icon" ${SVG_ATTR}><path d="M5 7a2.5 2.5 0 0 1 2.5-2.5h4A2.5 2.5 0 0 1 14 7v1.5h2.5A2.5 2.5 0 0 1 19 11v4a2.5 2.5 0 0 1-2.5 2.5h-4A2.5 2.5 0 0 1 10 15v-1.5H7.5A2.5 2.5 0 0 1 5 11V7Z"/><circle cx="8.5" cy="9" r="1" fill="currentColor"/><circle cx="14.5" cy="13.5" r="1" fill="currentColor"/></svg>`;

export const STAR_SVG = `<svg viewBox="0 0 24 24" class="clue-svg clue-star" aria-hidden="true"><path fill="currentColor" d="M12 2.4l2.7 5.7 6.3.9-4.5 4.4 1.1 6.2L12 16.6l-5.6 3 1.1-6.2L3 9l6.3-.9z"/><path fill="#ffffff" fill-opacity="0.35" d="M12 4.2l1.6 3.5-1.6 3.8-1.6-3.8Z"/></svg>`;

export const SUN_SVG = `<svg viewBox="0 0 24 24" class="clue-svg clue-sun" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.2"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="2.2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.8"/><line x1="2.2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.8" y2="12"/><line x1="5.1" y1="5.1" x2="7.1" y2="7.1"/><line x1="16.9" y1="16.9" x2="18.9" y2="18.9"/><line x1="18.9" y1="5.1" x2="16.9" y2="7.1"/><line x1="7.1" y1="16.9" x2="5.1" y2="18.9"/></g></svg>`;

export const MOON_SVG = `<svg viewBox="0 0 24 24" class="clue-svg clue-moon" aria-hidden="true"><path fill="currentColor" d="M19.6 14.7A7.8 7.8 0 0 1 9.3 4.4a7.8 7.8 0 1 0 10.3 10.3Z"/></svg>`;

export function getRuleIcon(rule: RuleCard | string): string {
  const t: string = typeof rule === 'string' ? rule : rule.type;
  switch (t) {
    case 'number_rect':
      return ICON_RULE_RECT;
    case 'shape_fixed':
      return ICON_RULE_SHAPE;
    case 'one_shape':
      return ICON_RULE_ONESHAPE;
    case 'star':
      return ICON_RULE_STAR;
    case 'sun_moon':
      return ICON_RULE_SUNMOON;
    case 'shape_palette':
      return ICON_RULE_PALETTE;
    case 'shape_quota':
      return ICON_RULE_QUOTA;
    case 'freeform_mix':
      return ICON_RULE_FREEFORM;
    default:
      return ICON_RULE_RECT;
  }
}

export function renderMiniShapeSvg(
  template: ShapeTemplate,
  accentColor: string,
  state: 'normal' | 'active' | 'dimmed' = 'normal'
): string {
  const cells: Coord[] = template.cells;
  const maxR = Math.max(...cells.map((c) => c.r)) + 1;
  const maxC = Math.max(...cells.map((c) => c.c)) + 1;
  const unit = 12;
  const pad = 3;
  const w = maxC * unit + pad * 2;
  const h = maxR * unit + pad * 2;

  const rects = cells
    .map((c) => {
      const x = pad + c.c * unit + 0.8;
      const y = pad + c.r * unit + 0.8;
      const sz = unit - 1.6;
      const fill = state === 'dimmed' ? 'rgba(148,163,184,0.22)' : accentColor;
      return `
        <rect x="${x}" y="${y}" width="${sz}" height="${sz}" rx="2.4" fill="${fill}" stroke="#08101a" stroke-width="1.2"/>
        <line x1="${x + 1.5}" y1="${y + 1.5}" x2="${x + sz - 1.5}" y2="${y + 1.5}" stroke="#ffffff" stroke-opacity="${
          state === 'dimmed' ? 0.08 : 0.36
        }" stroke-width="1"/>
      `;
    })
    .join('');

  return `<svg class="mini-shape-svg state-${state}" viewBox="0 0 ${w} ${h}" width="${w * 1.15}" height="${h * 1.15}" aria-label="${template.id}">${rects}</svg>`;
}

export function renderLivingCrestSvg(
  solvedCount: number,
  totalCount: number,
  theme: GlassTheme
): string {
  // Octagonal Prism Gold-Rimmed Mirror: 8 radial prism facets inside a double-bevel gold octagonal rim
  const facets = [
    'M50 50 L37 18.6 L63 18.6 Z',
    'M50 50 L63 18.6 L81.4 37 Z',
    'M50 50 L81.4 37 L81.4 63 Z',
    'M50 50 L81.4 63 L63 81.4 Z',
    'M50 50 L63 81.4 L37 81.4 Z',
    'M50 50 L37 81.4 L18.6 63 Z',
    'M50 50 L18.6 63 L18.6 37 Z',
    'M50 50 L18.6 37 L37 18.6 Z'
  ];

  const ratio = totalCount > 0 ? Math.min(1, Math.max(0, solvedCount / totalCount)) : 0;
  // Always light at least 3 prism facets on fresh install so the crest reads vividly as stained glass
  const litFacets = Math.max(3, Math.round(ratio * facets.length));

  const facetPaths = facets
    .map((d, i) => {
      const lit = i < litFacets;
      const color = theme.paneColors[i % theme.paneColors.length];
      return `<path class="crest-facet" d="${d}" fill="${lit ? color : 'rgba(148,163,184,0.12)'}" fill-opacity="${
        lit ? 0.9 : 0.72
      }" stroke="#070E17" stroke-width="2.1" stroke-linejoin="round"/>`;
    })
    .join('');

  return `
    <svg class="living-crest-svg" data-crest="octagonal-prism" viewBox="0 0 100 100" width="84" height="84" aria-hidden="true">
      <defs>
        <radialGradient id="crestGlow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="crestGoldRim" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stop-color="#FDE68A"/>
          <stop offset="50%" stop-color="#E5B869"/>
          <stop offset="100%" stop-color="#B47B2B"/>
        </linearGradient>
        <linearGradient id="crestSheen" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.30"/>
          <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.05"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="47" fill="url(#crestGlow)"/>
      <polygon points="33.2,9.3 66.8,9.3 90.7,33.2 90.7,66.8 66.8,90.7 33.2,90.7 9.3,66.8 9.3,33.2" fill="#070E17"/>
      <polygon points="34.1,11.7 65.9,11.7 88.3,34.1 88.3,65.9 65.9,88.3 34.1,88.3 11.7,65.9 11.7,34.1" fill="url(#crestGoldRim)"/>
      <polygon points="35.5,14.8 64.5,14.8 85.2,35.5 85.2,64.5 64.5,85.2 35.5,85.2 14.8,64.5 14.8,35.5" fill="#B47B2B" stroke="#070E17" stroke-width="1.3" stroke-linejoin="round"/>
      ${facetPaths}
      <polygon points="37,18.6 63,18.6 81.4,37 50,50 18.6,63 18.6,37" fill="url(#crestSheen)" pointer-events="none"/>
      <polygon points="45.8,39.8 54.2,39.8 60.2,45.8 60.2,54.2 54.2,60.2 45.8,60.2 39.8,54.2 39.8,45.8" fill="#070E17"/>
      <polygon points="46.6,41.7 53.4,41.7 58.3,46.6 58.3,53.4 53.4,58.3 46.6,58.3 41.7,53.4 41.7,46.6" fill="#E5B869"/>
      <polygon points="50,42.5 52.2,47.8 57.5,50 52.2,52.2 50,57.5 47.8,52.2 42.5,50 47.8,47.8" fill="#FEF3C7"/>
      <circle cx="50" cy="50" r="2.2" fill="#FFFFFF"/>
    </svg>
  `;
}
