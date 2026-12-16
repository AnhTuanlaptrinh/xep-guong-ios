import type { DailyQuestDef, DailyQuestState } from '../core/dailyQuests';
import type { I18nStrings } from '../i18n/strings';
import type { Language } from '../storage/saveStore';
import { ICON_CHECK, ICON_FLAME, ICON_PLAY, ICON_QUEST } from './icons';
import type { GlassTheme } from './themes';

export interface DailyViewParams {
  strings: I18nStrings;
  theme: GlassTheme;
  today: string;
  streak: number;
  completedDates: string[];
  lang?: Language;
  quests?: DailyQuestDef[];
  questState?: DailyQuestState;
}

export function renderDailyHtml(p: DailyViewParams): string {
  const { strings, theme, today, streak, completedDates, lang = 'vi', quests, questState } = p;
  const completedSet = new Set(completedDates);
  const doneToday = completedSet.has(today);

  const [yStr, mStr] = today.split('-');
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const blanks = Array.from({ length: firstWeekday }, () => `<div class="cal-cell cal-blank" aria-hidden="true"></div>`).join('');
  const dayCells = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isFuture = dateStr > today;
    const isDone = completedSet.has(dateStr);
    const isToday = dateStr === today;
    return `
      <button class="cal-cell ${isDone ? 'is-done' : ''} ${isToday ? 'is-today' : ''} ${
      isFuture ? 'is-future' : ''
    }" ${isFuture ? 'disabled' : ''} ${isToday ? 'aria-current="date"' : ''} aria-label="${dateStr}" data-date="${dateStr}" type="button" style="--cal-accent:${theme.accent}">
        <span>${day}</span>
        ${isDone ? `<span class="cal-dot" aria-hidden="true">${ICON_CHECK}</span>` : ''}
      </button>
    `;
  }).join('');

  return `
    <div class="scroll-area daily-area">
      <div class="streak-card">
        <div class="streak-flame" aria-hidden="true">${ICON_FLAME}</div>
        <div class="streak-meta">
          <div class="streak-value">${streak} ${strings.daysUnit}</div>
          <div class="streak-label">${strings.streakLabel}</div>
          <div class="streak-note">${strings.dailyCurveNote}</div>
        </div>
      </div>

      <button class="hero-action-card" data-play-today="1" type="button">
        <div class="hero-action-meta">
          <span class="hero-kicker">${doneToday ? strings.playedToday : strings.playToday}</span>
          <span class="hero-sub">${today}</span>
        </div>
        <span class="hero-play-orb" aria-hidden="true">${doneToday ? ICON_CHECK : ICON_PLAY}</span>
      </button>

      ${
        quests && quests.length > 0
          ? (() => {
              const claimedSet = new Set(questState?.claimedIds ?? []);
              const doneQuests = quests.filter(
                (q) => claimedSet.has(q.id) || (questState?.progress[q.id] ?? 0) >= q.target
              ).length;
              const itemsHtml = quests
                .map((q) => {
                  const cur = Math.min(q.target, Math.max(0, questState?.progress[q.id] ?? 0));
                  const isDone = claimedSet.has(q.id) || cur >= q.target;
                  const ratio = q.target > 0 ? Math.min(1, cur / q.target) : 0;
                  const title = lang === 'vi' ? q.titleVi : q.titleEn;
                  return `
                    <div class="daily-quest-item ${isDone ? 'is-done' : ''}" data-daily-quest="${q.id}">
                      <div class="daily-quest-top">
                        <span class="daily-quest-body">${title}</span>
                        <span class="daily-quest-badge">${
                          isDone ? strings.dailyQuestCompleted : strings.dailyQuestReward(q.hintReward)
                        }</span>
                      </div>
                      <div class="daily-quest-bar-row">
                        <div class="daily-quest-bar" aria-hidden="true">
                          <div class="daily-quest-fill" style="--progress:${ratio.toFixed(4)}"></div>
                        </div>
                        <span class="daily-quest-count">${cur}/${q.target}</span>
                      </div>
                    </div>
                  `;
                })
                .join('');
              return `
                <section class="daily-quests-card" aria-label="${strings.dailyQuestsTitle}">
                  <div class="daily-quests-head">
                    <h3 class="daily-quests-title">${ICON_QUEST}<span>${strings.dailyQuestsTitle}</span></h3>
                    <span class="cal-month-pill">${strings.dailyQuestsReadyCount(doneQuests, quests.length)}</span>
                  </div>
                  <div class="daily-quests-list">${itemsHtml}</div>
                </section>
              `;
            })()
          : ''
      }

      <div class="calendar-card">
        <div class="cal-head">
          <h3 class="cal-title">${strings.calendarTitle}</h3>
          <span class="cal-month-pill">${month + 1}/${year}</span>
        </div>
        <div class="cal-weekdays">
          ${strings.weekdayShort.map((w) => `<span>${w}</span>`).join('')}
        </div>
        <div class="cal-grid">
          ${blanks}${dayCells}
        </div>
      </div>
    </div>
  `;
}
