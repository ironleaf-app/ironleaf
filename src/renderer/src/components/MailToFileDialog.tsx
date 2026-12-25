// SPDX-License-Identifier: AGPL-3.0-or-later
// An email put with a client's notes: which one, from Outlook's newest or the ones that say some words, and which
// folder. It is saved as a note with its attachments beside it, and the same email twice is kept once.

import { useCallback, useEffect, useState } from 'react';
import type { MailHit } from '../../../main/connect/service';
import { plural } from '../../../shared/words';
import { Btn, Find, None, Pick, Row, Rows, Tick, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { errorMessage } from '../lib/errors';
import { noticeWhen } from '../lib/noticeWhen';
import * as A from '../state/actions';
import { connectedOf, useConnections } from '../state/connections';
import { getState, toast } from '../state/store';
import { pickFolder } from './Pickers';

const folderWords = (folder: string) => (folder ? folder.replaceAll('/', ' / ') : 'Choose a folder');

export function MailToFileDialog({ folder: start, onClose }: { folder?: string; onClose(): void }) {
  const outlook = connectedOf(useConnections()).find((c) => c.provider === 'microsoft');
  const [words, setWords] = useState('');
  const [mail, setMail] = useState<MailHit[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [chosen, setChosen] = useState('');
  const [folder, setFolder] = useState(start ?? '');
  const look = useCallback((say: string) => {
    setMail(null);
    setWrong('');
    window.nv.connect.mailSearch(say).then(setMail, (err) => (setMail([]), setWrong(errorMessage(err))));
  }, []);
  const signedIn = !!outlook;
  useEffect(() => {
    if (!signedIn) return;
    const wait = setTimeout(() => look(words.trim()), words ? 500 : 0);
    return () => clearTimeout(wait);
  }, [signedIn, words, look]);

  if (!outlook)
    return (
      <Ask title="Outlook isn’t connected yet" say="Sign in to Microsoft 365 once, and your newest mail shows here." ok="Sign in" onGo={() => (onClose(), A.openSettings('home'))} onClose={onClose} />
    );
  const save = async () => {
    const r = await window.nv.connect.mailSave(chosen, folder);
    onClose();
    toast(r.kept ? 'That email was already in your notes.' : `Saved in ${folder.split('/').pop() || 'your notes'}${r.attachments ? ` with ${plural(r.attachments, 'attachment')}` : ''}.`, { label: 'Open', run: () => A.openPath(r.path, { where: 'tab' }) });
  };
  return (
    <Ask
      wide
      title="Which email goes with your notes?"
      say={<>It is saved in <Pick name="Which folder" menu={() => [{ label: 'Choose a folder', icon: 'folder', run: () => void pickFolder(getState().folders).then((f) => f !== null && setFolder(f)) }, ...(folder ? [{ label: 'The top of your notes', icon: 'notes' as const, run: () => setFolder('') }] : [])]}>{folder ? folderWords(folder) : 'the top of your notes'}</Pick> as a note, with its attachments beside it.</>}
      ok="Save it"
      onGo={chosen ? save : undefined}
      onClose={onClose}
    >
      <Find value={words} onChange={setWords} placeholder="Who it is from, or words in it" />
      {wrong ? <None title="Outlook can’t be read just now." act={<Btn onClick={() => look(words.trim())}>Try again</Btn>}>{wrong}</None> : !mail ? <Wait lines={5} name="Reading your mail" /> : !mail.length ? (
        <None title={words.trim() ? `No email says “${words.trim()}”.` : 'No mail yet.'} />
      ) : (
        <div className="sl-list d-scroll">
          <Rows name="Emails">
            {mail.map((m) => (
              <Row
                key={m.id}
                tick={<Tick on={m.id === chosen} name={`Choose “${m.subject}”`} onChange={(on) => setChosen(on ? m.id : '')} />}
                name={m.subject}
                say={m.preview}
                facts={[m.from, m.attachments && 'With attachments'].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
                aside={noticeWhen(Date.parse(m.received))}
                on={m.id === chosen}
                onOpen={() => setChosen(m.id)}
              />
            ))}
          </Rows>
        </div>
      )}
    </Ask>
  );
}
