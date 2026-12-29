// Put down: what was left for later, newest first. Each says what was next, when, what lay on the desk, and what has
// changed since; picking it up lays the desk out again as it was.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PutDown } from '../../../../shared/put-down';
import type { Since } from '../../../../shared/put-down-news';
import { dayName } from '../../../../shared/trial';
import { readDay, todayDay } from '../../../../shared/timeline';
import { isoOf } from '../../../../shared/hub';
import { joinNames, plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import { askPutDown, useDowns, usePicked } from '../../parts/trial/downs';
import { allNews, clock, News } from '../../parts/trial/News';
import { forget, pickUp } from '../../parts/trial/putDown';
import { getWorkspace } from '../../state/layout';
import { showError, useApp } from '../../state/store';
import { activeGroup } from '../../state/workspace';
import { Begin, Lately, OnDesk } from '../kit/Begin';
import { Btn, Find, Keys, None, SheetPage, Tool, useMore, usePageKeys, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { Write } from './projects/edit';
import { HalfPile } from './today/Half';
import { useReading } from '../kit/reading';

const MOST_SHEETS = 6;
/** What has changed is worked out as each comes into sight: a long list opens at once. */
const known = new Map<string, Record<string, Since>>();

function when(at: string, today: number): string {
  const then = new Date(at);
  const day = readDay(isoOf(then))!;
  const ago = today - day;
  return ago <= 0 ? `Today, ${clock(then)}` : ago === 1 ? `Yesterday, ${clock(then)}` : `${dayName(day, today)}, ${ago} days ago`;
}

function One({ of, today, first, onDesk }: { of: PutDown; today: number; first: boolean; onDesk: boolean }) {
  const revision = useApp((s) => s.revision);
  const box = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: '400px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const since = useReading(seen ? of.id : null, [of.at, revision], async () => {
    const next = await window.nv.trial.since(of.id).catch((e) => { showError(e); throw e; });
    known.set(of.id, next);
    return next;
  }) ?? known.get(of.id) ?? null;

  const pick = () => void pickUp(of).catch(showError);
  const drop = () => void forget(of, `Forgot ‘${of.name}’.`).catch(showError);
  const rename = async () => {
    const name = await prompt('What is it called?', { value: of.name, ok: 'Name it' });
    if (name?.trim()) void window.nv.trial.changeDown(of.id, { name }).catch(showError);
  };
  const menu = (): MenuItem[] => [
    { label: 'Pick it up', icon: 'play', hotkey: 'Enter', run: pick },
    { label: 'Change what was next', icon: 'pencil', hotkey: 'E', run: () => setWriting(true) },
    { label: 'Rename', icon: 'edit', run: () => void rename() },
    { separator: true },
    { label: 'Forget it', icon: 'trash', danger: true, hotkey: 'Delete', run: drop },
  ];
  const titles = of.sheets.map((s) => s.title);
  const sheets = titles.length > MOST_SHEETS + 1 ? [...titles.slice(0, MOST_SHEETS), `${titles.length - MOST_SHEETS} more`] : titles;
  const quiet = since && allNews(since).length === 0;
  const old = today - readDay(isoOf(new Date(of.at)))! > 7;
  return (
    <li ref={box} className="x-trial-down" tabIndex={-1} data-down={of.id} onContextMenu={(e) => { if (!(e.target as Element).closest('input, textarea')) (e.preventDefault(), openMenu(e, menu())); }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) pick();
        else if (e.key === 'Delete') drop();
        else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey && !e.altKey) setWriting(true);
        else return;
        e.preventDefault();
      }}
    >
      <div className="x-trial-down-what">
        <h2>{of.name}</h2>
        <p className="x-trial-down-when" data-old={old || undefined}>{when(of.at, today)}{old && '. Over a week: still wanted?'}{onDesk && '. On your desk now.'}</p>
        {writing ? (
          <Write value={of.line} name="What you were about to do" onDone={(line) => (setWriting(false), line !== null && line !== of.line && void window.nv.trial.changeDown(of.id, { line }).catch(showError))} />
        ) : (
          <button type="button" className="x-trial-down-line" title="Change what was next" onClick={() => setWriting(true)}>{of.line ? <><span>You were about to: </span>{of.line}</> : <span>Say what was next</span>}</button>
        )}
        <p className="x-trial-down-sheets">{plural(titles.length, 'sheet')}: {joinNames(sheets)}</p>
      </div>
      <div className="x-trial-down-since">
        {!since ? <span className="x-trial-down-none">Looking at what has changed…</span> : quiet ? <span className="x-trial-down-none">Nothing has changed since.</span> : <><span className="x-trial-down-none">Changed since</span><News since={since} most={4} where="beside" /></>}
      </div>
      <div className="x-trial-down-acts">
        <Btn kind={first ? 'main' : undefined} onClick={pick}>Pick it up</Btn>
        <Tool icon="more" name={`More for ${of.name}`} onClick={(e) => openMenu(e.currentTarget, menu())} />
      </div>
    </li>
  );
}

export function PutDownSheet({ tab, focused }: SheetProps) {
  const downs = useDowns();
  const picked = usePicked();
  const [find, setFind] = useState('');
  const today = todayDay();
  const shown = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return (downs ?? []).filter((d) => ((all) => words.every((w) => all.includes(w)))([d.name, d.line, ...d.sheets.map((s) => s.title)].join('\n').toLowerCase()));
  }, [downs, find]);
  const [most, more] = useMore(shown.length, find, 20);
  const page = usePageKeys(focused, (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || (e.target as Element).closest('input, textarea')) return;
    const all = [...(page.current?.querySelectorAll<HTMLElement>('[data-down]') ?? [])];
    const at = all.findIndex((x) => x.contains(document.activeElement));
    const next = all[at < 0 ? 0 : at + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  });
  const lying = activeGroup(getWorkspace()).tabs.filter((t) => t.type !== 'empty' && t.type !== 'put-down');
  const something = lying.length > 0;
  return (
    <SheetPage tab={tab} room="wide" scroll={page} title="Put down" lede={downs?.length ? 'What you left for later, with the desk each one lay on.' : undefined} acts={downs?.length && something ? <Btn onClick={() => askPutDown()}>Put this down</Btn> : undefined}>
      {!downs ? (
        <Wait />
      ) : !downs.length ? (
        <>
        <HalfPile today={isoOf(Date.now())} />
        <Begin title="Nothing is put down" act={something ? <Btn kind="main" onClick={() => askPutDown()}>Put this down</Btn> : undefined} say="When something else comes up, press Put down at the top of the window, or Ctrl+Alt+P. Say what you were about to do, and the desk clears. It waits here with every sheet as it lay, and tells you what changed while you were away.">
          <OnDesk of={lying} name="On your desk now" />
          <Lately name="What you worked on last" most={Math.max(4, 14 - lying.length)} />
        </Begin>
        </>
      ) : (
        <>
          {downs.length > 8 && <Find value={find} onChange={setFind} placeholder="Find what you put down" />}
          {shown.length ? <ul className="x-trial-downs">{shown.slice(0, most).map((d, i) => <One key={d.id} of={d} today={today} first={i === 0} onDesk={picked?.down.id === d.id} />)}</ul> : <None title="Nothing put down has those words" />}
          {more}
          <HalfPile today={isoOf(Date.now())} />
          <Keys of={[['↑ ↓', 'read the next'], ['Enter', 'pick it up'], ['E', 'change what was next'], ['Delete', 'forget it']]} />
        </>
      )}
    </SheetPage>
  );
}
