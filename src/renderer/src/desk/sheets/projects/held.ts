// What a project holds: its notes and meetings, and its files. A document's newest version stands for the older ones.

import type { DeliveredFile } from '../../../../../shared/agent-files';
import { docChain, docCountWords, NO_FACTS, readDocFactsMore, STATUS_WORDS, type DocFacts, type DocNode } from '../../../../../shared/doc-versions';
import { isMeetingNote, meetingDate } from '../../../../../shared/meetings';
import { changedWords } from '../../../../../shared/notes-list';
import { todayDay } from '../../../../../shared/timeline';
import type { NoteMeta, ProjectFiles, ProjectView } from '../../../../../shared/types';
import { noteChainNodes } from '../../../lib/docNodes';
import { fileKind, sizeWords } from '../../../lib/projectLook';
import { resolveNote } from '../../../lib/resolve';
import { saidName } from '../../work/notes';
import { dayWords } from './say';

export interface Held {
  key: string;
  name: string;
  facts: string[];
  when: string;
  at: number;
  /** A note or file of the vault's own. */
  path: string | null;
  /** Its place in the project's folder. */
  rel: string;
  pinned?: boolean;
}

const KINDS: Record<string, string> = { sheet: 'Spreadsheet', doc: 'Document', slides: 'Slides', pdf: 'PDF', image: 'Picture', mail: 'Email', zip: 'Compressed folder' };
const key = (rel: string) => rel.replace(/\\/g, '/').replace(/^\.?\/+/, '').toLowerCase();
const folderOf = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');
const changed = (at: number) => changedWords(at).replace(/ \d+:\d+ [ap]m$/, '');
const signed = (f: DocFacts) => (f.status === 'signed' && f.signer ? `Signed by ${f.signer}${f.signedOn ? ` on ${dayWords(f.signedOn, todayDay(), false)}` : ''}` : f.status ? STATUS_WORDS[f.status] : '');

function noteOf(path: string, title: string, touched: number, byPath: Map<string, NoteMeta>): Held | null {
  const meta = byPath.get(path);
  const props = meta?.props ?? {};
  if (/^(project|hub|person|people)$/i.test(String(props.type ?? ''))) return null;
  const at = touched || meta?.mtime || 0;
  const met = isMeetingNote(path, props) ? meetingDate(path, props, new Date(at)) : null;
  return { key: path, name: saidName({ title }), facts: met ? ['Meeting'] : [], when: changed(met ? met.getTime() : at), at: met ? met.getTime() : at, path, rel: '' };
}

/** Its folder's files, those kept in Ironleaf for it, and the documents its page lists. */
function filesOf(view: ProjectView, files: ProjectFiles | null | undefined, vault: readonly string[], made: readonly DeliveredFile[]): Held[] {
  const listed = new Map(view.project.documents.map((d) => [key(d.path), d]));
  const inVault = new Map(vault.map((r) => [key(r), r]));
  const notes = new Set(view.notes.map((n) => n.path));
  const out = new Map<string, Held>();
  for (const f of [...(files?.groups.flatMap((g) => g.files) ?? []), ...(files?.saved?.files ?? [])]) {
    if (out.has(key(f.rel))) continue;
    const by = made.find((m) => m.exists && m.name === f.name)?.agentName;
    const d = listed.get(key(f.rel));
    out.set(key(f.rel), { key: f.rel, name: d?.what?.trim() || f.name, facts: [KINDS[fileKind(f.ext).kind] ?? '', folderOf(f.rel) && `In ${folderOf(f.rel)}`, f.size ? sizeWords(f.size) : '', by ? `Made by ${by}` : ''], when: changed(f.modified), at: f.modified, path: null, rel: f.rel, pinned: !!d });
  }
  for (const d of view.project.documents) {
    if (out.has(key(d.path))) continue;
    const target = d.link ? d.link.replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim() : d.path;
    const path = inVault.get(key(target)) ?? resolveNote(target, view.path);
    if (path && notes.has(path)) continue;
    const base = d.path.replace(/\\/g, '/').split('/').pop() ?? d.path;
    out.set(key(d.path), { key: d.path, name: d.what?.trim() || base.replace(/\.md$/i, ''), facts: [path || files === undefined ? '' : 'Not in the folder'], when: '', at: 0, path, rel: path ? '' : d.path.replace(/\\/g, '/'), pinned: true });
  }
  return [...out.values()];
}

/** Its own notes and its files, newest first with the listed files on top, and the notes elsewhere that name it. */
export function heldBy(view: ProjectView, files: ProjectFiles | null | undefined, vault: readonly string[], made: readonly DeliveredFile[], byPath: Map<string, NoteMeta>): { notes: Held[]; files: Held[]; elsewhere: Held[] } {
  const own = new Set(view.notes.map((n) => n.path));
  const facts = new Map(view.project.documents.map((d) => [key(d.path), readDocFactsMore(d.more)]));
  const kept = filesOf(view, files, vault, made);
  const nodes = [...new Map([...kept.map((f): DocNode => ({ path: f.path ?? f.rel, title: f.name, facts: facts.get(key(f.key)) ?? NO_FACTS })), ...noteChainNodes()].map((n) => [n.path, n])).values()];
  const newest = (rows: Held[]) =>
    rows
      .flatMap((r) => {
        const chain = docChain(nodes, r.path ?? r.rel);
        return chain.latest ? [{ ...r, facts: [...r.facts, signed(chain.facts), docCountWords(chain.all.length)].filter(Boolean) }] : [];
      })
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at);
  return {
    notes: newest([...new Map(view.notes.map((n) => [n.path, n])).values()].flatMap((n) => noteOf(n.path, n.title, n.modified, byPath) ?? [])),
    files: newest(kept),
    elsewhere: view.linkedFrom.filter((l) => !own.has(l.path)).flatMap((l) => noteOf(l.path, l.title, 0, byPath) ?? []).sort((a, b) => b.at - a.at),
  };
}
