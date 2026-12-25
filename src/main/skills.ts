// SPDX-License-Identifier: AGPL-3.0-or-later
// The skills in use (src/shared/skills.ts has the shape): the ones that came with Ironleaf, less those switched off, and
// the person's own, once they have switched them on. The person's are read from their skills folder and nowhere else, so a
// page clipped from the web or a file someone sent can't become one. Being in the folder isn't enough either: another PC,
// another app or an AI may have put it there. So one is used only while it says exactly what it said when the person
// switched it on. What they switched on, and where each came from, is kept in Ironleaf's own data on this PC, where
// nothing written into the notes can reach it; a file there that can't be read switches everything of theirs off.
//
// Read again only when the notes or the switches change, so every answer can list them for nothing.

import { createHash } from 'node:crypto';
import { promises as fsp, readFileSync } from 'node:fs';
import path from 'node:path';
import { changeProps } from '../shared/frontmatter';
import { isPrivatePath } from '../shared/private';
import type { Destination } from '../shared/sensitivity';
import { builtInSkills } from '../shared/skills-builtin';
import {
  BODY_MAX,
  isSkillFile,
  NAME_MAX,
  nameTaken,
  nameTwice,
  outsideHome,
  parseSkill,
  readableSkillFile,
  skillFolder,
  skillFrom,
  skillText,
  skillTitleOf,
  skillWaits,
  type Skill,
  type SkillOrigin,
  type SkillProblem,
  type SkillState,
  type SkillsView,
} from '../shared/skills';
import { cleanWords, fence, SKILL_RULES } from './ai/fence';
import { libraryKey } from './library-state';
import { writeFileAtomic } from './save-guard';

/** What the library reads from the notes (the index's own methods). */
export interface SkillsIndex {
  allMeta(): { path: string }[];
  content(path: string): string | undefined;
  otherFiles(): string[];
  generation(): number;
  isExcluded?(path: string): boolean;
}

/** What the library is given. */
export interface SkillsHost {
  /** The open notes (null: none are open). */
  index(): SkillsIndex | null;
  /** Their folder. */
  root(): string | null;
  /** Ironleaf's own data on this PC. */
  dataDir: string;
  /** Whether the notes are kept by area, so there is a Library. */
  library?(): boolean;
  /** The ones that came with Ironleaf and are switched off, and changing that. */
  off(): readonly string[];
  setOff(names: string[]): Promise<void>;
  log?(message: string): void;
}

/** What an AI's skill tools reach (src/main/agent-access.ts), through its gate (src/main/agent-gate.ts). */
export interface SkillsReach {
  /** The skills in use. */
  list(): Skill[];
  /** Every one of the person's, in use or not. */
  own(): { skill: Skill; state: SkillState }[];
  /** Where a new one of theirs goes. */
  home(): string;
  /** Whether a file beside a skill is as it was when the skill was switched on. */
  asSwitchedOn(skill: Skill, file: string, data: Uint8Array): boolean;
  /** Who wrote a SKILL.md, kept so the person can see it. */
  cameFrom(rel: string, by: Omit<SkillOrigin, 'at'>, text: string): Promise<void>;
}

/** Where a new skill of the person's goes. The folder their skills are in already stays the one, whatever else the notes
 *  grow into; else Library/Skills when the notes have a Library, else Skills. */
export function skillsHome(index: Pick<SkillsIndex, 'allMeta'>, hasLibrary: boolean): string {
  const paths = index.allMeta().map((m) => m.path);
  for (const home of ['Library/Skills', 'Skills']) if (paths.some((p) => p.startsWith(`${home}/`) && isSkillFile(p))) return home;
  return hasLibrary || paths.some((p) => p.startsWith('Library/')) ? 'Library/Skills' : 'Skills';
}

/** How many files outside the skills folder are pointed out: a folder of somebody's published skills can hold hundreds. */
const OUTSIDE_SAID = 12;

/** The skills in the person's skills folder, and the SKILL.md files that aren't used. */
export function ownSkills(index: SkillsIndex, home: string, taken: ReadonlySet<string>): { skills: Skill[]; problems: SkillProblem[] } {
  const skills: Skill[] = [];
  const problems: SkillProblem[] = [];
  const outside: SkillProblem[] = [];
  const notes = index.allMeta().map((m) => m.path);
  const found = notes.filter((rel) => isSkillFile(rel) && !isPrivatePath(rel) && !index.isExcluded?.(rel)).sort((a, b) => a.localeCompare(b));
  const everything = found.length ? [...notes, ...index.otherFiles()] : [];
  for (const rel of found) {
    if (!rel.startsWith(`${home}/`)) {
      if (outside.length < OUTSIDE_SAID) outside.push({ path: rel, problem: outsideHome(home) });
      continue;
    }
    const folder = skillFolder(rel);
    const read = parseSkill(index.content(rel) ?? '', folder.split('/').pop() ?? '');
    if ('problem' in read) {
      problems.push({ path: rel, problem: read.problem });
      continue;
    }
    if (taken.has(read.skill.name)) {
      problems.push({ path: rel, problem: nameTaken(read.skill.name) });
      continue;
    }
    const files = everything
      .filter((p) => p !== rel && p.startsWith(`${folder}/`) && !isPrivatePath(p))
      .map((p) => p.slice(folder.length + 1))
      .sort();
    skills.push({ ...read.skill, source: 'notes', path: rel, files });
  }
  return { skills, problems: [...problems, ...outside] };
}

const sha = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');
const isNote = (rel: string): boolean => /\.md$/i.test(rel);

/** What a skill says, in one mark: its SKILL.md, the notes beside it, and the names of its other files. Never where it
 *  is, so moving its folder changes nothing. */
function versionOf(index: SkillsIndex, s: Skill): string {
  const folder = skillFolder(s.path!);
  return sha(JSON.stringify([s.name, index.content(s.path!) ?? '', s.files.map((f) => [f, isNote(f) ? sha(index.content(`${folder}/${f}`) ?? '') : ''])]));
}

/** One the person has switched on (or off again), as it was then. */
interface Seen {
  version: string;
  on: boolean;
  /** Its other files that aren't notes, by what was in them. */
  files: Record<string, string>;
  /** One of those is something else now. */
  changed?: boolean;
}

interface Kept {
  skills: Record<string, Seen>;
  /** Who put each there, by its path, and what it said then. */
  from: Record<string, SkillOrigin & { text: string }>;
}

/** The biggest file beside a skill that is ever read. */
export const SKILL_FILE_MOST = 32 * 1024 * 1024;
const ORIGINS_MOST = 400;
const day = (at: number): string => new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

interface Own {
  skill: Skill;
  version: string;
}

export class SkillLibrary implements SkillsReach {
  private memo: { key: string; own: Own[]; problems: SkillProblem[] } | null = null;
  private keptNow: { root: string; kept: Kept } | null = null;
  private writing: Promise<void> = Promise.resolve();
  private changes = 0;
  private readonly builtIn = builtInSkills();
  private readonly taken = new Set(this.builtIn.map((s) => s.name));

  constructor(private readonly host: SkillsHost) {}

  // ── What the person switched on, in Ironleaf's own data ──

  private file(root: string): string {
    return path.join(this.host.dataDir, 'skills', `${libraryKey(root)}.json`);
  }

  private kept(): Kept {
    const root = this.host.root();
    if (!root) return { skills: {}, from: {} };
    if (this.keptNow?.root === root) return this.keptNow.kept;
    const kept: Kept = { skills: {}, from: {} };
    try {
      const v = JSON.parse(readFileSync(this.file(root), 'utf8')) as { skills?: Record<string, Partial<Seen>>; from?: Record<string, Partial<Kept['from'][string]>> };
      for (const [name, s] of Object.entries(v.skills ?? {})) if (typeof s?.version === 'string') kept.skills[name] = { version: s.version, on: s.on === true, files: Object.fromEntries(Object.entries(s.files ?? {}).filter(([, h]) => typeof h === 'string')), ...(s.changed === true ? { changed: true } : {}) };
      for (const [rel, o] of Object.entries(v.from ?? {})) if (typeof o?.at === 'number' && typeof o.text === 'string' && ['you', 'file', 'assistant', 'app'].includes(o.by ?? '')) kept.from[rel] = { by: o.by!, ...(typeof o.name === 'string' ? { name: o.name } : {}), at: o.at, text: o.text };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') this.host.log?.(`Skills: what was switched on couldn’t be read (${err instanceof Error ? err.message : String(err)}), so the person’s own are off.`);
    }
    this.keptNow = { root, kept };
    return kept;
  }

  private async change(mutate: (k: Kept) => void): Promise<void> {
    const root = this.host.root();
    if (!root) throw new Error('Open a vault first.');
    const kept = this.kept();
    mutate(kept);
    this.changes++;
    const words = `${JSON.stringify({ version: 1, ...kept }, null, 1)}\n`;
    const run = this.writing.then(async () => {
      await fsp.mkdir(path.dirname(this.file(root)), { recursive: true });
      await writeFileAtomic(this.file(root), words);
    });
    this.writing = run.catch(() => undefined);
    await run;
  }

  // ── Reading them ──

  private read(): { own: Own[]; problems: SkillProblem[] } {
    const index = this.host.index();
    const key = `${this.host.root() ?? ''}\n${index ? index.generation() : -1}\n${this.changes}`;
    if (this.memo?.key === key) return this.memo;
    const found = index ? ownSkills(index, this.home(), this.taken) : { skills: [], problems: [] };
    const kept = this.kept();
    const own: Own[] = [];
    const problems = [...found.problems];
    // Two with one name: the one the person switched on stands, else the first by its path.
    for (const o of found.skills.map((skill) => ({ skill, version: versionOf(index!, skill) }))) {
      const at = own.findIndex((x) => x.skill.name === o.skill.name);
      if (at < 0) own.push(o);
      else {
        const wins = kept.skills[o.skill.name]?.version === o.version && kept.skills[o.skill.name]?.version !== own[at].version;
        const [stands, loses] = wins ? [o, own[at]] : [own[at], o];
        own[at] = stands;
        problems.push({ path: loses.skill.path!, problem: nameTwice(loses.skill.name, skillFolder(stands.skill.path!)) });
      }
    }
    this.memo = { key, own, problems };
    return this.memo;
  }

  private stateOf({ skill, version }: Own): SkillState {
    const had = this.kept().skills[skill.name];
    if (!had) return 'new';
    if (!had.on) return 'off';
    return had.version === version && !had.changed ? 'on' : 'changed';
  }

  home(): string {
    const index = this.host.index();
    return index ? skillsHome(index, !!this.host.library?.()) : 'Skills';
  }

  list(): Skill[] {
    const off = new Set(this.host.off());
    const own = this.own().filter((o) => o.state === 'on').map((o) => o.skill);
    // What each is for goes into a model's instructions word for word, so nothing in it can pose as anything.
    const said = own.map((s) => ({ ...s, description: cleanWords(s.description.replace(/\s+/g, ' ')).text.replace(/</g, '‹').replace(/>/g, '›') }));
    return [...this.builtIn.filter((s) => !off.has(s.name)), ...said].sort((a, b) => a.name.localeCompare(b.name));
  }

  own(): { skill: Skill; state: SkillState }[] {
    return this.read().own.map((o) => ({ skill: o.skill, state: this.stateOf(o) }));
  }

  /** Settings › AI › Skills. */
  view(): SkillsView {
    const { own, problems } = this.read();
    const off = new Set(this.host.off());
    const from = this.kept().from;
    const index = this.host.index();
    const row = (s: Skill, state: SkillState, came: string, version: string): SkillsView['skills'][number] => {
      const why = skillWaits(state);
      return { name: s.name, title: skillTitleOf(s), about: s.about ?? s.description, source: s.source, ...(s.path ? { path: s.path } : {}), on: state === 'on', state, from: came, ...(why ? { why } : {}), version, files: s.files.length };
    };
    const rows = [
      ...this.builtIn.map((s) => row(s, off.has(s.name) ? 'off' : 'on', 'Came with Ironleaf.', '')),
      ...own.map((o) => {
        const origin = from[o.skill.path!] ?? null;
        const changed = !!origin && origin.text !== sha(index?.content(o.skill.path!) ?? '');
        return row(o.skill, this.stateOf(o), skillFrom(origin, changed, day), o.version);
      }),
    ];
    return { home: this.home(), skills: rows.sort((a, b) => a.name.localeCompare(b.name)), problems };
  }

  // ── The person's switches ──

  /** One switched on or off. `version`: what it said on the page the person was looking at. */
  async setOn(name: string, on: boolean, version: string): Promise<SkillsView> {
    if (this.taken.has(name)) {
      const off = new Set(this.host.off());
      if (on) off.delete(name);
      else off.add(name);
      await this.host.setOff([...off].sort());
      return this.view();
    }
    const found = this.read().own.find((o) => o.skill.name === name);
    if (!found) throw new Error('That skill isn’t in your skills folder any more.');
    if (!on) {
      const had = this.kept().skills[name];
      if (had?.on) await this.change((k) => void (k.skills[name] = { ...had, on: false }));
      return this.view();
    }
    if (version !== found.version) throw new Error(`${skillTitleOf(found.skill)} has changed since this page was opened. Look it over again, then switch it on.`);
    const files = await this.filesOf(found.skill);
    await this.change((k) => void (k.skills[name] = { version: found.version, on: true, files }));
    return this.view();
  }

  /** The files beside a skill that aren't notes, by what is in them now. */
  private async filesOf(s: Skill): Promise<Record<string, string>> {
    const root = this.host.root();
    const out: Record<string, string> = {};
    for (const f of s.files) {
      if (!root || isNote(f) || !readableSkillFile(f)) continue;
      const abs = path.join(root, ...skillFolder(s.path!).split('/'), ...f.split('/'));
      const st = await fsp.stat(abs).catch(() => null);
      if (st?.isFile() && st.size <= SKILL_FILE_MOST) out[f] = sha(await fsp.readFile(abs));
    }
    return out;
  }

  asSwitchedOn(skill: Skill, file: string, data: Uint8Array): boolean {
    if (skill.source === 'built-in') return true;
    // A note is part of what the skill said when it was switched on; one that changed has switched it off already.
    if (isNote(file)) return true;
    const had = this.kept().skills[skill.name];
    if (had?.files[file] === sha(data)) return true;
    if (had && !had.changed) void this.change((k) => void (k.skills[skill.name] = { ...had, changed: true })).catch((err: unknown) => this.host.log?.(`Skills: ${err instanceof Error ? err.message : String(err)}`));
    return false;
  }

  async cameFrom(rel: string, by: Omit<SkillOrigin, 'at'>, text: string): Promise<void> {
    await this.change((k) => {
      k.from[rel] = { ...by, at: Date.now(), text: sha(text) };
      const over = Object.entries(k.from).sort((a, b) => b[1].at - a[1].at).slice(ORIGINS_MOST);
      for (const [old] of over) delete k.from[old];
    });
  }

  // ── Starting one ──

  /** A name nothing has yet, for a skill brought in or copied: its own when that is free, else "my-…". */
  freeName(name: string): string {
    const own = new Set(this.read().own.map((o) => o.skill.name));
    const free = (n: string) => !this.taken.has(n) && !own.has(n);
    if (free(name)) return name;
    const base = `my-${name}`.slice(0, NAME_MAX - 4).replace(/-+$/, '');
    for (let i = 1; ; i++) {
      const n = i === 1 ? base : `${base}-${i}`;
      if (free(n)) return n;
    }
  }

  /** A skill's whole text to start a copy from, under a name of its own (null: there is no such skill). */
  copyOf(name: string): string | null {
    const s = this.builtIn.find((x) => x.name === name) ?? this.read().own.find((o) => o.skill.name === name)?.skill;
    return s ? skillText(this.freeName(s.name), s.description, s.body) : null;
  }
}

/** A SKILL.md with another name at its top, the rest as it was. */
export function renamedSkill(text: string, name: string): string {
  try {
    return changeProps(text, (doc) => doc.set('name', name));
  } catch {
    const read = parseSkill(text, name);
    return 'skill' in read ? skillText(name, read.skill.description, read.skill.body) : text;
  }
}

/** A skill handed to an AI by skill_use: its instructions, and its other files to read when they're pointed to. One of the
 *  person's goes in a fence, as advice; one that came with Ironleaf is Ironleaf's own words. */
export function skillAnswer(s: Skill, fileTool = 'skill_file', to?: Destination): string {
  const body = s.body.length > BODY_MAX ? `${s.body.slice(0, BODY_MAX)}\n\n[The rest is cut: this skill is longer than one read.]` : s.body;
  const files = s.files.length ? `\n\nThis skill’s other files (read one with ${fileTool} when the instructions point to it): ${s.files.slice(0, 80).map((f) => f.replace(/[<>"\n]/g, ' ')).join(', ')}.` : '';
  if (s.source === 'built-in') return `<skill name="${s.name}" from="built into Ironleaf">\n${body}\n</skill>${files}\n\nFollow it for this job, within your usual rules.`;
  return `${SKILL_RULES}\n\n${fence(body, { from: `${skillTitleOf(s)}, a skill from the person’s notes`, kind: 'skill', ...(to ? { to } : {}) })}${files}`;
}

/** One of a skill's other files, handed over the same way. */
export function skillFileAnswer(s: Skill, file: string, words: string, to?: Destination): string {
  if (s.source === 'built-in') return `<skill_file skill="${s.name}" file="${file}">\n${words}\n</skill_file>`;
  return `${SKILL_RULES}\n\n${fence(words, { from: `${file}, a file of the skill ${s.name}`, kind: 'skill', ...(to ? { to } : {}) })}`;
}
