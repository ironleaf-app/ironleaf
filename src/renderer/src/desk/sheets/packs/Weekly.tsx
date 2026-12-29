// Weekly: the update you owe someone each week. This week's is written on the sheet itself; earlier weeks and each piece
// of work from week to week follow.

import { useMemo, useState } from 'react';
import { daysFrom } from '../../../../../shared/personal-records';
import { defaultRecordView } from '../../../../../shared/record-views';
import { FLAGS, mondayOf, type WeeklyUpdate } from '../../../../../shared/weekly-updates';
import { plural } from '../../../../../shared/words';
import { WEEKDAYS } from '../../../../../shared/work-modules';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork, workDid } from '../../../state/workModules';
import { openRecordForm, valueWords } from '../../../views/modules/RecordForm';
import { Shape, State } from '../../kit/figures';
import { Lately } from '../../kit/Begin';
import { LIST_KEYS, Numbers, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Row, Rows, Tool, Word } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { Ledger } from './ledger';
import { day, dueIn, listed, placeIn, Reading, RecordTables, shortDay, useAsTable } from './ph';
import { ImportSlip, SendSlip } from './weekly/Slips';
import { StreamPage, Streams, weeklyRecords } from './weekly/Streams';
import { WeekStrip } from './weekly/Strip';
import { StartWeek, Update } from './weekly/Update';
import { call, change, changeWithUndo, flagTone, hintsFor, justNotes, keepHints, markSent, openWeek, shapeOf, start, useRubbed, weekName, written, type WeeklyView } from './weekly/week';

const PARTS = [{ id: 'overview', label: 'This week' }, { id: 'history', label: 'History' }, { id: 'workstreams', label: 'Workstreams' }];

export function WeeklyPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const { data: view, error, reload } = useWork<WeeklyView>('weekly');
  const place = placeIn(tab);
  const part = place.part === 'history' || place.part === 'workstreams' ? place.part : 'overview';
  const [asTable, tableTool] = useAsTable(`weekly-${part}`);
  const [bringing, setBringing] = useState('');
  const [sending, setSending] = useState(false);
  const [only, setOnly] = useState('');
  const week = place.part === 'week' && place.key ? mondayOf(place.key) : (view?.thisWeek ?? '');
  const u = view?.updates.find((x) => x.week === week);
  const { rubbed, rub, bringBack } = useRubbed(u?.path ?? '');
  if (!view) return <PackSheet tab={tab} parts={PARTS} here={part}><Reading error={error} again={reload} /></PackSheet>;
  if (place.part === 'ws') {
    const h = view.workstreams.find((x) => x.key === place.key);
    return h ? <StreamPage tab={tab} view={view} h={h} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'workstreams' }}>
        <None title="That workstream isn’t here any more" act={<Btn onClick={() => openModule('weekly', 'workstreams')}>Every workstream</Btn>}>Its weeks may have been renamed or deleted.</None>
      </PackSheet>
    );
  }
  const menu = (): MenuItem[] => [
    { label: 'The day it is due', icon: 'calendar', disabled: !canEdit, submenu: WEEKDAYS.map((d, i) => ({ label: d, checked: view.settings.dueDay === i, run: () => void workDid(call('options', { dueDay: i }), `Updates are due on ${d} from now on.`) })) },
    { label: 'Who it goes to', icon: 'person', disabled: !canEdit, hint: view.settings.audience, run: () => askWho(view) },
    ...view.importable.map((x) => ({ label: `Bring in ${x.title}`, icon: 'download' as const, disabled: !canEdit, run: () => setBringing(x.path) })),
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(view.folder) },
  ];
  const slip = bringing && <ImportSlip view={view} path={bringing} onClose={() => setBringing('')} />;
  // Before there is any there is nothing to set out another way, nor to walk by the keys.
  const some = part === 'history' ? view.updates.some((x) => x.week !== view.thisWeek) : view.workstreams.length > 0;
  if (part !== 'overview')
    return (
      <PackSheet tab={tab} parts={PARTS} here={part} menu={menu} ways={some && tableTool} keys={some ? LIST_KEYS : undefined}>
        {part === 'history' ? <Earlier view={view} asTable={asTable} /> : <Streams view={view} asTable={asTable} />}
        {slip}
      </PackSheet>
    );

  const now = week === view.thisWeek;
  const name = weekName(week, view.today);
  const weeks = [...new Set([...view.updates.map((x) => x.week), view.thisWeek])].sort();
  const before = weeks.filter((w) => w < week).at(-1);
  const after = weeks.find((w) => w > week);
  const hints = u && canEdit ? hintsFor(view, u, rubbed).parts : [];
  const pencil = hints.reduce((n, h) => n + h.length, 0);
  const all = (): MenuItem[] => [
    ...(u
      ? [
          u.status === 'Sent'
            ? { label: 'Back to a draft', icon: 'pencil' as const, disabled: !canEdit, run: () => void change(u, { kind: 'header', field: 'status', value: 'Draft' }) }
            : { label: 'Mark as sent', icon: 'check' as const, disabled: !canEdit || !u.sections.length, run: () => void markSent(u) },
          { label: 'Bring back what was rubbed out', icon: 'history' as const, disabled: !canEdit || !rubbed.size, run: bringBack },
          ...(now ? [{ label: 'Open its note', icon: 'notes' as const, run: () => A.openPath(u.path, { where: 'tab' }) }, { label: 'Delete this week’s', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(u.path) }] : []),
          { separator: true as const },
        ]
      : []),
    ...menu(),
  ];
  const empty = now && !view.updates.length;
  const left = u?.sections.filter((w) => !written(w)).length ?? 0;
  const flagged = (f: string) => u?.sections.filter((w) => w.flag === f).length ?? 0;
  const first = view.importable[0];
  return (
    <PackSheet
      tab={tab}
      parts={PARTS}
      record={now ? undefined : { title: name, from: 'history', path: u?.path }}
      menu={all}
      tools={
        <>
          <Tool icon="back" name={before ? weekName(before, view.today) : 'No earlier week'} disabled={!before} onClick={() => before && openWeek(view, before)} />
          <Tool icon="forward" name={after ? weekName(after, view.today) : 'No later week'} disabled={!after} onClick={() => after && openWeek(view, after)} />
        </>
      }
      lede={
        !empty && (
          <>
            <Said view={view} u={u} week={week} />
            {pencil > 0 && <> What your projects say is in pencil. <Word onClick={() => void changeWithUndo(u!, hints.flatMap((h, i) => keepHints(i, h)), `Kept ${plural(pencil, 'line')}.`)}>{pencil === 1 ? 'Keep it' : 'Keep it all'}</Word></>}
          </>
        )
      }
      acts={u && <Btn kind={u.status === 'Sent' ? undefined : 'main'} disabled={!u.sections.length} onClick={() => setSending(true)}>{u.status === 'Sent' ? 'Copy or save it' : 'Send it'}</Btn>}
      top={
        !empty && (
          <>
            <Numbers
              name="This update in numbers"
              value={only || undefined}
              onChange={(id) => setOnly(id === only ? '' : id)}
              of={[
                ...FLAGS.map((f) => flagged(f) > 0 && { id: f as string, n: flagged(f), label: f.toLowerCase(), tone: flagTone(f) }),
                now && left > 0 && { id: 'left', n: left, label: 'still to write' },
                pencil > 0 && { id: 'pencil', n: pencil, label: pencil === 1 ? 'line in pencil' : 'lines in pencil' },
              ]}
            />
            <WeekStrip view={view} week={week} />
          </>
        )
      }
    >
      {now && first && (
        <Rows name="Written before this pack">
          <Row name={`Bring in ${first.title}`} say={`${plural(first.new, 'week')} of updates written by hand. Every line is kept, and the note stays as it is.`} onOpen={canEdit ? () => setBringing(first.path) : undefined} />
        </Rows>
      )}
      {u ? <Update key={u.path} view={view} u={u} rubbed={rubbed} rub={rub} only={only} /> : empty ? (
        <>
          <PackStart
            id="weekly"
            title="The update you owe someone each week"
            line="A part for each piece of work: how it is going, what moved, what is next, what is in the way and its numbers. Next week starts from this one, so only what changed is left to write. It is what you send to someone else; your own look back at the week is in Goals."
            starters={[
              { title: 'Start this week’s', line: view.projects.length ? 'What your projects’ notes say is offered in pencil.' : 'A clean page, with a part for each piece of work.', run: () => void start(view, week, false) },
              { title: 'Say who it goes to', line: `And the day it is due, which is ${WEEKDAYS[view.settings.dueDay]} for now.`, run: () => askWho(view) },
            ]}
          />
          <Lately name="What you worked on last" most={8} />
        </>
      ) : <StartWeek view={view} week={week} name={name} start={(fromLast) => void start(view, week, fromLast)} />}
      {sending && u && <SendSlip view={view} u={u} onClose={() => setSending(false)} />}
      {slip}
    </PackSheet>
  );
}

function Said({ view, u, week }: { view: WeeklyView; u?: WeeklyUpdate; week: string }) {
  const to = u?.audience ? ` to ${u.audience}` : '';
  if (u?.status === 'Sent') return <>Sent{u.sent && ` ${day(u.sent, view.today)}`}{to}{u.sentBy && ` by ${u.sentBy}`}.</>;
  if (week !== view.thisWeek) return u ? <>This one{to} was never marked as sent.</> : null;
  const days = daysFrom(view.today, view.due.dueDay);
  const left = u?.sections.filter((w) => !written(w)).map((w) => w.name) ?? [];
  return (
    <>
      {weekName(week, view.today)}{to}, due {days !== 0 && `${shortDay(view.due.dueDay, view.today)}, `}<span className={days < 0 ? 'd-late' : undefined}>{dueIn(days)}</span>.{' '}
      {!u ? 'It isn’t started.' : !u.sections.length ? 'It has no parts yet.' : !left.length ? 'Every part is written.' : left.length === u.sections.length ? 'Nothing is written yet.' : `${listed(left)} ${left.length === 1 ? 'is' : 'are'} still to write.`}
    </>
  );
}

function Earlier({ view, asTable }: { view: WeeklyView; asTable: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState('');
  const records = useMemo(() => weeklyRecords(view).filter((r) => r.kind === 'weekly'), [view]);
  const weeks = view.updates.filter((u) => u.week !== view.thisWeek);
  if (!weeks.length) return <None title="No earlier weeks yet">Each week’s update is kept here once the next one begins.</None>;
  if (asTable)
    return <RecordTables module="weekly" part="history" records={records} editable={{ weekly: ['audience', 'status', 'sent', 'sent_by'] }} open={(r) => openWeek(view, String(r.fields.week))} made={[{ ...defaultRecordView(['weekly'], 'table', 'Every week'), scope: 'vault', fields: ['audience', 'status', 'sent', 'sent_by', 'workstreams', 'flag'], sort: { field: 'week', dir: 'desc' }, showDone: true }]} />;
  const worst = (u: WeeklyUpdate) => ['Blocked', 'At risk'].find((f) => u.sections.some((w) => w.flag === f)) ?? '';
  const shown = weeks.filter((u) => !which || (which === 'sent' ? u.status === 'Sent' : which === 'never' ? u.status !== 'Sent' : u.sections.some((w) => w.flag === which)));
  const count = (f: string) => weeks.filter((u) => u.sections.some((w) => w.flag === f)).length;
  const sent = weeks.filter((u) => u.status === 'Sent').length;
  return (
    <>
      <Numbers
        name="Earlier weeks in numbers"
        value={which || undefined}
        onChange={(id) => setWhich(id === which ? '' : id)}
        of={[
          { id: 'sent', n: sent, label: sent === 1 ? 'week sent' : 'weeks sent' },
          weeks.length > sent && { id: 'never', n: weeks.length - sent, label: 'never sent' },
          count('At risk') > 0 && { id: 'At risk', n: count('At risk'), label: 'with something at risk' },
          count('Blocked') > 0 && { id: 'Blocked', n: count('Blocked'), label: 'with something blocked' },
        ]}
      />
      <Ledger
        name="Earlier weeks"
        first="Week"
        of={shown}
        id={(u) => u.path}
        title={(u) => weekName(u.week, view.today)}
        by={(u) => u.week}
        near={(u) => u.path}
        cap={26}
        w="minmax(min(170px, 42%), 2.2fr)"
        open={(u, e) => openWeek(view, u.week, A.whereOf(e))}
        say={(u) => listed(u.sections.filter((w) => !justNotes(w)).map((w) => w.name))}
        cols={[
          { name: 'How it stood', from: 'm', w: 'max-content', under: false, by: worst, cell: (u) => <span className="ph-shapes">{u.sections.filter((w) => w.flag).map((w) => <span key={w.name} title={`${w.name}: ${w.flag}`}><Shape of={shapeOf(w.flag)} /></span>)}</span> },
          { name: 'What stood out', from: 'l', w: 'minmax(220px, 1.1fr)', by: worst, cell: (u) => <span className="ph-shapes">{u.sections.filter((w) => w.flag === 'At risk' || w.flag === 'Blocked').map((w) => <State key={w.name} of={shapeOf(w.flag)}>{w.name}</State>)}</span> },
          { name: 'Went to', from: 'xl', under: false, w: 'minmax(92px, max-content)', by: (u) => u.audience, cell: (u) => u.audience },
          { name: 'Sent', n: true, by: (u) => u.sent, cell: (u) => (u.status === 'Sent' ? shortDay(u.sent, view.today) || 'Sent' : 'Never sent') },
        ]}
        menu={(u) => [
          { label: 'Copy as text', icon: 'copy', run: () => void workDid(call<string>('export-text', u.path).then((t) => navigator.clipboard.writeText(t)), 'Copied as text.') },
          { label: 'Open its note', icon: 'notes', run: () => A.openPath(u.path, { where: 'tab' }) },
          { separator: true },
          { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(u.path) },
        ]}
      />
    </>
  );
}

function askWho(view: WeeklyView): void {
  openRecordForm({
    title: 'Who the update goes to',
    icon: 'person',
    line: 'Each new week starts with this name. Any week can say another.',
    ok: 'Save',
    fields: [
      { key: 'audience', label: 'It goes to', kind: 'text', wide: true, value: view.settings.audience, placeholder: 'A person or a team' },
      { key: 'sentBy', label: 'Sent by', kind: 'text', wide: true, value: view.settings.sentBy, placeholder: 'Your name' },
    ],
    submit: async (v) => void (await workDid(call('options', { audience: valueWords(v, 'audience'), sentBy: valueWords(v, 'sentBy') }), 'Saved.')),
  });
}
