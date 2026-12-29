// "Done when …": the sentence that says when a project is finished, under what it is about, changed where it stands; and
// which steps do nothing towards it, when somebody asks (parts/noticed/slips/Serves).

import { doneWhenOf, tidyDoneWhen } from '../../../../../shared/done-when';
import { openSlip } from '../../../parts/noticed/open';
import { WithAi } from '../../kit/doors';
import { Btn } from '../../kit/parts';
import { Write } from './edit';
import type { ProjectApi } from './useProject';

export function DoneWhen({ api, path, live, writing, onWriting }: { api: ProjectApi; path: string; /** Still going, so its steps can be held against it. */ live: boolean; writing: boolean; onWriting(on: boolean): void }) {
  const words = doneWhenOf(api.view!.props);
  const keep = (next: string | null) => {
    onWriting(false);
    if (next === null) return;
    const value = tidyDoneWhen(next);
    if (value !== words) void api.edit({ kind: 'prop', key: 'done_when', value: value || null }, value ? 'It says when it is done.' : 'It doesn’t say when it is done any more.');
  };
  const ask = (from: HTMLElement) => {
    const act = { is: 'slip' as const, label: 'Which steps don’t serve it', slip: 'serves', with: { path, words } };
    openSlip({ by: 'done-when', key: `serves\n${path}`, words, rank: 0, on: [], about: [path], from: [], acts: [act] }, act, from);
  };
  if (writing) return <div className="pj-when"><b>Done when</b><Write value={words} name="Done when" onDone={keep} /></div>;
  if (!words) return api.canEdit && live ? <div className="pj-when"><Btn kind="quiet" title="One plain sentence that says when it is finished" onClick={() => onWriting(true)}>Say when it is done</Btn></div> : null;
  return (
    <div className="pj-when">
      {api.canEdit ? <button type="button" className="g-press" title="Change the words" onClick={() => onWriting(true)}><b>Done when</b> {words}.</button> : <p><b>Done when</b> {words}.</p>}
      {live && <WithAi><Btn kind="quiet" title="The AI reads the open steps against this sentence" onClick={(e) => ask(e.currentTarget)}>Which steps don’t serve it?</Btn></WithAi>}
    </div>
  );
}
