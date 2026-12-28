// Rewind: all your notes as they were at the end of any day. One scale of days stays at the top; the page below it is
// that day's, and changes as it is dragged. What isn't known about a day is said.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { dayLabel } from '../../../../shared/days';
import { addDays, dateOf, isoOf, longDay } from '../../../../shared/hub';
import { agoSaid, asOf, daySaid, dayTyped, endOf, firstKept, writtenOn, type Kept, type Library } from '../../../../shared/rewind';
import { plural } from '../../../../shared/words';
import { openMenu, type MenuItem } from '../../components/Menu';
import { useUndoKey } from '../work/jobs';
import { ALL, OneDay, type Look } from '../../parts/story/OneDay';
import { OneNote } from '../../parts/story/OneNote';
import { undoLast } from '../../parts/story/rewound';
import { Scale, type ScaleDay } from '../../parts/story/Scale';
import { takeAsked, tried, useAsked } from '../../parts/story/state';
import { savePrefs, useApp } from '../../state/store';
import { Btn, None, Pick, SheetPage, usePageKeys, Wait, Word } from '../kit/parts';
import { called } from './places/parts';
import type { SheetProps } from '../sheet';

/** The scale is never shorter than this, so a week of copies isn't seven wide bars. */
const LEAST = 42;
const LONGER = [30, 90, 365];

/** Some of the notes: a folder, or a project with what belongs to it. */
interface Only {
  name: string;
  /** The day a project began. */
  began?: string;
  has(n: Kept): boolean;
}
const inFolder = (folder: string): Only => ({ name: folder.split('/').at(-1)!, has: (n) => n.path.startsWith(`${folder}/`) });
function inProject(p: Kept): Only {
  const folder = p.path.includes('/') ? p.path.slice(0, p.path.lastIndexOf('/')) : '';
  // Its own folder only: one it shares with other projects isn't its.
  const own = folder.split('/').at(-1)?.toLowerCase() === p.path.split('/').at(-1)!.replace(/\.md$/i, '').toLowerCase() ? `${folder}/` : null;
  return { name: called(p.title), began: isoOf(Math.min(p.made, p.at[0] ?? p.made)), has: (n) => n === p || n.path === p.path || n.of === p.path || (!!own && n.path.startsWith(own)) };
}

export function RewindSheet({ tab, focused }: SheetProps) {
  const [lib, setLib] = useState<Library | null>(null);
  const today = isoOf(new Date());
  const [iso, setIso] = useState(() => addDays(today, -7));
  const [only, setOnly] = useState<Only | null>(null);
  const [look, setLook] = useState<Look>(ALL);
  const [one, setOne] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);
  const canEdit = useApp((s) => s.canEdit);
  const pressed = useUndoKey(focused, undoLast);
  const down = useRef(0);
  const page = usePageKeys(focused, (e) => {
    if (e.key !== 'Escape' || !one) return;
    e.preventDefault();
    open(null);
  });
  /** A note opens at its top, and going back finds the list where it was left. */
  const open = (path: string | null) => {
    if (path) down.current = page.current?.scrollTop ?? 0;
    const back = one;
    setOne(path);
    requestAnimationFrame(() => {
      page.current?.scrollTo(0, path ? 0 : down.current);
      if (!path && back) page.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(back)}"] .d-row-main`)?.focus({ preventScroll: true });
    });
  };

  const load = useCallback(() => void tried(window.nv.story.library()).then((l) => l && setLib(l)), []);
  useEffect(() => {
    load();
    let soon = 0;
    const off = window.nv.story.onChanged(() => (clearTimeout(soon), (soon = window.setTimeout(load, 700))));
    return () => (off(), clearTimeout(soon));
  }, [load]);

  const reading = lib?.reading;
  useEffect(() => {
    if (!reading) return;
    const soon = window.setTimeout(load, 400);
    return () => clearTimeout(soon);
  }, [reading, load]);

  const asked = useAsked();
  useEffect(() => {
    if (!asked) return;
    setIso(asked.iso);
    setOnly(null);
    setOne(asked.path ?? null);
    takeAsked();
  }, [asked]);

  const within = only?.has;
  const note = useMemo(() => (one ? (lib?.notes.find((n) => n.path === one) ?? null) : null), [lib, one]);
  const wrote = useMemo(() => {
    const out = new Map<string, ScaleDay>();
    if (lib) for (const [day, w] of writtenOn(lib, note ? (n) => n === note : within)) out.set(day, { n: Math.max(1, w.words), says: `${plural(w.words, 'word')} written in ${plural(w.notes, 'note')}` });
    return out;
  }, [lib, within, note]);
  const kept = useMemo(() => (lib ? firstKept(lib, today) : today), [lib, today]);
  // The page follows the hand; the lists catch up in the same moment or the next.
  const shownDay = useDeferredValue(iso);
  const day = useMemo(() => (lib ? asOf(lib, shownDay, within) : null), [lib, shownDay, within]);
  const goTo = (next: string) => setIso(next > today ? today : next);
  const earliest = [kept, addDays(today, -LEAST), iso].reduce((a, b) => (b < a ? b : a));
  const from = earliest === kept ? addDays(kept, -2) : earliest;
  const picks = lib?.notes.filter((n) => n.here && n.stood?.length).sort((a, b) => a.title.localeCompare(b.title)) ?? [];
  const folders = useMemo(() => [...new Set((lib?.notes ?? []).flatMap((n) => (n.path.includes('/') ? [n.path.split('/')[0]] : [])))].sort((a, b) => a.localeCompare(b)), [lib]);
  const narrow = (to: Only | null) => (setOnly(to), setOne(null));
  const choices = (): MenuItem[] => [
    { label: 'All your notes', checked: !only, run: () => narrow(null) },
    ...(picks.length ? [{ separator: true } as const, { heading: 'Projects' }, ...picks.map((p) => ({ label: called(p.title), checked: only?.name === called(p.title), run: () => narrow(inProject(p)) }))] : []),
    ...(folders.length ? [{ separator: true } as const, { heading: 'Folders' }, ...folders.map((f) => ({ label: f, checked: only?.name === f, run: () => narrow(inFolder(f)) }))] : []),
  ];
  const longer = (e: { currentTarget: HTMLElement }) =>
    openMenu(e.currentTarget, LONGER.filter((d) => d >= (lib?.keep.days ?? 0)).map((d) => ({ label: `For ${plural(d, 'day')}`, checked: d === lib?.keep.days, run: () => void savePrefs({ recoveryDays: d }).then(load) })));

  const typeDay = () => {
    const to = dayTyped(typed, today);
    setWrong(!to && !!typed.trim());
    if (to) (goTo(to), setTyped(''));
  };

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="x-story-rewind"
      scroll={page}
      title={longDay(iso, today)}
      lede={!day || reading ? undefined : note ? `${agoSaid(iso, today).replace(/^./, (c) => c.toUpperCase())}.` : `${iso === today ? '' : `${agoSaid(iso, today).replace(/^./, (c) => c.toUpperCase())}${only ? `, in ${only.name}` : ''}. `}${daySaid(day, today)}`}
    >
      {!lib ? (
        <Wait name="Reading the copies" />
      ) : reading ? (
        <None title="Reading the copies kept of your notes">{reading.done} of {plural(reading.of, 'note')} so far. This is done once.</None>
      ) : (
        <div onKeyDown={pressed}>
          <div className="x-story-top">
            <div className="d-bar">
              <Pick name="Whose days" menu={choices}>{only?.name ?? 'All your notes'}</Pick>
              <Btn kind="quiet" onClick={() => goTo(addDays(today, -7))}>A week ago</Btn>
              <Btn kind="quiet" onClick={() => goTo(dayTyped('last month', today)!)}>Last month</Btn>
              {only?.began && <Btn kind="quiet" title={dayLabel(dateOf(only.began))} onClick={() => goTo(only.began!)}>When it started</Btn>}
              {iso !== today && <Btn kind="quiet" onClick={() => goTo(today)}>Today</Btn>}
              <span className="d-gap" />
              <span className="x-story-goto">
                <input className="d-box x-story-go" value={typed} placeholder="Go to a day, like 12 Nov" aria-label="Go to a day" aria-invalid={wrong || undefined} aria-describedby={wrong ? 'x-story-wrong' : undefined} onChange={(e) => (setTyped(e.target.value), setWrong(false))} onKeyDown={(e) => e.key === 'Enter' && typeDay()} />
                {wrong && <span id="x-story-wrong" className="x-story-wrong" role="alert">That can’t be read as a day. Try 12 Nov or 3 weeks ago</span>}
              </span>
            </div>
            <Scale from={from} today={today} days={wrote} kept={kept} value={iso} onChange={setIso} name="The day to see your notes on" />
          </div>
          {note ? (
            <OneNote key={note.path} note={note} authors={lib.authors} t={endOf(shownDay)} canEdit={canEdit} onBack={() => open(null)} onDone={load} />
          ) : (
            day && <OneDay day={day} today={today} look={look} onLook={setLook} canEdit={canEdit} onOpen={open} onDone={load} />
          )}
          <p className="x-story-known">
            {kept === today ? 'No copies from before today are kept yet, so earlier days are told by the files’ dates alone. ' : `The oldest copy is from ${dayLabel(dateOf(kept))}. Before a note’s first copy only its file’s dates are known. `}
            {lib.keep.minutes ? `A copy is kept every ${plural(lib.keep.minutes, 'minute')} at most while you write, for ${plural(lib.keep.days, 'day')}. ` : 'Copies are switched off in Settings. '}
            Private notes keep none. {lib.keep.days < 365 && <Word onClick={longer}>Keep copies longer</Word>}
          </p>
        </div>
      )}
    </SheetPage>
  );
}
