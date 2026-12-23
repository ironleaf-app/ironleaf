// Ironleaf Clipper popup: clip articles, highlights, selections, bookmarks, read-later items and screenshots.
// States: loading, Ironleaf closed, clipper off, pairing, and ready. Works in Chrome, Edge, and Firefox MV3.
// Plain words throughout; nothing here reaches past the person's own PC and active tab.
import { READ_LATER_TAG, resolveReadLaterPlace } from './format.js';

const app = document.getElementById('app');
const query = new URLSearchParams(location.search);
const ext = typeof browser !== 'undefined' ? browser : typeof chrome !== 'undefined' ? chrome : null;
const hasExt = !!ext?.runtime?.sendMessage;

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const send = (msg) => {
  if (!hasExt) return Promise.resolve(null);
  if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
    return browser.runtime.sendMessage(msg);
  }
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
};

const state = {
  status: null,
  places: null,
  queued: 0,
  page: null,
  kind: 'article',
  readLater: false,
  placeValue: '',
  tagsValue: '',
  noteValue: '',
  said: null,
  busy: false,
  code: '',
  codeError: '',
};

function head(workspace) {
  return (
    `<div class="phead">` +
    `<img class="mark" src="icons/icon-32.png" alt="Ironleaf" width="28" height="28">` +
    `<b>Clip to Ironleaf</b>` +
    `${workspace ? `<span class="vault">${esc(workspace)}</span>` : ''}` +
    `</div>`
  );
}

function queuedLine() {
  if (!state.queued) return '';
  return `<div class="queued"><span class="dot"></span><span>${state.queued} clip${state.queued === 1 ? '' : 's'} waiting for Ironleaf</span><button id="flush">Send now</button></div>`;
}

function wireFlush() {
  const flush = document.getElementById('flush');
  if (flush) flush.onclick = () => send({ kind: 'flush' }).then(boot);
}

function viewLoading() {
  app.innerHTML = `${head()}<div class="center"><span class="glyph">◧</span><h2>Finding Ironleaf…</h2><p>Talking to your own PC.</p></div>${queuedLine()}`;
  wireFlush();
}

function viewClosed() {
  app.innerHTML =
    `${head()}<div class="center"><span class="glyph">◧</span><h2>Ironleaf is not running</h2>` +
    `<p>Open Ironleaf and try again. Anything you clip while it is closed is kept and sent when it runs.</p>` +
    `<div class="btnrow"><button class="btn pri" id="retry">Try again</button></div></div>${queuedLine()}`;
  document.getElementById('retry').onclick = boot;
  wireFlush();
}

function viewOff() {
  app.innerHTML =
    `${head()}<div class="center"><span class="glyph">◧</span><h2>The web clipper is off</h2>` +
    `<p>Switch it on in Ironleaf Settings, under Quick add, then come back.</p>` +
    `<div class="btnrow"><button class="btn pri" id="retry">Try again</button></div></div>${queuedLine()}`;
  document.getElementById('retry').onclick = boot;
  wireFlush();
}

function viewPair() {
  app.innerHTML =
    `${head()}<div class="center" style="padding-top:6px"><span class="glyph">⌗</span><h2>Pair this browser</h2>` +
    `<p>Enter the code shown in <b>Ironleaf Settings</b>, under <b>Quick add</b> and <b>Web clipper</b>. Once only.</p></div>` +
    `<div class="frow"><input class="input code" id="code" maxlength="9" placeholder="XXXX XXXX" autocomplete="off" spellcheck="false" value="${esc(state.code)}"></div>` +
    `${state.codeError ? `<p class="said err">${esc(state.codeError)}</p>` : ''}` +
    `<div class="btnrow"><button class="btn pri" id="pair">Pair</button></div>` +
    `<p class="hint">Nothing leaves your PC. The code only proves this browser is yours.</p>${queuedLine()}`;
  const input = document.getElementById('code');
  input.focus();
  input.oninput = () => {
    const clean = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    input.value = clean.length > 4 ? `${clean.slice(0, 4)} ${clean.slice(4)}` : clean;
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') pair(input.value);
  };
  document.getElementById('pair').onclick = () => pair(input.value);
  wireFlush();
}

async function pair(code) {
  state.busy = true;
  viewPair();
  document.getElementById('pair').disabled = true;
  const res = await send({ kind: 'pair', code });
  state.busy = false;
  if (res?.paired) {
    state.code = '';
    state.codeError = '';
    await boot();
    return;
  }
  state.code = code;
  state.codeError = res?.error || 'That code is not right. Check it in Ironleaf Settings.';
  viewPair();
}

function kindTabs() {
  const kinds = [
    ['article', 'Article'],
    ['highlight', 'Highlight'],
    ['selection', 'Selection'],
    ['bookmark', 'Bookmark'],
    ['screenshot', 'Shot'],
  ];
  const hasSel = !!state.page?.selection?.text?.trim();
  return `<div class="kindtabs" role="tablist">${kinds
    .map(
      ([id, label]) =>
        `<button role="tab" data-kind="${id}" class="${state.kind === id ? 'on' : ''}" ${(id === 'selection' || id === 'highlight') && !hasSel ? 'disabled title="Select text on the page first"' : ''}>${label}</button>`,
    )
    .join('')}</div>`;
}

function placeOptions() {
  const folders = state.places?.folders ?? [];
  const projects = state.places?.projects ?? [];
  const def = state.places?.defaultFolder || 'Clippings';
  const rlPlace = resolveReadLaterPlace(state.places);
  const defaultLabel = state.readLater ? `${rlPlace.path} (Read Later)` : `${def} (default)`;
  let html = `<option value=""${state.placeValue === '' ? ' selected' : ''}>${esc(defaultLabel)}</option>`;
  if (folders.length) {
    html += `<optgroup label="Folders">${folders
      .map((f) => {
        const val = `folder:${f}`;
        return `<option value="${esc(val)}"${state.placeValue === val ? ' selected' : ''}>${esc(f)}</option>`;
      })
      .join('')}</optgroup>`;
  }
  if (projects.length) {
    html += `<optgroup label="Projects">${projects
      .map((p) => {
        const val = `project:${p.path}`;
        return `<option value="${esc(val)}"${state.placeValue === val ? ' selected' : ''}>${esc(p.name)}</option>`;
      })
      .join('')}</optgroup>`;
  }
  return html;
}

function kindHint() {
  if (state.kind === 'article') return 'The whole page as a clean article, with its pictures.';
  if (state.kind === 'highlight') return state.page?.selection?.text ? 'Saves ==highlighted text== with source link into your Highlights Library.' : 'Select text on the page first.';
  if (state.kind === 'selection') return state.page?.selection ? 'Only what is selected on the page.' : 'Select something on the page first.';
  if (state.kind === 'bookmark') return 'The title, link, summary and picture.';
  return 'A picture of the visible page.';
}

function captureFormValues() {
  const placeEl = document.getElementById('place');
  const tagsEl = document.getElementById('tags');
  const noteEl = document.getElementById('note');
  if (placeEl) state.placeValue = placeEl.value;
  if (tagsEl) state.tagsValue = tagsEl.value;
  if (noteEl) state.noteValue = noteEl.value;
}

function viewReady() {
  const title = state.page?.title || 'This page';
  const selText = state.page?.selection?.text?.trim() || '';
  const rlPlace = resolveReadLaterPlace(state.places);
  const clipLabel =
    state.kind === 'highlight'
      ? 'Clip highlight'
      : state.readLater
        ? `Save to Read Later`
        : state.kind === 'screenshot'
          ? 'Clip screenshot'
          : `Clip ${state.kind}`;

  app.innerHTML =
    `${head(state.status?.vault)}<div class="ptitle" title="${esc(title)}">${esc(title)}</div>${kindTabs()}` +
    `<p class="hint" style="margin:0 0 9px">${kindHint()}</p>` +
    `${state.kind === 'highlight' && selText ? `<div class="selpreview" title="${esc(selText)}">==${esc(selText)}==</div>` : ''}` +
    `<label class="toggle-row${state.readLater ? ' on' : ''}" for="read-later">` +
    `<span class="toggle-copy">` +
    `<span class="toggle-title">Read later <span class="toggle-pill">#${READ_LATER_TAG}</span></span>` +
    `<span class="toggle-sub">Files to ${esc(rlPlace.path)} with <code>read_later: true</code></span>` +
    `</span>` +
    `<input class="switch" type="checkbox" id="read-later"${state.readLater ? ' checked' : ''}>` +
    `</label>` +
    `<div class="frow"><label class="lbl" for="place">Put it in</label><select class="select" id="place">${placeOptions()}</select></div>` +
    `<div class="frow"><label class="lbl" for="tags">Tags</label><input class="input" id="tags" placeholder="reads, research" autocomplete="off" spellcheck="false" value="${esc(state.tagsValue)}"></div>` +
    `<div class="frow"><label class="lbl" for="note">Note</label><textarea class="area" id="note" rows="2" placeholder="Why this matters…">${esc(state.noteValue)}</textarea></div>` +
    `<div class="btnrow">` +
    `<button class="btn pri" id="clip">${esc(clipLabel)}</button>` +
    `${selText && state.kind !== 'highlight' ? `<button class="btn sec" id="clip-highlight" title="Save selected text as ==highlight== into Ironleaf Highlights Library">Clip highlight</button>` : ''}` +
    `</div>` +
    `${state.said ? `<p class="said ${state.said.tone}">${esc(state.said.words)}</p>` : ''}` +
    `${queuedLine()}`;

  app.querySelectorAll('[data-kind]').forEach((b) => {
    b.onclick = () => {
      captureFormValues();
      state.kind = b.dataset.kind;
      state.said = null;
      viewReady();
    };
  });
  const rlInput = document.getElementById('read-later');
  if (rlInput) {
    rlInput.onchange = () => {
      captureFormValues();
      state.readLater = rlInput.checked;
      state.said = null;
      viewReady();
    };
  }
  document.getElementById('clip').onclick = () => clip(state.kind);
  const hlBtn = document.getElementById('clip-highlight');
  if (hlBtn) hlBtn.onclick = () => clip('highlight');
  wireFlush();
}

async function clip(overrideKind = state.kind) {
  captureFormValues();
  const placeRaw = state.placeValue;
  const tags = state.tagsValue.split(',').map((t) => t.trim()).filter(Boolean);
  const note = state.noteValue.trim();
  const btn = document.getElementById('clip');
  const hlBtn = document.getElementById('clip-highlight');
  if (btn) btn.disabled = true;
  if (hlBtn) hlBtn.disabled = true;
  state.said = { tone: '', words: 'Clipping…' };
  const said = document.querySelector('.said');
  if (said) {
    said.className = 'said';
    said.textContent = 'Clipping…';
  }
  let place = null;
  if (placeRaw.startsWith('folder:')) place = { kind: 'folder', path: placeRaw.slice(7) };
  else if (placeRaw.startsWith('project:')) place = { kind: 'project', path: placeRaw.slice(8) };

  const res = await send({
    kind: 'clip',
    clip: {
      kind: overrideKind,
      place,
      tags,
      note,
      readLater: state.readLater,
    },
  });
  if (res?.done) {
    state.said = {
      tone: 'ok',
      words: `${res.done.words}${res.flushed ? ` ${res.flushed} waiting clip${res.flushed === 1 ? '' : 's'} sent too.` : ''}`,
    };
  } else if (res?.queued) {
    state.said = { tone: 'warn', words: 'Kept. It will send when Ironleaf runs.' };
    state.queued = res.waiting;
  } else {
    state.said = { tone: 'err', words: res?.error || 'The clip could not be saved. Try again.' };
    if (res?.code === 'unpaired' || res?.code === 'refused' || res?.code === 'off' || res?.code === 'not-running') {
      await boot();
      return;
    }
  }
  viewReady();
}

async function boot() {
  viewLoading();
  const res = await send({ kind: 'state' }).catch(() => null);
  if (!res) {
    viewClosed();
    return;
  }
  state.queued = res.queued ?? 0;
  if (!res.status) {
    if (res.code === 'off') viewOff();
    else viewClosed();
    return;
  }
  state.status = res.status;
  state.places = res.places;
  if (!res.status.enabled) {
    viewOff();
    return;
  }
  if (!res.status.paired) {
    viewPair();
    return;
  }
  const page = await send({ kind: 'page' }).catch(() => null);
  if (page?.page) {
    state.page = page.page;
    const hasSel = !!page.page.selection?.text?.trim();
    if ((state.kind === 'selection' || state.kind === 'highlight') && !hasSel) state.kind = 'article';
  } else {
    state.page = null;
  }
  state.said = page?.error && !page?.page ? { tone: 'err', words: page.error } : null;
  viewReady();
}

// Without the browser (screenshots): filled-in states from ?demo=ready|highlight|readlater|pair|offline.
function demo() {
  const which = query.get('demo') || 'ready';
  if (which === 'pair') {
    state.code = '';
    state.codeError = '';
    viewPair();
    return;
  }
  if (which === 'offline') {
    viewClosed();
    return;
  }
  state.status = { vault: 'Harbour Lane' };
  state.places = {
    defaultFolder: 'Clippings',
    folders: ['Clippings', 'Reading List', 'Inbox', 'Notes/Reading', 'Projects/Store Upgrade'],
    projects: [{ path: 'Projects/Store Upgrade/Store Upgrade.md', name: 'Store Upgrade' }],
  };
  state.page = {
    title: 'Harbour tunnel decision due before Christmas',
    selection: which === 'highlight' ? { text: 'Plain Markdown files outlive every proprietary workspace.', html: '' } : null,
  };
  state.kind = which === 'highlight' ? 'highlight' : 'article';
  state.readLater = which === 'readlater';
  state.queued = 1;
  viewReady();
}

if (hasExt && !query.has('demo')) void boot();
else demo();
