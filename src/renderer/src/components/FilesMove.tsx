// Files that sit in one attachments folder, put beside the notes they belong with. Each says where it would go and why,
// and can be sent to another note or left. A safety copy is kept first, every link is brought up to date and checked,
// and it can be undone (src/main/vault-files.ts).

import { useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { FileMovePlan } from '../../../shared/file-records';
import type { MigrationResult } from '../../../shared/vault-files-api';
import { plural } from '../../../shared/words';
import { Btn, Part, Row, Rows, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { called } from '../desk/sheets/places/parts';
import { some } from '../desk/sheets/today/say';
import * as A from '../state/actions';
import { getState, showError, toast } from '../state/store';
import { pickFile } from './Pickers';

let host: Root | null = null;

export function openFilesMove(): void {
  host ??= createRoot(document.createElement('div'));
  host.render(<FilesMove key={Date.now()} onClose={() => host?.render(null)} />);
}

/** A note for a file to go with: any of yours but the templates. */
export async function chooseNote(file: string, placeholder?: string): Promise<string | null> {
  return pickFile(placeholder ?? `Which note does ${A.nameOf(file)} belong with?`, getState().notes.filter((n) => !/^templates\//i.test(n.path)).map((n) => n.path), A.titleOf);
}

function FilesMove({ onClose }: { onClose(): void }) {
  const [plan, setPlan] = useState<{ plan: FileMovePlan[]; folder: string } | null>(null);
  /** What the person said instead: a note, or '' to leave the file where it is. */
  const [said, setSaid] = useState<Record<string, string>>({});
  const [done, setDone] = useState<MigrationResult | null>(null);
  useEffect(() => {
    window.nv.vfiles.migrationPlan().then(setPlan, (err) => (showError(err), onClose()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const to = (p: FileMovePlan) => (p.from in said ? said[p.from] : p.to ? (p.record ?? p.to) : '');
  const going = plan?.plan.filter(to) ?? [];
  const staying = plan?.plan.filter((p) => !to(p)) ?? [];
  const undo = async () => {
    const r = await window.nv.vfiles.migrationUndo().catch(showError);
    if (r) toast([r.words, ...r.problems].join(' '));
    onClose();
  };
  if (done) {
    const wrong = [...done.check.broken, ...done.problems];
    return (
      <Ask title={wrong.length ? 'Moved, with something to look at' : `${some(done.moved.length, 'file sits', 'files sit', true)} beside ${done.moved.length === 1 ? 'its note' : 'their notes'}`} say={`${done.check.linksOk} of ${plural(done.check.links, 'link')} to them still work${done.safety ? ', and a safety copy was kept' : ''}. New files go beside their notes from now on.`} more={<Btn kind="quiet" onClick={() => void undo()}>Undo the move</Btn>} onClose={onClose}>
        {wrong.length > 0 && <ul className="pl-names">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>}
      </Ask>
    );
  }
  const rows = (of: FileMovePlan[]) => (
    <Rows name="Files">
      {of.map((p) => (
        <Row
          key={p.from}
          name={A.nameOf(p.from)}
          say={to(p) ? `Beside “${called(A.titleOf(to(p)))}”` : p.from in said ? 'Left where it is, as you said' : p.why}
          facts={to(p) && !(p.from in said) && <span data-tone={p.sure === 'guess' ? 'warn' : undefined}>{p.why}</span>}
          acts={
            <>
              {to(p) && <Btn kind="quiet" onClick={() => setSaid((s) => ({ ...s, [p.from]: '' }))}>Leave it</Btn>}
              <Btn kind="quiet" onClick={() => void chooseNote(p.from).then((note) => note && setSaid((s) => ({ ...s, [p.from]: note })))}>{to(p) ? 'Another note' : 'Choose its note'}</Btn>
            </>
          }
        />
      ))}
    </Rows>
  );
  return (
    <Ask
      wide
      title={plan && !plan.plan.length ? `Nothing in ${plan.folder} needs to move` : 'Put files beside their notes?'}
      say={plan && !plan.plan.length ? 'New files already go beside their notes.' : 'Each goes into a Files folder beside its note, and links to it keep working. A safety copy is kept first, and you can undo it.'}
      ok={plan && !plan.plan.length ? undefined : going.length ? `Move ${some(going.length, 'file')}` : 'Move them'}
      onGo={going.length ? async () => setDone(await window.nv.vfiles.migrationApply(said)) : undefined}
      onClose={onClose}
    >
      {!plan ? <Wait name="Looking at your files" /> : plan.plan.length > 0 && (
        <div className="sl-list d-scroll">
          {going.length > 0 && <Part name="Going beside a note" count={going.length}>{rows(going)}</Part>}
          {staying.length > 0 && <Part name="Staying" count={staying.length}>{rows(staying)}</Part>}
        </div>
      )}
    </Ask>
  );
}
