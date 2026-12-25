// Career: the interviews and next steps coming up, every application by where it is up to, the roles you took, and the
// letters, CVs and people that went with them.

import { useMemo, useState } from 'react';
import { careerRecords, careerSectionViews, CAREER_EDITABLE, type Application, type Interview } from '../../../../../shared/career';
import { OPEN_STAGES } from '../../../../../shared/personal-modules';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { openPersonByName, openRef } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows, Tick } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { many } from '../today/say';
import { dueIn, placeIn, Reading, RecordTables, shortDay, useAsTable } from './ph';
import { ApplicationPage } from './career/Application';
import { newCv, newJob, nextStep, nextTalk, openAd, openJob, stageMenu, stageName, stepDone, talkAt, talkDay, type CareerView } from './career/jobs';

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
      tools={table && tableTool}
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
          : part === 'interviews' ? <Interviews m={m} />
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
      {open.length ? `${many(open.length, true)} ${open.length === 1 ? 'application is' : 'applications are'} open. ` : 'Nothing is open. '}
      {talk && `Your next interview is ${talkAt(talk, m.today)}, at ${talk.company || talk.applicationName}. `}
      {late.length > 0 && <span className="d-late">{late.length === 1 ? `“${late[0].nextStep || 'Follow up'}” is ${dueIn(late[0].nextDays!)}` : `${many(late.length, true)} next steps are late`}.</span>}
    </>
  );
}

function Next({ m, interviews, steps }: { m: CareerView; interviews: boolean; steps: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const open = m.applications.filter((a) => a.open);
  const todo = steps ? open.filter((a) => a.nextStep || a.nextDate).sort((a, b) => (a.nextDate ?? '9').localeCompare(b.nextDate ?? '9')) : [];
  const quiet = open.filter((a) => !a.nextStep && !a.nextDate && !nextTalk(a));
  const took = m.applications.filter((a) => a.stage === 'Accepted');
  return (
    <>
      {interviews && m.upcoming.length > 0 && <Part name="Interviews" count={m.upcoming.length}><Talks m={m} of={m.upcoming} /></Part>}
      {todo.length > 0 && (
        <Part name="Next steps" count={todo.length}>
          <Rows name="Next steps">
            {todo.map((a) => (
              <Row
                key={a.path}
                tick={<Tick on={false} name={`${a.nextStep || 'Follow up'}, done`} disabled={!canEdit} onChange={() => stepDone(a)} />}
                name={a.nextStep || 'Follow up'}
                facts={<><span>{a.name}</span><span>{stageName(a.stage)}</span></>}
                aside={a.nextDays === null ? undefined : a.nextDays < 0 || a.nextDays < 14 ? dueIn(a.nextDays) : shortDay(a.nextDate, m.today)}
                late={(a.nextDays ?? 0) < 0}
                onOpen={(e) => openJob(a.path, A.whereOf(e))}
                menu={() => [{ label: 'Change what is next', icon: 'flag', disabled: !canEdit, run: () => nextStep(a) }, { separator: true }, ...stageMenu(a)]}
              />
            ))}
          </Rows>
        </Part>
      )}
      {([['Waiting to hear', quiet.filter((a) => a.stage !== 'Saved')], ['Saved, not applied for yet', quiet.filter((a) => a.stage === 'Saved')]] as const).map(([name, of]) => of.length > 0 && <Part key={name} name={name} count={of.length}><Jobs m={m} of={of} name={name} stage={name === 'Waiting to hear'} /></Part>)}
      {!open.length && <None title="No open applications" act={canEdit && <Btn onClick={() => newJob(m)}>Add one</Btn>} />}
      {took.length > 0 && <Part name="Roles you took" count={took.length}><Jobs m={m} of={took} name="Roles you took" /></Part>}
    </>
  );
}

function Talks({ m, of }: { m: CareerView; of: Interview[] }) {
  return (
    <Rows name="Interviews">
      {of.map((i) => (
        <Row
          key={`${i.application}${i.row}`}
          name={`Interview at ${i.company || i.applicationName}`}
          facts={<>{i.role && <span>{i.role}</span>}{i.kind && <span>{i.kind}</span>}{i.with && <span>With {i.with}</span>}{i.where && <span>{i.where}</span>}{i.outcome && i.outcome !== 'Booked' && <span>{i.outcome}</span>}</>}
          aside={talkDay(i, m.today)}
          onOpen={(e) => openJob(i.application, A.whereOf(e))}
        />
      ))}
    </Rows>
  );
}

function Jobs({ m, of, name, stage }: { m: CareerView; of: Application[]; name: string; stage?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Rows name={name}>
      {of.map((a) => {
        const talk = nextTalk(a);
        const at = talk ? talkDay(talk, m.today) : a.applied ? `Applied ${shortDay(a.applied, m.today)}` : a.nextDate ? `Closes ${shortDay(a.nextDate, m.today)}` : undefined;
        return (
          <Row
            key={a.path}
            name={a.name}
            facts={<>{stage && !at?.startsWith(stageName(a.stage)) && <span>{stageName(a.stage)}</span>}{a.location && <span>{a.location}</span>}{a.salary && <span>{a.salary}</span>}{a.open && a.nextStep && <span>Next: {a.nextStep}</span>}</>}
            aside={at}
            onOpen={(e) => openJob(a.path, A.whereOf(e))}
            menu={() => [
              { label: 'Move it to', icon: 'forward', disabled: !canEdit, submenu: stageMenu(a) },
              { label: 'Say what is next', icon: 'flag', disabled: !canEdit, run: () => nextStep(a) },
              ...(a.url ? [{ label: 'Open the job ad', icon: 'outgoing' as const, run: () => openAd(a.url) }] : []),
              { separator: true },
              { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
              { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path) },
            ]}
          />
        );
      })}
    </Rows>
  );
}

function Applications({ m }: { m: CareerView }) {
  const at = (stage: string) => m.applications.filter((a) => a.stage === stage);
  const groups = [...OPEN_STAGES.toReversed(), 'Accepted', 'Declined', 'Rejected', 'Withdrawn'];
  if (!m.applications.length) return <None title="No applications yet">The role, the company and where each is up to.</None>;
  return groups.map((s) => at(s).length > 0 && <Part key={s} name={s === 'Accepted' ? 'Roles you took' : stageName(s)} count={at(s).length}><Jobs m={m} of={at(s)} name={stageName(s)} /></Part>);
}

function Interviews({ m }: { m: CareerView }) {
  const past = m.interviews.filter((i) => i.days === null || i.days < 0).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const ahead = m.interviews.filter((i) => i.days !== null && i.days >= 0).sort((a, b) => a.date!.localeCompare(b.date!));
  if (!m.interviews.length) return <None title="No interviews yet">Add one on the application it is for: it comes to Today the day before.</None>;
  return (
    <>
      {ahead.length > 0 && <Part name="Coming up" count={ahead.length}><Talks m={m} of={ahead} /></Part>}
      {past.length > 0 && <Part name="Past" count={past.length}><Talks m={m} of={past} /></Part>}
    </>
  );
}

function Letters({ m }: { m: CareerView }) {
  const [all, setAll] = useState(false);
  return (
    <div className="d-spread ph-beside">
      <Part name="CV versions" count={m.cvs.length || undefined}>
        {!m.cvs.length && <p className="d-said">Add one with its file, and each application can say which it went with.</p>}
        <Rows name="CV versions">
          {m.cvs.map((c, i) => (
            <Row
              key={c.path}
              name={c.name}
              facts={<>{i === 0 && m.cvs.length > 1 && <span>The latest</span>}<span>{c.usedBy.length ? `Sent with ${plural(c.usedBy.length, 'application')}` : 'Not sent yet'}</span>{!c.files.length && <span>No file kept</span>}</>}
              aside={shortDay(c.issued, m.today)}
              onOpen={(e) => (c.files[0] ? A.openPath(c.files[0], { where: A.whereOf(e) }) : openRef({ type: 'note', path: c.path }, { title: c.name, type: 'note' }))}
              menu={() => [{ label: 'Open its note', icon: 'notes', run: () => A.openPath(c.path, { where: 'tab' }) }]}
            />
          ))}
        </Rows>
      </Part>
      <Part name="Cover letters" count={m.letters.length || undefined}>
        {!m.letters.length && <p className="d-said">Write one from an application’s page. Each starts from your last.</p>}
        <Rows name="Cover letters">{(all ? m.letters : m.letters.slice(0, 20)).map((l) => <Row key={l.path} name={l.name} facts={<>{(l.application || l.company) && <span>{l.application || l.company}</span>}<span>{plural(l.words, 'word')}</span></>} aside={shortDay(l.written, m.today)} onOpen={(e) => A.openPath(l.path, { where: A.whereOf(e) })} />)}</Rows>
        {!all && m.letters.length > 20 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {m.letters.length}</Btn>}
      </Part>
    </div>
  );
}

function People({ m }: { m: CareerView }) {
  if (!m.contacts.length) return <None title="Nobody yet">Add the recruiter or the hiring manager on an application, and they show here with every one they are part of.</None>;
  return (
    <Rows name="People">
      {m.contacts.map((c) => (
        <Row
          key={c.name}
          name={c.name}
          say={c.applications.map((x) => x.name).join(', ')}
          facts={<>{c.role && <span>{c.role}</span>}{c.org && <span>{c.org}</span>}{c.email && <span>{c.email}</span>}{c.phone && <span>{c.phone}</span>}</>}
          aside={shortDay(c.last, m.today) || undefined}
          onOpen={(e) => void openPersonByName(c.name, A.whereOf(e))}
          menu={() => c.applications.map((x) => ({ label: `Open ${x.name}`, icon: 'briefcase', run: () => openJob(x.path) }))}
        />
      ))}
    </Rows>
  );
}
