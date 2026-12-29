// What was noticed: a few lines, the most worth seeing first, the rest at a press. Useful or not is yours to say.

import { useCallback, useEffect, useState } from 'react';
import type { Brief } from '../../../../../shared/brief';
import { showError, toast, useApp } from '../../../state/store';
import { runBriefAction } from '../../../views/today/BriefCard';
import { NoticedRow } from '../../../parts/noticed/Rows';
import { useNoticed, useShown } from '../../../parts/noticed/noticed';
import { Btn, Part, Row, Rows } from '../../kit/parts';

/** What the brief finds that nothing else on the page says already. */
const SAID = new Set(['event', 'reminder', 'task', 'step', 'project', 'bill', 'cards', 'person']);
/** How many stand open: the page is for the day, not for a list of findings. */
const MOST = 4;

export function Noticed({ canEdit }: { canEdit: boolean }) {
  const revision = useApp((s) => s.revision);
  const [brief, setBrief] = useState<Brief | null>(null);
  const load = useCallback(() => void window.nv.brief.get().then(setBrief, () => undefined), []);
  useEffect(() => {
    const t = setTimeout(load, brief ? 1500 : 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, load]);
  const found = useShown(useNoticed('today'));
  const [every, setEvery] = useState(false);
  // A bill that has crept up says its last rise too.
  const crept = new Set(found.filter((x) => x.by === 'crept').flatMap((x) => x.about));
  const items = (brief?.items ?? []).filter((i) => !SAID.has(i.kind) && !(i.kind === 'price' && i.actions.some((a) => a.kind === 'open' && crept.has(a.path))));
  const n = items.length + found.length;
  if (!n) return null;
  const over = n > MOST + 1 && !every;
  // What is late or at risk leads; then a line of each kind in turn.
  const lead = over ? items.slice(0, found.length ? 2 : MOST) : items;
  const rest = over ? found.slice(0, MOST - lead.length) : found;
  const hide = (id: string) =>
    void window.nv.brief.notUseful(id).then((b) => {
      setBrief(b);
      toast('You’ll see fewer like it.', { label: 'Undo', run: () => void window.nv.brief.usefulAgain(id).then(setBrief, showError) });
    }, showError);
  return (
    <Part name="Noticed" count={n > MOST + 1 ? n : undefined} acts={n > MOST + 1 && <Btn kind="quiet" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${n}`}</Btn>}>
      <Rows name="Noticed" className="t-noticed">
        {lead.map((i) => (
          <Row
            key={i.id}
            name={i.title}
            say={i.detail || undefined}
            late={i.tone === 'bad'}
            onOpen={i.actions[0] ? (e) => runBriefAction(i.actions[0], e.currentTarget as HTMLElement, { canEdit, reload: load }) : undefined}
            acts={i.actions.map((a) => <Btn key={a.label} kind="quiet" onClick={(e) => runBriefAction(a, e.currentTarget, { canEdit, reload: load })}>{a.label}</Btn>)}
            menu={() => [{ label: 'Not useful', icon: 'close', run: () => hide(i.id) }]}
          />
        ))}
        {rest.map((x) => <NoticedRow key={x.key} of={x} canEdit={canEdit} />)}
      </Rows>
    </Part>
  );
}
