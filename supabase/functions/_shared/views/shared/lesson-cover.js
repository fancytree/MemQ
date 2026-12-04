  // ---- Covers, as the app draws them (components/LessonCover.tsx) ----------------
  const GRADIENTS = {
    lime: ['#F4FFB5', '#D4EB79'], lavender: ['#EDE0FF', '#C9B0F1'], peach: ['#FFE4C7', '#F4B69E'],
    sky: ['#DDF4FB', '#A7D8E9'], mint: ['#DDF7E4', '#A8DFC0'], rose: ['#FFE2EA', '#EFAFC5'],
    butter: ['#FFF6CC', '#F2DD86'], blue: ['#E0E8FF', '#AFC0F0'], teal: ['#D6F3EE', '#96D6CA'],
    plum: ['#F7DBEF', '#D9A3CB'], clay: ['#FBE4D6', '#DCAB8E'], stone: ['#EEEBF3', '#C2BCD1'],
  };
  const GRADIENT_ORDER = ['lime', 'lavender', 'peach', 'sky', 'mint', 'rose'];
  const KNOWLEDGE = ['book-open', 'layers', 'code', 'briefcase', 'star', 'zap', 'music', 'flask', 'palette', 'heart', 'leaf', 'calculator', 'clock', 'sparkle'];
  const LANGUAGE = ['globe', 'EN', 'IT', 'ES', 'FR', 'DE', '中文', '日本語'];
  /** lib/lessonCover.ts resolveLessonCover: what was chosen, or what the lesson is
   *  dealt from its id when nobody chose. */
  function resolveCover(id, mode, style) {
    const [, palette, symbol] = typeof style === 'string' && style.startsWith('v1:') ? style.split(':') : [];
    const symbols = mode === 'language' ? [...LANGUAGE, ...KNOWLEDGE] : KNOWLEDGE;
    let hash = 0;
    for (const char of id) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
    return {
      palette: GRADIENTS[palette] ? palette : GRADIENT_ORDER[hash % 6],
      symbol: symbols.includes(symbol) ? symbol : mode === 'language' ? 'globe' : KNOWLEDGE[(hash >>> 4) % 6],
    };
  }
  /** A cover at `size` px. With a picture, the colour and symbol it would have had
   *  sit under it: what shows while it loads, or if the link has run out. */
  function lessonArt({ id, mode, style, picture }, size) {
    const { palette, symbol } = resolveCover(id, mode, style);
    const [from, to] = GRADIENTS[palette];
    const glyph = COVER_GLYPHS[symbol];
    const mark = glyph
      ? h('span', { 'aria-hidden': 'true', svg: `<svg width="${Math.round(Math.min(26, size * 0.38))}" height="${Math.round(Math.min(26, size * 0.38))}" viewBox="0 0 ${glyph.box} ${glyph.box}" style="display:block">${glyph.body}</svg>` })
      : h('span', { class: 'letters', 'aria-hidden': 'true', style: `font-size:${Math.round(Math.min(20, size * 0.3))}px` }, symbol);
    const art = h('span', { class: 'art', style: `width:${size}px;height:${size}px;border-radius:${Math.min(16, size / 4)}px;background:linear-gradient(135deg, ${from}, ${to})` }, mark);
    if (picture) {
      const image = h('img', { src: picture, alt: '', referrerpolicy: 'no-referrer', onerror: () => image.remove() });
      art.append(image);
    }
    return art;
  }
