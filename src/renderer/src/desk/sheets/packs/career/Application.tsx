// One application: where it is up to and what is next, getting ready for the interview, who and what went with it, and
// everything that has happened.

import type { Application } from '../../../../../../shared/career';
import { INTERVIEW_KINDS, INTERVIEW_OUTCOMES, WORK_TYPES } from '../../../../../../shared/personal-modules';
import { clockWords } from '../../../../../../shared/clock';
import { openMenu } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { openPersonByName, openRef } from '../../../../state/openRef';
import { useApp } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import type { SheetProps } from '../../../sheet';
import { Who } from '../../../kit/figures';
import { PackSheet } from '../../../kit/pack';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { day, dueIn, FactList, InPlace, Kept, keepFiles, Ledger, LineBox, listed, setField, takeOut } from '../ph';
import { askDay } from '../pw/parts';
import { newCv, newPerson, newTalk, nextStep, nextTalk, openAd, setJob, setTalk, stageMenu, stageName, stepDone, talkAt, writeLetter, type CareerView } from './jobs';
import { JobSteps } from './lists';

export function ApplicationPage({ tab, m, a }: { tab: SheetProps['tab']; m: CareerView; a: Application }) {
  const canEdit = useApp((s) => s.canEdit);
  const talk = nextTalk(a);
  const late = (a.nextDays ?? 0) < 0;
  const step = a.nextStep || (a.nextDate ? 'Follow up' : '');
  const note = (path: string | null, name: string) => (path ? () => openRef({ type: 'note', path }, { title: name, type: 'note' }) : undefined);
  const line = [
    ...(a.applied ? [{ id: 'applied', iso: a.applied, name: 'Applied', is: 'done' as const, set: (v: string) => setJob(a, 'applied', v) }] : []),
    ...a.interviews.filter((i) => i.date && i.outcome !== 'Cancelled').map((i) => ({ id: `talk ${i.row}`, iso: i.date!, name: i.kind && i.kind !== 'Other' ? i.kind : 'Interview', is: (i.days ?? 0) < 0 ? ('done' as const) : ('next' as const), set: setTalk(i, 'date') })),
    ...(a.open && a.nextDate ? [{ id: 'next', iso: a.nextDate, name: step, is: late ? ('late' as const) : ('next' as const), set: (v: string) => setJob(a, 'next_date', v) }] : []),
  ];
  const at = (id: string) => line.find((x) => x.id === id)!;
  const prep = [
    { name: 'What the role is', field: 'prep_role', value: a.prepRole, empty: 'The team, the work, the pay' },
    { name: 'What they will ask', field: 'prep_questions', value: a.prepQuestions, empty: 'And what you will say' },
    { name: 'What to ask them', field: 'prep_ask', value: a.prepAsk, empty: 'Three good questions' },
  ];
  return (
    <PackSheet
      tab={tab}
      record={{ title: a.name, from: 'applications', path: a.path }}
      lede={
        <>
          {a.open || a.stage === 'Accepted' ? `${stageName(a.stage)}${a.stage === 'Applied' && a.applied ? ` on ${day(a.applied, m.today)}` : ''}. ` : `It ended: ${stageName(a.stage).toLowerCase()}. `}
          {talk && `The next interview is ${talkAt(talk, m.today)}${talk.with ? `, with ${listed(talk.with.split(/,\s*/))}` : ''}. `}
          {a.open && step && <span className={late ? 'd-late' : undefined}>{step}{a.nextDays !== null && `, ${late ? '' : 'due '}${dueIn(a.nextDays)}`}.</span>}
        </>
      }
      acts={
        canEdit && (
          <>
            {a.open && step && <Btn onClick={() => stepDone(a)}>Step done</Btn>}
            <Btn kind="main" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, stageMenu(a))}>Move it on</Btn>
          </>
        )
      }
      top={
        <>
          <JobSteps wide a={a} />
          {line.length > 1 && <DayLine name={`The days of ${a.name}`} today={m.today} of={line} onOpen={(id) => canEdit && askDay({ title: at(id).name, value: at(id).iso, save: at(id).set })} onMove={canEdit ? (id, to) => void at(id).set(to) : undefined} />}
        </>
      }
      menu={() => [
        { label: 'Add an interview', icon: 'calendar', disabled: !canEdit, run: () => newTalk(m, a) },
        { label: 'Say what is next', icon: 'flag', disabled: !canEdit, run: () => nextStep(a) },
        { label: 'Write a cover letter', icon: 'pencil', disabled: !canEdit, run: () => void writeLetter(a) },
        { label: 'Add a CV version', icon: 'idcard', disabled: !canEdit, run: () => newCv(m, a) },
        { label: 'Add a person', icon: 'person', disabled: !canEdit, run: () => newPerson(m, a) },
        { label: 'Keep a file with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFiles('career', a.path, a.name, 'documents') },
        ...(a.url ? [{ separator: true as const }, { label: 'Open the job ad', icon: 'outgoing' as const, run: () => openAd(a.url) }] : []),
      ]}
    >
      <Part name="The job"><FactList
        of={[
          { name: 'Next step', field: 'next_step', value: a.nextStep },
          { name: 'By', field: 'next_date', as: 'day', value: a.nextDate ?? '', shown: day(a.nextDate, m.today) },
          { name: 'Company', field: 'company', value: a.company, go: (e) => openRef({ type: 'org', name: a.company }, { where: A.whereOf(e) }) },
          { name: 'Role', field: 'role', value: a.role },
          { name: 'Applied on', field: 'applied', as: 'day', value: a.applied ?? '', shown: day(a.applied, m.today) },
          { name: 'Where', field: 'location', value: a.location },
          { name: 'Kind of work', field: 'work_type', value: a.workType, of: ['', ...WORK_TYPES] },
          { name: 'Pay', field: 'salary', value: a.salary },
          { name: 'Found through', field: 'source', value: a.source },
          { name: 'Job ad', field: 'url', value: a.url, shown: a.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], go: () => openAd(a.url) },
          m.cvs.length > 0 && { name: 'CV sent', field: 'cv', value: a.cv, of: ['', ...m.cvs.map((c) => c.name)], go: note(a.cvPath, a.cv) },
          m.letters.length > 0 && { name: 'Cover letter', field: 'letter', value: a.letter, of: ['', ...m.letters.map((l) => l.name)], go: a.letterPath ? (e) => A.openPath(a.letterPath!, { where: A.whereOf(e) }) : undefined },
        ]}
        save={(field, v) => setJob(a, field, v)}
      /></Part>
      {(a.open || prep.some((p) => p.value)) && (
        <Part name="Getting ready">
          <div className="ph-three">
            {prep.map((p) => (
              <div key={p.field} className="ph-lines">
                <h3>{p.name}</h3>
                <InPlace name={p.name} as="long" value={p.value} empty={p.empty} save={(v) => setJob(a, p.field, v)} />
              </div>
            ))}
          </div>
        </Part>
      )}
      <Part name="Interviews" count={a.interviews.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => newTalk(m, a)}>Add</Btn>}>
        {!a.interviews.length ? <p className="d-said">None yet.</p> : (
          <Ledger
            name={`Interviews for ${a.name}`}
            title="date"
            cols={[
              { key: 'date', name: 'Day', as: 'day', shown: (v) => day(v, m.today) },
              { key: 'time', name: 'Time', as: 'time', shown: clockWords },
              { key: 'interview_kind', name: 'Kind', of: ['', ...INTERVIEW_KINDS] },
              { key: 'with', name: 'With' },
              { key: 'place', name: 'Where' },
              { key: 'outcome', name: 'How it went', of: ['', ...INTERVIEW_OUTCOMES] },
            ]}
            rows={a.interviews.toSorted((x, y) => (x.date ?? '').localeCompare(y.date ?? '')).map((i) => ({ row: i.row, values: { date: i.date ?? i.dateWords, time: i.time, interview_kind: i.kind, with: i.with, place: i.where, outcome: i.outcome } }))}
            save={(row, field, v) => setField('career', 'interview', a.path, field, v, row)}
            remove={(row) => takeOut('career', a.path, 'interviews', row)}
          />
        )}
      </Part>
      <Part name="People" count={a.contacts.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => newPerson(m, a)}>Add</Btn>}>
        {!a.contacts.length && <p className="d-said">The recruiter, the hiring manager, or the friend who told you about it.</p>}
        <Rows name="People">
          {a.contacts.map((name) => {
            const c = m.contacts.find((x) => x.name.toLowerCase() === name.toLowerCase());
            return <Row key={name} lead={<Who name={name} />} name={name} facts={<>{c?.role && <span>{c.role}</span>}{c?.email && <span>{c.email}</span>}{c?.phone && <span>{c.phone}</span>}</>} onOpen={(e) => void openPersonByName(name, A.whereOf(e))} menu={() => [{ label: 'Take them off this', icon: 'close', disabled: !canEdit, run: () => void workDid(workCall<string>('career', 'remove-contact', a.path, name)) }]} />;
          })}
        </Rows>
      </Part>
      <Part name="What has happened" count={a.timeline.length || undefined}>
        {canEdit && <LineBox name="Add a line, like “Called the recruiter”" save={async (v) => (await workDid(workCall<string>('career', 'add-note', a.path, v))) !== null} />}
        <Rows name="What has happened">{a.timeline.toReversed().map((t, i) => <Row key={i} name={t.words} aside={day(t.date, m.today)} />)}</Rows>
      </Part>
      <Kept module="career" rel={a.path} of={a.name} files={a.files} kind="documents" name="Papers" say="The ad, the position description, the offer letter." />
    </PackSheet>
  );
}
