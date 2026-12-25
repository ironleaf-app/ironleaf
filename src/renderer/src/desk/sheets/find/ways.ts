// The ways to say more exactly what to look for. Each is typed into the search as it stands.

export const WAYS: readonly { type: string; say: string }[] = [
  { type: '"exact words"', say: 'those words, together and in that order' },
  { type: '-word', say: 'leave out anything with that word' },
  { type: 'this OR that', say: 'either one' },
  { type: 'file:', say: 'in the note’s name' },
  { type: 'path:', say: 'in its folder or its name' },
  { type: 'tag:#idea', say: 'with that tag, or one under it' },
  { type: '[status:draft]', say: 'with that written at the top of the note' },
  { type: 'line:(two words)', say: 'both on one line' },
  { type: 'section:(two words)', say: 'both under one heading' },
  { type: 'task:', say: 'on a line with a tick box' },
  { type: 'task-todo:', say: 'on a box not ticked yet' },
  { type: 'task-done:', say: 'on a ticked box' },
  { type: 'match-case:', say: 'capitals must match' },
  { type: '/\\d{4}/', say: 'a pattern, such as any four figures' },
];
