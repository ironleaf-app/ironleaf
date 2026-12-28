// Health's settings: what it asks and when, what it keeps, what you are after, the log notes it can take in, and where
// it is all kept.

import { useEffect, useState } from 'react';
import type { LogNoteOffer } from '../../../../../../main/modules';
import { isoOf } from '../../../../../../shared/finance';
import { dayWords, timeWords, type Measure, type MeasureGroup, type MeasureKind } from '../../../../../../shared/health';
import { keyProtectedWords, keyStoreMissingWords } from '../../../../../../shared/key-protection';
import { accessOf, AGENT_GROUPS, levelLabel } from '../../../../../../shared/sensitivity';
import { openMenu } from '../../../../components/Menu';
import { errorMessage } from '../../../../lib/errors';
import * as A from '../../../../state/actions';
import { openModal } from '../../../../state/modals';
import { moduleChanged } from '../../../../state/modules';
import { useAi } from '../../../../state/ai';
import { usePrivacy } from '../../../../state/privacy';
import { showError, toast, useApp } from '../../../../state/store';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { Facts } from '../../../kit/pack';
import { Btn, Part, Row, Rows, Tick, Tool, Word } from '../../../kit/parts';
import { whenSaid } from '../self/days';
import { Cell, numberIn, Put, PutOne } from '../self/Put';
import { listed } from '../self/words';
import { exportItems, HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { some } from './Training';
import { askIn, keep, putAway } from './Track';
import { H, type HealthStatus } from './useHealth';

const GROUPS: { id: MeasureGroup; label: string }[] = [{ id: 'checkin', label: 'How the day was' }, { id: 'body', label: 'Body' }, { id: 'sleep', label: 'Sleep' }, { id: 'food', label: 'Food and water' }, { id: 'habit', label: 'Habits' }, { id: 'other', label: 'Something else' }];
const KINDS: Record<MeasureKind, string> = { number: 'A number', scale: 'A score', yesno: 'Yes or no', text: 'Words' };
const TARGETS = [['kcal', 'Energy a day', 'kcal'], ['protein', 'Protein a day', 'g'], ['sessionsPerWeek', 'Sessions a week', ''], ['sleep', 'Sleep a night', 'h']] as const;

export function KeepsPage({ status, ...p }: HealthProps & { status: HealthStatus | null }) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const { store } = usePrivacy();
  const ai = useAi();
  const readers = AGENT_GROUPS.filter((g) => accessOf(store, g.id).includes('health'));
  const asked = db.checkin.measures.flatMap((id) => db.measures.filter((m) => m.id === id && !m.archived));
  const put = (m: Measure, next: Record<string, unknown>) => void p.change('measures', m, next);
  const away = db.measures.filter((m) => m.archived);
  const add = () =>
    openRecordForm({
      title: 'Something new to keep',
      icon: 'chart',
      ok: 'Keep it',
      fields: [
        { key: 'name', label: 'What it is', kind: 'text', required: true, wide: true, placeholder: 'Resting heart rate' },
        { key: 'kind', label: 'Written as', kind: 'choice', options: Object.keys(KINDS), optionLabels: KINDS, value: 'number' },
        { key: 'unit', label: 'Unit', kind: 'text', placeholder: 'bpm', show: (v) => valueWords(v, 'kind') === 'number' },
        { key: 'group', label: 'Kept with', kind: 'choice', options: GROUPS.map((g) => g.id), optionLabels: Object.fromEntries(GROUPS.map((g) => [g.id, g.label])), value: 'other', show: (v) => valueWords(v, 'kind') !== 'yesno' },
      ],
      submit: async (v) => {
        const kind = valueWords(v, 'kind') as MeasureKind;
        await keep(db, act, valueWords(v, 'name'), { kind, group: kind === 'yesno' ? 'habit' : valueWords(v, 'group'), ...(kind === 'number' && valueWords(v, 'unit') ? { unit: valueWords(v, 'unit') } : {}), ...(kind === 'scale' ? { min: 1, max: 10 } : {}) });
      },
    });
  return (
    <HealthSheet tab={p.tab} record={{ title: 'Settings', from: 'overview' }} lede={asked.length ? `Each day from ${timeWords(db.checkin.time)} it asks about ${listed(asked.map((m) => m.name.toLowerCase()), 8)}.` : 'It asks nothing each day yet: tick what it should ask.'}>
      {(status?.problem || (status && !status.protectable)) && <p className="ps-warn">{status.problem ?? `This PC can’t protect the key right now (${keyStoreMissingWords(window.nv.window.platform)}), so nothing new can be saved.`}</p>}
      <Part name="What it asks and keeps" acts={<Btn kind="quiet" disabled={!canEdit} onClick={add}>Keep something new</Btn>}>
        <Facts of={[['Asks from', <Put name="Asks from" kind="time" value={db.checkin.time} shown={timeWords(db.checkin.time)} onSave={(time) => time && void act(H().settings({ checkin: { ...db.checkin, time } }))} />]]} />
        <div className="d-table-box ps-over">
          <table className="d-table ps-table">
            <thead><tr><th>What</th><th>Written as</th><th>Unit</th><th>Kept with</th><th>Asked each day</th><th aria-label="Put away" /></tr></thead>
            <tbody>
              {db.measures.filter((m) => !m.archived).map((m) => (
                <tr key={m.id}>
                  <td><Cell name="What" value={m.name} onSave={(name) => name && put(m, { name })} /></td>
                  <td>{KINDS[m.kind]}{m.kind === 'scale' && `, ${m.min ?? 1} to ${m.max ?? 10}`}</td>
                  <td>{m.kind === 'number' && <Cell name={`${m.name}, unit`} value={m.unit ?? ''} onSave={(unit) => put(m, { unit: unit || null })} />}</td>
                  <td><PutOne name={`${m.name} is kept with`} value={m.group} of={GROUPS} onSave={(group) => put(m, { group })} /></td>
                  <td><Tick on={db.checkin.measures.includes(m.id)} name={`Ask ${m.name} each day`} disabled={!canEdit} onChange={(on) => askIn(db, act, m, on)} /></td>
                  <td><Tool icon="close" name={`Put ${m.name} away`} disabled={!canEdit} onClick={() => putAway(act, m)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {away.length > 0 && (
          <p className="d-said ps-under">
            {some(away.length, 'thing')} put away, with {away.length === 1 ? 'its' : 'their'} days. <Word disabled={!canEdit} onClick={(e) => openMenu(e.currentTarget, away.map((m) => ({ label: m.name, run: () => void act(H().put('measures', { ...m, archived: false }), `${m.name} is back, with its days.`) })))}>Bring one back</Word>
          </p>
        )}
      </Part>
      <Part name="What you are after">
        <Facts of={TARGETS.map(([k, label, unit]) => [label, <Put name={label} kind="number" add="Set one" value={db.targets[k]?.toString() ?? ''} shown={`${db.targets[k]?.toLocaleString('en-AU')} ${unit}`} onSave={(v) => void act(H().settings({ targets: { [k]: numberIn(v) } }))} />])} />
      </Part>
      <LogNotes db={db} />
      <Part name="Where it is kept, and who can read it">
        <div className="ps-prose">
          <p>Your health records are kept on this PC only, in their own encrypted file, with the key {keyProtectedWords(window.nv.window.platform, { account: true })}. They are not in your vault, so they don’t sync to your other PCs{ai ? ', and they are never sent to an assistant unless you ask it something specific; then only the entries that answer it, with a line in Settings › Privacy and secrets › Activity' : ', and they are sent nowhere'}.</p>
          {ai && <p>{readers.length ? `Assistants that may use ${levelLabel('health')} records now: ${readers.map((g) => g.label).join(', ')}.` : `No assistant may use ${levelLabel('health')} records yet, so none of them can read or log anything here.`} <button type="button" className="d-link" onClick={() => openModal({ kind: 'settings', section: 'privacy' })}>Change who</button></p>}
          <p>{NOT_ADVICE}</p>
          {status?.words && <p>{status.words.replaceAll(' · ', ', ')}.</p>}
        </div>
        <div className="d-bar ps-over">{exportItems().map((i) => 'label' in i && <Btn key={i.label} onClick={() => i.run?.()}>{i.label}</Btn>)}</div>
      </Part>
    </HealthSheet>
  );
}

/** Notes with a dated entry a day, which can come into Health: copied, or moved and put back. */
function LogNotes({ db }: Pick<HealthProps, 'db'>) {
  const canEdit = useApp((s) => s.canEdit);
  const [offers, setOffers] = useState<LogNoteOffer[] | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void H().logNotes().then((o) => live && setOffers(o), (err) => live && setFailed(errorMessage(err)));
    return () => void (live = false);
  }, [db.imports]);
  const take = (path: string, moved: boolean) => {
    setBusy(true);
    void H().takeIn([path], moved).then((r) => { toast(r.words); moduleChanged(); }, showError).finally(() => setBusy(false));
  };
  const back = (id: string) => void H().putBack(id).then((x) => { toast(x.words, { label: 'Open', run: () => A.openPath(x.path) }); moduleChanged(); }, showError);
  const moved = db.imports.filter((r) => r.moved && !r.restored);
  if (!failed && !offers?.length && !moved.length) return null;
  return (
    <Part name="Log notes" count={offers?.length || undefined}>
      <p className="d-said">A note with a dated entry a day can come into Health. Copy keeps the note where it is; Move puts it in Recently deleted and keeps its words here exactly, so it can be put back. A project’s Tracker or Habit reads its log note, so it shows nothing once that note is moved.</p>
      {failed && <p className="ps-warn">{failed}</p>}
      <Rows name="Log notes">
        {offers?.map((o) => (
          <Row
            key={o.path}
            name={o.title}
            say={o.plan.fields.map((f) => `${f.field}${f.make ? ', new' : ''}`).join('; ')}
            facts={[some(o.plan.days, 'day'), o.plan.first && `${dayWords(o.plan.first)} to ${dayWords(o.plan.last!)}`, o.level !== 'open' && levelLabel(o.level), o.taken && `${o.taken.moved ? 'Moved' : 'Copied'} in ${whenSaid(isoOf(new Date(o.taken.at)))}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
            onOpen={(e) => void A.openPath(o.path, { where: A.whereOf(e) })}
            acts={<><Btn kind="quiet" disabled={busy || !canEdit} onClick={() => take(o.path, false)}>Copy in</Btn><Btn kind="quiet" disabled={busy || !canEdit} onClick={() => take(o.path, true)}>Move in</Btn></>}
          />
        ))}
        {moved.map((r) => <Row key={r.id} name={r.title} say={`It was ${r.path}`} facts={<span>{some(r.entries, 'entry', 'entries')}</span>} aside={`Moved in ${whenSaid(isoOf(new Date(r.at)))}`} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => back(r.id)}>Put it back as a note</Btn>} />)}
      </Rows>
    </Part>
  );
}
