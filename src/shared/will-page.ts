// The one file somebody is given: a page of its own that opens in any web browser, now or in twenty years, with nothing to
// install and nothing sent anywhere. What is in it is sealed (AES-256, its key stretched a million times from the words);
// the page asks for the words, opens it, and shows the letter, the notes and the pictures. It never builds a page from
// text: every word of a note is put in as text. "Save all of it" gives the notes back as plain files.

export interface WillPageOf {
  to: string;
  from: string;
  /** The day it was sealed, in words. */
  day: string;
  /** How many words open it. */
  words: number;
  salt: string;
  iv: string;
  rounds: number;
  /** The sealed bytes. */
  sealed: string;
}
/** What is sealed: this as JSON, its length before it, and the bytes of every file after it, gzipped together. */
export interface WillInside {
  letter: string;
  notes: { path: string; title: string; text: string }[];
  files: { path: string; type: string; at: number; size: number }[];
  /** What was too big to go in. */
  left: string[];
}

export const WILL_ROUNDS = 1_000_000;

const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = String.raw`
:root { color-scheme: light dark; --desk: #e4decf; --sheet: #faf7ee; --ink: #1c2023; --soft: #5d625f; --rule: #cfc8b6; --leaf: #1f5a44; --on: #fff; --wash: #e6ece0; --red: #a3322b; }
@media (prefers-color-scheme: dark) { :root { --desk: #14181b; --sheet: #1e2327; --ink: #ece7da; --soft: #a5aaa5; --rule: #3a4146; --leaf: #86c9a6; --on: #10201a; --wash: #26332d; --red: #ef8d84; } }
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--desk); color: var(--ink); font: 17px/1.6 Georgia, 'Times New Roman', serif; }
h1, h2, h3, h4 { line-height: 1.25; margin: 1.5em 0 .5em; text-wrap: balance; } h1 { font-size: 32px; margin-top: 0; }
button, input { font: inherit; color: inherit; } button { cursor: pointer; background: none; border: 1px solid var(--rule); border-radius: 4px; padding: 8px 16px; min-height: 40px; }
button:hover { border-color: var(--leaf); } button.main { background: var(--leaf); border-color: var(--leaf); color: var(--on); font-weight: 600; }
input { width: 100%; background: var(--sheet); border: 1px solid var(--rule); border-radius: 4px; padding: 10px 12px; } :focus-visible { outline: 2px solid var(--leaf); outline-offset: 1px; }
a { color: var(--leaf); } .soft { color: var(--soft); } .bad { color: var(--red); }
#gate { max-width: 620px; margin: 9vh auto; padding: 44px; background: var(--sheet); border-radius: 6px; } #gate form { display: grid; gap: 12px; margin: 28px 0 0; } #gate form button { justify-self: start; }
#in { display: grid; grid-template-columns: 300px minmax(0, 1fr); height: 100vh; }
#in nav { overflow: auto; padding: 24px 16px 24px 24px; display: flex; flex-direction: column; gap: 12px; } #in nav h1 { font-size: 21px; margin: 0; }
#list { display: grid; gap: 2px; } #list h2 { font-size: 14px; font-weight: 400; color: var(--soft); margin: 14px 0 2px; overflow-wrap: anywhere; }
#list button { border: 0; text-align: left; padding: 5px 10px; min-height: 0; overflow-wrap: anywhere; } #list button:hover, #list button[aria-current] { background: var(--wash); } #list button[aria-current] { color: var(--leaf); font-weight: 600; }
main { overflow: auto; background: var(--sheet); padding: 48px clamp(20px, 6vw, 88px) 88px; } main > * { max-width: 720px; } main h1 { overflow-wrap: anywhere; }
main img, main video { max-width: 100%; height: auto; border-radius: 3px; } main audio { width: 100%; } main pre { overflow: auto; background: var(--wash); padding: 12px 14px; border-radius: 4px; } code { font: .88em/1.5 Consolas, Menlo, monospace; }
main p, main li { overflow-wrap: break-word; } main ul, main ol { padding-left: 1.5em; } main li.task { list-style: none; margin-left: -1.4em; } main blockquote { margin: 1em 0; padding: 2px 0 2px 18px; border-left: 3px solid var(--rule); color: var(--soft); }
.wide { overflow: auto; } table { border-collapse: collapse; } th, td { text-align: left; vertical-align: top; border-bottom: 1px solid var(--rule); padding: 7px 18px 7px 0; } hr { border: 0; border-top: 1px solid var(--rule); margin: 2em 0; } mark { background: #f3dd7a; color: #1c2023; }
.letter { white-space: pre-wrap; font-size: 19px; } .file { margin: 0 8px 8px 0; }
@media (max-width: 820px) { #in { display: block; height: auto; } #in nav { padding: 20px; } #list { max-height: 38vh; overflow: auto; } main { padding: 28px 20px 60px; } #gate { margin: 0; min-height: 100vh; padding: 28px 22px; border-radius: 0; } }
@media print { #in { display: block; height: auto; } #in nav { display: none; } main { overflow: visible; padding: 0; } }
`;

// No template marks or backticks in here: it is one plain piece of writing, carried as it stands.
const SCRIPT = String.raw`
'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var given = JSON.parse($('given').textContent);
  function el(tag, kids, more) { var e = document.createElement(tag); if (more) for (var k in more) if (k === 'class') e.className = more[k]; else if (typeof more[k] === 'function') e['on' + k] = more[k]; else e.setAttribute(k, more[k]); (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) { e.append(c); }); return e; }
  function bytes(b64) { b64 = b64.replace(/\s+/g, ''); if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64); var out = new Uint8Array(b64.length / 4 * 3 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)), at = 0, step = 1048576; for (var i = 0; i < b64.length; i += step) { var s = atob(b64.slice(i, i + step)); for (var j = 0; j < s.length; j++) out[at++] = s.charCodeAt(j); } return out; }
  function plain(said) { return said.toLowerCase().normalize('NFKC').split(/[^a-z]+/).filter(Boolean).join(' '); }

  async function open(said) {
    var key = await crypto.subtle.importKey('raw', new TextEncoder().encode(plain(said)), 'PBKDF2', false, ['deriveKey']);
    key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(given.salt), iterations: given.rounds }, key, { name: 'aes-gcm', length: 256 }, false, ['decrypt']);
    var packed = await crypto.subtle.decrypt({ name: 'aes-gcm', iv: bytes(given.iv) }, key, bytes($('sealed').textContent));
    var all = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    var size = new DataView(all.buffer).getUint32(0);
    return { it: JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + size))), from: all.subarray(4 + size) };
  }

  $('ask').addEventListener('submit', async function (e) {
    e.preventDefault();
    var said = $('words').value, tell = $('tell'), n = plain(said).split(' ').filter(Boolean).length;
    tell.className = 'soft';
    if (!window.crypto || !crypto.subtle || !window.DecompressionStream) { tell.className = 'bad'; tell.textContent = 'This browser can’t open it. Open the file on a computer, in an up to date Chrome, Edge, Firefox or Safari.'; return; }
    if (n !== given.words) { tell.className = 'bad'; tell.textContent = 'There are ' + given.words + ' words on the card, and ' + (n === 1 ? 'one is' : n + ' are') + ' here.'; return; }
    tell.textContent = 'Opening…'; $('go').disabled = true;
    await new Promise(function (r) { setTimeout(r, 30); });
    try { var got = await open(said); } catch (err) { tell.className = 'bad'; tell.textContent = 'Those aren’t the words. Check each one against the card, in the same order.'; $('go').disabled = false; return; }
    show(got.it, got.from);
  });

  function show(it, from) {
    var urls = {}, byPath = {}, byName = {}, now = null, dirOf = function (n) { return n.path.split('/').slice(0, -1).join(' / '); };
    // A folder's own notes together, then the folders in it.
    var notes = it.notes.slice().sort(function (a, b) { return dirOf(a).localeCompare(dirOf(b)) || a.title.localeCompare(b.title); });
    it.files.forEach(function (f) { byPath[f.path.toLowerCase()] = f; var n = f.path.split('/').pop().toLowerCase(); if (!byName[n]) byName[n] = f; });
    var noteAt = {}; notes.forEach(function (n) { noteAt[n.path.toLowerCase().replace(/\.md$/, '')] = n; }); notes.forEach(function (n) { [n.path.split('/').pop().replace(/\.md$/i, ''), n.title].forEach(function (k) { k = k.toLowerCase(); if (!noteAt[k]) noteAt[k] = n; }); });
    var raw = function (f) { return from.subarray(f.at, f.at + f.size); };
    var url = function (f) { return urls[f.path] || (urls[f.path] = URL.createObjectURL(new Blob([raw(f)], { type: f.type }))); };
    function near(target, note) { var t = target; try { t = decodeURIComponent(target); } catch (e) {} t = t.split('#')[0].split('|')[0].replace(/^\.\//, '').toLowerCase(); var dir = note.path.split('/').slice(0, -1).join('/').toLowerCase(); return { file: byPath[t] || byPath[dir + '/' + t] || byName[t.split('/').pop()], note: noteAt[t.replace(/\.md$/, '')] || noteAt[t.split('/').pop().replace(/\.md$/, '')] }; }
    function give(name, blob) { var a = el('a', null, { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); }
    function seen(target, says, note) {
      var f = near(target, note).file;
      if (!f) return el('span', says || target, { class: 'soft' });
      if (/^image\//.test(f.type)) return el('img', null, { src: url(f), alt: says || f.path.split('/').pop() });
      if (/^audio\//.test(f.type)) return el('audio', null, { src: url(f), controls: '' });
      if (/^video\//.test(f.type)) return el('video', null, { src: url(f), controls: '' });
      return el('button', 'Save ' + f.path.split('/').pop(), { class: 'file', click: function () { give(f.path.split('/').pop(), new Blob([raw(f)], { type: f.type })); } });
    }
    var MARK = /(!\[\[([^\]\n]+)\]\])|(!\[([^\]\n]*)\]\(<?([^)\n>]+)>?\))|(\[\[([^\]\n]+)\]\])|(\[([^\]\n]+)\]\(<?([^)\s>]+)>?[^)]*\))|(\*\*|__)(?=\S)([\s\S]+?)\11|(~~)(?=\S)(.+?)~~|(==)(?=\S)(.+?)==|([*_])(?=\S)([^*_\n]+?)\17(?![A-Za-z0-9])|(\x60+)(.+?)\19|(https?:\/\/[^\s<>)\]]+)/g;
    function words(s, note) {
      var out = [], at = 0, m; var re = new RegExp(MARK.source, 'g');
      while ((m = re.exec(s))) {
        if (m[17] === '_' && m.index && /\w/.test(s[m.index - 1])) continue;
        if (m.index > at) out.push(s.slice(at, m.index));
        at = re.lastIndex;
        if (m[1]) out.push(seen(m[2].split('|')[0], '', note));
        else if (m[3]) out.push(seen(m[5], m[4].split('|')[0], note));
        else if (m[6]) out.push(link(m[7].split('|')[0], m[7].split('|')[1] || m[7].replace(/^.*\//, '').replace(/#/, ', '), note));
        else if (m[8]) out.push(link(m[10], m[9], note));
        else if (m[11]) out.push(el('strong', words(m[12], note)));
        else if (m[13]) out.push(el('s', words(m[14], note)));
        else if (m[15]) out.push(el('mark', words(m[16], note)));
        else if (m[17]) out.push(el('em', words(m[18], note)));
        else if (m[19]) out.push(el('code', m[20]));
        else out.push(link(m[21], m[21], note));
      }
      if (at < s.length) out.push(s.slice(at));
      return out;
    }
    function link(target, says, note) {
      if (/^(https?:|mailto:|tel:)/i.test(target)) return el('a', says, { href: target, rel: 'noreferrer noopener', target: '_blank' });
      var to = near(target, note);
      if (to.note) return el('a', says, { href: '#', click: function (e) { e.preventDefault(); read(to.note); } });
      return to.file ? seen(target, says, note) : says;
    }
    function body(text, note) {
      var out = [], lines = text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '').split(/\r?\n/), i = 0, first = true;
      function lists() {
        var top = null, stack = [];
        for (; i < lines.length; i++) {
          var m = /^(\s*)([-*+]|\d+[.)])\s+(\[([ xX])\]\s+)?(.*)$/.exec(lines[i]);
          if (!m) { if (/^\s+\S/.test(lines[i]) && stack.length) { stack[stack.length - 1].last.append(' ', el('span', words(lines[i].trim(), note))); continue; } break; }
          var deep = m[1].replace(/\t/g, '    ').length, tag = /\d/.test(m[2]) ? 'ol' : 'ul';
          while (stack.length && stack[stack.length - 1].deep > deep) stack.pop();
          if (!stack.length || stack[stack.length - 1].deep < deep) { var l = el(tag); if (tag === 'ol') l.start = parseInt(m[2], 10); if (stack.length) stack[stack.length - 1].last.append(l); else if (top) top.after(l); if (!top) top = l; if (!stack.length) out.push(l); stack.push({ deep: deep, list: l, last: l }); }
          var li = el('li', words(m[5], note)); if (m[3]) { li.className = 'task'; li.prepend(m[4] === ' ' ? '☐ ' : '☑ '); }
          var s = stack[stack.length - 1]; s.list.append(li); s.last = li;
        }
      }
      while (i < lines.length) {
        var line = lines[i], m;
        if (!line.trim()) { i++; continue; }
        if ((m = /^\s*(\x60{3,}|~{3,})/.exec(line))) { var code = []; for (i++; i < lines.length && lines[i].trim().indexOf(m[1]) !== 0; i++) code.push(lines[i]); i++; out.push(el('pre', el('code', code.join('\n')))); first = false; continue; }
        if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line))) { i++; if (first && m[2].trim().toLowerCase() === note.title.trim().toLowerCase()) { first = false; continue; } first = false; out.push(el('h' + Math.min(4, m[1].length + 1), words(m[2], note))); continue; }
        first = false;
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { i++; out.push(el('hr')); continue; }
        if (/^\s*>/.test(line)) { var q = []; for (; i < lines.length && /^\s*>/.test(lines[i]); i++) q.push(lines[i].replace(/^\s*>\s?/, '').replace(/^\[!\w+\][+-]?\s*/, '')); out.push(el('blockquote', body(q.join('\n'), note))); continue; }
        if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) { var rows = []; for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(function (c) { return c.trim().replace(/\\\|/g, '|'); })); out.push(el('div', el('table', rows.filter(function (r, n) { return n !== 1; }).map(function (r, n) { return el('tr', r.map(function (c) { return el(n ? 'td' : 'th', words(c, note)); })); })), { class: 'wide' })); continue; }
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) { var before = i; lists(); if (i > before) continue; }
        var p = []; for (; i < lines.length && lines[i].trim() && (!p.length || !/^\s*(#{1,6}\s|>|\x60{3}|~{3}|\||[-*+]\s|\d+[.)]\s)/.test(lines[i])); i++) p.push(lines[i]);
        var made = []; p.forEach(function (s, n) { if (n) made.push(el('br')); made = made.concat(words(s.replace(/\s+$/, ''), note)); }); out.push(el('p', made));
      }
      return out;
    }
    var main = el('main', null, { tabindex: '-1' }), list = el('div', null, { id: 'list' }), find = el('input', null, { type: 'search', placeholder: 'Find in the notes', 'aria-label': 'Find in the notes', input: function () { draw(); } });
    function fill(what) { main.replaceChildren.apply(main, what); main.scrollTop = 0; draw(); if (innerWidth <= 820) main.scrollIntoView(); }
    function letter() { now = null; var n = it.notes.length; fill([el('h1', 'For ' + given.to)].concat(it.letter.trim() ? [el('p', it.letter.trim(), { class: 'letter' }), el('hr')] : [], [el('p', (n === 1 ? 'One note' : n.toLocaleString('en-AU') + ' notes') + (it.files.length ? ' and ' + (it.files.length === 1 ? 'one file' : it.files.length.toLocaleString('en-AU') + ' files') : '') + ', as they were on ' + given.day + '. Everything here is a copy: nothing you do changes it.', { class: 'soft' })], it.left.length ? [el('p', 'Too big to go in with them: ' + it.left.join(', ') + '.', { class: 'soft' })] : [])); }
    function read(n) { now = n; fill([el('h1', n.title)].concat(body(n.text, n))); }
    function draw() {
      var want = find.value.trim().toLowerCase(), last = null, out = [];
      if (!want) out.push(el('button', it.letter.trim() ? 'The letter' : 'What this is', now ? { click: letter } : { click: letter, 'aria-current': 'true' }));
      notes.forEach(function (n) {
        if (want && (n.title + '\n' + n.text).toLowerCase().indexOf(want) < 0) return;
        var dir = dirOf(n);
        if (dir !== last) { last = dir; out.push(el('h2', dir || 'Not in a folder')); }
        out.push(el('button', n.title, now === n ? { click: function () { read(n); }, 'aria-current': 'true' } : { click: function () { read(n); } }));
      });
      if (want && !out.length) out.push(el('p', 'No note says that.', { class: 'soft' }));
      list.replaceChildren.apply(list, out);
    }
    var sums; function crc(b) { if (!sums) { sums = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; sums[n] = c >>> 0; } } var r = 0xffffffff; for (var i = 0; i < b.length; i++) r = sums[(r ^ b[i]) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; }
    function zip() {
      var enc = new TextEncoder(), parts = [], dir = [], at = 0, all = notes.map(function (n) { return [n.path, enc.encode(n.text)]; }).concat(it.files.map(function (f) { return [f.path, raw(f)]; }));
      if (it.letter.trim()) all.unshift(['The letter.txt', enc.encode(it.letter)]);
      all.forEach(function (x) {
        var name = enc.encode(x[0]), sum = crc(x[1]), head = function (central) { var h = new DataView(new ArrayBuffer(central ? 46 : 30)), o = central ? 2 : 0; h.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); if (central) h.setUint16(4, 20, true); h.setUint16(4 + o, 20, true); h.setUint16(6 + o, 0x0800, true); h.setUint16(12 + o, 33, true); h.setUint32(14 + o, sum, true); h.setUint32(18 + o, x[1].length, true); h.setUint32(22 + o, x[1].length, true); h.setUint16(26 + o, name.length, true); if (central) h.setUint32(42, at, true); return h.buffer; };
        dir.push(head(true), name); parts.push(head(false), name, x[1]); at += 30 + name.length + x[1].length;
      });
      var size = dir.reduce(function (n, d) { return n + d.byteLength; }, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, all.length, true); end.setUint16(10, all.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
      return new Blob(parts.concat(dir, [end.buffer]), { type: 'application/zip' });
    }
    $('gate').remove();
    document.body.append(el('div', [el('nav', [el('h1', 'From ' + given.from), find, el('button', 'Save all of it', { click: function () { give('Notes from ' + given.from + '.zip', zip()); } }), list]), main], { id: 'in' }));
    letter(); main.focus();
  }
})();
`;

const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/** The head of the file, up to the sealed bytes, and what closes it: the bytes go between, so they are never held twice. */
export function willPage(of: Omit<WillPageOf, 'sealed'>): [string, string] {
  const from = of.from || 'someone who knows you';
  return [
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src blob:; media-src blob:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>For ${safe(of.to)}</title>
<style>${STYLE}</style>
</head>
<body>
<div id="gate">
<h1>For ${safe(of.to)}</h1>
<p>Notes from ${safe(from)}, sealed on ${safe(of.day)}. They open with the ${of.words} words on the card you were given.</p>
<form id="ask">
<label for="words">The words, in order</label>
<input id="words" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus>
<button class="main" id="go">Open</button>
<p id="tell" class="soft" role="status">Nothing here is sent anywhere. It works without the internet.</p>
</form>
<noscript><p class="bad">This page needs JavaScript, which this program has switched off. Open the file in a web browser on a computer.</p></noscript>
</div>
<script type="application/json" id="given">${json({ to: of.to, from, day: of.day, words: of.words, salt: of.salt, iv: of.iv, rounds: of.rounds })}</script>
<script type="text/plain" id="sealed">`,
    `</script>
<script>${SCRIPT}</script>
</body>
</html>
`,
  ];
}
