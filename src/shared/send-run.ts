// What a page that is sent does in somebody else's browser: keeps what they type, and makes a new copy of itself with their
// answers in it. It is one plain script, allowed by its own fingerprint and nothing else (send-page.ts), and it never
// asks for anything from anywhere. Written as text because it runs outside the app.

export const RUN = String.raw`
(function () {
  'use strict';
  var d = document;
  var one = function (s, r) { return (r || d).querySelector(s); };
  var all = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var page = one('main').outerHTML;
  var data = JSON.parse(one('#ironleaf-sent').textContent);
  var may = data.may || {};
  var GAP = '\ufffc';
  var a = { gaps: {}, ticks: {}, words: {}, remarks: {} };
  var key = 'ironleaf-sent:' + data.id + ':' + (data.to || '');
  var touched = false;
  var bar = one('.bar');
  var said = one('#said');
  var who = one('#who');
  all('.off').forEach(function (e) { e.hidden = true; });
  bar.hidden = false;

  var el = function (tag, cls, words) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (words) e.textContent = words;
    return e;
  };

  /* Words as they stand in a line, a gap as one letter of its own. */
  var wordsOf = function (e) {
    var out = '';
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) out += c.data;
        else if (c.nodeType !== 1) continue;
        else if (c.hasAttribute('data-gap')) out += GAP;
        else if (c.tagName === 'BR') out += '\n';
        else walk(c);
      }
    })(e);
    return out.replace(/\u00a0/g, ' ');
  };

  var fields = {};
  all('[data-g]').forEach(function (e) { (fields[e.getAttribute('data-g')] = fields[e.getAttribute('data-g')] || []).push(e); });
  var valueOf = function (id) {
    var f = fields[id];
    if (!f) return '';
    if (f[0].type === 'checkbox') return f.filter(function (e) { return e.checked; }).map(function (e) { return e.value; });
    if (f[0].type === 'radio') return f.filter(function (e) { return e.checked; }).map(function (e) { return e.value; })[0] || '';
    return f[0].value;
  };
  var put = function (id, v) {
    (fields[id] || []).forEach(function (e) {
      if (e.type === 'radio') e.checked = e.value === v;
      else if (e.type === 'checkbox') e.checked = Array.isArray(v) && v.indexOf(e.value) >= 0;
      else e.value = typeof v === 'string' ? v : '';
    });
  };

  var lines = all('.w[data-w]');
  var first = new Map();
  var ink = new Map();
  lines.forEach(function (e) { first.set(e, wordsOf(e)); ink.set(e, e.innerHTML); });

  var count = function (o) { return Object.keys(o).length; };
  var some = function (n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); };
  var tell = function () {
    // One row of a sheet to sign is enough; the others count only once something is in them.
    var total = data.ask.filter(function (g) { return !g.spare || g.id in a.gaps; }).length;
    var got = count(a.gaps);
    var out = [];
    if (total) out.push(got + ' of ' + total + ' filled in');
    if (count(a.ticks)) out.push(some(count(a.ticks), 'tick') + ' changed');
    if (count(a.words)) out.push(some(count(a.words), 'line') + ' changed');
    if (count(a.remarks)) out.push(some(count(a.remarks), 'remark'));
    said.textContent = out.join(', ') || 'Nothing filled in yet';
  };

  var gather = function () {
    data.ask.forEach(function (g) {
      var v = valueOf(g.id);
      if (typeof v === 'string' ? v.trim() : v.length) a.gaps[g.id] = v;
      else delete a.gaps[g.id];
    });
    all('[data-t]').forEach(function (e) {
      if (e.checked !== e.defaultChecked) a.ticks[e.getAttribute('data-t')] = e.checked;
      else delete a.ticks[e.getAttribute('data-t')];
    });
  };

  var timer;
  var keep = function () {
    clearTimeout(timer);
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), name: who ? who.value : '', a: a })); } catch (e) { /* a browser that keeps nothing for a file */ }
  };
  var changed = function () {
    touched = true;
    gather();
    tell();
    clearTimeout(timer);
    timer = setTimeout(keep, 400);
  };

  /* Beside each line: say something about it, or put its words back. */
  var tools = new Map();
  var lineOf = function (id) { return one('[data-l="' + id + '"]'); };
  var remark = function (id, open) {
    var line = lineOf(id);
    if (!line) return;
    var had = one('.say[data-r="' + id + '"]');
    if (had) { if (open) one('textarea', had).focus(); return; }
    var box = el('div', 'say');
    box.setAttribute('data-r', id);
    var label = el('label', '', 'Your remark');
    var area = el('textarea');
    area.placeholder = 'What you want to say about this line';
    area.maxLength = 4000;
    area.value = a.remarks[id] || '';
    label.appendChild(area);
    box.appendChild(label);
    var off = el('button', 'quiet', 'Take it away');
    off.type = 'button';
    box.appendChild(off);
    var set = function () {
      if (area.value.trim()) a.remarks[id] = area.value;
      else delete a.remarks[id];
      changed();
    };
    area.addEventListener('input', set);
    off.addEventListener('click', function () {
      area.value = '';
      set();
      (box.parentNode.matches('td') ? box.parentNode.parentNode : box).remove();
      mark(id);
      var b = tools.get(id);
      if (b) b.say.focus();
    });
    area.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); if (area.value.trim()) tools.get(id).say.focus(); else off.click(); } });
    if (line.matches('tr')) {
      var row = el('tr');
      var cell = el('td');
      cell.colSpan = line.cells.length;
      cell.appendChild(box);
      row.appendChild(cell);
      line.after(row);
    } else if (line.matches('li')) {
      var list = one('ul,ol', line);
      line.insertBefore(box, list);
    } else line.after(box);
    mark(id);
    if (open) area.focus();
  };
  var mark = function (id) {
    var t = tools.get(id);
    if (!t) return;
    if (t.say) t.say.toggleAttribute('data-on', !!one('.say[data-r="' + id + '"]'));
    if (t.back) t.back.hidden = !all('.w[data-new]', lineOf(id)).some(function (e) { return e.closest('[data-l]') === lineOf(id); });
  };
  if (may.remarks || may.words) all('[data-l]').forEach(function (line) {
    var id = line.getAttribute('data-l');
    var box = el('span', 'do');
    var t = {};
    var say = (line.textContent || '').trim().slice(0, 40);
    if (may.remarks) {
      t.say = el('button', '', 'Remark');
      t.say.type = 'button';
      t.say.tabIndex = -1;
      t.say.setAttribute('aria-label', 'Leave a remark on: ' + say);
      t.say.addEventListener('click', function () { remark(id, true); });
      box.appendChild(t.say);
    }
    if (may.words) {
      t.back = el('button', '', 'Put back');
      t.back.type = 'button';
      t.back.hidden = true;
      t.back.setAttribute('data-on', '');
      t.back.setAttribute('aria-label', 'Put the words back as they were: ' + say);
      t.back.addEventListener('click', function () {
        all('.w[data-new]', line).forEach(function (e) {
          if (e.closest('[data-l]') !== line) return;
          e.innerHTML = ink.get(e);
          e.removeAttribute('data-new');
          delete a.words[e.getAttribute('data-w')];
          lock(e);
          relearn(e);
        });
        changed();
        mark(id);
      });
      box.appendChild(t.back);
    }
    tools.set(id, t);
    if (line.matches('tr')) {
      var cell = el(line.parentNode.matches('thead') ? 'th' : 'td', 'do-in');
      cell.appendChild(box);
      line.appendChild(cell);
    } else line.appendChild(box);
  });
  /* Gaps drawn again keep what was in them. */
  var relearn = function (e) {
    all('[data-gap]', e).forEach(function (g) {
      var id = g.getAttribute('data-gap');
      fields[id] = all('[data-g]', g);
      if (id in a.gaps) put(id, a.gaps[id]);
    });
  };
  var lock = function (e) { all('[data-gap]', e).forEach(function (g) { g.contentEditable = 'false'; }); };

  if (may.words) lines.forEach(function (e) {
    e.setAttribute('contenteditable', 'plaintext-only');
    var plain = e.contentEditable === 'plaintext-only';
    if (!plain) e.setAttribute('contenteditable', 'true');
    e.setAttribute('role', 'textbox');
    e.spellcheck = true;
    lock(e);
    var own = function (ev) { return ev.target === e || !(ev.target.closest && ev.target.closest('[data-gap]')); };
    e.addEventListener('keydown', function (ev) {
      if (!own(ev)) return;
      if (ev.key === 'Enter') ev.preventDefault();
      if (!plain && (ev.ctrlKey || ev.metaKey) && /^[biu]$/i.test(ev.key)) ev.preventDefault();
    });
    e.addEventListener('paste', function (ev) {
      if (!own(ev)) return;
      ev.preventDefault();
      var t = ((ev.clipboardData && ev.clipboardData.getData('text/plain')) || '').replace(/\s+/g, ' ');
      d.execCommand('insertText', false, t);
    });
    e.addEventListener('drop', function (ev) { ev.preventDefault(); });
    e.addEventListener('input', function (ev) {
      if (!own(ev)) return;
      var now = wordsOf(e);
      var id = e.getAttribute('data-w');
      /* A place to fill in can't be rubbed out with the words round it. */
      if (now.split(GAP).length !== first.get(e).split(GAP).length && ev.inputType !== 'historyUndo') {
        d.execCommand('undo');
        now = wordsOf(e);
      }
      if (now === first.get(e)) { delete a.words[id]; e.removeAttribute('data-new'); }
      else { a.words[id] = now; e.setAttribute('data-new', ''); }
      changed();
      mark(e.closest('[data-l]').getAttribute('data-l'));
    });
  });

  d.addEventListener('input', function (ev) {
    var f = ev.target;
    if (!f.hasAttribute || !(f.hasAttribute('data-g') || f.hasAttribute('data-t') || f === who)) return;
    if (f.inputMode === 'decimal') {
      if (f.value.trim() && !/^[^\d]{0,4}[\d.,\s]+[^\d]{0,8}$/.test(f.value)) f.setAttribute('aria-invalid', 'true');
      else f.removeAttribute('aria-invalid');
    }
    changed();
  });
  /* A choice pressed again is taken back. */
  var held = null;
  d.addEventListener('pointerdown', function (ev) {
    var l = ev.target.closest && ev.target.closest('.ch label');
    var r = l && one('input[type=radio]', l);
    held = r && r.checked ? r : null;
  });
  d.addEventListener('click', function (ev) {
    if (held && ev.target === held) { held.checked = false; held = null; changed(); }
  });

  var sayAll = one('#sayall');
  if (may.remarks) {
    sayAll.hidden = false;
    sayAll.addEventListener('click', function () {
      var on = !d.body.hasAttribute('data-say');
      d.body.toggleAttribute('data-say', on);
      sayAll.setAttribute('aria-pressed', on);
      sayAll.textContent = on ? 'Hide the remark buttons' : 'Leave a remark';
      tools.forEach(function (t) { t.say.tabIndex = on ? 0 : -1; });
      if (on) said.textContent = 'Press Remark beside the line you mean';
      else tell();
    });
  }

  var fill = function (from) {
    ['gaps', 'ticks', 'words', 'remarks'].forEach(function (k) { if (from[k] && typeof from[k] === 'object') a[k] = Object.assign({}, from[k]); });
    lines.forEach(function (e) {
      var w = may.words && a.words[e.getAttribute('data-w')];
      if (typeof w !== 'string' || w === first.get(e)) return;
      var gaps = all('[data-gap]', e);
      e.textContent = '';
      w.split(GAP).forEach(function (part, i) {
        if (i && gaps[i - 1]) e.appendChild(gaps[i - 1]);
        e.appendChild(d.createTextNode(part));
      });
      e.setAttribute('data-new', '');
      mark(e.closest('[data-l]').getAttribute('data-l'));
    });
    data.ask.forEach(function (g) { if (g.id in a.gaps) put(g.id, a.gaps[g.id]); });
    all('[data-t]').forEach(function (e) { var id = e.getAttribute('data-t'); if (id in a.ticks) e.checked = !!a.ticks[id]; });
    if (may.remarks) Object.keys(a.remarks).forEach(function (id) { remark(id, false); });
  };

  var cleanFile = function (s) { return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); };
  var copy = function (name) {
    var out = Object.assign({}, data, { answers: { name: name, at: new Date().toISOString(), gaps: a.gaps, ticks: a.ticks, words: a.words, remarks: a.remarks } });
    var json = JSON.stringify(out).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    // The way in to the answers is written in two halves here, so that the whole of it stands in the file only once.
    return '<!doctype html>\n<html lang="en-AU"><head>' + all('meta[data-i]').map(function (m) { return m.outerHTML; }).join('') +
      one('title').outerHTML + '<style id="ironleaf-look">' + one('#ironleaf-look').textContent + '</style></head><body>' + page +
      '<script type="application/json" id="' + 'ironleaf-sent">' + json + '<\/script><script id="ironleaf-run">' + one('#ironleaf-run').textContent + '<\/script></body></html>';
  };
  var done = one('#done');
  var finished = function (file, shared) {
    touched = false;
    keep();
    var back = data.from ? ' to ' + data.from : '';
    one('#done h2').textContent = shared ? 'That’s your answers handed over' : 'Your answers are in a new file';
    one('#done p').textContent = shared
      ? 'If you sent the file just now, you’re done. If not, press the button again and send it back' + back + '.'
      : 'It is called “' + file + '” and it is in your downloads. Send that file back' + back + ', the way this one came to you. Nothing has gone anywhere yet.';
    done.hidden = false;
    done.scrollIntoView({ block: 'nearest' });
    done.focus({ preventScroll: true });
  };
  var download = function (html, name) {
    var link = el('a');
    link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    link.download = name;
    d.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
    finished(name, false);
  };
  one('#save').addEventListener('click', function () {
    gather();
    var name = who ? who.value.trim() : data.to;
    if (!name) {
      said.textContent = 'Put your name in first, so it’s clear whose answers these are';
      who.scrollIntoView({ block: 'center' });
      who.focus({ preventScroll: true });
      return;
    }
    var html = copy(name);
    var file = cleanFile(data.file || 'Answers') + ' (from ' + (cleanFile(name) || 'someone') + ').html';
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    var parcel = null;
    try { parcel = new File([html], file, { type: 'text/html' }); } catch (e) { /* an old browser */ }
    if (coarse && parcel && navigator.canShare && navigator.canShare({ files: [parcel] })) {
      navigator.share({ files: [parcel], title: data.title }).then(function () { finished(file, true); }, function (e) {
        if (e && e.name === 'AbortError') said.textContent = 'Not sent yet. Your answers are still here.';
        else download(html, file);
      });
    } else download(html, file);
  });

  var draft = null;
  try { draft = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { draft = null; }
  var had = data.answers;
  if (draft && draft.a && (!had || draft.at > Date.parse(had.at))) {
    fill(draft.a);
    if (who) who.value = draft.name || '';
  } else if (had) {
    fill(had);
    if (who) who.value = had.name || '';
  }
  gather();
  tell();
  window.addEventListener('pagehide', keep);
  window.addEventListener('beforeunload', function (e) { if (touched) { e.preventDefault(); e.returnValue = ''; } });
})();
`.trim();
