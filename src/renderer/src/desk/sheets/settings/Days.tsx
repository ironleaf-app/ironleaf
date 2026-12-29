// Today and calendars: which calendars show, where day notes go and what they start with, the journal, the weekly review
// and the notes for longer spans.

import { useEffect, useState } from 'react';
import type { AppSettings } from '../../../../../shared/types';
import { formatDate } from '../../../../../shared/dates';
import { DEFAULT_PROMPTS, type JournalSettings } from '../../../../../shared/journal';
import { todayHidden } from '../../../../../shared/hub';
import { PERIOD_KEYS, PERIOD_WORDS, PERIODS, periodName, type Period } from '../../../../../shared/periodic';
import type { Hideable } from '../../../../../shared/prefs';
import { plural } from '../../../../../shared/words';
import { readNoticed } from '../../../parts/noticed/noticed';
import * as A from '../../../state/actions';
import { setState, showError, useApp, usePrefs } from '../../../state/store';
import { Btn, Field, Part, Switch } from '../../kit/parts';
import { Calendars, OwnApps } from './Calendars';
import { Weather } from './Weather';
import { Box, Choice, More, OnOff, set, Setting, useRead } from './parts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const USUAL: Record<Period, [string, string, string]> = { week: ['Weekly', 'GGGG-[W]ww', 'Templates/Week'], month: ['Monthly', 'YYYY-MM', 'Templates/Month'], year: ['Yearly', 'YYYY', 'Templates/Year'] };

function DayNotes() {
  const settings = useApp((s) => s.settings);
  const [elsewhere] = useRead(() => window.nv.daily.folderHint(), settings?.dailyFolder);
  if (!settings) return null;
  const save = (patch: Partial<AppSettings>) => void window.nv.settings.update(patch).then((next) => setState({ settings: next }), showError);
  return (
    <>
      <Setting name="Day notes go" say="The folder each day’s note is kept in.">
        <Box name="Day notes go" value={settings.dailyFolder} placeholder="Daily" onSave={(dailyFolder) => save({ dailyFolder })} />
      </Setting>
      {elsewhere && (
        <Setting name="Days found elsewhere" say={`${plural(elsewhere.count, 'note')} named by the day ${elsewhere.count === 1 ? 'is' : 'are'} in ${elsewhere.folder}, from another app perhaps.`}>
          <Btn onClick={() => save({ dailyFolder: elsewhere.folder })}>Use that folder</Btn>
        </Setting>
      )}
      <Setting name="Day note names" say={<>Today’s would be “{formatDate(settings.dailyFormat || 'YYYY-MM-DD')}”. YYYY is the year, MM the month, DD the day and dddd the weekday.</>}>
        <Box name="Day note names" value={settings.dailyFormat} placeholder="YYYY-MM-DD" onSave={(dailyFormat) => save({ dailyFormat })} />
      </Setting>
      <Setting name="Day notes start with" say="A note whose words begin each new day’s. Empty uses the Daily note template.">
        <Box name="Day notes start with" value={settings.dailyTemplate} placeholder="Templates/Notes/Daily note" onSave={(dailyTemplate) => save({ dailyTemplate })} />
      </Setting>
    </>
  );
}

function Journal() {
  const [s, setS] = useRead<JournalSettings>(() => window.nv.waveB.journal().then((v) => v.settings));
  const [draft, setDraft] = useState<string | null>(null);
  if (!s) return null;
  const save = (patch: Partial<JournalSettings>) => void window.nv.waveB.journalSave(patch).then((next) => (setS(next), setDraft(null)), showError);
  const keep = () => {
    if (draft === null) return;
    const prompts = draft.split('\n').map((l) => l.trim()).filter(Boolean);
    save({ prompts: prompts.length ? prompts : DEFAULT_PROMPTS });
  };
  return (
    <>
      <Setting name="Prompt in each new day note" say="The day’s question, as a heading to write under.">
        <Switch on={s.addToDaily} name="Prompt in each new day note" onChange={(addToDaily) => save({ addToDaily })} />
      </Setting>
      <Setting name="Journal prompts" say="One a line. The journal asks one a day, in turn. Empty puts back the ones it came with." below={<textarea className="d-box" rows={6} aria-label="Journal prompts, one a line" value={draft ?? s.prompts.join('\n')} onChange={(e) => setDraft(e.target.value)} onBlur={keep} />} />
    </>
  );
}

/** The parts of Today, each to put away and have back. */
const ON_TODAY: [Hideable, string, string][] = [
  ['today:day', 'Meetings', 'From your calendars, and the ones you have notes for.'],
  ['today:tasks', 'Tasks', 'What is due, what is late, and the next seven days.'],
  ['today:brief', 'What was noticed', 'Things worth a look in your notes that nothing else says.'],
  ['today:waiting', 'Waiting on others', 'Who you are waiting for, and what for.'],
  ['today:risk', 'Projects at risk', 'Projects that may miss their day.'],
  ['today:note', 'The day’s note', 'The page beside the plan, open for writing.'],
  ['today:activity', 'On this day', 'What you wrote on this day before, and what was made on any other day you open.'],
  ['today:actions', 'Buttons at the top', 'Plan my day, Record a meeting.'],
];
function OnToday() {
  const prefs = usePrefs();
  const away = todayHidden(prefs);
  // Choices kept from when there was a Home page become Today's own the first time one is changed here.
  const put = (id: Hideable, on: boolean) => set({ today: true, hidden: on ? away.filter((h) => h !== id) : [...new Set([...away, id])] });
  return <>{ON_TODAY.map(([id, name, say]) => <Setting key={id} name={name} say={say}><Switch on={!away.includes(id)} name={name} onChange={(on) => put(id, on)} /></Setting>)}</>;
}

/** Everything that is looked for in the notes, each to be left out. */
function Kinds() {
  const [of, setOf] = useState<{ id: string; name: string; on: boolean }[] | null>(null);
  useEffect(() => void window.nv.noticed.kinds().then(setOf, () => undefined), []);
  const put = (id: string, on: boolean) => {
    setOf((was) => was && was.map((k) => (k.id === id ? { ...k, on } : k)));
    void window.nv.noticed.off(id, on).then(readNoticed, showError);
  };
  if (!of) return null;
  const off = of.filter((k) => !k.on).length;
  return (
    <>
      <p className="d-said">Looked for in your notes, on this PC, each time they change. No AI. {off ? `${off} of ${of.length} left out.` : ''}</p>
      <More name="Choose what is looked for">{of.map((k) => <Setting key={k.id} name={k.name}><Switch on={k.on} name={k.name} onChange={(on) => put(k.id, on)} /></Setting>)}</More>
    </>
  );
}

export function Days() {
  const prefs = usePrefs();
  return (
    <>
      <Part name="Calendars"><Calendars /></Part>
      <Part name="On Today"><OnToday /></Part>
      <Part name="What is noticed"><Kinds /></Part>
      <Part name="Weather"><Weather /></Part>
      <Part name="Day notes"><DayNotes /></Part>
      <Part name="Journal"><Journal /></Part>
      <Part name="Every week">
        <OnOff of="weeklyReview" name="Weekly review reminder" say="Today offers the review on the day, until it’s done or put off. Never a pop-up." />
        {prefs.weeklyReview && (
          <Setting name="When">
            <Choice name="Day" value={String(prefs.weeklyReviewDay)} of={DAYS.map((d, i) => [String(i), d] as const)} onChange={(d) => set({ weeklyReviewDay: Number(d) })} />
            <input className="d-box set-box" type="time" aria-label="Time" value={prefs.weeklyReviewTime} onChange={(e) => e.target.value && set({ weeklyReviewTime: e.target.value })} />
          </Setting>
        )}
        <Setting name="Rules" say="When this happens, do that: file a note, add a task, tick a box.">
          <Btn onClick={() => A.openRules()}>Open rules</Btn>
        </Setting>
      </Part>
      <More>
        {PERIODS.map((p) => {
          const k = PERIOD_KEYS[p];
          return (
            <Setting
              key={p}
              name={PERIOD_WORDS[p].title}
              say={`This ${PERIOD_WORDS[p].one}’s would be “${prefs[k.folder] ? `${prefs[k.folder]}/` : ''}${periodName(p, new Date(), prefs[k.format])}”.`}
              below={<div className="set-three">{([['folder', 'Folder'], ['format', 'Name'], ['template', 'Starts with']] as const).map(([part, words], i) => <Field key={part} name={words}><Box name={`${PERIOD_WORDS[p].title}: ${words.toLowerCase()}`} value={prefs[k[part]]} placeholder={USUAL[p][i]} onSave={(v) => set({ [k[part]]: v })} /></Field>)}</div>}
            />
          );
        })}
        <OwnApps />
      </More>
    </>
  );
}
