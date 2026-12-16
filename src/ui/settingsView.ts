import { TRAIL_EFFECTS, type TrailEffectId } from '../core/trails';
import type { I18nStrings } from '../i18n/strings';
import type { GameSettings, ThemeId } from '../storage/saveStore';
import { ICON_CHECK, ICON_LOCK, ICON_STAR_FILLED } from './icons';
import { GLASS_THEMES } from './themes';

function renderSwitchRow(key: string, label: string, checked: boolean): string {
  return `
    <label class="setting-row toggle-row">
      <span class="setting-label">${label}</span>
      <span class="switch-wrap">
        <input class="switch-input" type="checkbox" role="switch" aria-checked="${checked}" data-toggle="${key}" ${
          checked ? 'checked' : ''
        } />
        <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
      </span>
    </label>
  `;
}

export function renderSettingsHtml(
  s: GameSettings,
  strings: I18nStrings,
  showResetModal: boolean,
  unlockedThemes?: ReadonlySet<ThemeId>,
  unlockedTrails?: ReadonlySet<TrailEffectId>
): string {
  const themes = Object.values(GLASS_THEMES);
  const activeTrail = s.trailEffect ?? 'mirror';

  return `
    <div class="scroll-area settings-area">
      <div class="setting-row">
        <span class="setting-label">${strings.langLabel}</span>
        <div class="segmented" role="group" aria-label="${strings.langLabel}">
          <button class="seg-btn pressable ${s.lang === 'vi' ? 'is-active' : ''}" data-lang="vi" type="button" aria-pressed="${
            s.lang === 'vi'
          }">Tiếng Việt</button>
          <button class="seg-btn pressable ${s.lang === 'en' ? 'is-active' : ''}" data-lang="en" type="button" aria-pressed="${
            s.lang === 'en'
          }">English</button>
        </div>
      </div>

      <div class="setting-block">
        <span class="setting-block-title">${strings.themeLabel}</span>
        <div class="theme-grid">
          ${themes
            .map((t) => {
              const active = s.theme === t.id;
              const isLocked = Boolean(t.rare && unlockedThemes && !unlockedThemes.has(t.id));
              return `
                <button class="theme-chip pressable ${active ? 'is-active' : ''} ${isLocked ? 'is-locked' : ''}" data-theme="${
                  t.id
                }" ${isLocked ? 'data-locked-theme="1" aria-disabled="true"' : ''} type="button" aria-pressed="${active}">
                  <span class="theme-swatch" aria-hidden="true">
                    ${t.paneColors
                      .slice(0, 4)
                      .map((c) => `<i style="background:${c}"></i>`)
                      .join('')}
                  </span>
                  <span class="theme-name">${s.lang === 'vi' ? t.nameVi : t.nameEn}</span>
                  ${
                    isLocked
                      ? `<span class="theme-lock-badge">${ICON_LOCK}<span>${strings.rareThemeBadge}</span></span>`
                      : t.rare
                        ? `<span class="theme-rare-badge">${strings.rareThemeBadge}</span>`
                        : ''
                  }
                  ${active && !isLocked ? `<span class="theme-check">${ICON_CHECK}</span>` : ''}
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="setting-block">
        <span class="setting-block-title">${strings.trailLabel}</span>
        <div class="trail-grid">
          ${TRAIL_EFFECTS.map((tr) => {
            const active = activeTrail === tr.id;
            const isLocked = Boolean(
              tr.requiredStars > 0 && unlockedTrails && !unlockedTrails.has(tr.id)
            );
            const name = s.lang === 'vi' ? tr.nameVi : tr.nameEn;
            return `
              <button class="trail-chip pressable ${active ? 'is-active' : ''} ${
                isLocked ? 'is-locked' : ''
              }" data-trail="${tr.id}" ${
                isLocked ? 'data-locked-trail="1" aria-disabled="true"' : ''
              } type="button" aria-pressed="${active}">
                <span class="trail-swatch" aria-hidden="true">
                  ${tr.previewColors.map((c) => `<i style="background:${c}"></i>`).join('')}
                </span>
                <span class="trail-name">${name}</span>
                ${
                  isLocked
                    ? `<span class="theme-lock-badge">${ICON_LOCK}<span>${tr.requiredStars}</span>${ICON_STAR_FILLED}</span>`
                    : active
                      ? `<span class="theme-check">${ICON_CHECK}</span>`
                      : ''
                }
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="settings-switches">
        ${renderSwitchRow('sfx', strings.sfxLabel, s.sfx)}
        ${renderSwitchRow('music', strings.musicLabel, s.music)}
        ${renderSwitchRow('haptics', strings.hapticsLabel, s.haptics)}
        ${renderSwitchRow('instantError', strings.instantErrorLabel, s.instantError)}
        ${renderSwitchRow('showTimer', strings.timerLabel, s.showTimer)}
      </div>

      <button class="danger-btn pressable" data-open-reset="1" type="button">${strings.resetProgress}</button>
    </div>
    ${
      showResetModal
        ? `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" data-reset-modal="1">
        <div class="modal-card">
          <h3 id="reset-dialog-title">${strings.resetModalTitle}</h3>
          <p class="modal-body-text">${strings.resetConfirm}</p>
          <div class="modal-actions-row">
            <button class="ghost-btn pressable" data-cancel-reset="1" type="button">${strings.confirmCancel}</button>
            <button class="danger-solid-btn pressable" data-confirm-reset="1" type="button">${strings.confirmAction}</button>
          </div>
        </div>
      </div>`
        : ''
    }
  `;
}
