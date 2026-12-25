// What Family asks when something is added or changed: on the week, a milestone, someone, a reward, an album, a piece
// being made, and what is in a photo.

import { MEMBER_COLOURS, readDays, readTime, type Activity, type FamilyEvent, type Milestone } from '../../../../../../shared/family';
import { timeWords, todayIso } from '../../../../../../shared/health';
import { ALBUM_KINDS, CREATIVE_KINDS } from '../../../../../../shared/life-records';
import type { Photo } from '../../../../../../shared/memories';
import { toast } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueNumber, valueWords } from '../../../../views/modules/RecordForm';
import { dayLong } from '../self/days';
import { did, F, openAlbum, openCreative, openMember, type Memories } from './useFamily';

type Values = Parameters<typeof valueWords>[0];
type State = NonNullable<Awaited<ReturnType<ReturnType<typeof F>['state']>>>;
const names = (all: string[]) => (all.length ? `${all.slice(0, 2).join(', ')}, or everyone` : 'Names, separated by commas');
const timeIn = (v: Values): string => {
  const said = valueWords(v, 'Time');
  const time = readTime(said) ?? '';
  if (said && !time) throw new Error('Give the time like 9:30 am.');
  return time;
};
const read = (v: Values, keys: string[]) => Object.fromEntries(keys.map((k) => [k, k === 'Time' ? timeIn(v) : valueWords(v, k)]));

export function eventForm(state: State, was?: FamilyEvent, day = todayIso(), who?: string): void {
  openRecordForm({
    title: was?.what || 'On one day',
    icon: 'calendar',
    ok: was ? 'Keep it' : 'Put it on the week',
    fields: [
      { key: 'What', label: 'What', kind: 'text', required: true, wide: true, value: was?.what, placeholder: 'School concert' },
      { key: 'Date', label: 'Day', kind: 'date', required: true, value: was?.date ?? day },
      { key: 'Time', label: 'Time', kind: 'text', value: was?.time && timeWords(was.time), placeholder: '9:30 am' },
      { key: 'Who', label: 'Who', kind: 'text', value: was?.who.join(', ') ?? who, placeholder: names(state.members.map((m) => m.name)) },
      { key: 'Where', label: 'Where', kind: 'text', value: was?.where },
    ],
    submit: async (v) => {
      const next = read(v, ['Date', 'Time', 'Who', 'What', 'Where']);
      await (was ? F().set('Events', was.row, next) : F().add('Events', next));
      void did(Promise.resolve(), was ? undefined : `${next.What} is on ${dayLong(next.Date)}.`);
    },
  });
}

export function activityForm(state: State, was?: Activity): void {
  openRecordForm({
    title: was?.what || 'Every week',
    icon: 'refresh',
    ok: was ? 'Keep it' : 'Put it on the week',
    fields: [
      { key: 'What', label: 'What', kind: 'text', required: true, wide: true, value: was?.what, placeholder: 'Swimming lesson' },
      { key: 'Day', label: 'Days', kind: 'text', required: true, value: was?.dayWords, placeholder: 'Mon, Wed', hint: 'Or weekdays, weekends, every day.' },
      { key: 'Time', label: 'Time', kind: 'text', value: was?.time && timeWords(was.time), placeholder: '4 pm' },
      { key: 'Who', label: 'Who', kind: 'text', value: was?.who.join(', '), placeholder: names(state.members.map((m) => m.name)) },
      { key: 'Where', label: 'Where', kind: 'text', value: was?.where },
      { key: 'Until', label: 'Until', kind: 'date', value: was?.until, hint: 'Blank is every week from now on.' },
    ],
    submit: async (v) => {
      const next = read(v, ['Who', 'What', 'Day', 'Time', 'Where', 'Until']);
      if (!readDays(next.Day).length) throw new Error('Give the days like Mon, Wed.');
      await (was ? F().set('Activities', was.row, next) : F().add('Activities', next));
      void did(Promise.resolve(), was ? undefined : `${next.What} is on the week.`);
    },
  });
}

export function milestoneForm(state: State, was?: Milestone, who?: string): void {
  openRecordForm({
    title: was?.what || 'Keep a milestone',
    icon: 'flag',
    line: 'A first, an award, a big moment.',
    ok: 'Keep it',
    fields: [
      { key: 'Milestone', label: 'What happened', kind: 'text', required: true, wide: true, value: was?.what, placeholder: 'Rode without training wheels' },
      { key: 'Who', label: 'Who', kind: 'text', value: was?.who.join(', ') ?? who, placeholder: names(state.members.map((m) => m.name)) },
      { key: 'Date', label: 'Day', kind: 'date', required: true, value: was?.date ?? todayIso() },
    ],
    submit: async (v) => {
      const next = read(v, ['Date', 'Who', 'Milestone']);
      await (was ? F().set('Milestones', was.row, next) : F().add('Milestones', next));
      void did(Promise.resolve(), was ? undefined : 'The milestone is kept.');
    },
  });
}

export function memberForm(state: State): void {
  openRecordForm({
    title: 'Add someone',
    icon: 'person',
    line: 'Once each. Their page then holds their week, documents, milestones and photos.',
    ok: 'Add them',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'relation', label: 'They are your', kind: 'text', placeholder: 'Daughter, partner, dad' },
      { key: 'born', label: 'Born', kind: 'date' },
      { key: 'school', label: 'School', kind: 'text' },
    ],
    submit: async (v) => {
      const used = state.members.map((m) => m.colour);
      const path = await F().addMember({ name: valueWords(v, 'name'), relation: valueWords(v, 'relation'), born: valueWords(v, 'born'), school: valueWords(v, 'school'), colour: MEMBER_COLOURS.find((c) => !used.includes(c)) ?? MEMBER_COLOURS[0] });
      void did(Promise.resolve());
      toast(`${valueWords(v, 'name')} is in the family.`, { label: 'Open', run: () => openMember(path) });
    },
  });
}

export function rewardForm(state: State, who?: string): void {
  openRecordForm({
    title: 'Something to work towards',
    icon: 'star',
    line: 'A habit ticked each day, and what it earns along the way.',
    ok: 'Start it',
    fields: [
      { key: 'who', label: 'Who', kind: 'choice', own: true, required: true, options: state.members.map((m) => m.name), value: who },
      { key: 'habit', label: 'What they do each day', kind: 'text', required: true, placeholder: 'Read before bed' },
      { key: 'at', label: 'The first reward comes after', kind: 'number', required: true, value: '7', hint: 'Days in a row. More rewards can follow it.' },
      { key: 'reward', label: 'The reward', kind: 'text', required: true, placeholder: 'Movie night' },
    ],
    submit: async (v) => {
      await F().addReward({ who: valueWords(v, 'who'), habit: valueWords(v, 'habit'), rewards: [{ at: valueNumber(v, 'at') ?? 7, reward: valueWords(v, 'reward') }] });
      void did(Promise.resolve(), `${valueWords(v, 'habit')} is counted from today.`);
    },
  });
}

const words = (v: Values, keys: string[]) => Object.fromEntries(keys.map((k) => [k, valueWords(v, k)]));

export function albumForm(mem: Memories | null): void {
  openRecordForm({
    title: 'New album',
    icon: 'image',
    line: 'The photos and videos of one event, trip, person or year. They are kept beside it and stay private to the family.',
    ok: 'Make the album',
    fields: [
      { key: 'name', label: 'Album', kind: 'text', required: true, wide: true, placeholder: 'Beach weekend' },
      { key: 'kind', label: 'Kind', kind: 'segment', options: [...ALBUM_KINDS], value: 'Event' },
      { key: 'date', label: 'Day', kind: 'date' },
      { key: 'end', label: 'Last day', kind: 'date', hint: 'For a trip or a few days away.' },
      { key: 'place', label: 'Place', kind: 'text' },
      { key: 'people', label: 'Who was there', kind: 'text', wide: true, placeholder: mem?.peopleNames.slice(0, 3).join(', ') || 'Names, separated by commas' },
    ],
    submit: async (v) => {
      const path = await workCall<string>('memories', 'add-album', words(v, ['name', 'kind', 'date', 'end', 'place', 'people']));
      await workDid(Promise.resolve(path), `${valueWords(v, 'name')} is ready for its photos.`, { label: 'Open', run: () => openAlbum(path) });
    },
  });
}

export function creativeForm(mem: Memories | null): void {
  openRecordForm({
    title: 'Something to make',
    icon: 'pencil',
    line: 'A poster, card, invitation, photo book or video. What it is for comes first, then every version of it.',
    ok: 'Start it',
    fields: [
      { key: 'name', label: 'What it is', kind: 'text', required: true, wide: true, placeholder: 'Sports day poster' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...CREATIVE_KINDS], value: 'Poster' },
      { key: 'occasion', label: 'Occasion', kind: 'text', placeholder: 'School sports day' },
      { key: 'people', label: 'For', kind: 'text', placeholder: mem?.peopleNames.slice(0, 2).join(', ') || 'Names' },
      { key: 'due', label: 'Needed by', kind: 'date' },
    ],
    submit: async (v) => {
      const path = await workCall<string>('memories', 'add-creative', words(v, ['name', 'kind', 'occasion', 'people', 'due']));
      await workDid(Promise.resolve(path), `${valueWords(v, 'name')} is started.`, { label: 'Open', run: () => openCreative(path) });
    },
  });
}

export function photoForm(p: Photo, people: string[]): void {
  openRecordForm({
    title: p.caption || p.name,
    icon: 'image',
    line: 'Who is in it is written by you, never worked out from faces.',
    ok: 'Keep it',
    fields: [
      { key: 'who', label: 'Who is in it', kind: 'text', wide: true, value: p.who.join(', '), placeholder: people.slice(0, 3).join(', ') || 'Names, separated by commas' },
      { key: 'caption', label: 'Caption', kind: 'text', wide: true, value: p.caption },
      { key: 'date', label: 'Day', kind: 'date', value: p.date ?? '' },
    ],
    submit: async (v) => {
      await workCall('memories', 'photo', p.album, p.name, words(v, ['who', 'caption', 'date']));
      await workDid(Promise.resolve(null));
    },
  });
}
