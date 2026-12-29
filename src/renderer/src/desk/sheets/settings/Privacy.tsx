// Privacy and sharing: which assistant may read which level, the level each folder has, what is locked and for how long,
// and the websites made from notes. Levels are kept in the vault, so every PC decides the same (src/main/sensitive.ts).

import { useEffect, useState } from 'react';
import { PRIVATE_LOCK_MINUTES, SECRETS_KEEP_UNLOCKED } from '../../../../../shared/prefs';
import type { MigrationNote, MigrationResult, PrivacyState } from '../../../../../shared/secrets';
import { LEVELS, levelLabel, type Level } from '../../../../../shared/sensitivity';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { loadPrivacyState, privacyStateChanged, startPrivacyAgain, usePrivacy } from '../../../state/privacy';
import { useApp, usePrefs } from '../../../state/store';
import { Btn, Part, PickOne, Slip, Tick, Wait, Word } from '../../kit/parts';
import { Choice, More, OnOff, set, Setting, useAct, useRead } from './parts';
import { Websites } from './Websites';

type Act = (work: () => Promise<PrivacyState>) => void;
const levels = (none: string) => [['', none], ...LEVELS.map((l) => [l.id, l.label] as const)] as const;

function WhoReads({ state, act }: { state: PrivacyState; act: Act }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <div className="set-below" data-setting="Who may read what">
      <table className="d-table set-access">
        <thead><tr><th>Who</th>{LEVELS.map((l) => <th key={l.id} title={l.words}>{l.short}</th>)}</tr></thead>
        <tbody>
          {state.rows.map((r) => {
            const follows = !r.group && !r.own;
            const group = state.rows.find((x) => x.id === r.parent)?.label ?? 'its group';
            const give = (l: Level[] | null) => act(() => window.nv.privacy.setAccess(r.id, l));
            return (
              <tr key={r.id} data-in={r.group ? undefined : ''}>
                <td>
                  <b>{r.label}</b>
                  <small>{follows ? `As ${group}.` : r.words} {!r.group && canEdit && <button type="button" className="d-link" onClick={() => give(follows ? r.levels : null)}>{follows ? 'Set its own' : `As ${group} again`}</button>}</small>
                </td>
                {LEVELS.map((l) => (
                  <td key={l.id}><Tick on={r.levels.includes(l.id)} name={`${r.label} reads ${l.label}`} disabled={!canEdit || l.id === 'open' || follows} onChange={(on) => give(on ? [...r.levels, l.id] : r.levels.filter((x) => x !== l.id))} /></td>
                ))}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr data-setting="Only on your own computer">
            <td>
              <b>Only on your own computer</b>
              <small>Ticked here, a level is read only by a model running on this PC, whoever is allowed above.</small>
            </td>
            {LEVELS.map((l) => (
              <td key={l.id}><Tick on={state.hereOnlyLevels.includes(l.id)} name={`${l.label} stays on your own computer`} disabled={!canEdit} onChange={(on) => act(() => window.nv.privacy.setHereOnly({ level: l.id }, on))} /></td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Folders({ state, act }: { state: PrivacyState; act: Act }) {
  const canEdit = useApp((s) => s.canEdit);
  const usual = state.folders.filter((f) => f.suggested && !f.level);
  const likely = (f: PrivacyState['folders'][number]) => !!(f.level || f.suggested || f.hereOnly);
  const rest = state.folders.filter((f) => !likely(f) && f.notes > 0);
  const row = (f: PrivacyState['folders'][number]) => (
    <label key={f.folder}>
      <span>{f.folder.replaceAll('/', ' / ')} <small className="is-whole">{f.notes ? plural(f.notes, 'note') : 'Empty'}{f.suggested && !f.level && `, usually ${levelLabel(f.suggested)}`}</small></span>
      <Choice name={`Level of ${f.folder}`} value={f.level ?? ''} disabled={!canEdit} of={levels('No level')} onChange={(v) => act(() => window.nv.privacy.setFolder(f.folder, (v || null) as Level | null))} />
      <Tick on={f.hereOnly} name={`${f.folder} stays on your own computer`} disabled={!canEdit} onChange={(on) => act(() => window.nv.privacy.setHereOnly({ folder: f.folder }, on))} />
    </label>
  );
  return (
    <>
      <Setting
        name="Areas and folders"
        say="A folder’s level is what everything in it has, unless a note says its own. Tick one to keep it to models on your own computer."
        below={
          <>
            <div className="set-levels" data-here>
              <p aria-hidden="true"><span /><span>Level</span><span>Own computer only</span></p>
              {state.folders.filter(likely).map(row)}
            </div>
            {rest.length > 0 && <details className="set-more"><summary>{plural(rest.length, 'other folder')}</summary><div className="set-levels" data-here>{rest.map(row)}</div></details>}
          </>
        }
      >
        {usual.length > 0 && <Btn disabled={!canEdit} title={usual.map((f) => `${f.folder}: ${levelLabel(f.suggested!)}`).join('\n')} onClick={() => act(async () => { for (const f of usual) await window.nv.privacy.setFolder(f.folder, f.suggested!); return window.nv.privacy.state(); })}>Use the usual levels</Btn>}
      </Setting>
      {state.types.length > 0 && (
        <details className="set-more" data-setting="Note types">
          <summary>Levels by type of note</summary>
          <div className="set-levels">
            {state.types.map((t) => (
              <label key={t.id}><span>{t.name}</span><Choice name={`Level of ${t.name}`} value={t.level ?? ''} disabled={!canEdit} of={levels('As its folder says')} onChange={(v) => act(() => window.nv.privacy.setType(t.id, (v || null) as Level | null))} /></label>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

/** Locked notes sorted into levels, so the assistants allowed can use them. Each is read back before its locked copy goes. */
function Sort({ onClose }: { onClose(): void }) {
  const [plan] = useRead<MigrationNote[]>(() => window.nv.migrate.plan());
  const [chosen, setChosen] = useState<Record<string, { level?: Level | ''; to?: string }>>({});
  const [done, setDone] = useState<MigrationResult | null>(null);
  const [busy, act] = useAct();
  const levelOf = (n: MigrationNote) => chosen[n.path]?.level ?? n.suggested;
  const going = plan?.filter(levelOf).length ?? 0;
  const run = () => act(async () => setDone(await window.nv.migrate.run(plan!.map((n) => { const level = levelOf(n); return level ? { path: n.path, level, destination: chosen[n.path]?.to ?? n.destination } : { path: n.path, keep: true }; }))));
  return (
    <Slip wide name="Sort private notes into levels" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{done ? `${plural(done.moved, 'note')} moved` : 'Sort private notes into levels'}</h2>
        <p className="d-slip-say">{done ? `${done.kept ? `${plural(done.kept, 'note')} stayed locked. ` : ''}${done.secrets ? `${plural(done.secrets, 'secret')} found in them went into Secrets. ` : ''}Each was read back before its locked copy went to Recently deleted.` : 'A note with a level joins your other notes, and the assistants you allow can use it. One you keep locked is never seen by any of them. Passwords found inside go into Secrets first.'}</p>
        {done?.problems.map((p) => <p key={p} className="set-wrong" role="alert">{p}</p>)}
        {done ? (
          <ul className="set-lines">{done.placed.map((p) => <li key={p.to}><Word onClick={() => (onClose(), A.openPath(p.to, { where: 'tab' }))}>{p.to}</Word>, {levelLabel(p.level)}</li>)}</ul>
        ) : plan ? (
          <div className="set-levels">
            {plan.map((n) => (
              <label key={n.path}>
                <span>{n.title} {n.secrets > 0 && <small>{plural(n.secrets, 'secret')} inside</small>}</span>
                <Choice name={`Level of ${n.title}`} value={levelOf(n)} of={levels('Keep it locked')} onChange={(level) => setChosen((c) => ({ ...c, [n.path]: { ...c[n.path], level: level as Level | '' } }))} />
                {levelOf(n) && <input className="d-box" aria-label={`Where ${n.title} goes`} value={chosen[n.path]?.to ?? n.destination} onChange={(e) => setChosen((c) => ({ ...c, [n.path]: { ...c[n.path], to: e.target.value } }))} />}
              </label>
            ))}
          </div>
        ) : <Wait lines={4} name="Reading your private notes" />}
        <div className="d-slip-acts">
          <Btn kind={done ? 'main' : 'quiet'} onClick={onClose}>{done ? 'Done' : 'Cancel'}</Btn>
          {!done && <Btn kind="main" disabled={busy || !going} onClick={() => void run()}>{going ? `Move ${plural(going, 'note')}` : 'Nothing to move'}</Btn>}
        </div>
      </div>
    </Slip>
  );
}

export function Privacy() {
  const kept = usePrivacy().state;
  const prefs = usePrefs();
  const ai = prefs.useAi;
  const canEdit = useApp((s) => s.canEdit);
  const [sorting, setSorting] = useState(false);
  const [, run] = useAct();
  useEffect(() => void loadPrivacyState(), []);
  const act: Act = (work) => void run(async () => privacyStateChanged(await work()));
  const mine = kept?.privateNotes;
  return (
    <>
      {ai && kept && kept.health.state !== 'fine' && (
        <Setting name={kept.health.state === 'closed' ? 'Everything is closed to AI for now' : 'Your privacy choices were read from a copy'} say={kept.health.words}>
          <Btn kind="quiet" onClick={() => act(() => window.nv.privacy.putRight('again'))}>Read the file again</Btn>
          {kept.health.state === 'copy' ? <Btn onClick={() => act(() => window.nv.privacy.putRight('copy'))}>Put the copy back</Btn> : <Btn kind="danger" disabled={!canEdit} onClick={() => void run(startPrivacyAgain)}>Start again…</Btn>}
        </Setting>
      )}
      {ai && <Part name="Who may read what">
        <p className="d-said">Every note and file has a level. An assistant reads only the levels ticked for it here, by any road. None of them can ever read Secrets.</p>
        {kept ? <WhoReads state={kept} act={act} /> : <Wait lines={4} name="Reading who may read what" />}
        {kept && <Setting name="Family-private photos" say="Even an assistant allowed to read them."><PickOne name="Family-private photos" value={kept.photos} of={[{ id: 'ask', label: 'Ask me each time' }, { id: 'never', label: 'Never' }]} onChange={(rule) => act(() => window.nv.privacy.setPhotos(rule))} /></Setting>}
        {kept && <Folders state={kept} act={act} />}
        <Setting name="What the AI has seen" say="Every note it has read, when and what for, with a press to keep one from it.">
          <Btn onClick={() => A.openSingle('seen', 'tab')}>See the list</Btn>
        </Setting>
      </Part>}
      <Part name="Locked">
        <Setting name="Secrets" say="Passwords, passcodes, licence keys and ID numbers. A note links to one without holding it.">
          <Btn onClick={() => A.openLocked('secrets')}>Open Secrets</Btn>
        </Setting>
        <Setting name="Private notes" say={!mine?.exists ? 'None yet. They are locked with a password of their own.' : `${mine.unlocked ? plural(mine.count, 'private note') : 'Yours'}, ${ai ? 'locked where no assistant reaches' : 'under one lock'}.`}>
          {mine?.exists && (mine.unlocked ? <Btn kind="quiet" disabled={!canEdit} onClick={() => setSorting(true)}>Sort into levels…</Btn> : <Btn kind="quiet" onClick={() => A.openLocked('notes')}>Unlock to sort them</Btn>)}
          <Btn onClick={() => A.openLocked('notes')}>{mine?.exists ? 'Open private notes' : 'Set them up'}</Btn>
        </Setting>
        <Setting name="Stay unlocked for" say={SECRETS_KEEP_UNLOCKED.find((o) => o.id === prefs.secretsKeepUnlocked)?.hint}>
          <Choice name="Stay unlocked for" value={prefs.secretsKeepUnlocked} disabled={!canEdit} of={SECRETS_KEEP_UNLOCKED.map((o) => [o.id, o.label] as const)} onChange={(secretsKeepUnlocked) => set({ secretsKeepUnlocked, secretsKeepUnlockedChosen: true })} />
        </Setting>
        {prefs.secretsKeepUnlocked === 'strict' && (
          <Setting name="Ask again after" say="With no use at all. Reading counts as use.">
            <Choice name="Ask again after" value={String(prefs.privateLockMinutes)} disabled={!canEdit} of={PRIVATE_LOCK_MINUTES.map((m) => [String(m), m ? plural(m, 'minute') : 'Only when Ironleaf closes'] as const)} onChange={(m) => set({ privateLockMinutes: Number(m) })} />
          </Setting>
        )}
        <Setting name="Find secrets in notes" say="Passwords, card numbers and keys already written in your notes, each moved into Secrets with Undo.">
          <Btn onClick={() => A.openLocked('scan')}>Look now</Btn>
        </Setting>
      </Part>
      <Part name="Websites"><Websites /></Part>
      <More>
        <OnOff of="secretsLockOnWindowsLock" name="Lock when this PC locks or sleeps" say="Off, only signing out or the time above locks them." />
        <Setting name="Activity" say={ai ? 'Who or what read, changed or was refused something sensitive, and when.' : 'What read, changed or was refused something locked, and when.'}>
          <Btn onClick={() => A.openLocked('activity')}>Open the record</Btn>
        </Setting>
      </More>
      {sorting && <Sort onClose={() => (setSorting(false), act(() => window.nv.privacy.state()))} />}
    </>
  );
}
