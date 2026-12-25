// Things being made for the family, a poster or a photo book: what each is for, and every version of it.

import { useState } from 'react';
import { todayIso } from '../../../../../../shared/health';
import { CREATIVE_KINDS, CREATIVE_STATUSES } from '../../../../../../shared/life-records';
import { BRIEF_KEYS, type Creative } from '../../../../../../shared/memories';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { Steps } from '../../../kit/figures';
import { Facts, LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows, Wait } from '../../../kit/parts';
import { Drawn, Ledger } from '../ledger';
import { shortDay } from '../ph';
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

const setStatus = (c: Creative, value: string) => call('set-field', { kind: 'creative', path: c.path, field: 'status', value });
const HowFar = ({ c }: { c: Creative }) => {
  const canEdit = useApp((s) => s.canEdit);
  return <><Drawn><Steps name={`How far ${c.name} is`} of={CREATIVE_STATUSES} at={CREATIVE_STATUSES.findIndex((s) => s === c.status)} onPick={canEdit ? (i) => setStatus(c, CREATIVE_STATUSES[i]) : undefined} /></Drawn><span>{c.status}</span></>;
};

export function MakingPage({ tab, state, mem }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState('');
  if (!mem) return <FamilySheet tab={tab} state={state} here="creative"><Wait name="Reading what is being made" /></FamilySheet>;
  const today = todayIso();
  const open = mem.creative.filter((c) => !finished(c)).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const done = mem.creative.filter(finished);
  const late = open.filter((c) => c.dueDays !== null && c.dueDays < 0);
  const shown = which === 'late' ? late : [...open, ...done].filter((c) => !which || c.status === which);
  return (
    <FamilySheet tab={tab} state={state} here="creative" keys={mem.creative.length > 0 && LIST_KEYS} lede={open[0]?.due ? `${open[0].name} is needed ${whenSaid(open[0].due)}.` : open.length ? 'None of them has a day it is needed.' : 'Posters, cards, photo books and videos, from the first idea to every version.'} acts={<Btn kind="main" disabled={!canEdit} onClick={() => creativeForm(mem)}>Start something</Btn>}>
      <Numbers
        name="What is being made"
        value={which || undefined}
        onChange={(id) => setWhich(id === which ? '' : id)}
        of={[late.length > 0 && { id: 'late', n: late.length, label: 'late', tone: 'late' }, ...CREATIVE_STATUSES.map((s) => { const n = mem.creative.filter((c) => c.status === s).length; return n > 0 && { id: s as string, n, label: { Idea: n === 1 ? 'an idea' : 'ideas', Making: 'being made', Done: 'done', Shared: 'shared' }[s] }; })]}
      />
      {mem.creative.length > 0 ? (
        <Ledger
          name="Being made"
          first="What"
          of={shown}
          id={(c) => c.path}
          title={(c) => c.name}
          say={(c) => c.brief.purpose}
          near={(c) => c.path}
          done={finished}
          late={(c) => late.includes(c)}
          open={(c) => openCreative(c.path)}
          cols={[
            { name: 'Kind', from: 'l', w: 'max-content', by: (c) => c.kind, cell: (c) => c.kind },
            { name: 'For', from: 'l', by: (c) => c.occasion, cell: (c) => c.occasion },
            { name: 'How far', w: 'max-content', by: (c) => CREATIVE_STATUSES.findIndex((s) => s === c.status), cell: (c) => <HowFar c={c} /> },
            { name: 'Versions', n: true, from: 'm', under: (c) => plural(c.versions.length, 'version'), by: (c) => c.versions.length || null, cell: (c) => c.versions.length || '' },
            { name: 'Needed by', n: true, by: (c) => c.due, cell: (c) => c.due && shortDay(c.due, today) },
          ]}
          menu={(c) => [...CREATIVE_STATUSES.map((s) => ({ label: s, checked: s === c.status, disabled: !canEdit, run: () => setStatus(c, s) })), { separator: true as const }, { label: 'Delete', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(c.path) }]}
        />
      ) : <None title="Nothing being made">Say what it is for and who will see it, then keep each version here.</None>}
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
          ['How far', <span className="pk-line"><HowFar c={c} /></span>],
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
