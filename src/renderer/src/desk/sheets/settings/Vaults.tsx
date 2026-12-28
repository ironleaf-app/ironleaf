// The vaults on this PC, as a list to open from, with a new one and a whole copy of this one.

import { useState } from 'react';
import { countWords, sizeWords } from '../../../../../shared/vault-place';
import { placeLine } from '../../../../../shared/vault-home';
import { prompt } from '../../../components/Dialogs';
import { loadSettings, showError, toast } from '../../../state/store';
import { Btn, Row, Rows } from '../../kit/parts';
import { MoveVault } from './MoveVault';
import { Setting, useAct } from './parts';
import { folderTail, openVault, settle, useHome, vaultChanged } from './vault';

/** Folders a move left behind, kept until the person says they can go. */
export function LeftBehind() {
  const { status } = useHome();
  const [busy, act] = useAct();
  const settleIt = (from: string, how: 'trash' | 'keep') => void act(async () => (toast(await window.nv.home.oldFolder(from, how)), vaultChanged()));
  return status?.oldFolders.map((f) => (
    <Setting key={f.from} name="The old folder is still there" say={<>Your notes moved from <span className="set-path">{f.from}</span>. Nothing uses it now.</>}>
      <Btn kind="quiet" disabled={busy} onClick={() => settleIt(f.from, 'keep')}>Keep it</Btn>
      <Btn disabled={busy} onClick={() => settleIt(f.from, 'trash')}>Put it in Recently deleted</Btn>
    </Setting>
  ));
}

export function Vaults() {
  const { status } = useHome();
  const [moving, setMoving] = useState(false);
  const [busy, act] = useAct();
  const [packed, setPacked] = useState('');
  if (!status) return null;
  const add = async () => {
    const name = (await prompt('A new vault', { placeholder: 'Work', message: `For notes you keep apart. It goes in ${folderTail(status.home)}, and opens straight away.`, ok: 'Make it' }))?.trim();
    if (!name) return;
    await settle();
    const info = await window.nv.home.newVault(name, false);
    if (!info) return;
    await loadSettings();
    vaultChanged();
    toast(`“${info.name}” is ready and open.`);
  };
  const pack = async () => {
    const stop = window.nv.home.onProgress((p) => setPacked(p.total ? `Packing ${sizeWords(p.done)} of ${sizeWords(p.total)}.` : 'Packing.'));
    try {
      await settle();
      const done = await window.nv.home.exportVault();
      if (done) toast(done.words);
    } finally {
      stop();
      setPacked('');
    }
  };
  return (
    <>
      <Setting
        name="Your vaults"
        say={`They live in ${folderTail(status.home)}${status.homePlace.kind === 'local' ? ', only on this PC' : `, kept on your other PCs by ${status.homePlace.name}`}.`}
        below={
          <Rows name="Your vaults">
            {status.vaults.map((v) => (
              <Row
                key={v.path}
                name={v.name}
                on={v.open}
                facts={<><span className="set-path">{v.path}</span><span>{placeLine(v.place)}</span>{v.pcs.length > 0 && <span>Open on {v.pcs.join(', ')}</span>}</>}
                aside={v.open ? 'Open now' : countWords(v.notes, 'note')}
                onOpen={v.open ? undefined : () => void openVault(v.path, v.name).catch(showError)}
              />
            ))}
          </Rows>
        }
      >
        <Btn disabled={busy} onClick={() => void act(add)}>New vault…</Btn>
        {status.moveTo && <Btn onClick={() => setMoving(true)}>Move this one there…</Btn>}
      </Setting>
      <Setting name="Export vault" say={packed || 'The whole vault in one zip, with Ironleaf’s settings for it, to keep or to bring in on another PC.'}>
        <Btn disabled={busy || !status.current} onClick={() => void act(pack)}>Choose where…</Btn>
      </Setting>
      {moving && <MoveVault home={status} onClose={() => setMoving(false)} />}
    </>
  );
}
