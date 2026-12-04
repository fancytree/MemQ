  // ---- A lesson's deadline ---------------------------------------------------------
  // How the app says it (lib/studyPlan.ts) and how it is chosen (the month calendar
  // of components/DeadlineSheet.tsx), for every view that shows or sets one. Needs
  // h() and plural() from the page.

  const DAY_MS = 86400000;
  /** The start of the day a moment falls on, where the person is. */
  function startOfDay(value) {
    const at = new Date(value);
    if (Number.isNaN(at.getTime())) return null;
    at.setHours(0, 0, 0, 0);
    return at;
  }
  const daysFromToday = (day) => Math.round((day.getTime() - startOfDay(Date.now()).getTime()) / DAY_MS);

  /** lib/studyPlan.ts deadlineLeft, as the library card says it. */
  function deadlineLeft(deadline) {
    if (!deadline) return null;
    const at = startOfDay(deadline);
    if (!at) return null;
    const days = daysFromToday(at);
    if (days < 0) return { text: `Ended ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, past: true };
    if (days === 0) return { text: 'Due today', past: false };
    if (days === 1) return { text: 'Due tomorrow', past: false };
    return { text: `${days} days left`, past: false };
  }

  /** The day itself, as the app's settings write it: "20 Dec 2026". */
  const deadlineDay = (deadline) => startOfDay(deadline).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  /** A deadline being set, in one line: the day, and the time left before it. */
  function dueLine(deadline) {
    const left = deadlineLeft(deadline);
    if (!left) return 'No deadline';
    return left.past ? left.text : `Due ${deadlineDay(deadline)} · ${left.text}`;
  }

  /** lib/studyPlan.ts newCardsPerDay, for a lesson none of whose cards are met yet:
   *  what the sheet says a date asks for, as the plan will ration it. */
  function newPerDay(cards, days) {
    const reserve = days >= 3 ? Math.min(7, Math.max(1, Math.round(days * 0.25))) : 0;
    return Math.ceil(cards / Math.max(1, Math.ceil(days - reserve)));
  }
  function deadlineSupport(day, cards) {
    if (!day) return 'Choose a date, or leave the deadline unset.';
    const days = Math.max(0, daysFromToday(day));
    const left = days === 0 ? 'Due today' : days === 1 ? '1 day left' : `${days} days left`;
    if (!cards) return `${left}. Add cards and this will say how many a day.`;
    const perDay = newPerDay(cards, days);
    return `${left} · about ${perDay} new ${perDay === 1 ? 'card' : 'cards'} a day.`;
  }

  const sameDay = (a, b) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  /** lib/calendar.ts calendarCells: a month's days from Monday, at noon, with gaps. */
  function monthCells(year, month) {
    const offset = (new Date(year, month, 1, 12).getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0, 12).getDate();
    return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
      const day = index - offset + 1;
      return day > 0 && day <= days ? new Date(year, month, day, 12) : null;
    });
  }
  const CHEVRON = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  /**
   * The app's deadline field: "Deadline (optional)" over the day it is set to, with
   * Clear beside it. Pressing the day opens the month calendar under it, as the
   * app's sheet does; choosing a day sets it and closes the calendar. Past days
   * cannot be chosen. A deadline is kept as the app keeps one: noon on that day,
   * where the person is, as an ISO string, or null.
   *
   * get() reads the value as it is now; set(value) is told each change. cards says
   * what a date asks for a day, as the sheet's line does.
   */
  function deadlineField({ get, set, cards = () => 0, disabled = () => false, onToggle = () => {} }) {
    const own = { open: false, month: null };
    const node = h('div', { class: 'deadline' });
    const draw = () => {
      const value = get();
      const day = value ? startOfDay(value) : null;
      const off = disabled();
      const shown = own.month || day || new Date();
      const today = startOfDay(Date.now());
      const choose = (date) => { own.open = false; set(date ? date.toISOString() : null); draw(); onToggle(); };
      const turn = (by) => { own.month = new Date(shown.getFullYear(), shown.getMonth() + by, 1, 12); draw(); };
      const weeks = [];
      const cells = monthCells(shown.getFullYear(), shown.getMonth());
      for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
      node.replaceChildren(...[
        h('span', { class: 'field-label', id: 'deadline-label' }, 'Deadline (optional)'),
        h('div', { class: 'deadline-row' },
          h('button', {
            type: 'button', class: 'well deadline-day', disabled: off, 'aria-expanded': String(own.open), 'aria-labelledby': 'deadline-label deadline-value',
            onclick: () => { own.open = !own.open; own.month = null; draw(); onToggle(); },
          }, h('span', { id: 'deadline-value' }, day ? deadlineDay(value) : 'Not set'),
            day && h('span', { class: deadlineLeft(value).past ? 'deadline-left past' : 'deadline-left' }, deadlineLeft(value).text)),
          h('button', { type: 'button', class: 'link', disabled: off || !day, 'aria-label': 'Clear deadline', onclick: () => choose(null) }, 'Clear')),
        own.open && h('div', { class: 'calendar' },
          h('p', { class: 'note', 'aria-live': 'polite' }, deadlineSupport(day, cards())),
          h('div', { class: 'calendar-head' },
            h('button', { type: 'button', class: 'turn', 'aria-label': 'Previous month', svg: CHEVRON('m15 18-6-6 6-6'), onclick: () => turn(-1) }),
            h('span', { class: 'month', 'aria-live': 'polite' }, shown.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })),
            h('button', { type: 'button', class: 'turn', 'aria-label': 'Next month', svg: CHEVRON('m9 18 6-6-6-6'), onclick: () => turn(1) })),
          h('div', { class: 'week' }, ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((name) => h('span', { class: 'weekday', 'aria-hidden': 'true' }, name))),
          ...weeks.map((week) => h('div', { class: 'week' }, ...week.map((date) => {
            if (!date) return h('span', { class: 'date' });
            const past = date < today;
            const chosen = sameDay(date, day);
            const now = sameDay(date, today);
            return h('button', {
              type: 'button', class: `date${chosen ? ' chosen' : now ? ' today' : ''}`, disabled: past || off, 'aria-pressed': String(chosen),
              'aria-label': `${date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${now ? ', today' : ''}`,
              onclick: () => choose(date),
            }, h('span', null, String(date.getDate())));
          })))),
      ].filter(Boolean));
    };
    draw();
    return node;
  }
