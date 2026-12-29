// How you write: the pages it is learnt from, chosen by you, and the few lines it comes to, yours to change. It stands in
// Settings, and in the message where it is first asked for.

import { useEffect, useState } from 'react';
import { MOST_PAGES } from '../../../../shared/voice/way';
import { inWords } from '../../../../shared/noticed/say';
import { Btn, PickOne, Wait } from '../../desk/kit/parts';
import { chooseNote } from '../../components/FilesMove';
import * as A from '../../state/actions';
import { useAi } from '../../state/ai';
import { learnWay, setWay, stopVoice, useWay } from './state';

/** Which pages, and the press that has them read. `then` runs once it has learnt. */
export function WayFrom({ but, then }: { /** The page it is for, if there is one. */ but?: string; then?(): void }) {
  const { way, busy } = useWay(but);
  const ai = useAi();
  if (!way) return <Wait lines={3} />;
  const open = way.now.filter((p) => !p.closed);
  const add = () => void chooseNote('', 'Which page did you write?').then((p) => void (p && setWay({ pages: [...way.pages, p] }, but)));
  return (
    <div className="x-way">
      <PickOne name="Learnt from" value={way.from} of={[{ id: 'letters', label: 'My last letters' }, { id: 'pages', label: 'Pages I choose' }]} onChange={(from) => void setWay({ from }, but)} />
      {way.now.length > 0 ? (
        <ul>
          {way.now.map((p) => (
            <li key={p.path}>
              <span>{p.title}{p.closed && <small>Kept from the AI, so it isn’t read</small>}</span>
              {way.from === 'pages' && <Btn kind="quiet" aria-label={`Leave out ${p.title}`} onClick={() => void setWay({ pages: way.pages.filter((x) => x !== p.path) }, but)}>Leave it out</Btn>}
            </li>
          ))}
        </ul>
      ) : (
        <p>{way.from === 'letters' ? 'There are no letters of yours in your notes yet: a page that opens with “Hi Mia,” is one, and so is mail you sent. Choose a few pages you wrote instead.' : `Choose up to ${inWords(MOST_PAGES)} pages that sound like you.`}</p>
      )}
      {ai && <p>{open.length > 0 ? `When you press, ${open.length === 1 ? 'this page goes' : `these ${inWords(open.length)} pages go`} to the AI you chose, once, and to nobody otherwise.` : 'Nothing is sent to anybody until you press for it.'} What it learns is a few lines, kept on this PC.</p>}
      <div className="x-way-acts">
        {way.from === 'pages' && way.pages.length < MOST_PAGES && <Btn onClick={add}>Add a page</Btn>}
        {ai && (busy === 'learn'
          ? <><span role="status">Reading how you write…</span><Btn kind="quiet" onClick={stopVoice}>Stop</Btn></>
          : <Btn kind={way.words ? undefined : 'main'} disabled={!open.length || busy !== null} onClick={() => void learnWay(but).then((did) => did && then?.())}>{way.words ? 'Learn it again' : 'Learn how I write'}</Btn>)}
      </div>
    </div>
  );
}

/** The lines themselves. */
export function WayWords() {
  const { way } = useWay();
  const [draft, setDraft] = useState('');
  useEffect(() => setDraft(way?.words ?? ''), [way?.words]);
  if (!way) return <Wait lines={4} />;
  const keep = () => draft.trim() !== way.words.trim() && void setWay({ words: draft.trim() });
  return (
    <div className="x-way">
      <textarea className="d-box" aria-label="How you write" rows={Math.max(5, Math.min(12, draft.split('\n').length + 2))} value={draft} placeholder={'- Short sentences, and no “kind regards”\n- Says what is needed first, then why'} onChange={(e) => setDraft(e.target.value)} onBlur={keep} />
      <p>{way.words ? (way.at ? `Learnt on ${new Date(way.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}. Change any of it.` : 'In your own words.') : 'Nothing yet. Let it learn from your pages, or write it yourself.'}{way.words ? ' It is kept on this PC.' : ''}</p>
    </div>
  );
}
export const openWay = (): void => A.openSettings('writing', 'current', 'What it learns from');
