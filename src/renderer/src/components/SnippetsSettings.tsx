// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Look › Style snippets (3.1, 10 Dec 2026, plan row #30): small .css files in the vault's
// .neuralvault/snippets/ folder, each a switch (off until turned on), with Open folder and Reload. A snippet can only
// change how things look: what would load from elsewhere or run is taken out before it loads (src/shared/css-snippets.ts),
// and the row says what was. A vault from elsewhere that turns snippets on gets one quiet notice here instead: they run
// on this PC only after a yes here (3.1 round 5, lib/snippets.ts). The whole section is guarded: no snippet can restyle
// or hide it.

import { useCallback, useEffect, useState } from 'react';
import { PROTECTED_CLASS, snippetOk, type SnippetInfo } from '../../../shared/css-snippets';
import type { Prefs } from '../../../shared/prefs';
import { loadSnippets, usePendingSnippets } from '../lib/snippets';
import { showError, toast } from '../state/store';
import { Row, Toggle } from './Settings';

/** "Not now" holds until Ironleaf restarts or the waiting snippets change. */
let notNow = '';

const kb = (n: number): string => (n < 1024 ? `${n} bytes` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function SnippetsRows({ prefs, set }: { prefs: Prefs; set(p: Partial<Prefs>): void }) {
  const [list, setList] = useState<SnippetInfo[] | null>(null);
  const refresh = useCallback(async () => {
    try {
      setList(await window.nv.snippets.list());
    } catch (err) {
      setList([]);
      showError(err);
    }
  }, []);
  useEffect(() => {
    void refresh();
    return window.nv.on.vaultOpened(() => void refresh());
  }, [refresh]);
  const waiting = usePendingSnippets();
  const waitingKey = waiting.map((w) => w.ok).join('\n');
  const [hidden, setHidden] = useState(notNow);
  const reload = async () => {
    await refresh();
    await loadSnippets(prefs.snippets, prefs.snippetsOkHere);
    toast('Snippets read again.');
  };
  const openFolder = () => void window.nv.snippets.openFolder().catch(showError);
  const okWithout = (names: string[]) => prefs.snippetsOkHere.filter((o) => !names.some((n) => o.startsWith(`${n}#`)));
  // Switching one on here is this PC's yes to its words as they are now.
  const turn = async (name: string, on: boolean) => {
    if (!on) {
      set({ snippets: prefs.snippets.filter((n) => n !== name), snippetsOkHere: okWithout([name]) });
      return;
    }
    const got = await window.nv.snippets.read([name]).catch(() => []);
    const ok = got[0] ? await snippetOk(name, got[0].css) : null;
    set({
      snippets: [...prefs.snippets.filter((n) => n !== name), name],
      ...(ok ? { snippetsOkHere: [...okWithout([name]), ok] } : {}),
    });
  };
  const yesHere = () => set({ snippetsOkHere: [...okWithout(waiting.map((w) => w.name)), ...waiting.map((w) => w.ok)] });
  const later = () => {
    notNow = waitingKey;
    setHidden(waitingKey);
  };
  const waitingFor = (name: string) => waiting.find((w) => w.name === name);
  const changed = waiting.some((w) => w.changed);
  return (
    <section className={`settings-cluster ${PROTECTED_CLASS}`} aria-label="Style snippets">
      <h3>Style snippets</h3>
      {waiting.length > 0 && hidden !== waitingKey && (
        <div className="snippet-ask" role="status">
          <p>
            {changed
              ? `${waiting.length === 1 ? 'A style snippet this vault turns on has' : `${waiting.length} style snippets this vault turns on have`} changed since you said yes on this PC.`
              : `This vault turns on ${waiting.length === 1 ? 'a style snippet' : `${waiting.length} style snippets`} that ${waiting.length === 1 ? 'isn’t' : 'aren’t'} on here yet.`}{' '}
            <span className="hint">{waiting.map((w) => w.name.replace(/\.css$/i, '')).join(', ')}</span>
          </p>
          <div className="snippet-tools">
            <button type="button" className="button primary" onClick={yesHere}>
              Turn {waiting.length === 1 ? 'it' : 'them'} on here
            </button>
            <button type="button" className="button" onClick={later}>
              Not now
            </button>
          </div>
        </div>
      )}
      <Row
        title="Style snippets"
        hint="Your own CSS for small changes to how Ironleaf looks. Put .css files in the snippets folder, then switch each one on. Snippets only change looks: anything that would load from elsewhere or run is taken out."
        stacked
      >
        <div className="snippet-box">
          <div className="snippet-tools">
            <button type="button" className="button" onClick={openFolder}>
              Open folder
            </button>
            <button type="button" className="button" onClick={() => void reload()}>
              Reload
            </button>
          </div>
          {list === null ? (
            <p className="hint">Reading your snippets…</p>
          ) : list.length === 0 ? (
            <p className="hint">No snippets yet. Open the folder and add a .css file, then press Reload.</p>
          ) : (
            <ul className="snippet-list">
              {list.map((s) => (
                <li key={s.name} className="snippet-row">
                  <span className="snippet-name">{s.name.replace(/\.css$/i, '')}</span>
                  <span className="snippet-note">
                    {waitingFor(s.name) ? (waitingFor(s.name)!.changed ? 'Changed since you turned it on here' : 'On in this vault, not on this PC yet') : s.dropped.length ? `Taken out: ${s.dropped.join(', ')}` : kb(s.size)}
                  </span>
                  <Toggle label={`${s.name} on or off`} value={prefs.snippets.includes(s.name) && !waitingFor(s.name)} onChange={(on) => void turn(s.name, on)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Row>
    </section>
  );
}
