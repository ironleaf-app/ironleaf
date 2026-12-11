// SPDX-License-Identifier: AGPL-3.0-or-later
import { trackFence, type Fence } from './markdown';
import { findAllTasks } from './tasks';
import { splitLineIdentity } from './one-task';

export interface TeamPerson {
  accountId: string;
  name: string;
  email: string;
  me: boolean;
}

export const personLabel = (person: TeamPerson) => person.name.trim() || person.email;
const fold = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function teamPerson(people: readonly TeamPerson[], value: string): TeamPerson | undefined {
  const word = fold(value).replace(/^@/, '');
  const matches = people.filter((person) => personLabel(person) && (fold(personLabel(person)) === word || fold(person.email) === word));
  return matches.length === 1 ? matches[0] : undefined;
}

export function teamMark(person: TeamPerson, kind: 'mention' | 'owner'): string {
  const label = personLabel(person).replace(/[<>\r\n]/g, '').replace(/\s+/g, ' ').slice(0, 55);
  return `${kind === 'mention' ? '@' : ''}${label} <!-- team-${kind}:${person.accountId} -->`;
}

const marker = /<!-- team-(mention|owner):([a-f0-9-]{36}) -->/g;

export interface TeamNoteEvent {
  kind: 'team-task' | 'team-mention';
  identity: string;
  line: number;
  account: string;
}

export function teamNoteEvents(text: string, people: readonly TeamPerson[]): TeamNoteEvent[] {
  const out: TeamNoteEvent[] = [];
  const tasks = new Map(findAllTasks(text).filter((task) => !task.done).map((task) => [task.line, task]));
  const lines = text.split(/\r?\n/);
  const metaEnd = lines[0]?.trim() === '---' ? lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line)) : -1;
  const known = new Set(people.map((person) => person.accountId));
  let fence: Fence | null = null;
  for (let number = metaEnd + 1; number < lines.length; number++) {
    const line = lines[number]!;
    const state = trackFence(line, fence);
    fence = state.fence;
    if (state.skip) continue;
    const plain = line.replace(/(`+).*?\1/g, '');
    const marks = [...plain.matchAll(marker)].filter((match) => known.has(match[2]!));
    const task = tasks.get(number);
    const identity = task && splitLineIdentity(task.words);
    const owner = task && (marks.find((match) => match[1] === 'owner')?.[2] || (identity && teamPerson(people, identity.owner)?.accountId));
    if (owner && task) out.push({ kind: 'team-task', account: owner, line: number, identity: task.id ?? fold(identity ? identity.title : task.words) });
    const mentions = new Set(marks.filter((match) => match[1] === 'mention').map((match) => match[2]!));
    const prose = plain.replace(/<!--.*?-->/g, '').replace(/\[[^\]]*\]\([^)]+\)/g, '');
    if (!marks.some((match) => match[1] === 'mention')) for (const person of people) {
      const label = personLabel(person);
      if (!label || teamPerson(people, label)?.accountId !== person.accountId) continue;
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[\\s(])@${escaped}(?=$|[^\\p{L}\\p{N}_@])`, 'iu').test(prose)) mentions.add(person.accountId);
    }
    for (const account of mentions) if (account !== owner) out.push({ kind: 'team-mention', account, line: number, identity: fold(prose) });
  }
  return out;
}
