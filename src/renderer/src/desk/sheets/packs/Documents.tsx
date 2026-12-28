// Papers: passports, licences, policies and certificates, each drawn to the day it runs out and the soonest first, and
// the versions of a CV. A number is never written in a note: it is kept in Locked.

import { useMemo } from 'react';
import type { IdDocument } from '../../../../../shared/id-documents';
import { farOff } from '../../../../../shared/pack-dates';
import { documentRecords, EDITABLE, sectionViews } from '../../../../../shared/record-modules';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { useDocuments } from '../../../state/recordModules';
import { useApp } from '../../../state/store';
import { addDocument, addFromFiles, documentOptions, openDocument } from '../../../views/modules/recordActions';
import { LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { useNarrow } from './narrow';
import { PaperPage } from './papers/Paper';
import { CvTable, PAPERS, PaperTable } from './papers/tables';
import { AS_TABLE, useWay } from './ph';
import { day, Gone, place } from './pw/parts';
import { Records } from './pw/Records';
import { useAi } from '../../../state/ai';

const WAYS = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'expiry', label: 'Timeline', icon: 'views' }, AS_TABLE] as const;
/** The parts it had, which links still open it at. */
const ASKED: Record<string, (typeof WAYS)[number]['id']> = { expiry: 'expiry', all: 'table' };
const soonest = (a: IdDocument, b: IdDocument) => Number(a.status === 'Renewed') - Number(b.status === 'Renewed') || (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || a.name.localeCompare(b.name);

export function DocumentsPack({ tab }: SheetProps) {
  const ai = useAi();
  const { data: m, error, refreshing } = useDocuments();
  const canEdit = useApp((s) => s.canEdit);
  const at = place(tab);
  const records = useMemo(() => (m ? documentRecords(m) : []), [m]);
  const papers = useMemo(() => (m?.documents ?? []).filter((d) => d.kind !== 'CV').sort(soonest), [m]);
  const { numbers, of, on } = useNarrow(PAPERS, papers);
  const [way, ways] = useWay('documents', WAYS, ASKED[at.part]);
  if (!m) return <PackSheet tab={tab} parts={[]}>{error ? <None title="Your papers couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  const paper = at.kind === 'doc' ? [...m.documents, ...m.cvs].find((d) => d.path === at.key) : undefined;
  if (paper) return <PaperPage key={paper.path} tab={tab} d={paper} today={m.today} />;
  if (at.kind === 'doc') return <Gone tab={tab} opening={refreshing} all="All papers" />;

  const menu = (): MenuItem[] => [
    { label: 'New CV version', icon: 'doc', disabled: !canEdit, run: () => void addDocument({ kind: 'CV' }) },
    { label: 'When to remind me', icon: 'settings', disabled: !canEdit, run: () => documentOptions(m.remindDays) },
    { label: 'Open Locked', icon: 'key', run: () => A.openLocked('secrets') },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (!m.documents.length)
    return (
      <PackSheet tab={tab} parts={[]} menu={menu}>
        <PackStart
          id="documents"
          title="Your papers, and when they run out."
          line="Passports, licences, certificates and policies, each brought up on Today before it runs out. Their numbers stay in Locked."
          starters={[
            { title: 'Add a passport or licence', line: 'Whose it is, and when it runs out.', run: () => void addDocument() },
            { title: 'Add an insurance policy', line: 'Its insurer and its renewal day.', run: () => void addDocument({ kind: 'Insurance policy' }) },
            { title: 'Add a CV', line: 'Each version kept, with the applications it went to.', run: () => void addDocument({ kind: 'CV' }) },
            ...(ai ? [{ title: 'Add from a file', line: 'A scan, read into a document for you.', run: () => void addFromFiles('Papers', m.folder, 'add each document in them to Papers (what it is, whose it is, its issuer, and its issue and expiry dates) and keep each file with its document.') }] : []),
          ]}
        />
      </PackSheet>
    );

  const list = way === 'list';
  const section = way === 'table' ? 'all' : 'expiry';
  return (
    <PackSheet tab={tab} parts={[]} menu={menu} lede={<Says papers={papers} today={m.today} />} acts={canEdit && <Btn kind="main" onClick={() => void addDocument()}>Add a paper</Btn>} top={list && numbers} keys={list && LIST_KEYS}>
      <div>
        <Part name="Papers" count={list ? of.length : undefined} acts={ways}>
          {!list ? <Records key={section} pack="documents" views={[{ key: `${section}:0`, first: sectionViews('documents', section, m.today)[0] }]} records={records} editable={(r) => EDITABLE[r.kind] ?? []} set={(r, field, value) => window.nv.recmod.setField(r.kind, r.path!, field, value)} open={(r) => openDocument(r.path!)} />
            : papers.length ? <PaperTable of={of} today={m.today} />
              : <None title="Only CVs so far" act={canEdit && <Btn onClick={() => void addDocument()}>Add a paper</Btn>}>A passport, a licence or a policy shows here, with the day it runs out.</None>}
        </Part>
        {m.cvs.length > 0 && list && !on && <Part name="CV versions" count={m.cvs.length} acts={canEdit && <Btn kind="quiet" onClick={() => void addDocument({ kind: 'CV' })}>Add</Btn>}><CvTable of={m.cvs} today={m.today} /></Part>}
      </div>
    </PackSheet>
  );
}

function Says({ papers, today }: { papers: IdDocument[]; today: string }) {
  const out = papers.filter((d) => d.status === 'Expired');
  const soon = papers.filter((d) => d.status === 'Expires soon');
  const next = papers.find((d) => d.status === 'Valid' && d.expires);
  const some = out.length + soon.length > 0;
  return (
    <>
      {out.length > 0 && <span className="d-late">{out.length === 1 ? `${out[0].name} ran out ${farOff(out[0].days!)}.` : `${cap(many(out.length))} have run out.`} </span>}
      {soon.length === 1 ? `${soon[0].name} runs out ${farOff(soon[0].days!)}. ` : soon.length > 1 && `${cap(many(soon.length))} run out soon, ${soon[0].name} first, ${farOff(soon[0].days!)}. `}
      {next ? `${some ? 'After that, ' : 'Nothing runs out soon. The next is '}${next.name}${some ? ' is next' : ''}, on ${day(next.expires!, today)}.` : !some && 'Nothing runs out soon.'}
    </>
  );
}
