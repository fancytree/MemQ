  // ---- Looking through lessons or cards, and acting on them (lesson-list, lesson-detail)
  const TICK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--memq-tick-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7.5"/></svg>';
  const IN_CHAT = 6;
  const DASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--memq-tick-ink)" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
  const ICON = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const PENCIL = ICON('<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>');
  const PLUS = ICON('<path d="M12 5v14"/><path d="M5 12h14"/>');
  const TRASH = ICON('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>');

  /** A button that is only an icon: what it does is its name, read aloud and shown on hover. */
  const iconButton = (label, svg, onclick, { danger = false, disabled = false } = {}) => h('button', {
    class: danger ? 'btn btn-secondary btn-icon btn-quiet-danger' : 'btn btn-secondary btn-icon',
    type: 'button', 'aria-label': label, title: label, disabled, onclick, svg,
  });
  const textButton = (label, onclick, { disabled = false, icon = null } = {}) => h('button', { class: icon ? 'btn btn-secondary with-icon' : 'btn btn-secondary', type: 'button', disabled, onclick },
    icon && h('span', { class: 'glyph', svg: icon }), label);

  /** What is ticked and what can be done with it, on one line. */
  const chosenBar = (what, onClear, ...tools) => h('div', { class: 'chosen' },
    h('span', { class: 'what' },
      h('span', { class: 'note' }, what),
      h('button', { class: 'link', type: 'button', onclick: onClear }, 'Clear')),
    h('span', { class: 'tools' }, ...tools));

  /** A tile that opens when pressed, with a box to tick it. `art` when it starts with a cover. */
  const browseTile = ({ id, label, ticked, art, busy = false, disabled = false, onTick, onOpen }, ...inside) => h('div', { class: `row${art ? ' with-cover' : ''}${ticked ? ' on' : ''}${busy ? ' busy' : ''}`, 'aria-busy': busy ? 'true' : null },
    h('label', { class: 'tick' },
      h('input', { type: 'checkbox', checked: ticked, 'data-id': id, 'aria-label': `Select ${label}`, onchange: (event) => onTick(event.target.checked) }),
      h('span', { class: 'box', svg: TICK })),
    h('button', { class: 'open', type: 'button', 'aria-label': `Open ${label}`, disabled, onclick: onOpen }, ...inside));

  /** A tile that is ticked by pressing anywhere on it. */
  const pickTile = ({ id, label, ticked, onTick }, ...inside) => h('label', { class: `row pick-row${ticked ? ' on' : ''}` },
    h('input', { type: 'checkbox', checked: ticked, 'data-id': id, 'aria-label': `Select ${label}`, onchange: (event) => onTick(event.target.checked) }),
    h('span', { class: 'box', svg: TICK }),
    ...inside);

  /** Redraws, keeping the focus on the box that was just pressed. */
  function keepFocus(draw) {
    const id = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null;
    draw();
    if (id) { const box = document.querySelector(`input[data-id="${CSS.escape(id)}"]`); if (box) box.focus(); }
  }

  const quoted = (names) => names.map((name) => `"${name}"`).join(', ');
  /** For the AI: what was pressed, by id. */
  const lessonIds = (lessons) => `lesson_id ${lessons.map((lesson) => `${lesson.id} ("${lesson.name}")`).join(', ')}`;
  const cardIds = (lesson, cards) => `${lessonIds([lesson])}; card_id ${cards.map((card) => `${card.id} ("${card.term}")`).join(', ')}`;

  /** lib/studyPlan.ts deadlineLeft, as the library card says it. */
  function deadlineLeft(deadline) {
    if (!deadline) return null;
    const at = new Date(deadline);
    if (Number.isNaN(at.getTime())) return null;
    at.setHours(0, 0, 0, 0);
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const days = Math.round((at.getTime() - from.getTime()) / 86400000);
    if (days < 0) return { text: `Ended ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, past: true };
    if (days === 0) return { text: 'Due today', past: false };
    if (days === 1) return { text: 'Due tomorrow', past: false };
    return { text: `${days} days left`, past: false };
  }

  /** Under a lesson: how many cards, and any deadline. */
  function lessonBottom(lesson) {
    const left = deadlineLeft(lesson.deadline);
    return h('span', { class: 'bottom' },
      h('span', { class: 'count' }, lesson.cards ? plural(lesson.cards, 'card', 'cards') : 'No cards yet'),
      left && h('span', { class: left.past ? 'left past' : 'left' }, left.text));
  }

  async function openFullscreen(state, redraw) {
    state.wantedFull = true;
    const offered = !Array.isArray(host.context.availableDisplayModes) || host.context.availableDisplayModes.includes('fullscreen');
    if (offered && await requestMode('fullscreen') === 'fullscreen') { redraw(); return; }
    state.expanded = true;
    redraw();
  }

  /** What the person did in the view, for the AI. The host keeps only the latest
   *  context a view gives, so each one carries all of it. */
  const done = [];
  function tellDone(line) {
    done.push(line);
    tellModel(done.join('\n'));
  }

  /** Asks the AI, in the chat, for what a button stands for. The view it answers
   *  with is where the person confirms; from fullscreen, back to the chat to see it. */
  async function ask(state, text, redraw, ids = '') {
    state.error = '';
    state.sending = true;
    redraw();
    // The message names things as the person sees them; the ids go to the AI
    // beside it, so a name two things share is still clear. Not every host takes it.
    if (ids) await Promise.race([tellModel([...done, `From MemQ’s view, for the message that follows: ${ids}`].join('\n')), new Promise((resolve) => setTimeout(resolve, 2000))]);
    const sent = await askInChat(text);
    state.sending = false;
    if (sent) {
      state.ticked.clear();
      state.notice = 'Asked in the chat.';
      if (host.mode === 'fullscreen') await requestMode('inline');
    } else {
      state.error = `Ask in the chat: ${text}`;
    }
    redraw();
  }
