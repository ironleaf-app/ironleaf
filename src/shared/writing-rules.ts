// How something else should write into these notes: what a connected assistant is told on arrival, and the same as a file
// for one that works in the folder itself (AGENTS.md, which such programs read first). Written for the reader of the
// notes, not for the writer: without it they fill with code marks, times of checks and lines meant for another machine.

export const WRITING_RULES: readonly string[] = [
  'Write for the person who opens the note tomorrow: short plain sentences, what is true now first.',
  'Never drop something the person wrote. Keep their decisions and reasons word for word, or ask.',
  'Look for the note about the thing and change that one. Make a new note only for a new thing.',
  'Put facts in the properties at the top (type, status, due, owner, cost), one short value each. A sentence belongs in the note.',
  'Write something to do as a tick box, such as “- [ ] Ring the tiler @Dana 📅 2026-12-29”: one line, one action, who and by when if known.',
  'Bold is for the one word that matters, backticks only for something to be typed or copied exactly. Not for names, dates or amounts.',
  'A report that comes again and again is one note with the newest first, or nothing at all when there is nothing new.',
  'Leave out what only a machine needs: when it was checked, by which program, run numbers, server names, paths.',
];

export const rulesSaid = (): string => `When you write in the notes: ${WRITING_RULES.join(' ')}`;

export const RULES_FILE = 'AGENTS.md';
export const rulesFile = (): string => `# How to write in these notes

These are somebody’s own notes, read every day in Ironleaf. Anything that changes files here should keep to this.

${WRITING_RULES.map((r) => `- ${r}`).join('\n')}

Notes are plain Markdown, one file each. Leave the hidden folders and “Private notes” alone.
`;
