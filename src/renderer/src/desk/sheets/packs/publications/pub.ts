// Publications in the window: what the engine holds (src/main/publications.ts), which publication is shown, and the one
// way a change is made and said.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { EditionDetail, EditionView, PubState } from '../../../../../../main/publications';
import { productionStages, type Assignment, type ProductionStage } from '../../../../../../shared/dashboard-workflows';
import type { ItemInput, Section } from '../../../../../../shared/publications';
import { errorMessage } from '../../../../lib/errors';
import { moduleChanged, useModuleTick } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import type { Stands } from '../../../kit/figures';
import { openRecord } from '../ph';

export type Cur = NonNullable<PubState['current']>;

// Which publication is shown, kept while the page moves between its parts.
let chosen = '';
const listeners = new Set<() => void>();
export function choose(pub: string): void {
  chosen = pub;
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export function usePub(): { state: PubState | null; failed: string } {
  const tick = useModuleTick();
  const revision = useApp((s) => s.revision);
  const pub = useSyncExternalStore(subscribe, () => chosen);
  const [state, setState] = useState<PubState | null>(null);
  const [failed, setFailed] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () =>
      void window.nv.pub.state(pub || undefined).then(
        (s) => {
          if (!live) return;
          setState(s);
          setFailed('');
          if (s.current) chosen = s.current.pub.path;
        },
        (err) => live && setFailed(errorMessage(err)),
      );
    const t = setTimeout(read, state ? 150 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, revision, again, pub]);
  useEffect(() => window.nv.modules.onChanged((m) => m === 'publications' && setAgain((x) => x + 1)), []);
  return { state, failed };
}

export function useEdition(rel: string): { detail: EditionDetail | null; failed: string } {
  const tick = useModuleTick();
  const revision = useApp((s) => s.revision);
  const [got, setGot] = useState<{ rel: string; detail: EditionDetail | null; failed: string }>({ rel: '', detail: null, failed: '' });
  useEffect(() => {
    if (!rel) return;
    let live = true;
    void window.nv.pub.edition(rel).then(
      (detail) => live && setGot({ rel, detail, failed: '' }),
      (err) => live && setGot({ rel, detail: null, failed: errorMessage(err) }),
    );
    return () => void (live = false);
  }, [rel, tick, revision]);
  return useMemo(() => (got.rel === rel ? got : { detail: null, failed: '' }), [got, rel]);
}

/** Who has each piece, how far along it is and when it is needed (kept in the edition's note). */
export function useStages(rel: string): Record<string, Assignment> {
  const tick = useModuleTick();
  const revision = useApp((s) => s.revision);
  const [who, setWho] = useState<Record<string, Assignment>>({});
  useEffect(() => {
    let live = true;
    window.nv.pub.production(rel).then((b) => live && setWho(Object.fromEntries((b?.[0]?.pieces ?? []).map((p) => [p.id, p]))), () => undefined);
    return () => void (live = false);
  }, [rel, tick, revision]);
  return who;
}
export const STAGE: Record<ProductionStage, Stands> = { Draft: 'none', Review: 'ok', Ready: 'done' };

/** A change made, said, and the page read again. */
export async function act<T>(run: () => Promise<T>, said?: string | ((v: T) => string)): Promise<T | undefined> {
  try {
    const v = await run();
    moduleChanged();
    if (said) toast(typeof said === 'function' ? said(v) : said);
    return v;
  } catch (err) {
    showError(err);
    return undefined;
  }
}

/** Who has a piece of an edition, how far along it is, and the day it is needed. */
export function askWho(edition: string, piece: string, title: string, now?: Assignment): void {
  openRecordForm({
    title,
    icon: 'person',
    line: 'Who has this piece, how far along it is, and the day it is needed.',
    ok: 'Save',
    fields: [
      { key: 'stage', label: 'Up to', kind: 'segment', options: [...productionStages], value: now?.stage },
      { key: 'owner', label: 'Who has it', kind: 'text', value: now?.owner },
      { key: 'deadline', label: 'Needed by', kind: 'date', value: now?.deadline },
    ],
    submit: async (v) => void (await act(() => window.nv.pub.assign({ edition, piece, stage: valueWords(v, 'stage') as Assignment['stage'], owner: valueWords(v, 'owner'), deadline: valueWords(v, 'deadline') }))),
  });
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ── Editions ──

export const openEdition = (path: string) => openRecord('publications', 'edition', path);
export const editionPdf = (e: EditionView) => e.pdf.split('/').pop() ?? '';
/** Its day has passed and it never went out. */
export const isLate = (e: EditionView, today: string) => !!e.date && e.date < today && !e.preview && !isOut(e);
export const isOut = (e: EditionView) => e.status === 'Delivered' || e.status === 'Printed';
const SENT: [RegExp, string][] = [[/^Email: Sent/, 'Emailed'], [/^Telegram: Sent/, 'Sent on Telegram']];
/** How an edition stands, in a word or two with its mark. */
export function stands(e: EditionView, today: string): { tone: Stands; words: string } {
  if (isLate(e, today)) return { tone: 'bad', words: 'Never went out' };
  if (e.status === 'Printed') return { tone: 'done', words: 'Printed' };
  if (e.status === 'Delivered') return { tone: 'done', words: SENT.find(([is]) => is.test(e.delivered))?.[1] ?? 'Sent' };
  if (/: Not /.test(e.delivered)) return { tone: 'bad', words: 'Not sent' };
  if (e.preview) return { tone: 'none', words: 'A preview' };
  return e.status === 'Built' ? { tone: 'ok', words: 'PDF built' } : { tone: 'none', words: 'Draft' };
}
/** The edition being worked on: the next one due, else the newest that hasn't gone out. */
export const workingOn = (cur: Cur): EditionView | undefined => cur.next?.edition ?? cur.editions.find((e) => !e.preview && !isOut(e));

export async function startEdition(cur: Cur, copyFrom?: string): Promise<void> {
  const today = todayIso();
  const there = copyFrom ? undefined : cur.next ? cur.next.edition : cur.editions.find((e) => e.date === today && !e.preview);
  const rel = there?.path ?? (await act(() => window.nv.pub.newEdition(cur.pub.path, copyFrom ? { copyFrom } : {}), copyFrom ? 'Started the next edition with this one’s regular pieces.' : (r) => `Started ${r.split('/').pop()?.replace(/\.md$/, '')}.`));
  if (rel) openEdition(rel);
}

/** An edition's pieces as its note keeps them. */
const key = (path: string) => path.replace(/\.md$/i, '');
type Shape = { name: string; items: string[] }[];
export const shapeOf = (d: EditionDetail): Shape => d.sections.map((s) => ({ name: s.name, items: s.items.map((i) => key(i.path)) }));

/** Puts pieces in a section, moving any that are elsewhere in the edition. `before`: the piece they go in front of. */
export function placed(shape: Shape, to: string, paths: string[], before?: string): Shape {
  const moving = paths.map(key);
  const next = shape.map((s) => ({ ...s, items: s.items.filter((x) => !moving.includes(x)) }));
  const into = next.find((s) => s.name === to) ?? next.at(-1);
  if (!into) return shape;
  const at = before ? into.items.indexOf(key(before)) : -1;
  into.items.splice(at < 0 ? into.items.length : at, 0, ...moving);
  return next;
}
/** Keeps a new piece. An edition's note is where its pieces live, by day, so one written for an edition takes its day. */
export async function keepPiece(cur: Cur, piece: Partial<ItemInput> & { headline: string; section: string }, into?: EditionView): Promise<boolean> {
  const rel = await act(() => window.nv.pub.addItem(cur.pub.path, into?.date ? { ...piece, date: into.date } : piece), into ? `Kept “${piece.headline.trim()}” in ${into.label}.` : `Kept “${piece.headline.trim()}”.`);
  if (rel && into && !key(rel).startsWith(key(into.path))) await act(async () => window.nv.pub.setEdition(into.path, { sections: placed(shapeOf(await window.nv.pub.edition(into.path)), piece.section, [rel]) }));
  return !!rel;
}
export const without = (shape: Shape, path: string): Shape => shape.map((s) => ({ ...s, items: s.items.filter((x) => x !== key(path)) }));

export const saveSections = (cur: Cur, sections: Section[], said = 'Sections saved in the publication’s note.') => act(() => window.nv.pub.sections(cur.pub.path, sections), said);
export const roundTenth = (n: number) => Math.round(n * 10) / 10;
export const counted = (n: number, one: string) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : `${one}s`}`;
export const pagesWords = (n: number) => (n === 0.5 ? 'half a page' : `${n} ${n === 1 ? 'page' : 'pages'}`);
