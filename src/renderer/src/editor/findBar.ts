// Finding in the open note: a line at the top of its sheet. It finds as you type and says which of how many it is on; a
// second line under it replaces.

import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, SearchQuery, setSearchQuery } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers, type Panel, type ViewUpdate } from '@codemirror/view';
import { iconMarkup, type IconName } from '../components/Icon';
import { isBoxLine } from '../../../shared/free-page';
import { wordsFrom } from './propsGuard';

/** Counted no further than this: past it, how many there are is no help. */
const MANY = 999;
const swaps = new WeakMap<Element, () => void>();

/** Only what a person can see is found: not a word of the properties while they are put away over the note, nor of the line
 *  that says where a box stands on a free page. */
const inSight = (_words: string, state: EditorState, from: number) => from >= wordsFrom(state) && !isBoxLine(state.doc.lineAt(from).text);

function tally(view: EditorView, query: SearchQuery): { at: number; of: number } {
  let of = 0;
  let at = 0;
  if (!query.valid) return { at, of };
  const { from, to } = view.state.selection.main;
  const found = query.getCursor(view.state);
  for (let m = found.next(); !m.done && of < MANY; m = found.next()) {
    of++;
    if (m.value.from === from && m.value.to === to) at = of;
  }
  return { at, of };
}

function button(name: string, words: string, run: () => void, icon?: IconName): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.name = name;
  if (icon) {
    b.innerHTML = iconMarkup(icon, 16);
    b.setAttribute('aria-label', words);
    b.title = words;
  } else b.textContent = words;
  b.addEventListener('click', run);
  return b;
}

function box(name: string, words: string): HTMLInputElement {
  const i = document.createElement('input');
  i.name = name;
  i.placeholder = words;
  i.setAttribute('aria-label', words);
  i.spellcheck = false;
  i.autocomplete = 'off';
  return i;
}

function findBar(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'n-find cm-search';
  dom.setAttribute('role', 'search');
  const looking = box('search', 'Find in this note');
  looking.setAttribute('main-field', 'true');
  const swap = box('replace', 'Replace with');
  const count = document.createElement('output');
  let query = getSearchQuery(view.state);
  let from = view.state.selection.main.from;

  const ways = { caseSensitive: button('case', 'Match case', () => flip('caseSensitive')), wholeWord: button('word', 'Whole words', () => flip('wholeWord')), regexp: button('re', 'Pattern', () => flip('regexp')) };
  ways.regexp.title = 'Find by a regular expression';
  const put = (o: Partial<{ caseSensitive: boolean; wholeWord: boolean; regexp: boolean }> = {}, go = true) => {
    const now = { caseSensitive: query.caseSensitive, wholeWord: query.wholeWord, regexp: query.regexp, ...o };
    const next = new SearchQuery({ search: looking.value, replace: swap.value, ...now, literal: !now.regexp, test: inSight });
    if (next.eq(query)) return;
    view.dispatch({ effects: setSearchQuery.of(next) });
    // The first one from where the looking began, shown without taking the keys from this box.
    if (!go || !next.valid) return;
    const first = next.getCursor(view.state, from).next();
    const m = first.done ? next.getCursor(view.state).next() : first;
    if (!m.done) view.dispatch({ selection: { anchor: m.value.from, head: m.value.to }, effects: EditorView.scrollIntoView(m.value.from, { y: 'center' }), userEvent: 'select.search' });
  };
  const flip = (what: keyof typeof ways) => (put({ [what]: !query[what] }), looking.focus());
  const step = (back: boolean) => {
    (back ? findPrevious : findNext)(view);
    from = view.state.selection.main.from;
  };

  const swapOne = button('replaceOne', 'Replace', () => replaceNext(view));
  const swapAll = button('replaceAll', 'Replace all', () => replaceAll(view));

  const say = () => {
    const { at, of } = tally(view, query);
    const all = of >= MANY ? `${MANY}+` : String(of);
    count.textContent = !looking.value ? '' : !query.valid ? 'Not a pattern' : !of ? 'None' : at ? `${at} of ${all}` : all;
    dom.toggleAttribute('data-none', !!looking.value && !of);
    swapAll.disabled = swapOne.disabled = !of;
    swapAll.textContent = of > 1 ? `Replace all ${all}` : 'Replace all';
    for (const [k, b] of Object.entries(ways)) b.setAttribute('aria-pressed', String(!!query[k as keyof typeof ways]));
  };

  const label = (input: HTMLInputElement, ...more: Element[]) => {
    const l = document.createElement('label');
    l.append(input, ...more);
    return l;
  };
  const row = (...of: Element[]) => {
    const r = document.createElement('div');
    r.append(...of);
    return r;
  };
  const second = row(label(swap), swapOne, swapAll);
  second.hidden = true;
  const more = button('swap', 'Replace', () => open(!!second.hidden));
  const open = (yes: boolean) => {
    second.hidden = !yes;
    more.setAttribute('aria-expanded', String(yes));
    (yes && looking.value ? swap : looking).focus();
  };
  more.setAttribute('aria-expanded', 'false');
  swaps.set(dom, () => open(true));
  const kinds = document.createElement('span');
  kinds.append(...Object.values(ways));
  const first = row(label(looking, count), button('previous', 'The one before', () => step(true), 'chevronUp'), button('next', 'The next one', () => step(false), 'chevronDown'), kinds);
  if (!view.state.facet(EditorState.readOnly)) first.append(more);
  first.append(button('close', 'Close', () => closeSearchPanel(view), 'close'));
  dom.append(first, second);

  looking.addEventListener('input', () => put());
  swap.addEventListener('input', () => put({}, false));
  dom.addEventListener('keydown', (e) => {
    if (runScopeHandlers(view, e, 'search-panel')) e.preventDefault();
    else if (e.key === 'Enter' && !e.isComposing && e.target === looking) (e.preventDefault(), step(e.shiftKey));
    else if (e.key === 'Enter' && !e.isComposing && e.target === swap) (e.preventDefault(), replaceNext(view));
  });
  looking.value = query.search;
  swap.value = query.replace;
  say();
  return {
    dom,
    top: true,
    mount: () => {
      looking.select();
      queueMicrotask(() => view.dom.isConnected && put({}, false));
    },
    update: (u: ViewUpdate) => {
      const now = getSearchQuery(u.state);
      if (!now.eq(query)) {
        query = now;
        if (looking.value !== now.search) looking.value = now.search;
        if (swap.value !== now.replace) swap.value = now.replace;
        if (now.test !== inSight) queueMicrotask(() => view.dom.isConnected && put({}, false));
        say();
      } else if (u.docChanged || u.selectionSet) say();
    },
  };
}

export const findExtension = (): Extension => [search({ top: true, literal: true, createPanel: findBar }), EditorState.phrases.of({ go: 'Go' })];

/** Opens it, on the line that replaces when that was asked for. */
export function openFind(view: EditorView, replace = false): boolean {
  openSearchPanel(view);
  if (replace) requestAnimationFrame(() => swaps.get(view.dom.querySelector('.n-find')!)?.());
  return true;
}
