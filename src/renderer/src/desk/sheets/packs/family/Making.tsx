// Things being made for the family, a poster or a photo book: what each is for, and every version of it.

import { CREATIVE_KINDS, CREATIVE_STATUSES } from '../../../../../../shared/life-records';
import { BRIEF_KEYS, type Creative } from '../../../../../../shared/memories';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows, Wait } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayLong, whenSaid } from '../self/days';
import { Put, PutOne } from '../self/Put';
import { inTurn } from '../self/turns';
import { Print, Prints } from './Albums';
import { creativeForm } from './forms';
import { FamilySheet, type FamilyProps } from './Sheet';
import { openAlbum, openCreative } from './useFamily';

const call = (name: string, ...args: unknown[]) => void inTurn(() => workDid(workCall('memories', name, ...args)));
const finished = (c: Creative) => c.status === 'Done' || c.status === 'Shared';
const ASKS = { purpose: 'What it is for', audience: 'Who will see it', tone: 'How it should feel', must: 'What it must have' };

const CreativeRow = ({ c }: { c: Creative }) => {
  const canEdit = useApp((s) => s.canEdit);
  const late = !finished(c) && c.dueDays !== null && c.dueDays < 0;
  return (
    <Row
      name={c.name}
      say={c.brief.purpose || undefined}
      facts={[c.kind, c.occasion, c.status, c.versions.length > 0 && `${c.versions.length} ${c.versions.length === 1 ? 'version' : 'versions'}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
      aside={c.due && !finished(c) ? cap(whenSaid(c.due)) : undefined}
      late={late}
      onOpen={() => openCreative(c.path)}
      menu={() => [...CREATIVE_STATUSES.map((s) => ({ label: s, checked: s === c.status, disabled: !canEdit, run: () => call('set-field', { kind: 'creative', path: c.path, field: 'status', value: s }) })), { separator: true as const }, { label: 'Delete', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(c.path) }]}
    />
  );
};

export function MakingPage({ tab, state, mem }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  if (!mem) return <FamilySheet tab={tab} state={state} here="creative"><Wait name="Reading what is being made" /></FamilySheet>;
  const open = mem.creative.filter((c) => !finished(c)).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const done = mem.creative.filter(finished);
  return (
    <FamilySheet tab={tab} state={state} here="creative" lede={open.length ? `${cap(many(open.length))} ${open.length === 1 ? 'thing' : 'things'} under way.${open[0].due ? ` ${open[0].name} is needed ${whenSaid(open[0].due)}.` : ''}` : 'Posters, cards, photo books and videos, from the first idea to every version.'} acts={<Btn kind="main" disabled={!canEdit} onClick={() => creativeForm(mem)}>Start something</Btn>}>
      {open.length > 0 && <Part name="Under way" count={open.length}><Rows name="Under way">{open.map((c) => <CreativeRow key={c.path} c={c} />)}</Rows></Part>}
      {done.length > 0 && <Part name="Done" count={done.length}><Rows name="Done">{done.map((c) => <CreativeRow key={c.path} c={c} />)}</Rows></Part>}
      {!mem.creative.length && <None title="Nothing being made">Say what it is for and who will see it, then keep each version here.</None>}
    </FamilySheet>
  );
}

export function CreativePage({ tab, state, mem, path }: FamilyProps & { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const c = mem?.creative.find((x) => x.path === path);
  if (!mem || !c) return <FamilySheet tab={tab} state={state} record={{ title: mem ? 'It isn’t here any more' : 'Making', from: 'creative' }}>{mem ? <None title="It is gone">It may have been moved, or deleted.</None> : <Wait name="Reading it" />}</FamilySheet>;
  const set = (field: string) => (value: string) => call('set-field', { kind: 'creative', path, field, value });
  const addVersion = async () => {
    const files = await workDid(workCall<string[]>('memories', 'pick-files', `A new version of ${c.name}`), '');
    if (files?.length) void workDid(workCall('memories', 'keep-files', path, files));
  };
  return (
    <FamilySheet
      tab={tab}
      state={state}
      record={{ title: c.name, from: 'creative', path }}
      lede={`${c.kind}${c.occasion ? ` for ${c.occasion}` : ''}${c.due && !finished(c) ? `, needed ${whenSaid(c.due)}` : ''}.`}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => void addVersion()}>Add a version</Btn>}
      menu={() => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(path) }]}
    >
      <Facts
        of={[
          ['It is', <PutOne name="It is" value={c.status} of={CREATIVE_STATUSES} onSave={set('status')} />],
          ['Kind', <PutOne name="Kind" value={c.kind} of={CREATIVE_KINDS} onSave={set('creative_kind')} />],
          ['Occasion', <Put name="Occasion" value={c.occasion} onSave={set('occasion')} />],
          ['For', <Put name="For" value={c.people.join(', ')} onSave={set('people')} />],
          ['Needed by', <Put name="Needed by" kind="date" value={c.due ?? ''} shown={c.due && dayLong(c.due)} onSave={set('due')} />],
          mem.albums.length > 0 && ['Photos from', <>{c.albumPath && <><button type="button" className="d-link" onClick={() => openAlbum(c.albumPath!)}>{c.album}</button>{'  '}</>}<PutOne name="Photos from" value="" add={c.albumPath ? 'Change' : 'Choose an album'} of={mem.albums.map((a) => a.name)} onSave={set('album')} /></>],
          ...BRIEF_KEYS.map((k): [string, React.ReactNode] => [ASKS[k.key], <Put name={ASKS[k.key]} kind="long" value={c.brief[k.key]} onSave={(v) => call('brief', path, k.key, v)} />]),
        ]}
      />
      <Part name="Versions" count={c.versions.length || undefined}>
        {c.versions.length ? (
          <Prints>
            {c.versions.map((v, i) => (
              <Print key={v.rel} rel={v.picture ? v.rel : null} name={v.name} onOpen={(e) => void A.openPath(v.rel, { where: A.whereOf(e) })} menu={() => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(v.rel) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(v.rel) }]}>
                <b>{v.label}</b>
                <small>{i === 0 ? 'The latest' : v.name}</small>
              </Print>
            ))}
          </Prints>
        ) : (
          <p className="d-said">Keep each draft here, a picture, a PDF or a video, so any of them can be gone back to.</p>
        )}
        {c.files.length > 0 && <Rows name="Kept with it">{c.files.map((f) => <Row key={f} name={f.split('/').at(-1)} onOpen={(e) => void A.openPath(f, { where: A.whereOf(e) })} />)}</Rows>}
      </Part>
    </FamilySheet>
  );
}
