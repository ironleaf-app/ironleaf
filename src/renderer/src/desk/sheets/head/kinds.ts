// What a line from somebody's head can be, and what each is called.

import type { HeadKind } from '../../../../../shared/head';

export const KINDS: readonly { id: HeadKind; one: string; many: string; pick: string }[] = [
  { id: 'task', one: 'Task', many: 'tasks', pick: 'A task' },
  { id: 'event', one: 'Reminder', many: 'reminders', pick: 'A reminder' },
  { id: 'ask', one: 'To ask', many: 'to ask or tell', pick: 'Something to ask or tell somebody' },
  { id: 'waiting', one: 'Waiting', many: 'waiting on somebody', pick: 'Something you are waiting for' },
  { id: 'buy', one: 'To buy', many: 'to buy', pick: 'Something to buy' },
  { id: 'question', one: 'Question', many: 'questions', pick: 'A question' },
  { id: 'idea', one: 'Idea', many: 'ideas', pick: 'An idea' },
  { id: 'about', one: 'About them', many: 'about people', pick: 'Something about a person' },
  { id: 'note', one: 'Note', many: 'notes', pick: 'A note' },
];
