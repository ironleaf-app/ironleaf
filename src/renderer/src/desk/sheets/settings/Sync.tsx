// Sync and backup: how these notes stand on this PC and the others, Ironleaf Sync, copies of your own, getting things
// back, and bringing notes in and out.

import { useState } from 'react';
import type { SyncFix, SyncView } from '../../../../../shared/vault-sync';
import { HOME_WORDS } from '../../../../../shared/vault-settings';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { toast, usePrefs } from '../../../state/store';
import { VaultTidyDialog } from '../../../components/VaultTidy';
import { Btn, Part, Row, Rows, Slip, Switch, Wait } from '../../kit/parts';
import { Backup } from './Backup';
import { IronleafSync } from './IronleafSync';
import { Export, KeptInStep } from './InAndOut';
import { MoveVault } from './MoveVault';
import { Choice, More, set, Setting, useAct, useRead, when } from './parts';
import { openVault, useHome, useSync, vaultChanged } from './vault';

const base = (rel: string) => rel.split('/').pop()!;

/** Notes changed on two PCs before they met: each copy put into its note, or both kept. */
function Copies({ view, onClose }: { view: SyncView; onClose(): void }) {
  const [busy, act] = useAct();
  const fix = (how: 'merge' | 'keep-both' | 'merge-all', copy?: string) => void act(async () => (toast((await window.nv.sync.fix(how, copy)).words), vaultChanged()));
  const open = (path: string) => (onClose(), A.openPath(path, { where: 'tab' }));
  const notes = view.conflicts.filter((c) => c.note).length;
  return (
    <Slip wide name="Notes changed on two PCs" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{view.conflicts.length ? 'Changed on two PCs' : 'Every copy is dealt with'}</h2>
        {view.conflicts.length > 0 && <p className="d-slip-say">Both versions were kept, the second with its PC’s name added. Merging puts every line of the copy into the note and sends the copy to Recently deleted.</p>}
        <div>
          {view.conflicts.map((c) => (
            <Setting key={c.copy} name={base(c.original).replace(/\.md$/, '')} say={<>{c.pc ? `${c.pc}’s version is beside it.` : 'Another version is beside it.'} {c.note && <><button type="button" className="d-link" onClick={() => open(c.original)}>Open yours</button> or <button type="button" className="d-link" onClick={() => open(c.copy)}>the other</button></>}</>}>
              <Btn kind="quiet" disabled={busy} onClick={() => fix('keep-both', c.copy)}>Keep both</Btn>
              {c.note && <Btn disabled={busy} onClick={() => fix('merge', c.copy)}>Merge</Btn>}
            </Setting>
          ))}
        </div>
        <div className="d-slip-acts">
          <Btn kind={notes > 1 ? 'quiet' : 'main'} onClick={onClose}>Done</Btn>
          {notes > 1 && <Btn kind="main" disabled={busy} onClick={() => fix('merge-all')}>Merge all {notes}</Btn>}
        </div>
      </div>
    </Slip>
  );
}

function RightNow() {
  const { status: view, refresh } = useSync();
  const home = useHome().status;
  const [copies, setCopies] = useState(false);
  const [moving, setMoving] = useState(false);
  const [busy, act] = useAct();
  if (!view) return <Wait lines={3} name="Looking at how these notes sync" />;
  const run = (f: SyncFix) => (f.id === 'conflicts' ? setCopies(true) : void act(async () => (toast((await window.nv.sync.fix(f.id as 'keep-here')).words), vaultChanged())));
  const warning = home?.warning;
  return (
    <Part name="Right now" acts={<Btn kind="quiet" onClick={() => refresh(true)}>Check again</Btn>}>
      {[view.main, ...view.more].map((item, i) => (
        <Setting key={item.id} name={item.title} say={item.words} find={i ? undefined : 'This PC’s sync'}>
          {item.fix && <Btn kind={i ? undefined : 'main'} disabled={busy} onClick={() => run(item.fix!)}>{item.fix.label}</Btn>}
        </Setting>
      ))}
      {warning && (
        <Setting name={warning.title} say={warning.words}>
          {warning.openHere && <Btn onClick={() => void act(() => openVault(warning.openHere!.path, warning.openHere!.name))}>Open “{warning.openHere.name}”</Btn>}
          {warning.moveTo && <Btn onClick={() => setMoving(true)}>Move it…</Btn>}
          <Btn kind="quiet" onClick={() => void act(async () => (await window.nv.home.dismiss(), vaultChanged()))}>Leave it as it is</Btn>
        </Setting>
      )}
      {home?.pcs && home.pcs.length > 0 && (
        <Setting
          name="Your PCs"
          below={
            <Rows name="Your PCs">
              {home.pcs.map((pc) => <Row key={pc.id} name={pc.name} facts={pc.vault ? <><span>{pc.vault.name}</span><span>{pc.vault.placeName}</span></> : 'No notes open'} aside={pc.me ? 'This PC' : pc.online ? 'On now' : pc.lastSeen ? `Seen ${when(pc.lastSeen)}` : ''} />)}
            </Rows>
          }
        />
      )}
      {copies && <Copies view={view} onClose={() => (setCopies(false), refresh(true))} />}
      {moving && home && <MoveVault home={home} onClose={() => setMoving(false)} />}
    </Part>
  );
}

/** The one-off tidy into one task list for each project: seen first, then done on a copy. */
function NewShape() {
  const on = usePrefs().vaultTidy;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Setting name="Tidy my vault into the new shape" say="One task list for each project, meeting actions among the project’s tasks, and questions of their own. Tried on a copy first: your notes stay as they are.">
        {on && <Btn onClick={() => setOpen(true)}>Preview the tidy…</Btn>}
        <Switch on={on} name="Tidy my vault into the new shape" onChange={(vaultTidy) => set({ vaultTidy })} />
      </Setting>
      {open && <VaultTidyDialog onClose={() => setOpen(false)} />}
    </>
  );
}

const EVERY = [0, 1, 2, 5, 10, 15, 30, 60];
const KEEP = [1, 3, 7, 14, 30, 60, 90];
const among = (list: number[], now: number) => (list.includes(now) ? list : [...list, now].sort((a, b) => a - b));

export function Sync() {
  const prefs = usePrefs();
  const [bin] = useRead(() => window.nv.bin.call({ action: 'list' }) as Promise<{ items: unknown[]; others: unknown[] }>);
  const held = bin ? bin.items.length + bin.others.length : 0;
  return (
    <>
      <RightNow />
      <Part name="Ironleaf Sync"><IronleafSync /></Part>
      <Part name="Copies of your own"><Backup /></Part>
      <Part name="Getting things back">
        <Setting name="Earlier versions" say="Every note as it was, including ones you deleted.">
          <Btn onClick={() => openModal({ kind: 'recovery' })}>Open earlier versions</Btn>
        </Setting>
        <Setting name="Keep a copy of a changed note every" say={prefs.recoveryMinutes ? 'Only while it is changing.' : 'No copies are being kept.'}>
          <Choice name="Keep a copy of a changed note every" value={String(prefs.recoveryMinutes)} of={among(EVERY, prefs.recoveryMinutes).map((m) => [String(m), m ? plural(m, 'minute') : 'Never'] as const)} onChange={(m) => set({ recoveryMinutes: Number(m) })} />
        </Setting>
        <Setting name="Keep copies for">
          <Choice name="Keep copies for" value={String(prefs.recoveryDays)} of={among(KEEP, prefs.recoveryDays).map((d) => [String(d), plural(d, 'day')] as const)} onChange={(d) => set({ recoveryDays: Number(d) })} />
        </Setting>
        <Setting name="Recently deleted" say={held ? `${plural(held, 'thing')} in it. Each waits 30 days, then goes.` : 'Empty. What you delete waits here for 30 days.'}>
          <Btn onClick={() => A.openBin()}>Open it</Btn>
        </Setting>
      </Part>
      <Part name="In and out">
        <Setting name="Import" say="A folder or zip of notes, another vault, a spreadsheet, or notes from Evernote, Notion, Keep and others.">
          <Btn onClick={() => A.openImport()}>Bring something in…</Btn>
        </Setting>
        <KeptInStep />
        <Export />
      </Part>
      <More>
        <NewShape />
        <Setting name="Where settings are kept" say="What each PC shares with the others, and what stays put." below={<dl className="set-pairs">{(['vault', 'personal', 'pc'] as const).map((h) => <div key={h}><dt>{HOME_WORDS[h].title}</dt><dd>{HOME_WORDS[h].words}</dd></div>)}</dl>} />
      </More>
    </>
  );
}
