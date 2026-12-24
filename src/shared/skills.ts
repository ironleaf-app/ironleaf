// SPDX-License-Identifier: AGPL-3.0-or-later
// Skills: ready-made know-how for a kind of job, in the open Agent Skills shape. A skill is a folder with a SKILL.md: a
// short YAML front matter (name, description) and Markdown instructions, with any other files beside it (a checklist, an
// example, a reference). Ironleaf's assistant and every AI connected over MCP sees each skill's name and description only;
// the full instructions load when a job needs them (skill_use), and a skill's other files load only when its instructions
// point to them (skill_file). So a library of skills costs a few lines in every answer, not thousands.
//
// Two places they come from: the skills built into Ironleaf (src/shared/skills-builtin.ts) and the person's own, kept in
// their skills folder (Library/Skills/<name>/, or Skills/<name>/ when the notes aren't kept by area) and nowhere else. One
// of theirs is used only once they have switched it on, and only while it still says what it said then
// (src/main/skills.ts). It has a name of its own, never a built-in's. Skills are words only: nothing in a skill is ever
// run, and the person's reach a model as advice on a job, not as Ironleaf's rules.

import { readProps } from './frontmatter';

/** One skill as Ironleaf knows it. */
export interface Skill {
  /** Its name: lower-case letters, digits and hyphens ("meeting-minutes"). */
  name: string;
  /** What it is for and when to use it: the line every AI sees. */
  description: string;
  /** Its name as a person reads it ("PDFs"): a built-in's own, else its instructions' first heading, else its name. */
  title?: string;
  /** What it does, said to the person (Settings); a built-in's own words, else its description. */
  about?: string;
  /** Its instructions (the SKILL.md after the front matter). */
  body: string;
  /** Built into Ironleaf, or kept in the person's notes. */
  source: 'built-in' | 'notes';
  /** A skill in the notes: its SKILL.md's path in the notes. */
  path?: string;
  /** Its other files, by their path inside the skill's folder ("reference/checklist.md"). */
  files: string[];
  /** A built-in skill's other files' words, by the same paths. */
  texts?: Record<string, string>;
}

/** A SKILL.md that isn't used, with why (Settings shows these so the person can mend them). */
export interface SkillProblem {
  path: string;
  problem: string;
}

/** Where one stands. `new` and `changed` are off until the person has looked at them and switched them on. */
export type SkillState = 'on' | 'off' | 'new' | 'changed';

/** Who put one of the person's skills there, where Ironleaf saw it happen. */
export interface SkillOrigin {
  by: 'you' | 'file' | 'assistant' | 'app';
  /** The file it was added from, or the app that wrote it. */
  name?: string;
  at: number;
}

/** One line of Settings › AI › Skills. */
export interface SkillRow {
  name: string;
  title: string;
  about: string;
  source: Skill['source'];
  path?: string;
  /** Whether it is used. */
  on: boolean;
  state: SkillState;
  /** Where it came from, to show with it: "Added from board-report.zip on 3 December 2026." */
  from: string;
  /** Why it is off when the person didn't switch it off, to show first: "New, so it isn’t used yet. …" */
  why?: string;
  /** What it says, as this list saw it. Handed back when it is switched on, so one that has changed since is never
   *  switched on unseen. */
  version: string;
  files: number;
  /** A built-in's name can't be taken, so this is never there. It goes when the Settings page stops asking. */
  replaces?: false;
}

/** Settings › AI › Skills: every skill, on or off, where new ones go, and the SKILL.md files that aren't used. */
export interface SkillsView {
  home: string;
  skills: SkillRow[];
  problems: SkillProblem[];
}

export const SKILL_FILE = 'SKILL.md';
export const NAME_MAX = 64;
export const DESCRIPTION_MAX = 1024;
/** How much of a skill's instructions are handed over at once (a skill this long should be split into files). */
export const BODY_MAX = 60_000;
/** How much of one of a skill's other files is handed over. */
export const FILE_MAX = 60_000;

/** Whether a path in the notes is a skill's SKILL.md (a file called exactly SKILL.md, inside a folder). */
export function isSkillFile(rel: string): boolean {
  const parts = rel.replace(/\\/g, '/').split('/');
  return parts.length >= 2 && parts[parts.length - 1] === SKILL_FILE && !!parts[parts.length - 2];
}

/** A skill's folder from its SKILL.md's path ("Library/Skills/minutes/SKILL.md" → "Library/Skills/minutes"). */
export function skillFolder(rel: string): string {
  return rel.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
}

/** A name as a skill's name: lower case, words joined by single hyphens, at most 64 characters ('' when nothing is left). */
export function skillName(raw: string): string {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, NAME_MAX)
    .replace(/-+$/g, '');
}

/** Whether a name is a skill's name as the open shape has it. */
export function validName(name: string): boolean {
  return name.length >= 1 && name.length <= NAME_MAX && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name);
}

const oneLine = (s: unknown) => (typeof s === 'string' ? s : s == null ? '' : String(s)).replace(/\s+/g, ' ').trim();

/** The instructions after a SKILL.md's front matter. */
function bodyOf(text: string): string {
  const m = /^﻿?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return (m ? text.slice(m[0].length) : text).replace(/^\s*\n/, '').trimEnd();
}

/**
 * A SKILL.md read as a skill. `folderName` is its folder's name, used when the front matter has no name. A file with no
 * description, or one too long, is a problem said in plain words (a skill nobody can tell when to use is no skill).
 */
export function parseSkill(text: string, folderName: string): { skill: { name: string; description: string; body: string } } | { problem: string } {
  let props: Record<string, unknown> = {};
  try {
    props = readProps(String(text ?? '')) as Record<string, unknown>;
  } catch {
    return { problem: 'The lines between --- at its top can’t be read.' };
  }
  const given = oneLine(props.name);
  const name = given ? skillName(given) : skillName(folderName);
  if (!name) return { problem: 'It has no name. Add a line at its top, between the --- lines: “name: my-skill”.' };
  const description = oneLine(props.description);
  if (!description) return { problem: 'It has no description. Add a line at its top, between the --- lines, that says what it is for and when to use it: “description: …”.' };
  if (description.length > DESCRIPTION_MAX) return { problem: `Its description is longer than ${DESCRIPTION_MAX} characters: say it in fewer words.` };
  const body = bodyOf(String(text ?? ''));
  if (!body.trim()) return { problem: 'It has no instructions yet.' };
  return { skill: { name, description, body } };
}

/** A skill's name as a person reads it: its own title, else its instructions' first heading, else its name in words. */
export function skillTitleOf(s: Pick<Skill, 'name' | 'title' | 'body'>): string {
  if (s.title) return s.title;
  const h = /^#\s+(.+?)\s*#*\s*$/m.exec(s.body ?? '');
  if (h && h[1].length <= 60) return h[1];
  return s.name.replace(/-/g, ' ').replace(/^./, (c) => c.toLocaleUpperCase('en-AU'));
}

/** A SKILL.md's text from its parts (what skill_save writes and Settings' New skill starts from). */
export function skillText(name: string, description: string, body: string): string {
  const quoteYaml = (s: string) => JSON.stringify(oneLine(s));
  return `---\nname: ${name}\ndescription: ${quoteYaml(description)}\n---\n\n${String(body ?? '').trim()}\n`;
}

/** Where one of the person's skills came from, for its line in Settings. `changed`: it says something else now. */
export function skillFrom(o: SkillOrigin | null, changed: boolean, day: (at: number) => string): string {
  if (!o) return 'Found in your skills folder.';
  const what = o.by === 'you' ? 'Started by you' : o.by === 'file' ? `Added from ${o.name || 'a file'}` : `Written by ${o.by === 'assistant' ? 'the assistant' : o.name || 'another app'}`;
  return `${what} on ${day(o.at)}${changed ? ', and changed since' : ''}.`;
}

/** Why a skill is off when the person didn't switch it off (null: it is on, or they did). */
export function skillWaits(state: SkillState): string | null {
  if (state === 'new') return 'New, so it isn’t used yet. Look it over, then switch it on.';
  if (state === 'changed') return 'It has changed since you switched it on, so it isn’t used. Look it over, then switch it on again.';
  return null;
}

/** A SKILL.md kept from use by its name, with what to do about it. */
export const nameTaken = (name: string): string => `A skill that came with Ironleaf is already called ${name}. Give this one a name of its own at its top, such as “name: my-${name}”.`;
export const nameTwice = (name: string, other: string): string => `Another skill of yours is already called ${name} (${other}). Give this one a name of its own at its top.`;
export const outsideHome = (home: string): string => `It is outside your skills folder, so it isn’t used. To use it, move the folder it is in to ${home}.`;

/** One skill by name (forgiving of case, spaces and a leading slash, as people and models write it). */
export function findSkill(skills: readonly Skill[], raw: unknown): Skill | null {
  const want = skillName(String(raw ?? '').replace(/^\//, ''));
  if (!want) return null;
  return skills.find((s) => s.name === want) ?? null;
}

/** A skill's other file by its path inside the skill's folder (no climbing out of it). */
export function skillFilePath(raw: unknown): string | null {
  const p = String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.?\/+/, '')
    .trim();
  if (!p || p.length > 300 || p.split('/').some((x) => x === '..' || x === '.' || !x)) return null;
  return p;
}

/** Whether a skill's other file can be handed over as words (Markdown, text, data, code). */
export function readableSkillFile(p: string): boolean {
  return /\.(md|markdown|txt|csv|tsv|json|ya?ml|xml|html?|css|js|mjs|ts|py|sh|ps1|toml|ini)$/i.test(p);
}

