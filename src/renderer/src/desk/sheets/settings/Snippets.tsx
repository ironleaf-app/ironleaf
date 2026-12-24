// Style snippets: small .css files in the notes, each switched on here. One a shared vault turns on runs on this PC only
// after a yes here (lib/snippets.ts), and no snippet can restyle this part.

import { useEffect, useState } from 'react';
import { PROTECTED_CLASS, snippetOk, type SnippetInfo } from '../../../../../shared/css-snippets';
import { plural } from '../../../../../shared/words';
import { loadSnippets, usePendingSnippets } from '../../../lib/snippets';
import { showError, toast, usePrefs } from '../../../state/store';
import { Btn, Switch } from '../../kit/parts';
import { set, Setting } from './parts';

const nameOf = (file: string) => file.replace(/\.css$/i, '');

export function Snippets() {
  const prefs = usePrefs();
  const [list, setList] = useState<SnippetInfo[]>([]);
  const waiting = usePendingSnippets();
  const refresh = () => window.nv.snippets.list().then(setList, showError);
  useEffect(() => {
    void refresh();
    return window.nv.on.vaultOpened(() => void refresh());
  }, []);
  const okWithout = (names: string[]) => prefs.snippetsOkHere.filter((o) => !names.some((n) => o.startsWith(`${n}#`)));
  // Switching one on here is this PC's yes to its words as they are now.
  const turn = async (name: string, on: boolean) => {
    if (!on) return set({ snippets: prefs.snippets.filter((n) => n !== name), snippetsOkHere: okWithout([name]) });
    const [got] = await window.nv.snippets.read([name]).catch(() => []);
    const ok = got && (await snippetOk(name, got.css));
    set({ snippets: [...prefs.snippets.filter((n) => n !== name), name], ...(ok ? { snippetsOkHere: [...okWithout([name]), ok] } : {}) });
  };
  return (
    <div className={PROTECTED_CLASS}>
      <Setting name="Style snippets" say="Your own .css files for small changes to how Ironleaf looks. Anything in one that would load from elsewhere or run is taken out.">
        <Btn onClick={() => void window.nv.snippets.openFolder().catch(showError)}>Open the folder</Btn>
        <Btn kind="quiet" onClick={() => void refresh().then(() => loadSnippets(prefs.snippets, prefs.snippetsOkHere)).then(() => toast('Snippets read again.'))}>Read again</Btn>
      </Setting>
      {waiting.length > 0 && (
        <Setting
          name={`${plural(waiting.length, 'snippet')} ${waiting.length === 1 ? 'waits' : 'wait'} for a yes on this PC`}
          say={`${waiting.map((w) => nameOf(w.name)).join(', ')}: turned on in this vault${waiting.some((w) => w.changed) ? ', and changed since you said yes' : ', not on this PC yet'}.`}
        >
          <Btn onClick={() => set({ snippetsOkHere: [...okWithout(waiting.map((w) => w.name)), ...waiting.map((w) => w.ok)] })}>Turn on here</Btn>
        </Setting>
      )}
      {list.map((s) => {
        const wait = waiting.some((w) => w.name === s.name);
        return (
          <Setting key={s.name} name={nameOf(s.name)} say={s.dropped.length ? `Taken out: ${s.dropped.join(', ')}.` : undefined}>
            <Switch name={nameOf(s.name)} on={prefs.snippets.includes(s.name) && !wait} onChange={(on) => void turn(s.name, on)} />
          </Setting>
        );
      })}
    </div>
  );
}
