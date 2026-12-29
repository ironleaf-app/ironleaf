// What a person would notice wrong with a page at a glance, read off the live window: words past their sheet or cut with
// no way to read the rest, words too faint for the paper, two lines on top of each other, a control with no name or too
// small to hit, a page with no title, words stuck together, and raw data shown as words. Runs in the page; not a test itself.
export const LINT = `(() => {
  const out = [];
  const flat = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const where = (el) => { const c = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''; return el.tagName.toLowerCase() + (c ? '.' + c : ''); };
  const say = (kind, el, more = '') => { const p = el.parentElement; out.push(kind + ' | ' + (p ? where(p) + ' > ' : '') + where(el) + ' | ' + flat(el.innerText || el.value || el.getAttribute('aria-label')).slice(0, 70) + (more ? ' | ' + more : '')); };
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const px = (v) => parseFloat(v) || 0;
  // Colours, mixed the way they are painted.
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const known = new Map();
  const rgba = (c) => { if (!known.has(c)) { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); const d = canvas.getImageData(0, 0, 1, 1).data; known.set(c, [d[0], d[1], d[2], d[3] / 255]); } return known.get(c); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const paper = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none') return null; const c = rgba(s.backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; } } let c = [255, 255, 255, 1]; for (const l of layers.reverse()) c = over(l, c); return c; };
  const fade = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= px(getComputedStyle(e).opacity) || (getComputedStyle(e).opacity === '0' ? 0 : 1); return o; };

  const sheets = [...document.querySelectorAll('.d-sheet:not([data-folded])')].filter(seen);
  const frame = [...document.querySelectorAll('.d-contents, .d-band, .d-line, .d-near, .d-slip, [role=dialog], [role=menu]')].filter(seen);
  const roots = [...sheets, ...frame];
  const mine = (root) => [...root.querySelectorAll('*')].filter((e) => !e.closest('svg, canvas, iframe, .d-vh') && seen(e));
  for (const root of roots) {
    const box = root.getBoundingClientRect();
    const all = mine(root);
    const own = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && flat(n.nodeValue)));
    const lines = [];
    for (const el of own) {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || s.clipPath !== 'none' || (s.position === 'absolute' && r.width <= 2)) continue;
      const text = flat([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' '));
      // The nearest box that scrolls or clips decides what can be reached.
      let clip = null; for (let e = el.parentElement; e && e !== root.parentElement; e = e.parentElement) { const o = getComputedStyle(e); if (/(auto|scroll)/.test(o.overflowX) && e.scrollWidth > e.clientWidth + 1) { clip = e; break; } }
      if (!clip && (r.right > box.right + 2 || r.left < box.left - 2) && s.position !== 'fixed') say('off', el, Math.round(r.right - box.right) + ' px past');
      const hides = /(hidden|clip)/.test(s.overflowX + s.overflowY);
      const cut = hides && (el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'clip' || s.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2);
      if (cut && !el.closest('[title]') && !el.closest('[aria-label]')) say('cut', el);
      // A name that stops after so many lines hides its end without a sign, unless what holds it says the whole of it.
      const told = el.closest('[title], [aria-label]');
      if (/(hidden|clip)/.test(s.overflowY) && el.matches('b, strong, h1, h2, h3, h4, th') && el.scrollHeight > el.clientHeight + (px(s.lineHeight) || 18) / 2 && !((told?.getAttribute('title') ?? '') + ' ' + (told?.getAttribute('aria-label') ?? '')).includes(text)) say('cut', el, 'after ' + Math.round(el.clientHeight / (px(s.lineHeight) || 18)) + ' lines');
      // Words that end where a line happens to be full: whatever holds them back, no title makes up for it.
      if (/(hidden|clip)/.test(s.overflowY) && el.matches('.d-say, .d-said, p, q, small, dd') && !el.closest('.cm-content, .d-near, [class*=thumb], [class*=page], [data-lint=quiet]') && el.scrollHeight > el.clientHeight + (px(s.lineHeight) || 18) / 2) say('stops', el, 'after ' + Math.round(el.clientHeight / (px(s.lineHeight) || 18)) + ' lines');
      const plain = !el.closest('[aria-hidden=true], [disabled], [aria-disabled=true], .cm-content, .hljs, code, pre, [data-lint=quiet]');
      if (plain && text.length > 1) {
        const back = paper(el);
        if (back) {
          const ink = rgba(s.color); const f = fade(el);
          const got = ratio(over([ink[0], ink[1], ink[2], ink[3] * f], back), back);
          const big = px(s.fontSize) >= 24 || (px(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 700);
          if (got < (big ? 3 : 4.45)) say('faint', el, got.toFixed(2) + ' at ' + s.fontSize);
        }
      }
      const words = el.closest('.cm-editor, code, pre, textarea, input, [data-lint=quiet], .reading-body') ? '' : flat(el.innerText);
      if (words && words.length < 400) {
        if (/\\b(undefined|NaN|\\[object Object\\]|null)\\b/.test(words)) say('raw', el);
        if (/(?<![\\w\\\\/-])20\\d\\d-\\d\\d-\\d\\d(?![\\w\\\\/-])/.test(words) && !el.closest('.markdown')) say('raw day', el);
        if (/(^|\\s)1 (things|notes|tasks|files|people|days|weeks|hours|minutes|meetings|items|projects|times|pages|cards|lines|places|links|pictures|folders|words|changes|rows)\\b/.test(words)) say('one of many', el);
        if (/ · | \\| /.test(words)) say('joined', el);
        if (/\\.\\.\\./.test(words)) say('dots', el);
        if (/\\x60[^\\x60]+\\x60|\\*\\*[^* ][^*]*\\*\\*|\\[\\[[^\\]]+\\]\\]/.test(text)) say('marks', el);
      }
      // A note's own sentence laid out as a row of things: each bold word or code mark in it takes a line of its own.
      if (el.closest('.markdown') && el.matches('li, p, td, h1, h2, h3, h4') && /flex|grid/.test(s.display) && el.children.length && text) say('broken up', el);
      // A sentence set in a strip: a few letters a line, one line under the other, on a page with room to say it across.
      if (text.length > 45 && box.width > 420 && !el.closest('.cm-editor, pre, [data-lint=quiet]')) {
        const range = document.createRange(); range.selectNodeContents(el);
        // Code and small words beside plain ones stand a little lower on the same line: a new line starts well under the last.
        const rows = [...range.getClientRects()].filter((q) => q.width > 2).map((q) => q.top).sort((a, b) => a - b).reduce((n, top) => (top > n.at + 11 ? { of: n.of + 1, at: top } : n), { of: 0, at: -1e6 }).of;
        const said = flat(el.innerText).length;
        if (rows > 4 && said / rows < 25) say('squeezed', el, Math.round(said / rows) + ' letters a line, ' + rows + ' lines');
      }
      if (!el.closest('.cm-content, [role=menu], .d-pile')) { const range = document.createRange(); range.selectNodeContents(el); const rr = range.getBoundingClientRect(); if (rr.width > 3 && rr.height > 3) lines.push([el, rr, clip]); }
    }
    for (let i = 0; i < lines.length && i < 700; i++) for (let j = i + 1; j < lines.length && j < 700; j++) {
      const [a, p] = lines[i]; const [b, q] = lines[j];
      if (a.contains(b) || b.contains(a) || (a.closest('td, th') && a.closest('td, th') === b.closest('td, th'))) continue;
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left); const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 3 && h > 5 && w * h > 0.18 * Math.min(p.width * p.height, q.width * q.height)) {
        // Only what is really painted there counts: something scrolled under a bar is hidden by it.
        const x = Math.max(p.left, q.left) + w / 2; const y = Math.max(p.top, q.top) + h / 2; const hit = document.elementsFromPoint(x, y);
        if (hit.includes(a) && hit.includes(b)) { const solid = hit.slice(0, Math.max(hit.indexOf(a), hit.indexOf(b))).some((e) => rgba(getComputedStyle(e).backgroundColor)[3] > 0.9 && !(e.contains(a) && e.contains(b))); if (!solid) say('on top', a, 'and “' + flat(b.innerText).slice(0, 40) + '”'); }
      }
    }
    // Two things side by side with no space between them read as one word: “20 Nov20 days late”.
    const walk = document.createTreeWalker(root, 4);
    let last = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!flat(n.nodeValue)) continue;
      const at = n.parentElement;
      if (at.closest('svg, canvas, .d-vh, .cm-editor, .katex, code, pre, mark, [data-lint=quiet], [aria-hidden=true]') || !seen(at)) { last = null; continue; }
      const range = document.createRange(); range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      // A full stop or a comma on a line of its own: what comes before it is a box, not words.
      if (rects.length && last && last.at !== at && /^\\s*[.,;:!?)]/.test(n.nodeValue) && rects[0].top > last.end.bottom - 4 && rects[0].left < last.end.right) say('stray mark', at, 'after “' + flat(last.words).slice(-24) + '”');
      if (rects.length && last && last.at !== at && /[\\p{L}\\d]$/u.test(last.words) && /^[\\p{L}\\d]/u.test(n.nodeValue)) {
        const p = last.end, q = rects[0];
        const level = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (Math.abs(q.left - p.right) < 2 && level > 0.5 * Math.min(p.height, q.height)) say('stuck', at, 'to “' + flat(last.words).slice(-24) + '”');
      }
      last = rects.length ? { at, words: n.nodeValue, end: rects[rects.length - 1] } : null;
    }
    for (const el of all.filter((e) => e.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=checkbox], [role=tab], [role=slider], [role=menuitem], summary'))) {
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
      const label = el.getAttribute('aria-label') || el.title || (el.getAttribute('aria-labelledby') && 'x') || (el.labels && el.labels.length && 'x') || flat(el.innerText) || (el.matches('input, textarea') && el.placeholder) || [...el.querySelectorAll('[aria-label], [title], img[alt]')].map((x) => x.getAttribute('aria-label') || x.title || x.alt)[0];
      if (!label && !el.closest('[inert]')) say('no name', el);
      const inline = getComputedStyle(el).display === 'inline' || el.closest('p, .cm-content, .reading-body, table');
      const hit = el.matches('input') && el.closest('label') ? el.closest('label').getBoundingClientRect() : r;
      // One half scrolled out of sight is hit where it shows, so it isn't measured there.
      let pane = el.parentElement; while (pane && !/(auto|scroll)/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement;
      const shown = pane ? pane.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      if (!inline && (hit.height < 23.5 || hit.width < 23.5) && r.top - 11 >= Math.max(0, shown.top) && r.bottom + 11 <= Math.min(innerHeight, shown.bottom)) {
        // A small mark can have a bigger area round it: press just outside and see who answers.
        const x = hit.left + hit.width / 2, y = hit.top + hit.height / 2;
        const answers = (dx, dy) => { const e = document.elementFromPoint(x + dx, y + dy); return !!e && (el.contains(e) || !!(el.labels && [...el.labels].some((l) => l.contains(e)))); };
        if (answers(0, 0) && !(answers(0, -11) && answers(0, 11) && answers(-11, 0) && answers(11, 0))) say('small', el, Math.round(hit.width) + ' by ' + Math.round(hit.height));
      }
    }
  }
  for (const root of roots) for (const el of [root, ...mine(root)]) {
    if (el.closest('[data-lint=quiet], .cm-editor, .katex')) continue;
    const wide = el.scrollWidth - el.clientWidth;
    if (wide < 3 || el.clientWidth < 8) continue;
    const s = getComputedStyle(el);
    if (s.display === 'inline' || s.display === 'contents') continue;
    if (/(auto|scroll)/.test(s.overflowX)) { if (!el.matches('pre, textarea, input, [data-sideways]')) say('sideways', el, wide + ' px'); continue; }
    if (s.overflowX !== 'visible' || el.closest('[data-sideways]')) continue;
    // The innermost box that something sticks out of, and only when what sticks out is words.
    const edge = el.getBoundingClientRect().right;
    const out1 = [...el.children].find((c) => c.getBoundingClientRect().right > edge + 3 && flat(c.innerText) && getComputedStyle(c).position !== 'absolute' && px(getComputedStyle(c).marginInlineEnd) >= 0);
    if (out1 && !(out1.scrollWidth > out1.clientWidth + 2 && getComputedStyle(out1).overflowX === 'visible')) say('spills', out1, Math.round(out1.getBoundingClientRect().right - edge) + ' px out of ' + where(el));
  }
  for (const s of sheets) {
    const heads = [...s.querySelectorAll('h1, .n-title:not(h2), :is(input, textarea).d-title')].filter((e) => seen(e) && (e.matches('.n-title, input, textarea') || (!e.closest('.reading-body, .cm-content, [inert]') && !e.querySelector('.n-title, :is(input, textarea).d-title'))));
    if (heads.length !== 1) out.push('titles | ' + where(s) + ' | ' + heads.map((h) => flat(h.innerText || h.value)).join(' / ').slice(0, 90) + ' | ' + heads.length);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1) out.push('page scrolls | html | ' + document.documentElement.scrollWidth + ' by ' + document.documentElement.scrollHeight);
  return [...new Set(out)];
})()`;
