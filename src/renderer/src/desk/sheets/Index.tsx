// The index at the back of the book: everything Ironleaf can do, A to Z (shared/abilities.ts). Pressing one does it, or
// goes there. The keys for every command are in Settings › Keys.

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ABILITIES, searchAbilities, type Ability } from '../../../../shared/abilities';
import { moduleOn } from '../../../../shared/life-modules';
import { formatHotkey } from '../../lib/hotkeys';
import { runAbility } from '../../state/abilities';
import * as A from '../../state/actions';
import { COMMANDS, hotkeyOf } from '../../state/commands';
import { useModules } from '../../state/modules';
import { usePrefs } from '../../state/store';
import { Find, None, SheetPage } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { walk } from './settings/parts';

export function IndexSheet({ tab }: SheetProps) {
  const [query, setQuery] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const switches = useModules();
  const { hotkeys } = usePrefs();
  const letters = useMemo(() => {
    const by = new Map<string, Ability[]>();
    for (const a of searchAbilities(query).toSorted((x, y) => x.title.localeCompare(y.title))) by.set(a.title[0], [...(by.get(a.title[0]) ?? []), a]);
    return [...by];
  }, [query]);
  const keys = useMemo(() => Object.fromEntries(COMMANDS.map((c) => [c.id, hotkeyOf(c)])), [hotkeys]);
  const entries = () => [...(page.current?.querySelectorAll<HTMLElement>('.set-entry') ?? [])];
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== '/' || e.target === find.current) return;
    e.preventDefault();
    find.current?.focus();
  };

  return (
    <div className="set-sheet" onKeyDown={onKeyDown}>
      <SheetPage
        tab={tab}
        title="Index"
        room="wide"
        lede={<>{ABILITIES.length} things Ironleaf does. Press one to do it, or <button type="button" className="d-link" onClick={() => A.openSettings('keys')}>change the keys</button>.</>}
      >
        <div className="set-index" ref={page}>
          <div className="set-index-top">
            <span onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && entries()[0]?.click()}>
              <Find value={query} onChange={setQuery} placeholder="Find something to do" onDown={() => entries()[0]?.focus()} box={find} />
            </span>
            {!query && <nav aria-label="Letters">{letters.map(([l]) => <button key={l} type="button" onClick={() => page.current?.querySelector(`[data-letter="${l}"]`)?.scrollIntoView({ block: 'start' })}>{l}</button>)}</nav>}
          </div>
          <div className="set-entries" onKeyDown={(e) => walk(e, entries())}>
            {letters.map(([letter, list]) => (
              <section key={letter} data-letter={letter} aria-label={letter}>
                <h2>{letter}</h2>
                {list.map(({ id, title, words, target }) => {
                  const combo = target.kind === 'command' && keys[target.command];
                  return (
                    <button key={id} type="button" className="set-entry" onClick={() => runAbility(target)}>
                      <b>{title}</b>
                      {combo && <kbd>{formatHotkey(combo)}</kbd>}
                      {target.kind === 'pack' && !moduleOn(switches, target.pack) && <small>Switched off</small>}
                      <span>{words}</span>
                    </button>
                  );
                })}
              </section>
            ))}
          </div>
          {!letters.length && <None title="Nothing by those words">Try another word for it, or ask for it in the line below.</None>}
        </div>
      </SheetPage>
    </div>
  );
}
