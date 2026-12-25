// What the notes themselves need, said on Today only when it is true: a yes the assistant is waiting for, a vault found
// on this new PC, notes with no copy anywhere else, PCs with different vaults open, sync or a backup in trouble.

import { useEffect, useRef, useState } from 'react';
import type { BackupView } from '../../../../../shared/backup';
import type { PrivacyHealth, PutRight } from '../../../../../shared/sensitivity';
import type { ChatWaiting } from '../../../../../shared/types';
import { countWords } from '../../../../../shared/vault-place';
import * as A from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { startPrivacyAgain } from '../../../state/privacy';
import { loadSettings, showError, toast } from '../../../state/store';
import { Btn, Part, Rows } from '../../kit/parts';
import { MoveVault } from '../settings/MoveVault';
import { openVault, settle, useHome, usePlace, useSync, vaultChanged } from '../settings/vault';
import { Waiting } from '../ask/Cards';
import { Line } from './Line';

/** What the assistant would like to do, wherever it was asked, to answer from here. */
export function ForYourYes() {
  const [cards, setCards] = useState<ChatWaiting[]>([]);
  // One answered here stays in its place, saying what came of it, until the page is opened again.
  const seen = useRef<string[]>([]);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const open = await window.nv.ai.waiting();
      const answered = seen.current.filter((id) => !open.some((c) => c.id === id));
      const all = new Map([...open, ...(answered.length ? await window.nv.ai.waiting(answered) : [])].map((c) => [c.id, c]));
      seen.current = [...new Set([...seen.current, ...all.keys()])].filter((id) => all.has(id));
      if (live) setCards(seen.current.map((id) => all.get(id)!));
    };
    const again = () => void load().catch(() => undefined);
    again();
    const off = window.nv.ai.onWaiting(again);
    return () => {
      live = false;
      off();
    };
  }, []);
  if (!cards.length) return null;
  return <Part name="Waiting for your yes"><Waiting cards={cards} /></Part>;
}

function useBackup(): BackupView | null {
  const [view, setView] = useState<BackupView | null>(null);
  useEffect(() => {
    void window.nv.backup.view().then(setView, () => undefined);
    return window.nv.backup.onChange(setView);
  }, []);
  return view;
}

function usePrivacy(): [PrivacyHealth | null, (how: PutRight) => void] {
  const [health, setHealth] = useState<PrivacyHealth | null>(null);
  useEffect(() => void window.nv.privacy.health().then(setHealth, () => undefined), []);
  const put = (how: PutRight) => (how === 'nothing-marked' ? startPrivacyAgain() : window.nv.privacy.putRight(how));
  return [health, (how) => void put(how).then(async () => setHealth(await window.nv.privacy.health()), showError)];
}

/** Where the notes are and how they are kept, a line for each thing that needs a look. */
export function Keeping() {
  const place = usePlace();
  const home = useHome().status;
  const sync = useSync().status;
  const backup = useBackup();
  const [privacy, putRight] = usePrivacy();
  const [moving, setMoving] = useState(false);
  const act = (what: () => Promise<unknown>) => void what().catch(showError);
  const at = place.status;
  const warning = home?.warning;
  const failed = [backup?.git.prefs.on && backup.git.error ? ['The Git copy of your notes failed.', backup.git.error] : null, backup?.sync.prefs.on && backup.sync.error ? ['The copy in your sync folder failed.', backup.sync.error] : null].filter((f) => f !== null);
  const trouble = sync && sync.place.kind !== 'local' && (sync.main.tone === 'bad' || sync.main.tone === 'warn') ? sync.main : null;
  const found = !warning && at?.found;
  const only = !warning && !found && at?.onlyHereCard;
  if (!warning && !found && !only && !trouble && !failed.length && (!privacy || privacy.state === 'fine')) return null;
  const mine = at?.isLibrary !== false;
  return (
    <Part name="Your notes">
      <Rows name="Your notes">
        {privacy && privacy.state !== 'fine' && (
          <Line
            say={privacy.state === 'closed' ? 'Everything is closed to AI for now.' : 'Ironleaf is using a copy of your privacy choices.'}
            more={privacy.words}
            acts={<><Btn kind="quiet" onClick={() => putRight('again')}>Read it again</Btn>{privacy.state === 'copy' ? <Btn onClick={() => putRight('copy')}>Put the copy back</Btn> : <Btn kind="danger" onClick={() => putRight('nothing-marked')}>Start again…</Btn>}<Btn kind="quiet" onClick={() => A.openSettings('privacy')}>Open privacy</Btn></>}
          />
        )}
        {warning && (
          <Line
            say={warning.title}
            more={warning.words}
            acts={
              <>
                {warning.openHere && <Btn onClick={() => act(() => openVault(warning.openHere!.path, warning.openHere!.name))}>Open “{warning.openHere.name}”</Btn>}
                {warning.moveTo && <Btn kind={warning.openHere ? 'quiet' : undefined} onClick={() => setMoving(true)}>Move this one…</Btn>}
                <Btn kind="quiet" onClick={() => act(async () => (await window.nv.home.dismiss(), vaultChanged()))}>Leave it as it is</Btn>
              </>
            }
          />
        )}
        {found && (
          <Line
            say={`Your notes are already in ${found.name}: ${countWords(found.notes, 'note')}${found.projects ? ` and ${countWords(found.projects, 'project')}` : ''}.`}
            more={`They are at ${found.path}. Open them to carry on where you left off; this new, empty set is put aside.`}
            acts={
              <>
                <Btn
                  onClick={() =>
                    act(async () => {
                      await settle();
                      const done = await window.nv.place.openFound(found.path);
                      if (!done) return;
                      await loadSettings();
                      vaultChanged();
                      toast(done.words);
                    })
                  }
                >
                  Open them
                </Btn>
                <Btn kind="quiet" onClick={() => act(async () => (await window.nv.place.dismiss('found', found.path), vaultChanged()))}>Start fresh here</Btn>
              </>
            }
          />
        )}
        {only && (
          <Line
            say={`${mine ? 'Your' : 'These'} notes are only on this PC.`}
            more="If it is lost or breaks they go with it, and your other PCs can’t see them. In a folder that is kept in step, such as OneDrive, they follow you."
            acts={<><Btn onClick={() => openModal({ kind: 'move-vault' })}>Move them…</Btn><Btn kind="quiet" onClick={() => act(async () => (await window.nv.place.dismiss('tip', at.folder), vaultChanged()))}>Not now</Btn></>}
          />
        )}
        {trouble && <Line say={`${trouble.title}.`} more={trouble.words} open={() => A.openSettings('backups')} />}
        {failed.map(([say, why]) => <Line key={say} say={say} more={why} open={() => A.openSettings('backups')} />)}
      </Rows>
      {moving && home && <MoveVault home={home} onClose={() => setMoving(false)} />}
    </Part>
  );
}
