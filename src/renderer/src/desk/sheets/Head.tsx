// Empty your head: a page to type on, a line for each thing, and beside each line what it is and where it will go, told as
// it is typed. Nothing is written into a note until it is asked for; then all of it is, in one step with one Undo.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { isFinished } from '../../../../shared/finished';
import { soonDay } from '../../../../shared/ahead';
import { sortHead, whereOf, whereWords, type HeadContext, type HeadHomes, type HeadItem, type HeadKind, type HeadPlace, type HeadSaid } from '../../../../shared/head';
import { isPrivatePath } from '../../../../shared/private';
import { isProjectProps } from '../../../../shared/project-file';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import { today } from '../../parts/days/known';
import { askedToStop } from '../../lib/errors';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { clockOf, Tally } from '../kit/figures';
import { Btn, Key, Part, SheetPage } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { dayTyped, typedDay } from '../work/plan';
import { KINDS } from './head/kinds';
import { isPersonCard } from './inbox/where';

const DATED: readonly HeadKind[] = ['task', 'event', 'ask', 'waiting'];
/** What the empty page shows of itself. */
const SHOWS = ['ring the bank about the card terminals by Friday', 'milk, eggs and coffee filters', 'dentist Thursday 3pm', 'what if we opened late once a month'];

interface Row {
  id: number;
  text: string;
  said?: HeadSaid;
}
const KEPT = 'nv:head';
let lastId = 0;
const row = (text = '', said?: HeadSaid): Row => ({ id: ++lastId, text, ...(said && { said }) });
const readKept = (): Row[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? '[]') as { text?: unknown; said?: HeadSaid }[];
    const rows = Array.isArray(kept) ? kept.filter((r) => typeof r?.text === 'string').flatMap((r) => String(r.text).split('\n').map((t) => row(t, r.said))) : [];
    return rows.length ? rows : [row()];
  } catch {
    return [row()];
  }
};

/** What the notes hold that a line may name. */
function useKnown(): HeadContext {
  const notes = useApp((s) => s.notes);
  const now = today();
  return useMemo(() => {
    const seen = notes.filter((n) => !isPrivatePath(n.path));
    const byName = new Map(seen.map((n) => [n.title.toLowerCase(), n.path]));
    return {
      today: new Date(),
      projects: seen.filter((n) => isProjectProps(n.props) && !isFinished(n.props?.status)).map((n) => ({ path: n.path, name: n.label || n.title, people: [] as string[], tags: n.tags, modified: n.mtime })),
      people: seen.filter((n) => isPersonCard(n.props?.type)).map((n) => ({ name: n.title, path: n.path, names: [...n.aliases, ...(n.title.includes(' ') ? [n.title.split(' ')[0]] : [])] })),
      resolve: (t: string) => byName.get(t.toLowerCase()) ?? null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, now]);
}

export function HeadSheet({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const withAi = useApp((s) => s.settings?.ai.ready !== false);
  const [ai, setAi] = useState<{ busy: boolean; said: string; was?: Row[]; /** What each line it changed was before. */ changed?: ReadonlyMap<number, string> }>({ busy: false, said: '' });
  const [rows, setRows] = useState<Row[]>(readKept);
  const [homes, setHomes] = useState<HeadHomes | null>(null);
  const [busy, setBusy] = useState(false);
  const [put, setPut] = useState<{ words: string; places: { path: string; name: string; n: number }[] } | null>(null);
  const [only, setOnly] = useState<HeadKind | ''>('');
  const boxes = useRef(new Map<number, HTMLTextAreaElement>());
  const goTo = useRef<{ id: number; at: number } | null>(null);
  const known = useKnown();
  const rowsNow = useRef(rows);
  rowsNow.current = rows;

  useEffect(() => void window.nv.head.homes().then(setHomes, () => undefined), [known]);
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEPT, JSON.stringify(rows.map(({ text, said }) => ({ text, said })))), 250);
    return () => clearTimeout(t);
  }, [rows]);
  useEffect(() => boxes.current.get(rows.at(-1)!.id)?.focus({ preventScroll: true }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const to = goTo.current;
    const el = to && boxes.current.get(to.id);
    if (!el) return;
    goTo.current = null;
    el.focus();
    el.setSelectionRange(to.at, to.at);
  }, [rows]);

  const sorted = useMemo(() => sortHead(rows.map((r) => r.text).join('\n'), known, new Map(rows.flatMap((r, i) => (r.said ? [[i, r.said]] : [])))), [rows, known]);
  const byLine = new Map(sorted.items.map((i) => [i.line, i]));
  const heads = new Map(sorted.headings.map((h) => [h.line, h]));
  const { items } = sorted;
  const count = (k: HeadKind) => items.reduce((n, i) => n + (i.kind !== k ? 0 : i.things?.length ?? 1), 0);
  const kinds = KINDS.filter((k) => count(k.id));

  /** The AI's word on the lines nobody has said themselves: what it calls differently is changed, all at once, with a way back. */
  const check = async () => {
    const of = items.filter((i) => !rows[i.line].said);
    if (ai.busy || !of.length) return;
    setAi({ busy: true, said: '' });
    try {
      const told = await window.nv.head.check(of.map((i) => ({ line: i.line, text: rows[i.line].text })));
      const asked = new Map(of.map((i) => [rows[i.line].id, { i, said: told[i.line], text: rows[i.line].text }]));
      const now = rowsNow.current;
      const changed = new Map<number, string>();
      const next = now.map((r) => {
        const a = asked.get(r.id);
        // Typed over since it was asked, or the same as was already there: left as it is.
        if (!a?.said || a.text !== r.text || r.said) return r;
        const { kind } = a.said;
        // A day or a time the line was already read for stands: it is only told one it didn't find.
        const [due, time] = [a.i.due ? undefined : a.said.due, a.i.time ? undefined : a.said.time];
        if (kind === a.i.kind && (!due || due === a.i.due) && (!time || time === a.i.time)) return r;
        changed.set(r.id, kind === a.i.kind ? when(a.i) || 'no day' : KINDS.find((k) => k.id === a.i.kind)!.one);
        return { ...r, said: { kind, ...(due && { due }), ...(time && { time }) } };
      });
      setRows(next);
      setAi({ busy: false, said: changed.size ? `The AI called ${plural(changed.size, 'line')} something else.` : 'The AI would call them all the same.', ...(changed.size && { was: now, changed }) });
    } catch (e) {
      setAi({ busy: false, said: '' });
      if (!askedToStop(e)) showError(e);
    }
  };
  const change = (at: number, to: Partial<Row>) => setRows((was) => was.map((r, i) => (i === at ? { ...r, ...to } : r)));
  const say = (at: number, said: HeadSaid) => change(at, { said: { ...rows[at].said, ...said } });
  const focusRow = (at: number, end = true) => {
    const r = rows[at];
    const el = r && boxes.current.get(r.id);
    el?.focus();
    el?.setSelectionRange(end ? r.text.length : 0, end ? r.text.length : 0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, at: number) => {
    const el = e.currentTarget;
    const { selectionStart: from, selectionEnd: to, value } = el;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return (e.preventDefault(), void away());
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const next = row(value.slice(to));
      goTo.current = { id: next.id, at: 0 };
      setRows([...rows.slice(0, at), { ...rows[at], text: value.slice(0, from) }, next, ...rows.slice(at + 1)]);
    } else if (e.key === 'Backspace' && from === 0 && to === 0 && at > 0) {
      e.preventDefault();
      const before = rows[at - 1];
      goTo.current = { id: before.id, at: before.text.length };
      setRows([...rows.slice(0, at - 1), { ...before, text: before.text + value }, ...rows.slice(at + 1)]);
    } else if (e.key === 'Delete' && from === value.length && to === from && rows[at + 1]) {
      e.preventDefault();
      goTo.current = { id: rows[at].id, at: from };
      setRows([...rows.slice(0, at), { ...rows[at], text: value + rows[at + 1].text }, ...rows.slice(at + 2)]);
    } else if (e.key === 'ArrowUp' && at > 0 && !value.slice(0, from).includes('\n') && el.clientHeight < 60) (e.preventDefault(), focusRow(at - 1));
    else if (e.key === 'ArrowDown' && rows[at + 1] && el.clientHeight < 60) (e.preventDefault(), focusRow(at + 1));
  };
  /** Typed; or several lines at once from somewhere that doesn't paste (dictation, words dragged in): a row for each. */
  const onType = (el: HTMLTextAreaElement, at: number) => {
    const [first, ...more] = el.value.replace(/\r\n?/g, '\n').split('\n');
    if (!more.length) return change(at, { text: first, ...(first.trim() ? {} : { said: undefined }) });
    const rest = more.map((l) => row(l));
    const last = rest.at(-1)!;
    // Where the typing had got to, on whichever row that is now.
    const after = el.value.length - el.selectionEnd;
    goTo.current = { id: last.id, at: Math.max(0, last.text.length - after) };
    setRows([...rows.slice(0, at), { ...rows[at], text: first }, ...rest, ...rows.slice(at + 1)]);
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>, at: number) => {
    const lines = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    if (lines.length < 2) return;
    e.preventDefault();
    const { selectionStart: from, selectionEnd: to, value } = e.currentTarget;
    const rest = lines.slice(1).map((l) => row(l));
    const last = rest.at(-1)!;
    goTo.current = { id: last.id, at: last.text.length };
    last.text += value.slice(to);
    setRows([...rows.slice(0, at), { ...rows[at], text: value.slice(0, from) + lines[0] }, ...rest, ...rows.slice(at + 1)]);
  };

  const away = useCallback(async () => {
    if (!items.length || busy || !canEdit) return;
    setBusy(true);
    const were = rows;
    try {
      const done = await window.nv.head.put(items);
      const fresh = row();
      goTo.current = { id: fresh.id, at: 0 };
      setRows([fresh]);
      setPut(done);
      setOnly('');
      setAi({ busy: false, said: '' });
      toast(done.words, {
        label: 'Undo',
        run: () => void window.nv.head.undo(done.id).then(() => (setRows((now) => (now.some((r) => r.text.trim()) ? [...were, ...now] : were)), setPut(null), toast('Back on the page, and out of your notes.')), showError),
      }, 9000);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }, [items, rows, busy, canEdit]);

  const kindMenu = (at: number, i: HeadItem): MenuItem[] => KINDS.map((k) => ({ label: k.pick, checked: k.id === i.kind, run: () => say(at, { kind: k.id }) }));
  const dayMenu = (at: number, i: HeadItem): MenuItem[] => {
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return typedDay(`${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'long' })} ${d.getFullYear()}`, today()); };
    const set = (due: string | null) => say(at, { due });
    return [
      { label: 'Today', icon: 'sun', run: () => set(day(0)) },
      { label: 'Tomorrow', icon: 'calendar', run: () => set(day(1)) },
      { label: 'In a week', icon: 'calendar', run: () => set(day(7)) },
      { label: 'Another day', icon: 'calendar', run: () => void prompt('Which day?', { value: i.due ? dayTyped(i.due) : '', message: 'Tomorrow, Friday, 24 Oct.', ok: 'Set the day' }).then((typed) => {
        if (!typed?.trim()) return;
        const iso = typedDay(typed, today());
        if (iso) set(iso);
        else toast('Ironleaf can’t read that as a day. Try 24 Oct.');
      }) },
      ...(i.due ? [{ label: 'No day', icon: 'close' as const, run: () => set(null) }] : []),
    ];
  };
  const placeMenu = (at: number, i: HeadItem): MenuItem[] => {
    const of = (p: { path: string; name: string }): HeadPlace => ({ path: p.path, name: p.name });
    const projects = known.projects.toSorted((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 12);
    return [
      ...projects.map((p) => ({ label: p.name, icon: 'folder' as const, checked: i.project?.path === p.path, run: () => say(at, { project: of(p) }) })),
      { separator: true as const },
      ...known.people.slice(0, 10).map((p) => ({ label: p.name, icon: 'people' as const, checked: i.person?.path === p.path, run: () => say(at, { person: of(p) }) })),
      { separator: true as const },
      { label: 'No project or person', icon: 'close', run: () => say(at, { project: null, person: null }) },
    ];
  };
  const press = (menu: MenuItem[]) => (e: { currentTarget: HTMLElement }) => openMenu(e.currentTarget, menu);

  const shown = only && items.some((i) => i.kind === only) ? only : '';
  const empty = rows.length === 1 && !rows[0].text;
  const examples = useMemo(() => sortHead(SHOWS.join('\n'), { ...known, projects: [], people: [] }).items, [known]);
  const fallback: HeadHomes = homes ?? { day: '', dayIs: 'inbox', ideas: 'Ideas.md', questions: 'Questions.md', shopping: 'Shopping.md' };
  const goes = (i: HeadItem) => whereWords(whereOf(i, fallback));
  const clock = (t: string) => clockOf(Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const when = (i: HeadItem) => [i.due && soonDay(i.due, today()), i.time && clock(i.time), i.repeat].filter(Boolean).join(', ');

  return (
    <SheetPage
      tab={tab}
      title="Empty your head"
      className="hd"
      lede="Type whatever is in there, a line for each thing. Each one finds its own place, and nothing is moved until you say."
      acts={<>{withAi && items.length > 0 && <Btn kind="quiet" onClick={() => (ai.busy ? void window.nv.head.stop() : void check())}>{ai.busy ? 'Stop' : 'Have AI check it'}</Btn>}<Btn kind="main" disabled={!items.length || busy || !canEdit} onClick={() => void away()}>{items.length ? `Put ${items.length === 1 ? 'it' : `all ${items.length}`} away` : 'Put it away'}</Btn></>}
    >
      <Tally name="What is in there" value={shown || undefined} onChange={(id) => setOnly(shown === id ? '' : id)} of={kinds.map((k) => ({ id: k.id, n: count(k.id), label: count(k.id) === 1 && ['task', 'event', 'question', 'idea', 'note'].includes(k.id) ? k.one.toLowerCase() : k.many }))} />
      {(ai.busy || ai.said) && <p className="hd-ai" role="status">{ai.busy ? 'The AI is reading your lines.' : ai.said}{ai.was && <Btn kind="quiet" onClick={() => (setRows(ai.was!), setAi({ busy: false, said: '' }))}>{ai.changed?.size === 1 ? 'Put it back' : 'Put them back'}</Btn>}</p>}
      <ol className="hd-lines" aria-label="What is in your head">
        {rows.map((r, at) => {
          const i = byLine.get(at);
          const h = heads.get(at);
          return (
            <li key={r.id} data-heading={h ? '' : undefined} data-dim={(shown && i?.kind !== shown) || undefined}>
              <textarea
                ref={(el) => void (el ? boxes.current.set(r.id, el) : boxes.current.delete(r.id))}
                rows={1}
                value={r.text}
                aria-label={`Line ${at + 1}`}
                placeholder={empty ? 'Start anywhere' : undefined}
                spellCheck={false}
                readOnly={!canEdit}
                onChange={(e) => onType(e.target, at)}
                onKeyDown={(e) => onKeyDown(e, at)}
                onPaste={(e) => onPaste(e, at)}
              />
              <div className="hd-goes">
                {h && <span>{h.project || h.person ? 'Everything under it goes here' : 'A heading'}</span>}
                {i && (
                  <>
                    <button type="button" data-kind={i.kind} data-sure={i.sure || undefined} aria-haspopup="menu" onClick={press(kindMenu(at, i))}>{KINDS.find((k) => k.id === i.kind)!.one}{!i.sure && '?'}</button>
                    <button type="button" aria-haspopup="menu" title="Send it somewhere else" onClick={press(placeMenu(at, i))}>{goes(i)}</button>
                    {DATED.includes(i.kind) && <button type="button" data-day={i.due || i.time ? '' : undefined} aria-haspopup="menu" onClick={press(dayMenu(at, i))}>{when(i) || 'No day'}</button>}
                    {ai.changed?.has(r.id) && <em>was {ai.changed.get(r.id)}</em>}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {empty && !put && (
        <Part name="Like this">
          <ol className="hd-lines hd-shows">
            {examples.map((i) => <li key={i.line}><p>{SHOWS[i.line]}</p><div className="hd-goes"><span data-kind={i.kind} data-sure>{KINDS.find((k) => k.id === i.kind)!.one}</span><span>{goes(i)}</span>{when(i) && <span data-day>{when(i)}</span>}</div></li>)}
          </ol>
          <p className="hd-say">Name a project or a person and it goes to theirs. A line with only a project’s name and a colon sends everything under it there. <Key keys="Mod+Enter" /> puts it all away.</p>
        </Part>
      )}
      {put && empty && (
        <Part name="Put away just now">
          <ul className="hd-put">{put.places.map((p) => <li key={p.path + p.name}><button type="button" onClick={(e) => A.openPath(p.path, { where: A.whereOf(e) })}><span>{p.name}</span><small>{plural(p.n, 'thing')}</small></button></li>)}</ul>
        </Part>
      )}
    </SheetPage>
  );
}
