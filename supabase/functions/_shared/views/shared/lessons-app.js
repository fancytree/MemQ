  // ---- The person's lessons, to look through and tidy (lesson-list, lesson-detail) --
  // Both pages run this: show_lessons starts it on the list, show_lesson on one
  // lesson. Opening a lesson, editing it (name, description, deadline), deleting, moving cards and merging
  // lessons happen here, by the tools, with a confirmation first. What needs the
  // AI to write something (new lessons or cards, edited cards, drawn covers) is
  // asked of it in the chat: hosts warn the person before such a message, so only
  // that goes there.

  const NAME_MAX = 60;          // lib/lessonName.ts
  const DESCRIPTION_MAX = 240;
  const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}　-〿＀-￯]/u;
  const widthOf = (text) => { let n = 0; for (const char of text) n += WIDE.test(char) ? 2 : 1; return n; };
  /** What a box holds after typing, held to `max` as the app holds it. */
  function held(next, before, max) {
    const length = widthOf(next);
    if (length <= max || length <= widthOf(before)) return next;
    let out = '';
    let n = 0;
    for (const char of next) { const w = WIDE.test(char) ? 2 : 1; if (n + w > Math.max(max, widthOf(before))) break; n += w; out += char; }
    return out;
  }

  function startLessons(first) {
    const state = {
      phase: 'loading',      // loading | ready | failed | cancelled
      screen: first,         // list | lesson | edit | delete | move | merge
      back: first,           // where a confirmation returns to
      list: null,            // { lessons, more, all }
      lesson: null,          // { lesson, cards, more }
      ticked: new Set(),     // on the screen in front
      busy: '',              // what is being done, while it is
      sending: false,
      error: '',
      notice: '',
      expanded: false,
      wantedFull: false,
      edit: null,            // { name, description }
      deleting: null,        // { kind, items }
      choices: [],           // lessons to move into, or to keep in a merge
      chosen: null,
    };
    const lessonCover = (lesson, size) => lessonArt({ id: lesson.id, mode: lesson.learning_mode, style: lesson.cover_style, picture: lesson.cover_url }, size);
    const full = () => host.mode === 'fullscreen' || state.expanded;

    function onResult(result) {
      const data = result && result.structuredContent;
      if (first === 'list' && data && Array.isArray(data.lessons)) state.list = { lessons: data.lessons, more: data.more === true, all: data.all !== false };
      else if (first === 'lesson' && data && data.lesson && Array.isArray(data.cards)) state.lesson = { lesson: data.lesson, cards: data.cards, more: data.more === true };
      else { state.phase = 'failed'; redraw(); return; }
      state.phase = 'ready';
      redraw();
      if (!state.wantedFull) stayInChat(redraw);
    }

    // ---- Reading -------------------------------------------------------------------
    async function readList() {
      const ids = state.list && !state.list.all ? state.list.lessons.map((lesson) => lesson.id) : null;
      if (ids && !ids.length) { state.list = { lessons: [], more: false, all: false }; return; }
      const { shown } = await callToolFully('show_lessons', ids ? { lesson_ids: ids } : {});
      state.list = { lessons: shown.lessons, more: shown.more === true, all: !ids };
    }
    async function readLesson(id) {
      const { shown } = await callToolFully('show_lesson', { lesson_id: id });
      state.lesson = { lesson: shown.lesson, cards: shown.cards, more: shown.more === true };
    }
    /** Lessons of the same kind as `lesson`, other than those in `leave`. */
    async function sameKind(lesson, leave) {
      const { shown } = await callToolFully('show_lessons', {});
      return shown.lessons.filter((other) => other.learning_mode === lesson.learning_mode && !leave.has(other.id));
    }

    /** Runs `work` with the buttons held, and says so if it fails. */
    async function doing(what, work, failed) {
      if (state.busy) return;
      state.busy = what;
      state.error = '';
      state.notice = '';
      redraw();
      try { await work(); } catch { state.error = failed; }
      state.busy = '';
      redraw();
    }

    function go(screen) {
      state.screen = screen;
      state.ticked = new Set();
      state.error = '';
      redraw();
      window.scrollTo(0, 0);
    }

    const openLesson = (lesson) => doing(`open:${lesson.id}`, async () => {
      await readLesson(lesson.id);
      state.back = 'lesson';
      go('lesson');
    }, 'Couldn’t open the lesson. Try again.');

    const allLessons = () => doing('list', async () => {
      if (!state.list) state.list = { lessons: [], more: false, all: true };
      await readList();
      state.back = 'list';
      go('list');
    }, 'Couldn’t get your lessons. Try again.');

    // ---- Asking the AI, for what needs it to write ----------------------------------
    const quotedNames = (lessons) => quoted(lessons.map((lesson) => lesson.name));
    const requests = {
      newLesson: () => 'Make me a new lesson.',
      addCards: (lesson) => `Add cards to my lesson "${lesson.name}".`,
      newCover: (lesson) => `Draw my lesson "${lesson.name}" a new cover.`,
      newCovers: (lessons) => `Draw my lessons ${quotedNames(lessons)} new covers.`,
      editCards: (lesson, cards) => cards.length === 1
        ? `Edit the card "${cards[0].term}" in my lesson "${lesson.name}".`
        : `Edit these cards in my lesson "${lesson.name}": ${quoted(cards.map((card) => card.term))}.`,
    };
    const askFor = (text, ids) => ask(state, text, redraw, ids);

    // ---- Editing: name, description and deadline, as the app's lesson settings ------
    function startEdit(lesson) {
      state.edit = { lesson, name: lesson.name, description: lesson.description || '', deadline: lesson.deadline || null };
      state.back = state.screen === 'edit' ? state.back : state.screen;
      go('edit');
    }
    const saveEdit = () => doing('save', async () => {
      const { lesson, name, description, deadline } = state.edit;
      const changes = { lesson_id: lesson.id };
      if (name.trim() !== lesson.name) changes.name = name.trim();
      if (description.trim() !== (lesson.description || '')) changes.description = description.trim() || null;
      const moment = (value) => (value ? new Date(value).getTime() : null);
      if (moment(deadline) !== moment(lesson.deadline)) changes.deadline = deadline;
      if (Object.keys(changes).length > 1) {
        const said = await callTool('update_lessons', { lessons: [changes] });
        const result = said.results && said.results[0];
        if (!result || !result.saved) throw new Error('not saved');
        const did = [
          changes.name && `renamed it "${changes.name}"`,
          'description' in changes && 'changed its description',
          'deadline' in changes && (changes.deadline ? `set its deadline to ${deadlineDay(changes.deadline)}` : 'cleared its deadline'),
        ].filter(Boolean);
        tellDone(`The person edited the MemQ lesson "${lesson.name}": ${did.join(', ')}.`);
        state.notice = 'Saved.';
      }
      await afterChange(lesson.id);
    }, 'Couldn’t save. Try again.');

    // ---- Deleting ------------------------------------------------------------------
    function startDelete(kind, items) {
      state.deleting = { kind, items };
      state.back = state.screen;
      go('delete');
    }
    const confirmDelete = () => doing('delete', async () => {
      const { kind, items } = state.deleting;
      const ids = items.map((item) => item.id);
      const said = kind === 'lessons'
        ? await callTool('delete_lessons', { lesson_ids: ids, confirm: true })
        : await callTool('delete_cards', { card_ids: ids, confirm: true });
      const gone = kind === 'lessons' ? said.lessons_deleted : said.cards_deleted;
      if (gone === undefined) throw new Error('not deleted');
      const names = items.map((item) => `"${kind === 'lessons' ? item.name : item.term}"`).join(', ');
      tellDone(`The person deleted ${plural(items.length, `MemQ ${kind === 'lessons' ? 'lesson' : 'card'}`, `MemQ ${kind}`)}: ${names}.`);
      state.notice = items.length === 1 ? `${kind === 'lessons' ? items[0].name : items[0].term} deleted.` : `${plural(items.length, kind === 'lessons' ? 'lesson' : 'card', kind)} deleted.`;
      if (kind === 'lessons' && state.lesson && ids.includes(state.lesson.lesson.id)) {
        // The lesson in front is gone: back to the list.
        state.lesson = null;
        if (state.list) state.list.lessons = state.list.lessons.filter((lesson) => !ids.includes(lesson.id));
        else state.list = { lessons: [], more: false, all: true };
        await readList();
        state.back = 'list';
        go('list');
        return;
      }
      await afterChange(state.lesson && state.back === 'lesson' ? state.lesson.lesson.id : null);
    }, 'Couldn’t delete. Try again.');

    // ---- Moving cards --------------------------------------------------------------
    const startMove = (cards) => doing('choices', async () => {
      state.choices = await sameKind(state.lesson.lesson, new Set([state.lesson.lesson.id]));
      state.moving = cards;
      state.chosen = null;
      state.back = 'lesson';
      go('move');
    }, 'Couldn’t get your lessons. Try again.');
    const confirmMove = () => doing('move', async () => {
      const target = state.choices.find((lesson) => lesson.id === state.chosen);
      const cards = state.moving;
      const said = await callTool('move_cards', { to_lesson_id: target.id, card_ids: cards.map((card) => card.id) });
      if (!said.cards_moved) throw new Error('not moved');
      tellDone(`The person moved ${plural(cards.length, 'MemQ card', 'MemQ cards')} (${quoted(cards.map((card) => card.term))}) from "${state.lesson.lesson.name}" to "${target.name}".`);
      state.notice = `Moved to ${target.name}.`;
      await afterChange(state.lesson.lesson.id);
    }, 'Couldn’t move them. Try again.');

    // ---- Merging lessons -----------------------------------------------------------
    function startMerge(lessons) {
      state.choices = lessons;
      state.chosen = null;
      state.back = 'list';
      go('merge');
    }
    const confirmMerge = () => doing('merge', async () => {
      const keep = state.choices.find((lesson) => lesson.id === state.chosen);
      const others = state.choices.filter((lesson) => lesson !== keep);
      for (const other of others) {
        // What the keeper already has, by term, stays behind and goes with its lesson.
        const { shown } = await callToolFully('draft_card_moves', { to_lesson_id: keep.id, from_lesson_id: other.id });
        const ids = (shown && Array.isArray(shown.cards) ? shown.cards : []).filter((card) => !card.already_in_lesson).map((card) => card.id);
        if (ids.length) await callTool('move_cards', { to_lesson_id: keep.id, card_ids: ids });
      }
      await callTool('delete_lessons', { lesson_ids: others.map((lesson) => lesson.id), confirm: true });
      tellDone(`The person merged the MemQ lessons ${quotedNames(others)} into "${keep.name}"; those lessons are deleted.`);
      state.notice = `Merged into ${keep.name}.`;
      state.list.lessons = state.list.lessons.filter((lesson) => !others.includes(lesson));
      await afterChange(null);
    }, 'Couldn’t finish merging. Whatever moved stays in the lesson kept. Try again.');

    /** After a change: read again what is shown, and go back to it. */
    async function afterChange(lessonId) {
      if (state.back === 'lesson' && lessonId) await readLesson(lessonId);
      if (state.list) await readList();
      go(state.back);
    }

    // ---- Drawing -------------------------------------------------------------------
    const root = document.getElementById('app');
    function redraw() {
      root.replaceChildren(state.phase === 'ready' ? drawScreen()
        : state.phase === 'loading' ? drawLoading()
        : h('section', { class: 'view' }, h('p', { class: 'note' }, state.phase === 'cancelled' ? 'Cancelled.' : 'Ask again to see your lessons.')));
      reportSize();
    }
    function drawLoading() {
      return h('section', { class: 'view', 'aria-busy': 'true' }, h('span', { class: 'sr' }, 'Getting your lessons'),
        h('div', { class: 'skeleton' }), h('div', { class: 'skeleton short' }), h('div', { class: 'skeleton' }));
    }
    function drawScreen() {
      const screens = { list: drawList, lesson: drawLesson, edit: drawEdit, delete: drawDelete, move: drawMove, merge: drawMerge };
      return h('section', { class: full() ? 'view full' : 'view' }, ...[].concat(screens[state.screen]()));
    }
    const messages = () => [
      state.notice && h('p', { class: 'note' }, state.notice),
      state.error && h('p', { class: 'error', role: 'alert' }, state.error),
    ];
    const seeAll = (n) => h('div', { class: 'actions' }, h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => openFullscreen(state, redraw) }, `See all ${n}`));
    const clear = () => { state.ticked.clear(); redraw(); };
    /** A box over the tiles that ticks them all, or clears them. */
    function selectAll(ids) {
      const all = ids.length > 0 && ids.every((id) => state.ticked.has(id));
      const some = !all && ids.some((id) => state.ticked.has(id));
      return h('label', { class: some ? 'select-all some' : 'select-all' },
        h('input', { type: 'checkbox', checked: all, 'data-id': 'all', 'aria-label': 'Select all', onchange: () => {
          state.ticked = all ? new Set() : new Set(ids);
          state.notice = '';
          state.error = '';
          keepFocus(redraw);
        } }),
        h('span', { class: 'box', svg: some ? DASH : TICK }),
        h('span', null, 'Select all'));
    }
    const tick = (id, on) => { if (on) state.ticked.add(id); else state.ticked.delete(id); state.notice = ''; state.error = ''; keepFocus(redraw); };

    // The list.
    function drawList() {
      const lessons = state.list.lessons;
      const more = !full() && lessons.length > IN_CHAT;
      const chosen = lessons.filter((lesson) => state.ticked.has(lesson.id));
      const busy = Boolean(state.busy) || state.sending;
      const addButton = textButton('Add lesson', () => askFor(requests.newLesson()), { disabled: busy, icon: PLUS });
      if (!lessons.length) return [h('p', { class: 'note' }, 'No lessons yet.'), h('div', { class: 'actions add' }, addButton), h('div', { class: 'footer' }, ...messages())];
      const tile = (lesson) => browseTile({
        id: lesson.id, label: lesson.name, ticked: state.ticked.has(lesson.id), art: true, busy: state.busy === `open:${lesson.id}`, disabled: busy,
        onTick: (on) => tick(lesson.id, on), onOpen: () => openLesson(lesson),
      },
      h('span', { class: 'top' }, lessonCover(lesson, 56),
        h('span', { class: 'text' }, h('span', { class: 'name' }, lesson.name), lesson.description && h('span', { class: 'about' }, lesson.description))),
      lessonBottom(lesson));
      return [
        h('div', { class: 'toolbar' }, selectAll(lessons.map((lesson) => lesson.id)), addButton),
        h('div', { class: full() ? 'list grid' : 'grid' }, ...(more ? lessons.slice(0, IN_CHAT) : lessons).map(tile)),
        h('div', { class: 'footer' },
          full() && state.list.more && h('p', { class: 'note' }, `Only your newest ${lessons.length} lessons are here.`),
          ...messages(),
          more && seeAll(lessons.length),
          chosen.length > 0 && chosenBar(chosen.length === 1 ? chosen[0].name : plural(chosen.length, 'lesson', 'lessons'), clear,
            chosen.length === 1 && iconButton('Edit lesson', PENCIL, () => startEdit(chosen[0]), { disabled: busy }),
            chosen.length > 1 && textButton('New covers', () => askFor(requests.newCovers(chosen), lessonIds(chosen)), { disabled: busy }),
            chosen.length > 1 && textButton('Merge', () => startMerge(chosen), { disabled: busy }),
            iconButton(chosen.length === 1 ? 'Delete lesson' : 'Delete lessons', TRASH, () => startDelete('lessons', chosen), { danger: true, disabled: busy }))),
      ];
    }

    // One lesson.
    function drawLesson() {
      const { lesson, cards } = state.lesson;
      const more = !full() && cards.length > IN_CHAT;
      const chosen = cards.filter((card) => state.ticked.has(card.id));
      const busy = Boolean(state.busy) || state.sending;
      const tile = (card) => pickTile({ id: card.id, label: card.term, ticked: state.ticked.has(card.id), onTick: (on) => tick(card.id, on) },
        h('span', { class: 'text' }, h('span', { class: 'name' }, card.term), card.definition && h('span', { class: 'about' }, card.definition)));
      return [
        h('button', { class: 'link back', type: 'button', disabled: busy, onclick: allLessons }, '‹ All lessons'),
        h('div', { class: 'lesson-head' }, lessonCover(lesson, 56),
          h('span', { class: 'text' }, h('span', { class: 'name' }, lesson.name), lesson.description && h('span', { class: 'about' }, lesson.description)),
          h('span', { class: 'tools' },
            iconButton('Edit lesson', PENCIL, () => startEdit(lesson), { disabled: busy }),
            iconButton('Delete lesson', TRASH, () => startDelete('lessons', [{ ...lesson }]), { danger: true, disabled: busy }))),
        lessonBottom(lesson),
        h('div', { class: cards.length ? 'toolbar under' : 'toolbar under alone' },
          cards.length > 0 && selectAll(cards.map((card) => card.id)),
          textButton('Add cards', () => askFor(requests.addCards(lesson), lessonIds([lesson])), { disabled: busy, icon: PLUS })),
        cards.length > 0 && h('div', { class: full() ? 'cards list grid' : 'cards grid' }, ...(more ? cards.slice(0, IN_CHAT) : cards).map(tile)),
        h('div', { class: 'footer' },
          full() && state.lesson.more && h('p', { class: 'note' }, `Only the newest ${cards.length} cards are here.`),
          ...messages(),
          more && seeAll(cards.length),
          chosen.length > 0 && chosenBar(chosen.length === 1 ? chosen[0].term : plural(chosen.length, 'card', 'cards'), clear,
            iconButton(chosen.length === 1 ? 'Edit card' : 'Edit cards', PENCIL, () => askFor(requests.editCards(lesson, chosen), cardIds(lesson, chosen)), { disabled: busy }),
            textButton('Move', () => startMove(chosen), { disabled: busy }),
            iconButton(chosen.length === 1 ? 'Delete card' : 'Delete cards', TRASH, () => startDelete('cards', chosen), { danger: true, disabled: busy }))),
      ];
    }

    const cancelButton = () => h('button', { class: 'btn btn-secondary', type: 'button', disabled: Boolean(state.busy), onclick: () => go(state.back) }, 'Cancel');

    // Editing.
    function drawEdit() {
      const edit = state.edit;
      const field = (key, label, max, multiline) => {
        const id = `field-${key}`;
        const box = h(multiline ? 'textarea' : 'input', {
          id, class: 'well', value: edit[key], rows: multiline ? 3 : null, type: multiline ? null : 'text', disabled: Boolean(state.busy),
          oninput: (event) => {
            const next = held(event.target.value, edit[key], max);
            if (next !== event.target.value) event.target.value = next;
            edit[key] = next;
            count.textContent = `${widthOf(next)}/${max}`;
            save.disabled = !edit.name.trim() || Boolean(state.busy);
          },
        });
        const count = h('span', { class: 'count' }, `${widthOf(edit[key])}/${max}`);
        return [h('span', { class: 'field-row' }, h('label', { class: 'field-label', for: id }, label), count), box];
      };
      const save = h('button', { class: 'btn btn-primary', type: 'button', disabled: !edit.name.trim() || Boolean(state.busy), onclick: saveEdit }, state.busy === 'save' ? 'Saving…' : 'Save');
      return [
        h('div', { class: 'lesson-head edit-head' }, lessonCover(edit.lesson, 56),
          h('span', { class: 'text' }, h('button', { class: 'link', type: 'button', disabled: Boolean(state.busy) || state.sending, onclick: () => askFor(requests.newCover(edit.lesson), lessonIds([edit.lesson])) }, 'New cover'))),
        ...field('name', 'Name', NAME_MAX, false),
        ...field('description', 'Description', DESCRIPTION_MAX, true),
        deadlineField({ get: () => edit.deadline, set: (value) => { edit.deadline = value; }, cards: () => edit.lesson.cards || 0, disabled: () => Boolean(state.busy), onToggle: reportSize }),
        h('div', { class: 'footer' }, ...messages(), h('div', { class: 'actions' }, cancelButton(), save)),
      ];
    }

    // Deleting: what goes, and the app's own words.
    function drawDelete() {
      const { kind, items } = state.deleting;
      const one = items.length === 1;
      const warning = kind === 'lessons'
        ? (one ? 'This lesson and its cards will be permanently deleted.' : 'These lessons and their cards will be permanently deleted.')
        : (one ? 'This card will be permanently deleted.' : 'These cards will be permanently deleted.');
      const inside = (item) => kind === 'lessons'
        ? [lessonCover(item, 56), h('span', { class: 'text' }, h('span', { class: 'name' }, item.name), h('span', { class: 'count' }, item.cards ? plural(item.cards, 'card', 'cards') : 'No cards'))]
        : [h('span', { class: 'text' }, h('span', { class: 'name' }, item.term), item.definition && h('span', { class: 'about' }, item.definition))];
      return [
        h('div', { class: full() ? 'list grid' : 'grid' }, ...items.map((item) => h('div', { class: 'pick only' }, ...inside(item)))),
        h('div', { class: 'footer' },
          h('p', { class: 'note' }, warning),
          ...messages(),
          h('div', { class: 'actions' }, cancelButton(),
            h('button', { class: 'btn btn-danger', type: 'button', disabled: Boolean(state.busy), onclick: confirmDelete },
              state.busy === 'delete' ? 'Deleting…' : one ? `Delete ${kind === 'lessons' ? 'lesson' : 'card'}` : `Delete ${plural(items.length, kind === 'lessons' ? 'lesson' : 'card', kind)}`))),
      ];
    }

    /** Lessons to pick one of. */
    const choiceTiles = (lessons) => h('div', { class: full() ? 'list grid' : 'grid' }, ...lessons.map((lesson) => h('label', { class: state.chosen === lesson.id ? 'pick choice on' : 'pick choice' },
      h('input', { type: 'radio', name: 'lesson', checked: state.chosen === lesson.id, disabled: Boolean(state.busy), onchange: () => { state.chosen = lesson.id; keepFocus(redraw); }, 'data-id': lesson.id }),
      h('span', { class: 'box', svg: TICK }),
      lessonCover(lesson, 56),
      h('span', { class: 'text' }, h('span', { class: 'name' }, lesson.name), h('span', { class: 'count' }, lesson.cards ? plural(lesson.cards, 'card', 'cards') : 'No cards')))));

    // Moving cards: into which lesson.
    function drawMove() {
      const cards = state.moving;
      const what = cards.length === 1 ? `"${cards[0].term}"` : plural(cards.length, 'card', 'cards');
      if (!state.choices.length) {
        return [h('p', { class: 'lead' }, `There is no other ${state.lesson.lesson.learning_mode === 'language' ? 'language ' : ''}lesson to move ${cards.length === 1 ? 'it' : 'them'} to.`),
          h('div', { class: 'footer' }, h('div', { class: 'actions' }, cancelButton()))];
      }
      return [
        h('p', { class: 'lead' }, `Move ${what} to`),
        choiceTiles(state.choices),
        h('div', { class: 'footer' }, ...messages(),
          h('div', { class: 'actions' }, cancelButton(),
            h('button', { class: 'btn btn-primary', type: 'button', disabled: !state.chosen || Boolean(state.busy), onclick: confirmMove }, state.busy === 'move' ? 'Moving…' : 'Move'))),
      ];
    }

    // Merging: which lesson stays.
    function drawMerge() {
      const lessons = state.choices;
      if (new Set(lessons.map((lesson) => lesson.learning_mode)).size > 1) {
        return [h('p', { class: 'lead' }, 'Language lessons and other lessons can’t be merged.'), h('div', { class: 'footer' }, h('div', { class: 'actions' }, cancelButton()))];
      }
      return [
        h('p', { class: 'lead' }, 'Keep which lesson?'),
        choiceTiles(lessons),
        h('div', { class: 'footer' },
          h('p', { class: 'note' }, 'The other lessons’ cards move into it, except ones it already has, and the other lessons are deleted.'),
          ...messages(),
          h('div', { class: 'actions' }, cancelButton(),
            h('button', { class: 'btn btn-primary', type: 'button', disabled: !state.chosen || Boolean(state.busy), onclick: confirmMerge }, state.busy === 'merge' ? 'Merging…' : 'Merge'))),
      ];
    }

    startView({ onResult, onCancelled: () => { if (state.phase === 'loading') { state.phase = 'cancelled'; redraw(); } }, redraw });
  }
