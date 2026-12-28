// Ironleaf Clipper popup: clip articles, highlights, selections, bookmarks, read-later items and screenshots.
// States: loading, Ironleaf closed, clipper off, pairing, and ready. Works in Chrome, Edge, and Firefox MV3.
// Plain words throughout; nothing here reaches past the person's own PC and active tab.
import { resolveReadLaterPlace } from './format.js';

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

const LEAF =
  '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M50.56 195.34L13.24 232.66L23.34 242.76L60.66 205.44Z"/>' +
  '<path d="M42.44 213.56C50.01 126.96 8.00 42.08 99.52 24.76L174.36 10.60L159.94 86.84L72.95 173.83L82.17 183.05L169.16 96.06L245.40 81.64L231.24 156.48C213.92 248.00 129.04 205.99 42.44 213.56Z"/>' +
  '<path d="M188.13 8.00L248.00 67.87L174.16 81.84Z"/></svg>';

const top = (vault) => `<div class="top">${LEAF}<span>${vault ? `To ${esc(vault)}` : 'Ironleaf'}</span></div>`;

function waiting() {
  if (!state.queued) return '';
  const one = state.queued === 1;
  return `<div class="waiting"><span>${state.queued} ${one ? 'clip is' : 'clips are'} waiting for Ironleaf.</span><button type="button" class="link" id="flush">Send now</button></div>`;
}

function wireFlush() {
  const flush = document.getElementById('flush');
  if (flush) flush.onclick = () => send({ kind: 'flush' }).then(boot);
}

/** A page with one thing to say, and one thing to press. */
function plain(title, words, again = true) {
  app.innerHTML =
    `${top()}<div class="big"><h1>${title}</h1><p class="words">${words}</p>` +
    `${again ? '<div class="go"><button type="button" class="btn" id="retry">Try again</button></div>' : ''}</div>${waiting()}`;
  if (again) document.getElementById('retry').onclick = boot;
  wireFlush();
}

const viewLoading = () => plain('Finding Ironleaf…', 'It is on this PC, so this takes a moment.', false);
const viewClosed = () => plain('Ironleaf isn’t open', 'Open it and try again. Anything you clip while it is closed is kept, and goes in when it opens.');
const viewOff = () => plain('The web clipper is off', 'Switch it on in Ironleaf: Settings, then Capture. Then come back.');

function viewPair() {
  app.innerHTML =
    `${top()}<div class="big"><h1>Pair this browser</h1>` +
    `<p class="words">In Ironleaf, open Settings, then <b>Capture</b>, and type the pairing code from there. Once is enough.</p>` +
    `<input class="box code" id="code" aria-label="Pairing code" maxlength="9" placeholder="XXXX XXXX" autocomplete="off" spellcheck="false" value="${esc(state.code)}">` +
    `${state.codeError ? `<p class="said" data-tone="err" role="alert">${esc(state.codeError)}</p>` : ''}` +
    `<div class="go"><button type="button" class="btn" id="pair">Pair</button></div></div>${waiting()}`;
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
  state.codeError = res?.error || 'That code isn’t right. Check it in Ironleaf, under Settings, then Capture.';
  viewPair();
}

/** What can be taken from a page: its name on the tab, and what pressing the button says. */
const KINDS = {
  article: { tab: 'Article', go: 'Clip the article', say: 'The whole page as a clean note, with its pictures.' },
  highlight: { tab: 'Highlight', go: 'Clip the highlight', say: 'The words you picked, with a link back.' },
  selection: { tab: 'Selection', go: 'Clip the selection', say: 'Only what is selected on the page.' },
  bookmark: { tab: 'Bookmark', go: 'Clip the bookmark', say: 'The name, the link, what it is about and its picture.' },
  screenshot: { tab: 'Picture', go: 'Clip the picture', say: 'A picture of the page as you see it now.' },
};

function kindTabs() {
  const hasSel = !!state.page?.selection?.text?.trim();
  return `<div class="kinds" role="group" aria-label="What to clip">${Object.entries(KINDS)
    .map(([id, { tab }]) => {
      const off = (id === 'selection' || id === 'highlight') && !hasSel;
      return `<button type="button" data-kind="${id}" aria-pressed="${state.kind === id}"${off ? ' disabled title="Select some words on the page first"' : ''}>${tab}</button>`;
    })
    .join('')}</div>`;
}

function placeOptions() {
  const folders = state.places?.folders ?? [];
  const projects = state.places?.projects ?? [];
  const def = state.places?.defaultFolder || 'Clippings';
  const rlPlace = resolveReadLaterPlace(state.places);
  const defaultLabel = state.readLater ? rlPlace.path : def;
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

function captureFormValues() {
  const placeEl = document.getElementById('place');
  const tagsEl = document.getElementById('tags');
  const noteEl = document.getElementById('note');
  if (placeEl) state.placeValue = placeEl.value;
  if (tagsEl) state.tagsValue = tagsEl.value;
  if (noteEl) state.noteValue = noteEl.value;
}

/** The page, what to take from it, and where it goes. `on` keeps the keyboard where it was when this is drawn again. */
function viewReady(on = '') {
  const title = state.page?.title || 'This page';
  const picked = state.page?.selection?.text?.trim() || '';
  const kind = KINDS[state.kind];
  app.innerHTML =
    `${top(state.status?.vault)}<h1 title="${esc(title)}">${esc(title)}</h1>${kindTabs()}<p class="say">${kind.say}</p>` +
    `${state.kind === 'highlight' && picked ? `<p class="picked"><mark>${esc(picked)}</mark></p>` : ''}` +
    `<div class="row"><label for="place">Put it in</label><select class="box" id="place">${placeOptions()}</select></div>` +
    `<div class="row"><label for="tags">Tags</label><input class="box" id="tags" placeholder="reads, research" autocomplete="off" spellcheck="false" value="${esc(state.tagsValue)}"></div>` +
    `<div class="row"><label for="note">Your note</label><textarea class="box" id="note" rows="2" placeholder="Why it matters">${esc(state.noteValue)}</textarea></div>` +
    `<label class="tick" for="read-later"><input type="checkbox" id="read-later"${state.readLater ? ' checked' : ''}><b>Read it later</b>` +
    `<small>It goes in ${esc(resolveReadLaterPlace(state.places).path)}.</small></label>` +
    `<div class="go"><button type="button" class="btn" id="clip">${kind.go}</button>` +
    `${picked && state.kind !== 'highlight' ? '<button type="button" class="link" id="clip-highlight">Clip the highlight</button>' : ''}</div>` +
    `<div aria-live="polite">${state.said ? `<p class="said" data-tone="${state.said.tone}">${esc(state.said.words)}</p>` : ''}</div>${waiting()}`;

  for (const b of app.querySelectorAll('[data-kind]')) {
    b.onclick = () => {
      captureFormValues();
      state.kind = b.dataset.kind;
      state.said = null;
      viewReady(`[data-kind="${b.dataset.kind}"]`);
    };
  }
  const later = document.getElementById('read-later');
  later.onchange = () => {
    captureFormValues();
    state.readLater = later.checked;
    state.said = null;
    viewReady('#read-later');
  };
  document.getElementById('clip').onclick = () => clip(state.kind);
  const highlight = document.getElementById('clip-highlight');
  if (highlight) highlight.onclick = () => clip('highlight');
  wireFlush();
  if (on) app.querySelector(on)?.focus();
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
  app.querySelector('[aria-live]').innerHTML = '<p class="said">Clipping…</p>';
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
    state.said = { tone: 'warn', words: 'Kept. It goes in when Ironleaf opens.' };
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
  state.status = { vault: 'Saltbush Roasters' };
  state.places = {
    defaultFolder: 'Clippings',
    folders: ['Clippings', 'Reading List', 'Inbox', 'Notes/Reading', 'Projects/Winter blend launch'],
    projects: [{ path: 'Projects/Winter blend launch.md', name: 'Winter blend launch' }],
  };
  state.page = {
    title: 'How a slower first crack changes the cup',
    selection: which === 'highlight' ? { text: 'Stretch the middle of the roast and the sugars have time to catch up.', html: '' } : null,
  };
  state.kind = which === 'highlight' ? 'highlight' : 'article';
  state.readLater = which === 'readlater';
  state.queued = 1;
  viewReady();
}

if (hasExt && !query.has('demo')) void boot();
else demo();
