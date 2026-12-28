// Who read what: every time an assistant or a program read, saw or was refused something, and every value shown or copied.

import { useEffect, useMemo, useState } from 'react';
import { ACTION_WORDS, auditCsv, LEVELS, levelLabel, type AuditEntry, type Level } from '../../../../../shared/sensitivity';
import { plural } from '../../../../../shared/words';
import { resolveAny } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { usePrivacy } from '../../../state/privacy';
import { showError, toast } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, Find, None, Pick, SheetPage, Wait } from '../../kit/parts';

const BACK = [{ months: 1, words: 'This month' }, { months: 3, words: 'Last 3 months' }, { months: 12, words: 'Last 12 months' }];
const SHOWN = 500;
const day = (ms: number) => new Date(ms).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
/** Its note or file. A secret's row opens nothing. */
const openable = (item: string) => (item.startsWith('Secret: ') ? null : resolveAny(item));

export function Activity({ tab, back }: { tab: TabState; back(): void }) {
  const { revision } = usePrivacy();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [months, setMonths] = useState(3);
  const [who, setWho] = useState<string | null>(null);
  const [level, setLevel] = useState<Level | null>(null);
  const [find, setFind] = useState('');
  useEffect(() => void window.nv.audit.list(months).then(setEntries, showError), [months, revision]);
  const people = useMemo(() => [...new Set((entries ?? []).map((e) => e.whoName))].sort((a, b) => (a === 'You' ? -1 : b === 'You' ? 1 : a.localeCompare(b))), [entries]);
  const words = find.trim().toLowerCase();
  const rows = (entries ?? []).filter((e) => (!who || e.whoName === who) && (!level || e.level === level) && `${e.item} ${e.detail ?? ''} ${ACTION_WORDS[e.action]}`.toLowerCase().includes(words));
  const save = async () => {
    try {
      const where = await window.nv.exports.csv('Ironleaf audit trail', `\ufeff${auditCsv(rows)}`);
      if (!where) return;
      await window.nv.audit.exported(where);
      toast(`Saved ${plural(rows.length, 'entry', 'entries')} to ${where.split(/[\\/]/).pop()}.`, { label: 'Show', run: () => void window.nv.exports.reveal(where) });
    } catch (err) {
      showError(err);
    }
  };
  return (
    <SheetPage tab={tab} room="wide" crumb={<button type="button" onClick={back}>Locked</button>} title="What was read, and when" lede="Every time an assistant or another program read something, or was refused, and every password you looked at or copied." acts={<Btn disabled={!rows.length} onClick={() => void save()}>Save as a table</Btn>}>
      <div className="d-bar">
        <Find value={find} onChange={setFind} placeholder="Find in this list" />
        <Pick name="Who" menu={() => [null, ...people].map((p) => ({ label: p ?? 'Everyone', checked: p === who, run: () => setWho(p) }))}>{who ?? 'Everyone'}</Pick>
        <Pick name="How private" menu={() => [null, ...LEVELS].map((l) => ({ label: l?.label ?? 'Every level', checked: (l?.id ?? null) === level, run: () => setLevel(l?.id ?? null) }))}>{level ? levelLabel(level) : 'Every level'}</Pick>
        <Pick name="How far back" menu={() => BACK.map((b) => ({ label: b.words, checked: b.months === months, run: () => setMonths(b.months) }))}>{BACK.find((b) => b.months === months)!.words}</Pick>
      </div>
      {!entries ? (
        <Wait />
      ) : !rows.length ? (
        <None title={entries.length ? 'Nothing in the list matches' : 'Nothing yet'}>{!entries.length && 'The first time an assistant reads something, or you copy a password, it is written down here.'}</None>
      ) : (
        <div className="d-table-box">
          <table className="d-table">
            <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Did</th><th scope="col">To</th></tr></thead>
            <tbody>
              {rows.slice(0, SHOWN).map((e, i) => {
                const path = openable(e.item);
                return (
                  <tr key={`${e.at}-${i}`}>
                    <td className="tm-when">{(i === 0 || day(rows[i - 1].at) !== day(e.at)) && <b>{day(e.at)}</b>}<span>{time(e.at)}</span></td>
                    <td>{e.whoName}{e.pc && <small className="d-facts">{e.pc}</small>}</td>
                    <td data-tone={e.action === 'refused' ? 'late' : undefined}>{ACTION_WORDS[e.action] ?? e.action}</td>
                    <td>
                      {path ? <button type="button" className="d-link" onClick={() => A.openPath(path, { where: 'tab' })}>{A.titleOf(path)}</button> : e.item.replace(/^Secret: /, '')}
                      {(e.detail || (e.level && e.level !== 'open')) && <small className="d-facts">{e.level && e.level !== 'open' && <span>{levelLabel(e.level)}</span>}{e.detail && <span>{e.detail}</span>}</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > SHOWN && <p className="d-said">These are the newest {SHOWN}. Save it as a table to have all {rows.length.toLocaleString('en-AU')}.</p>}
    </SheetPage>
  );
}
