// The keys for every command, changed by pressing the ones you want. Keys another command had move over, with Undo.

import { useMemo, useState, type MouseEvent } from 'react';
import { keyedAliases } from '../../../lib/commandAliases';
import { formatHotkey } from '../../../lib/hotkeys';
import { alsoKeys, COMMANDS, hotkeyOf, listedCommands, type Command } from '../../../state/commands';
import { toast, usePrefs } from '../../../state/store';
import { Btn, Find, None, Part, Tool } from '../../kit/parts';
import { Combo, set } from './parts';

export function Keys() {
  const { hotkeys, captureFlows } = usePrefs();
  const [query, setQuery] = useState('');
  // Each command with the ones it stands for that have keys of their own.
  const all = useMemo(() => listedCommands().filter((c) => Number(/^capture-flow-(\d+)$/.exec(c.id)?.[1] ?? 0) <= captureFlows.length).map((c) => [c, ...keyedAliases(COMMANDS, hotkeys, c.id)]), [hotkeys, captureFlows.length]);
  const q = query.trim().toLowerCase();
  const rows = all.filter((group) => group.some((c) => `${c.name} ${hotkeyOf(c) ?? ''}`.toLowerCase().includes(q))).flat();

  const give = (c: Command, combo: string) => {
    const lost = COMMANDS.find((x) => x.id !== c.id && (hotkeyOf(x) === combo || alsoKeys(x).includes(combo)));
    set({ hotkeys: { ...hotkeys, [c.id]: combo, ...(lost && hotkeyOf(lost) === combo ? { [lost.id]: '' } : {}) } });
    if (lost) toast(`${lost.name} lost ${formatHotkey(combo)} to ${c.name}.`, { label: 'Undo', run: () => set({ hotkeys }) }, 7000);
  };
  const back = (id: string) => {
    const { [id]: _, ...rest } = hotkeys;
    set({ hotkeys: rest });
  };
  const changed = all.flat().filter((c) => c.id in hotkeys).length;
  // A command stays in its part while you are here, so nothing jumps from under the hand or the keyboard.
  const had = useMemo(() => new Set(all.flat().filter(hotkeyOf).map((c) => c.id)), [query]);
  // The button pressed goes away with what it did: the keyboard moves to the keys beside it.
  const beside = (e: MouseEvent<HTMLElement>) => e.currentTarget.parentElement?.querySelector<HTMLElement>('.set-combo')?.focus();
  const row = (c: Command) => {
    const combo = hotkeyOf(c);
    return (
      <div key={c.id} className="set-keyrow" data-setting={c.name}>
        <span>{c.name}</span>
        {c.id in hotkeys && <Tool icon="undo" name={`Back to the usual keys for ${c.name}`} onClick={(e) => (beside(e), back(c.id))} />}
        {combo && <Tool icon="close" name={`No keys for ${c.name}`} onClick={(e) => (beside(e), set({ hotkeys: { ...hotkeys, [c.id]: '' } }))} />}
        <Combo name={c.name} keys={combo ? formatHotkey(combo) : ''} onKeys={(next) => give(c, next)} />
      </div>
    );
  };
  const keyed = rows.filter((c) => had.has(c.id));
  const bare = rows.filter((c) => !had.has(c.id));
  return (
    <section data-setting="Every command">
      <div className="d-bar">
        <Find value={query} onChange={setQuery} placeholder="Find a command or its keys" />
        <span className="d-gap" />
        {changed > 0 && <Btn kind="quiet" onClick={() => { set({ hotkeys: {} }); toast('Every key is as it came.', { label: 'Undo', run: () => set({ hotkeys }) }); }}>Put back the {changed} you changed</Btn>}
      </div>
      {keyed.length > 0 && <Part name="With keys" count={keyed.length}><div className="set-keys">{keyed.map(row)}</div></Part>}
      {bare.length > 0 && <Part name="Without" count={bare.length}><div className="set-keys">{bare.map(row)}</div></Part>}
      {!rows.length && <None title="No command by those words">Try fewer words, or the keys themselves.</None>}
    </section>
  );
}
