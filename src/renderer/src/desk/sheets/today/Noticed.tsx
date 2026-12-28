// What was noticed overnight, in pencil: useful or not is yours to say.

import { useCallback, useEffect, useState } from 'react';
import type { Brief } from '../../../../../shared/brief';
import { showError, toast, useApp } from '../../../state/store';
import { runBriefAction } from '../../../views/today/BriefCard';
import { Btn, Part, Row, Rows } from '../../kit/parts';

/** What the brief finds that nothing else on the page says already. */
const SAID = new Set(['event', 'reminder', 'task', 'step', 'project', 'bill', 'cards']);

export function Noticed({ canEdit }: { canEdit: boolean }) {
  const revision = useApp((s) => s.revision);
  const [brief, setBrief] = useState<Brief | null>(null);
  const load = useCallback(() => void window.nv.brief.get().then(setBrief, () => undefined), []);
  useEffect(() => {
    const t = setTimeout(load, brief ? 1500 : 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, load]);
  const items = (brief?.items ?? []).filter((i) => !SAID.has(i.kind));
  if (!items.length) return null;
  const hide = (id: string) =>
    void window.nv.brief.notUseful(id).then((b) => {
      setBrief(b);
      toast('You’ll see fewer like it.', { label: 'Undo', run: () => void window.nv.brief.usefulAgain(id).then(setBrief, showError) });
    }, showError);
  return (
    <Part name="Noticed">
      <Rows name="Noticed" className="t-noticed">
        {items.map((i) => (
          <Row
            key={i.id}
            name={<span className="d-pencil">{i.title}</span>}
            say={i.detail || undefined}
            late={i.tone === 'bad'}
            onOpen={i.actions[0] ? (e) => runBriefAction(i.actions[0], e.currentTarget as HTMLElement, { canEdit, reload: load }) : undefined}
            acts={i.actions.map((a) => <Btn key={a.label} kind="quiet" onClick={(e) => runBriefAction(a, e.currentTarget, { canEdit, reload: load })}>{a.label}</Btn>)}
            menu={() => [{ label: 'Not useful', icon: 'close', run: () => hide(i.id) }]}
          />
        ))}
      </Rows>
    </Part>
  );
}
