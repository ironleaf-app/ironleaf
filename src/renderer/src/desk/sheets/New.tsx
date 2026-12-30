// New in 10: each new thing with a few made-up lines to play with, and the button to the real one. Shown once after the
// update, and kept in the index and the line.

import { lazy, Suspense, useMemo, useState } from 'react';
import { abilitiesHere } from '../../../../shared/abilities';
import { openAboutPage } from '../../components/about/aboutState';
import { available, COMMANDS, commandContext, hotkeyOf, runCommand } from '../../state/commands';
import { runAbility } from '../../state/abilities';
import { usePrefs } from '../../state/store';
import { Btn, Key, Part, PickOne, Row, Rows, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { NEW_NOW, NEW_THINGS, SMALL_THINGS, type NewId } from './new/things';

const TRIES = {
  ahead: lazy(() => import('./ahead/Try').then((m) => ({ default: m.AheadTry }))),
  head: lazy(() => import('./head/Try').then((m) => ({ default: m.HeadTry }))),
  design: lazy(() => import('./design/Try').then((m) => ({ default: m.DesignTry }))),
  arrange: lazy(() => import('./arrange/Try').then((m) => ({ default: m.ArrangeTry }))),
  draw: lazy(() => import('../../parts/figure/Try').then((m) => ({ default: m.DrawTry }))),
  lean: lazy(() => import('../../parts/lean/Try').then((m) => ({ default: m.LeanTry }))),
  sums: lazy(() => import('../../parts/sums/Try').then((m) => ({ default: m.SumsTry }))),
  story: lazy(() => import('../../parts/story/Try').then((m) => ({ default: m.StoryTry }))),
  send: lazy(() => import('../../parts/send/Try').then((m) => ({ default: m.SendTry }))),
  days: lazy(() => import('../../parts/days/Try').then((m) => ({ default: m.DaysTry }))),
  pen: lazy(() => import('../../parts/pen/Try').then((m) => ({ default: m.PenTry }))),
  trial: lazy(() => import('../../parts/trial/Try').then((m) => ({ default: m.TrialTry }))),
  make: lazy(() => import('../../parts/make/Try').then((m) => ({ default: m.MakeTry }))),
} satisfies Record<NewId, unknown>;

/** The keys to a command, when it has some. */
function useKeys(): (id: string) => string | undefined {
  const { hotkeys } = usePrefs();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again when somebody changes their keys
  return useMemo(() => {
    const all = new Map(COMMANDS.map((c) => [c.id, hotkeyOf(c)]));
    return (id) => all.get(id) || undefined;
  }, [hotkeys]);
}

/** The newest of all, one kind at a time. */
function Newest() {
  const { useAi: ai } = usePrefs();
  const [at, setAt] = useState(NEW_NOW[0].id);
  const all = useMemo(() => new Map(abilitiesHere(ai).map((a) => [a.id, a])), [ai]);
  const here = NEW_NOW.find((g) => g.id === at)!.of.flatMap((id) => all.get(id) ?? []);
  return (
    <Part name="New in 10.7, 10.6 and 10.5">
      <div className="x-newest">
        <PickOne name="What it is for" of={NEW_NOW} value={at} onChange={setAt} />
        <Rows className="x-new-small">{here.map((a) => <Row key={a.id} name={a.title} say={a.words} onOpen={() => runAbility(a.target)} />)}</Rows>
      </div>
    </Part>
  );
}

export function NewSheet({ tab }: SheetProps) {
  const keys = useKeys();
  // Some work on a note: without one in front, they say how to start instead of doing nothing.
  const here = commandContext();
  const can = (id: string) => COMMANDS.some((c) => c.id === id && available(c, here));
  return (
    <SheetPage
      tab={tab}
      title="New in 10"
      room="wide"
      lede="Things your notes couldn’t do before, the newest first. Further down there are some to play with, on made-up lines: nothing you do with those touches your notes."
      acts={<Btn kind="quiet" onClick={() => openAboutPage({ focus: 'whats-new' })}>Everything that changed</Btn>}
    >
      <Newest />
      <ol className="x-new">
        {NEW_THINGS.map((t) => {
          const Try = TRIES[t.id];
          const combo = keys(t.command);
          return (
            <li key={t.id} className="x-new-one" data-new={t.id}>
              <div className="x-new-say">
                <h2>{t.name}</h2>
                <p>{t.words}</p>
                {t.first && <p className="x-new-first">{t.first}</p>}
                <div className="x-new-go">
                  {can(t.command) ? <Btn onClick={() => runCommand(t.command)}>{t.go}</Btn> : <span className="d-said">{t.where}</span>}
                  {combo && <Key keys={combo} />}
                </div>
              </div>
              <div className="x-new-try">
                <Suspense fallback={<Wait lines={5} />}>
                  <Try />
                </Suspense>
              </div>
            </li>
          );
        })}
      </ol>
      <Part name="And smaller things">
        <Rows className="x-new-small">
          {SMALL_THINGS.map((s) => (
            <Row key={s.name} name={s.name} say={s.words} onOpen={can(s.command) ? () => runCommand(s.command) : undefined} />
          ))}
        </Rows>
      </Part>
    </SheetPage>
  );
}
