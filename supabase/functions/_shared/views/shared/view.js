  // ---- Shared by every MemQ view (views/shared/view.js) -------------------------
  // Set into each page by scripts/build-mcp-views.mjs, inside the page's own
  // function, so what it defines is local to that page.

  // Lesson covers, as the app draws them: the pale stop of each palette
  // (theme/colors.ts). A lesson nobody gave a cover is dealt one of the first six
  // by the same hash lib/lessonCover.ts uses, so it looks here as in the app.
  const PALETTES = {
    lime: '#F4FFB5', lavender: '#EDE0FF', peach: '#FFE4C7', sky: '#DDF4FB', mint: '#DDF7E4', rose: '#FFE2EA',
    butter: '#FFF6CC', blue: '#E0E8FF', teal: '#D6F3EE', plum: '#F7DBEF', clay: '#FBE4D6', stone: '#EEEBF3',
  };
  const DEALT = ['lime', 'lavender', 'peach', 'sky', 'mint', 'rose'];
  function coverColor(id, style) {
    const palette = typeof style === 'string' && style.startsWith('v1:') ? style.split(':')[1] : null;
    if (palette && PALETTES[palette]) return PALETTES[palette];
    if (!id) return PALETTES.lavender;
    let hash = 0;
    for (const char of id) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
    return PALETTES[DEALT[hash % DEALT.length]];
  }
  const STACK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></svg>';

  // Building the page. Strings become text nodes: everything shown came from a
  // model or from the person. Only fixed drawings written here are ever parsed.
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value == null || value === false) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'svg') node.innerHTML = value;
      else if (key === 'value') node.value = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children.flat()) if (child != null && child !== false) node.append(child);
    return node;
  }
  const cover = (color) => h('div', { class: 'cover', style: `background:${color}`, svg: STACK });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // Talking to the host: MCP Apps, JSON-RPC over postMessage.
  let nextId = 1;
  const pending = new Map();
  const send = (message) => window.parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
  const notify = (method, params) => send(params === undefined ? { method } : { method, params });
  function request(method, params) {
    const id = nextId++;
    send({ id, method, params });
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }
  /** A MemQ tool: what it says (the JSON its text carries) and what it would
   *  draw (its structured content). Refusals are thrown. */
  async function callToolFully(name, args) {
    const result = await request('tools/call', { name, arguments: args });
    const text = result && Array.isArray(result.content) && result.content[0] ? result.content[0].text : '';
    if (!result || result.isError) throw new Error(text || 'Refused');
    return { said: text ? JSON.parse(text) : {}, shown: result.structuredContent || null };
  }
  /** A MemQ tool, answered as the JSON its text carries. Refusals are thrown. */
  const callTool = async (name, args) => (await callToolFully(name, args)).said;
  /** Says something in the conversation as the person, for the AI to act on: what
   *  the view cannot do by itself. Resolves false where the host does not take it. */
  const askInChat = (text) => Promise.race([
    request('ui/message', { role: 'user', content: [{ type: 'text', text }] }).then(() => true, () => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
  ]);
  /** Quietly, so that the conversation knows what the person did here. */
  const tellModel = (text) => request('ui/update-model-context', { content: [{ type: 'text', text }] }).catch(() => {});

  // The host's context: theme, style variables, fonts, display mode.
  const host = { context: {}, mode: 'inline' };
  function applyContext(context, redraw) {
    Object.assign(host.context, context);
    const root = document.documentElement;
    const theme = host.context.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    const styles = context.styles || {};
    for (const [name, value] of Object.entries(styles.variables || {})) {
      if (typeof value === 'string' && name.startsWith('--')) root.style.setProperty(name, value);
    }
    if (styles.css && typeof styles.css.fonts === 'string') {
      let fonts = document.getElementById('host-fonts');
      if (!fonts) { fonts = h('style', { id: 'host-fonts' }); document.head.append(fonts); }
      fonts.textContent = styles.css.fonts;
    }
    if (context.safeAreaInsets && typeof context.safeAreaInsets.bottom === 'number') root.style.setProperty('--safe-bottom', `${context.safeAreaInsets.bottom}px`);
    if (context.displayMode) host.mode = context.displayMode;
    redraw();
  }
  async function requestMode(mode) {
    try {
      const result = await request('ui/request-display-mode', { mode });
      if (result && result.mode) host.mode = result.mode;
    } catch { /* The host said no; stay where we are. */ }
    return host.mode;
  }
  /** Claude can open a view in its side panel on its own. These belong in the
   *  conversation, under what was asked for, so the first draw asks to come back. */
  let placed = false;
  function stayInChat(redraw) {
    if (placed) return;
    placed = true;
    if (host.mode === 'fullscreen') void requestMode('inline').then(redraw);
  }

  // Size: the host sets the frame's height from what the page reports.
  let lastWidth = 0;
  let lastHeight = 0;
  let queued = false;
  function reportSize() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const width = Math.ceil(document.documentElement.getBoundingClientRect().width);
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      notify('ui/notifications/size-changed', { width, height });
    });
  }
  new ResizeObserver(reportSize).observe(document.body);

  /** Starts the conversation with the host. `onResult` gets the tool's result,
   *  `onCancelled` hears if it was cancelled, `redraw` draws the page. */
  function startView({ onResult, onCancelled, redraw }) {
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent) return;
      const message = event.data;
      if (!message || message.jsonrpc !== '2.0') return;
      if (message.method === undefined && message.id !== undefined) {
        const waiting = pending.get(message.id);
        if (!waiting) return;
        pending.delete(message.id);
        if (message.error) waiting.reject(message.error); else waiting.resolve(message.result);
        return;
      }
      switch (message.method) {
        case 'ui/notifications/tool-result': onResult(message.params); break;
        case 'ui/notifications/host-context-changed': applyContext(message.params || {}, redraw); break;
        case 'ui/notifications/tool-cancelled': onCancelled(); break;
        case 'ui/resource-teardown': case 'ping': send({ id: message.id, result: {} }); break;
        default: if (message.id !== undefined) send({ id: message.id, error: { code: -32601, message: 'Method not found' } });
      }
    });
    redraw();
    const params = { protocolVersion: '2026-01-26', clientInfo: { name: 'MemQ', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } };
    void (async () => {
      let answer = null;
      try { answer = await request('ui/initialize', params); }
      // The specification's own example names it without the prefix.
      catch { try { answer = await request('initialize', params); } catch { /* Draw with the defaults. */ } }
      applyContext((answer && answer.hostContext) || {}, redraw);
      notify('ui/notifications/initialized');
    })();
  }
  // ---- End of the shared part ----------------------------------------------------
