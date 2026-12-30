// Citations in notes (3.1 wave A, #22): typing [@ suggests works from the reference files in the notes folder; a
// citation reads as a quiet "(Smith 2020)" chip with a card on hover; a ```bibliography block lists every work the
// note cites, in Live Preview and Reading. src/shared/citations.ts reads the files; nothing is looked up on the web.

import { startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { Annotation, StateField, type EditorState, type Extension, type Range, type Text as DocText } from '@codemirror/state';
import { Decoration, EditorView, hoverTooltip, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { bibliography, bibParts, CITATION, libraryFrom, parseCitation, shortCite, type Reference } from '../../../shared/citations';
import { inRoom } from './room';
import { within } from './within';

let library: Map<string, Reference> = new Map();
/** Goes up whenever a work is added, dropped or edited, so a drawn bibliography knows to draw again. */
let libraryVersion = 0;
let librarySig = '[]';
/** Marks the step that redraws citations once the reference files are read. */
const libraryRead = Annotation.define<boolean>();
let loadedAt = 0;
let loading: Promise<Map<string, Reference>> | null = null;
const waiting = new Set<() => void>();

/** The works in the notes folder's reference files (read again when older than a quarter of a minute). */
export function loadLibrary(force = false): Promise<Map<string, Reference>> {
  if (!force && Date.now() - loadedAt < 15_000) return Promise.resolve(library);
  if (loading) return loading;
  loading = window.nv
    .citationFiles()
    .then(
      (files) => libraryFrom(files),
      () => new Map<string, Reference>(),
    )
    .then((lib) => {
      // An edited title or year counts as a change too, not only works added or dropped (3.1 review, 9 Dec 2026).
      const sig = JSON.stringify([...lib.values()]);
      const changed = sig !== librarySig;
      librarySig = sig;
      if (changed) libraryVersion++;
      library = lib;
      loadedAt = Date.now();
      loading = null;
      if (changed) for (const fn of waiting) fn();
      return lib;
    });
  return loading;
}

function onLibrary(fn: () => void): () => void {
  waiting.add(fn);
  return () => waiting.delete(fn);
}

/** [@ suggests works by key, author or title. */
export async function citeCompletions(context: CompletionContext): Promise<CompletionResult | null> {
  const m = context.matchBefore(/\[(?:[^\]\n]*;\s*)?@[\w:.#$%&+?<>~/-]*$/);
  if (!m) return null;
  const at = m.text.lastIndexOf('@');
  const typed = m.text.slice(at + 1).toLowerCase();
  const lib = await loadLibrary();
  if (!lib.size) {
    return { from: m.from + at + 1, options: [{ label: 'No reference files yet', detail: 'Put a .bib or references .json file in your notes', type: 'nv-new', apply: () => {} }], filter: false };
  }
  const options: Completion[] = [...lib.values()]
    .filter((r) => !typed || r.key.toLowerCase().includes(typed) || r.authors.some((a) => a.toLowerCase().includes(typed)) || r.title.toLowerCase().includes(typed))
    .slice(0, 60)
    .map((r) => ({
      label: r.key,
      detail: shortCite(r, r.key),
      info: r.title,
      type: 'nv-cite',
      apply: (view: EditorView, _c: Completion, from: number, to: number) => {
        const closed = view.state.sliceDoc(to, to + 1) === ']';
        const insert = closed ? r.key : `${r.key}]`;
        view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length + (closed ? 1 : 0) }, userEvent: 'input.complete' });
      },
    }));
  return { from: m.from + at + 1, options, filter: false };
}

/** A card about one work: who, when, what, where, and its link. */
export function citeCard(refs: (Reference | undefined)[], keys: string[]): HTMLElement {
  const card = document.createElement('div');
  card.className = 'nv-cite-card';
  keys.forEach((key, i) => {
    const r = refs[i];
    const item = document.createElement('div');
    item.className = 'nv-cite-item';
    if (!r) {
      item.innerHTML = '<span class="nv-cite-missing"></span>';
      (item.firstChild as HTMLElement).textContent = `@${key} isn’t in your reference files.`;
    } else {
      const p = bibParts(r);
      const title = document.createElement('div');
      title.className = 'nv-cite-title';
      title.textContent = r.title || r.key;
      const meta = document.createElement('div');
      meta.className = 'nv-cite-meta';
      meta.textContent = [p.authors, p.year].filter(Boolean).join(' · ');
      item.append(title, meta);
      if (p.container || p.rest) {
        const where = document.createElement('div');
        where.className = 'nv-cite-where';
        where.textContent = [p.container, p.rest].filter(Boolean).join(', ');
        item.append(where);
      }
      if (p.link) {
        const a = document.createElement('a');
        a.className = 'nv-cite-link';
        a.href = p.link;
        a.textContent = p.link.replace(/^https?:\/\//, '');
        a.target = '_blank';
        a.rel = 'noreferrer';
        item.append(a);
      }
    }
    card.appendChild(item);
  });
  return card;
}

/** A bibliography list for the works a text cites. */
export function bibliographyList(text: string, titled = false): HTMLElement {
  const box = document.createElement('div');
  box.className = 'nv-bib';
  box.setAttribute('contenteditable', 'false');
  // Its own small title, unless a heading right above already names it.
  if (!titled) {
    const head = document.createElement('div');
    head.className = 'nv-bib-head';
    head.textContent = 'References';
    box.appendChild(head);
  }
  const { refs, missing } = bibliography(text, library);
  if (!refs.length && !missing.length) {
    const p = document.createElement('p');
    p.className = 'nv-bib-empty';
    p.textContent = 'Cite a work with [@key] and it is listed here.';
    box.appendChild(p);
    return box;
  }
  const ol = document.createElement('ol');
  for (const r of refs) {
    const p = bibParts(r);
    const li = document.createElement('li');
    li.id = `ref-${r.key}`;
    const lead = document.createElement('span');
    lead.textContent = `${p.authors ? `${p.authors} ` : ''}(${p.year}). ${p.title ? `${p.title}. ` : ''}`;
    li.appendChild(lead);
    if (p.container) {
      const em = document.createElement('em');
      em.textContent = p.container;
      li.appendChild(em);
      li.append(p.rest ? `, ${p.rest}. ` : '. ');
    } else if (p.rest) li.append(`${p.rest}. `);
    if (p.link) {
      const a = document.createElement('a');
      a.href = p.link;
      a.textContent = p.link.replace(/^https?:\/\//, '');
      a.target = '_blank';
      a.rel = 'noreferrer';
      li.appendChild(a);
    }
    ol.appendChild(li);
  }
  box.appendChild(ol);
  if (missing.length) {
    const p = document.createElement('p');
    p.className = 'nv-bib-missing';
    p.textContent = `Not in your reference files: ${missing.map((k) => `@${k}`).join(', ')}`;
    box.appendChild(p);
  }
  return box;
}

class CiteWidget extends WidgetType {
  constructor(
    readonly words: string,
    readonly raw: string,
    readonly known: boolean,
  ) {
    super();
  }
  eq(other: CiteWidget) {
    return other.words === this.words && other.known === this.known;
  }
  toDOM() {
    const s = document.createElement('span');
    s.className = `nv-cite${this.known ? '' : ' is-missing'}`;
    s.dataset.cite = this.raw;
    s.textContent = `(${this.words})`;
    return s;
  }
  ignoreEvent() {
    return false;
  }
}

class BibWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly version: number,
    readonly titled: boolean,
  ) {
    super();
  }
  eq(other: BibWidget) {
    return other.text === this.text && other.version === this.version && other.titled === this.titled;
  }
  toDOM() {
    return inRoom(bibliographyList(this.text, this.titled));
  }
  ignoreEvent() {
    return false;
  }
}

const isLive = (state: EditorState) => state.facet(EditorView.editorAttributes).some((a) => typeof a === 'object' && typeof (a as { class?: unknown }).class === 'string' && (a as { class: string }).class.includes('cm-nv-live'));

function wordsOf(inner: string): { words: string; known: boolean } | null {
  const cites = parseCitation(inner);
  if (!cites.length) return null;
  return { words: cites.map((c) => shortCite(library.get(c.key), c.key, c.locator)).join('; '), known: cites.every((c) => library.has(c.key)) };
}

/** Whether a note has a bibliography block or a citation at all (3.1.1 speed): most notes have neither, and they skip the
 *  line-by-line walk, the whole-note copy and the reference files' read. */
const BIB_OPEN = /^\s*```bibliography\s*$/i;
function hasBibliography(doc: DocText): boolean {
  for (const line of doc.iterLines()) if (BIB_OPEN.test(line)) return true;
  return false;
}
function citesAnything(doc: DocText): boolean {
  for (const line of doc.iterLines()) if (line.includes('[@') || BIB_OPEN.test(line)) return true;
  return false;
}

function bibBlocks(state: EditorState): DecorationSet {
  const doc = state.doc;
  if (!hasBibliography(doc)) return Decoration.none;
  const out: Range<Decoration>[] = [];
  const text = (state.facet(within)?.note.state.doc ?? doc).toString();
  const sel = state.selection.main;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (!/^\s*```bibliography\s*$/i.test(line.text)) continue;
    let end = n + 1;
    while (end <= doc.lines && !/^\s*```\s*$/.test(doc.line(end).text)) end++;
    if (end > doc.lines) break;
    const last = doc.line(end);
    if (sel.from <= last.to && sel.to >= line.from) {
      n = end;
      continue;
    }
    let above = n - 1;
    while (above >= 1 && !doc.line(above).text.trim()) above--;
    const titled = above >= 1 && /^#{1,6}\s/.test(doc.line(above).text);
    out.push(Decoration.replace({ widget: new BibWidget(text.replace(/```[\s\S]*?```/g, ''), libraryVersion, titled), block: true }).range(line.from, last.to));
    n = end;
  }
  return Decoration.set(out, true);
}

export function citations(): Extension {
  const bib = StateField.define<DecorationSet>({
    create: (state) => (isLive(state) ? bibBlocks(state) : Decoration.none),
    update: (value, tr) => (tr.docChanged || tr.selection || tr.reconfigured || tr.effects.length || tr.annotation(libraryRead) ? (isLive(tr.state) ? bibBlocks(tr.state) : Decoration.none) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
  const chips = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private off: () => void;
      constructor(readonly view: EditorView) {
        this.decorations = this.build(view);
        // The works read in (or changed): drawn again with their names.
        this.off = onLibrary(() => queueMicrotask(() => {
          if (view.dom.isConnected) view.dispatch({ annotations: libraryRead.of(true) });
        }));
        // The reference files are read when the note cites something (or gains a citation), not for every note opened:
        // reading them walks the whole notes folder (3.1.1 speed). Typing "[@" asks for them through the suggestions.
        this.asked = citesAnything(view.state.doc);
        if (this.asked) void loadLibrary();
      }
      private asked = false;
      update(u: ViewUpdate) {
        if (!this.asked && u.docChanged) {
          // Only the lines just typed in are looked at, so a keystroke never walks the whole note.
          u.changes.iterChangedRanges((_fa, _ta, from, to) => {
            if (this.asked) return;
            const a = u.state.doc.lineAt(from);
            const text = u.state.doc.sliceString(a.from, u.state.doc.lineAt(to).to);
            if (text.includes('[@') || /^\s*```bibliography/im.test(text)) this.asked = true;
          });
          if (this.asked) void loadLibrary();
        }
        if (u.docChanged || u.viewportChanged || u.selectionSet || u.transactions.some((t) => t.reconfigured || t.annotation(libraryRead))) this.decorations = this.build(u.view);
      }
      build(view: EditorView): DecorationSet {
        if (!isLive(view.state)) return Decoration.none;
        const out: Range<Decoration>[] = [];
        const sel = view.state.selection.main;
        for (const { from, to } of view.visibleRanges) {
          const text = view.state.sliceDoc(from, to);
          for (const m of text.matchAll(CITATION)) {
            const a = from + m.index!;
            const b = a + m[0].length;
            const w = wordsOf(m[1]);
            if (!w || (sel.from <= b && sel.to >= a)) continue;
            out.push(Decoration.replace({ widget: new CiteWidget(w.words, m[1], w.known) }).range(a, b));
          }
        }
        return Decoration.set(out, true);
      }
      destroy() {
        this.off();
      }
    },
    { decorations: (v) => v.decorations },
  );
  const hover = hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    for (const m of line.text.matchAll(CITATION)) {
      const a = line.from + m.index!;
      const b = a + m[0].length;
      if (pos < a || pos > b) continue;
      const cites = parseCitation(m[1]);
      if (!cites.length) return null;
      return { pos: a, end: b, above: true, create: () => ({ dom: citeCard(cites.map((c) => library.get(c.key)), cites.map((c) => c.key)) }) };
    }
    return null;
  });
  return [bib, chips, hover];
}

/** Starts a citation at the cursor and opens the suggestions. */
export function startCitation(view: EditorView): void {
  const head = view.state.selection.main.head;
  view.dispatch({ changes: { from: head, insert: '[@]' }, selection: { anchor: head + 2 } });
  void loadLibrary(true).then(() => startCompletion(view));
}

/** A References heading and a bibliography block at the end of the note. */
export function insertBibliography(view: EditorView): void {
  const doc = view.state.doc;
  if (/```bibliography/i.test(doc.toString())) {
    const at = doc.toString().search(/```bibliography/i);
    view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
    return;
  }
  const end = doc.length;
  const gap = doc.toString().endsWith('\n\n') ? '' : doc.toString().endsWith('\n') ? '\n' : '\n\n';
  const insert = `${gap}## References\n\n\`\`\`bibliography\n\`\`\`\n`;
  view.dispatch({ changes: { from: end, insert }, scrollIntoView: true });
  void loadLibrary(true);
}

/** Reading: citations become chips with a card on hover, and a bibliography block its list. */
export async function hydrateCitations(root: HTMLElement): Promise<void> {
  // A card left from the last Reading draw (its chip went without a mouseleave) goes with it.
  document.querySelectorAll('.nv-cite-card.is-floating').forEach((c) => c.remove());
  const blocks = root.querySelectorAll<HTMLElement>('pre[data-lang="bibliography"]');
  const text = root.textContent ?? '';
  if (!blocks.length && !text.includes('[@')) return;
  await loadLibrary();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n as Text).data.includes('[@') && !n.parentElement?.closest('code, pre, .nv-cite')) hits.push(n as Text);
  for (const node of hits) {
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of node.data.matchAll(CITATION)) {
      const w = wordsOf(m[1]);
      if (!w) continue;
      frag.append(node.data.slice(last, m.index));
      const chip = new CiteWidget(w.words, m[1], w.known).toDOM();
      const cites = parseCitation(m[1]);
      chip.tabIndex = 0;
      let card: HTMLElement | null = null;
      // The chip can leave the page under the pointer (another note, edit mode) with no mouseleave or blur: the card
      // goes on the next move or key once its chip isn't on the page (3.1 review, 9 Dec 2026).
      const sweep = () => {
        if (!chip.isConnected) hide();
      };
      const show = () => {
        if (card) return;
        document.addEventListener('mouseover', sweep, true);
        document.addEventListener('keydown', sweep, true);
        card = citeCard(cites.map((c) => library.get(c.key)), cites.map((c) => c.key));
        card.classList.add('is-floating');
        const r = chip.getBoundingClientRect();
        card.style.left = `${Math.round(r.left)}px`;
        card.style.top = `${Math.round(r.bottom + 6)}px`;
        document.body.appendChild(card);
      };
      const hide = () => {
        card?.remove();
        card = null;
        document.removeEventListener('mouseover', sweep, true);
        document.removeEventListener('keydown', sweep, true);
      };
      chip.addEventListener('mouseenter', show);
      chip.addEventListener('mouseleave', hide);
      chip.addEventListener('focus', show);
      chip.addEventListener('blur', hide);
      frag.append(chip);
      last = m.index! + m[0].length;
    }
    frag.append(node.data.slice(last));
    node.replaceWith(frag);
  }
  blocks.forEach((pre) => {
    const block = pre.closest('.code-block') ?? pre;
    block.replaceWith(bibliographyList(text, /^H[1-6]$/.test(block.previousElementSibling?.tagName ?? '')));
  });
}
