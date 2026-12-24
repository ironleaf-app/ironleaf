// The people and companies named in the notes without a card of their own, to make one for; and two names that look like
// one person, to make one card of.

import { useEffect, useState } from 'react';
import { mergePreviewWords, type CardSuggestion, type SamePerson } from '../../../../shared/people';
import { joinNames, plural } from '../../../../shared/words';
import { Btn, Pick, Row, Rows, Tick, Wait } from '../../desk/kit/parts';
import { Ask } from '../../desk/sheets/places/Ask';
import { many } from '../../desk/sheets/today/say';
import * as A from '../../state/actions';
import { useAreas } from '../../state/areas';
import { lifeChanged, mergePair } from '../../state/life';
import { loadNotes, showError, toast, useApp } from '../../state/store';

export function MakeCards({ onClose, area }: { onClose(): void; area?: string }) {
  const config = useAreas();
  const byPath = useApp((s) => s.byPath);
  const [list, setList] = useState<CardSuggestion[] | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<Record<string, string>>({});
  useEffect(() => void window.nv.life.people.suggestions().then(setList, () => setList([])), []);
  /** The area chosen, else the one its first project is in. */
  const areaOf = (s: CardSuggestion): string => {
    const p = s.projects[0];
    const own = p && config?.areas.find((a) => a.folder === p.split('/')[0] || String(byPath.get(p)?.props?.area ?? '').toLowerCase() === a.name.toLowerCase())?.id;
    return said[s.id] ?? area ?? own ?? config?.home ?? '';
  };
  const chosen = (list ?? []).filter((s) => !off.has(s.id));
  const make = async () => {
    const { made, skipped } = await window.nv.life.people.make(chosen.map((s) => ({ id: s.id, name: s.name, type: s.type, role: s.role, area: areaOf(s), projects: s.projects })));
    toast(`${plural(made.length, 'card')} made${skipped.length ? `, and ${many(skipped.length)} there already` : ''}.`);
    await loadNotes();
    lifeChanged();
    onClose();
  };
  if (list && !list.length) return <Ask title="Everyone has a card" say="Everyone named in your projects and meetings has one already." onClose={onClose} />;
  return (
    <Ask title="Who should have a card?" say="They are named in your projects and meetings. A card holds their role, how to reach them and your notes, and everything that names them is joined to it." ok={chosen.length ? `Make ${plural(chosen.length, 'card')}` : 'Make cards'} onGo={chosen.length ? make : undefined} onClose={onClose}>
      {!list ? <Wait name="Looking through your projects" /> : (
        <div className="sl-list d-scroll">
          <Rows name="Named without a card">
            {list.map((s) => (
              <Row
                key={s.id}
                name={s.name}
                say={[s.role, s.projects.length ? `Named in ${joinNames(s.projects.slice(0, 2).map(A.titleOf))}${s.projects.length > 2 ? ` and ${many(s.projects.length - 2)} more` : ''}` : 'Named in a meeting'].filter(Boolean).join('. ')}
                tick={<Tick on={!off.has(s.id)} name={`Make a card for ${s.name}`} onChange={(on) => setOff((o) => new Set(on ? [...o].filter((x) => x !== s.id) : [...o, s.id]))} />}
                facts={s.type === 'org' ? [<span key="org">A company</span>] : undefined}
                aside={config && (
                  <Pick name={`The area ${s.name} is in`} menu={() => [...config.areas.filter((a) => !a.quiet).map((a) => ({ label: a.name, icon: a.icon, checked: areaOf(s) === a.id, run: () => setSaid((m) => ({ ...m, [s.id]: a.id })) })), { separator: true }, { label: 'No area', checked: !areaOf(s), run: () => setSaid((m) => ({ ...m, [s.id]: '' })) }]}>
                    {config.areas.find((a) => a.id === areaOf(s))?.name ?? 'No area'}
                  </Pick>
                )}
              />
            ))}
          </Rows>
        </div>
      )}
    </Ask>
  );
}

/** A pair is offered when the two share an email, are one name spelled differently, sit on the known as list, are a
 *  first name where only one person fits, or one is short for the other. */
export function SamePeople({ onClose }: { onClose(): void }) {
  const [pairs, setPairs] = useState<SamePerson[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => window.nv.life.people.same().then(setPairs, () => setPairs([]));
  useEffect(() => void load(), []);
  const act = async (job: () => Promise<unknown>) => {
    setBusy(true);
    await job().catch(showError);
    await load();
    setBusy(false);
  };
  const apart = (p: SamePerson) => act(async () => {
    await window.nv.life.people.notSame(p.keep, p.other);
    await loadNotes();
    lifeChanged();
  });
  if (pairs && !pairs.length) return <Ask title="Nobody is here twice" say="No two names look like one person." onClose={onClose} />;
  return (
    <Ask title="Are these the same person?" say="One card keeps every name, detail and note, and every link and mention follows." no="Done" onClose={onClose}>
      {!pairs ? <Wait name="Looking for names that match" /> : (
        <ul className="sl-list sl-pairs d-scroll">
          {pairs.map((p) => (
            <li key={`${p.keep} ${p.other}`}>
              <b>{p.otherName} and {p.keepName}</b>
              <span>{p.why}{/[.!?]$/.test(p.why) ? '' : '.'} {p.preview && mergePreviewWords(p.preview)}</span>
              <span className="pl-acts"><Btn disabled={busy} onClick={() => void act(() => mergePair(p.keep, p.other))}>One person, as {p.keepName}</Btn><Btn kind="quiet" disabled={busy} onClick={() => void apart(p)}>Two people</Btn></span>
            </li>
          ))}
        </ul>
      )}
    </Ask>
  );
}
