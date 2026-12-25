// Career: the interviews and next steps coming up, every application by where it is up to, the roles you took, and the
// letters, CVs and people that went with them.

import { useMemo } from 'react';
import { careerRecords, careerSectionViews, CAREER_EDITABLE, type Application, type Contact, type Cv } from '../../../../../shared/career';
import { OPEN_STAGES } from '../../../../../shared/personal-modules';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { openPersonByName, openRef } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Who } from '../../kit/figures';
import { BOARD_KEYS, LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { many } from '../today/say';
import { type Kind, useNarrow } from './narrow';
import { dueIn, InPlace, placeIn, plain, Reading, RecordTables, setField, shortDay, useAsTable } from './ph';
import { ApplicationPage } from './career/Application';
import { newCv, newJob, openJob, stageName, talkAt, type CareerView } from './career/jobs';
import { JobTable } from './career/lists';
import { Next } from './career/Next';
import { Talks } from './career/Talks';
import { Goes, Ledger } from './ledger';

const PARTS = [{ id: 'overview', label: 'What is next' }, { id: 'applications', label: 'Applications' }, { id: 'interviews', label: 'Interviews' }, { id: 'letters', label: 'Letters and CVs' }, { id: 'contacts', label: 'Contacts' }];

export function CareerPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const interviewsOn = usePartOn('career', 'interviews');
  const stepsOn = usePartOn('career', 'followups');
  const { data: m, error, reload } = useWork<CareerView>('career');
  const place = placeIn(tab);
  // The pipeline is the applications as a board now.
  const part = place.part === 'pipeline' ? 'applications' : PARTS.some((p) => p.id === place.part) ? place.part : 'overview';
  const [asTable, tableTool] = useAsTable(`career-${part}`);
  const records = useMemo(() => (m && asTable ? careerRecords(m) : []), [m, asTable]);
  if (!m) return <PackSheet tab={tab} parts={PARTS} here={part}><Reading error={error} again={reload} /></PackSheet>;
  if (place.key !== undefined) {
    const a = m.applications.find((x) => x.path === place.key);
    return a ? <ApplicationPage key={a.path} tab={tab} m={m} a={a} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'applications' }}>
        <None title="That application isn’t here any more" act={<Btn onClick={() => openModule('career', 'applications')}>Every application</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  }
  const empty = !m.applications.length && !m.letters.length && !m.cvs.length;
  const table = ['applications', 'interviews', 'letters'].includes(part) && !empty;
  const menu = (): MenuItem[] => [
    { label: 'Add a CV version', icon: 'idcard', disabled: !canEdit, run: () => newCv(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const tables = (section: string) => (
    <RecordTables module="career" part={section} made={careerSectionViews(section)} records={records} editable={CAREER_EDITABLE} people={m.people} open={(r) => r.path && (r.kind === 'letter' ? A.openPath(r.path, { where: 'tab' }) : r.kind === 'cv' ? openRef({ type: 'note', path: r.path }, { title: r.title, type: 'note' }) : openJob(r.path))} />
  );
  return (
    <PackSheet
      tab={tab}
      parts={empty ? [] : PARTS}
      here={part}
      menu={menu}
      ways={table && tableTool}
      keys={!empty && (part === 'overview' ? BOARD_KEYS : LIST_KEYS)}
      acts={canEdit && !empty && (part === 'letters' ? <Btn kind="main" onClick={() => newCv(m)}>Add a CV version</Btn> : <Btn kind="main" onClick={() => newJob(m)}>Add an application</Btn>)}
      lede={!empty && part === 'overview' ? <Say m={m} /> : undefined}
    >
      {empty ? (
        <PackStart
          id="career"
          title="Every application, from saved to offer"
          line="Where each one is up to, its interviews and what is next, with the letter and the CV you sent."
          starters={[
            { title: 'Add an application', line: 'The role, the company and where it is up to.', run: () => newJob(m) },
            { title: 'Save a job you like', line: 'Keep the ad and the day it closes.', run: () => newJob(m, 'Saved') },
            { title: 'Add your CV', line: 'Each version with its file, so you know which one went where.', run: () => newCv(m) },
            { title: 'Add a role you had', line: 'Where you have worked, in one place.', run: () => newJob(m, 'Accepted') },
          ]}
        />
      ) : asTable && table ? part === 'applications' ? <>{tables('pipeline')}{tables('applications')}</> : tables(part)
        : part === 'applications' ? <Applications m={m} />
          : part === 'interviews' ? <Talks m={m} />
            : part === 'letters' ? <Letters m={m} />
              : part === 'contacts' ? <People m={m} />
                : <Next m={m} interviews={interviewsOn} steps={stepsOn} />}
    </PackSheet>
  );
}

function Say({ m }: { m: CareerView }) {
  const open = m.applications.filter((a) => a.open);
  const talk = m.upcoming[0];
  const late = m.followUps.filter((a) => (a.nextDays ?? 0) < 0);
  return (
    <>
      {!open.length ? 'Nothing is open. ' : !talk && !late.length && `${many(open.length, true)} ${open.length === 1 ? 'application is' : 'applications are'} open. `}
      {talk && `Your next interview is ${talkAt(talk, m.today)}, at ${talk.company || talk.applicationName}. `}
      {late.length > 0 && <span className="d-late">{late.length === 1 ? `“${late[0].nextStep || 'Follow up'}” is ${dueIn(late[0].nextDays!)}` : `${many(late.length, true)} next steps are late`}.</span>}
    </>
  );
}

const EVERY: readonly Kind<Application>[] = [
  ...OPEN_STAGES.map((s): Kind<Application> => ({ id: s, label: { Saved: 'saved', Applied: 'applied', Interview: 'at interview', Offer: 'offers' }[s], one: s === 'Offer' ? 'offer' : undefined, is: (a) => a.stage === s })),
  { id: 'Accepted', label: 'you took', is: (a) => a.stage === 'Accepted' },
  { id: 'ended', label: 'ended', is: (a) => !a.open && a.stage !== 'Accepted' },
];
function Applications({ m }: { m: CareerView }) {
  const order = [...OPEN_STAGES.toReversed(), 'Accepted'] as string[];
  const { numbers, of } = useNarrow(EVERY, m.applications);
  const rank = (a: Application) => (order.includes(a.stage) ? order.indexOf(a.stage) : order.length);
  if (!m.applications.length) return <None title="No applications yet">The role, the company and where each is up to.</None>;
  return (
    <>
      <div className="pk-top">{numbers}</div>
      <JobTable m={m} name="Applications" of={of.toSorted((a, b) => rank(a) - rank(b))} />
    </>
  );
}

/** How many of the applications a CV went with got as far as an interview. */
const talked = (m: CareerView, c: Cv) => c.usedBy.filter((path) => m.applications.some((a) => a.path === path && a.interviews.length > 0)).length;

function Letters({ m }: { m: CareerView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <div className="d-spread ps-two">
      <Part name="CV versions" count={m.cvs.length || undefined}>
        {!m.cvs.length ? <p className="d-said">Add one with its file, and each application can say which it went with.</p> : (
          <Ledger
            name="CV versions"
            first="Version"
            of={m.cvs}
            id={(c) => c.path}
            title={(c) => c.name}
            say={(c) => (c === m.cvs[0] && m.cvs.length > 1 ? `The latest${c.files.length ? '' : ', no file kept'}` : c.files.length ? '' : 'No file kept')}
            near={(c) => c.path}
            open={(c, e) => (c.files[0] ? A.openPath(c.files[0], { where: A.whereOf(e) }) : openRef({ type: 'note', path: c.path }, { title: c.name, type: 'note' }))}
            menu={(c) => [{ label: 'Open its note', icon: 'notes', run: () => A.openPath(c.path, { where: 'tab' }) }]}
            cols={[
              { name: 'From', w: 'minmax(92px, max-content)', by: (c) => c.issued, cell: (c) => shortDay(c.issued, m.today) },
              { name: 'Sent with', w: 'minmax(110px, max-content)', by: (c) => c.usedBy.length, cell: (c) => (c.usedBy.length ? plural(c.usedBy.length, 'application') : 'Not sent yet') },
              ...(m.cvs.some((c) => talked(m, c)) ? [{ name: 'Got to an interview', from: 'm' as const, under: 'Interviews from', w: 'minmax(120px, max-content)', by: (c: Cv) => talked(m, c) || null, cell: (c: Cv) => talked(m, c) > 0 && `${talked(m, c)} of ${c.usedBy.length}` }] : []),
            ]}
          />
        )}
      </Part>
      <Part name="Cover letters" count={m.letters.length || undefined}>
        {!m.letters.length ? <p className="d-said">Write one from an application’s page. Each starts from your last.</p> : (
          <Ledger
            name="Cover letters"
            first="Letter"
            of={m.letters}
            id={(l) => l.path}
            title={(l) => l.name}
            say={(l) => l.application || l.company}
            near={(l) => l.path}
            cap={20}
            open={(l, e) => A.openPath(l.path, { where: A.whereOf(e) })}
            cols={[
              { name: 'Written', w: 'minmax(92px, max-content)', by: (l) => l.written, cell: (l) => <InPlace name="Written" as="day" value={l.written ?? ''} shown={shortDay(l.written, m.today)} save={(v) => setField('career', 'letter', l.path, 'written', v)} /> },
              { name: 'Words', n: true, by: (l) => l.words, cell: (l) => l.words },
            ]}
            menu={(l) => [
              ...(l.applicationPath ? [{ label: `Open ${l.application}`, icon: 'briefcase' as const, run: () => openJob(l.applicationPath!) }] : []),
              { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(l.path) },
            ]}
          />
        )}
      </Part>
    </div>
  );
}

function People({ m }: { m: CareerView }) {
  if (!m.contacts.length) return <None title="Nobody yet">Add the recruiter or the hiring manager on an application, and they show here with every one they are part of.</None>;
  return (
    <Ledger
      name="People"
      first="Person"
      of={m.contacts}
      id={(c) => c.name}
      title={(c) => c.name}
      say={(c) => [c.role, plain(c.org)]}
      lead={(c) => <Who name={c.name} />}
      near={(c) => c.path}
      open={(c, e) => void openPersonByName(c.name, A.whereOf(e))}
      menu={(c) => c.applications.map((x) => ({ label: `Open ${x.name}`, icon: 'briefcase', run: () => openJob(x.path) }))}
      cols={[
        { name: 'Part of', w: 'minmax(180px, 1.6fr)', cell: (c) => <span className="cr-part-of">{c.applications.map((x) => <button key={x.path} type="button" className="g-press" title={`${x.name}, ${stageName(x.stage)}`} onClick={(e) => openJob(x.path, A.whereOf(e))}>{x.name}</button>)}</span> },
        { name: 'Email', from: 'm', w: 'minmax(190px, 1.5fr)', by: (c) => c.email, cell: (c) => c.email && <Goes className="g-press" href={`mailto:${c.email}`}>{c.email}</Goes> },
        ...(m.contacts.some((c) => c.phone) ? [{ name: 'Phone', from: 'l' as const, by: (c: Contact) => c.phone, cell: (c: Contact) => c.phone }] : []),
        { name: 'Last heard', from: 'm', under: 'Last heard', w: 'minmax(92px, max-content)', by: (c) => c.last, cell: (c) => shortDay(c.last, m.today) },
      ]}
    />
  );
}
