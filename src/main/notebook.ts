// Notebook mode's main side (21 Oct 2026, gap G10; upgraded with Hybrid BM25 + semantic RRF retrieval, optional
// cross-encoder reranking, raised context budget, and persistent portable Markdown chat threads):
// a folder's sources listed with their ticks, the ticked ones read and cut into passages (kept while a file is
// unchanged), questions answered from the best passages on Ironleaf's own model, the Studio's outputs written into the
// folder's Notebook folder, persistent Notebook chats under `<folder>/Notebook/Chats/<id>.md`, and the flashcards'
// spaced review.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { allLeft, type LeftOut } from '../shared/ai-jobs';
import { FENCE_RULES } from './ai/fence';
import type { Jobs, Source } from './ai/jobs';
import type { VaultIndex } from './indexer';
import type { Vault } from './vault';
import { readOcrSidecar, type ReadResult } from './doc-text';
import type { MeaningIndex } from './meaning-index';
import type { MeaningRerankerLike } from './meaning-rerank';
import type { OcrStore } from './ocr';
import type { HostLookup } from './web-read';
import { importNotebookUrlSource } from './notebook-sources';
import { isPrivatePath } from '../shared/private';
import { titleFromPath } from '../shared/markdown';
import { readProps } from '../shared/frontmatter';
import { EMBED_SEARCH_MIN, MEANING_SEARCH_MIN, RERANK_MAX, RERANK_MAX_TEXT_CHARS } from '../shared/meaning';
import type { OcrEntry } from '../shared/ocr';
import {
  answerNote,
  applyChunkRerank,
  audioNote,
  briefingNote,
  chunkDocument,
  chunkNote,
  CiteBook,
  extOf,
  faqNote,
  fuseHybridChunks,
  inFolder,
  isImageSourcePath,
  isSourcePath,
  mindMapCanvas,
  notebookDir,
  notebookRoom,
  notebookSystem,
  NOTEBOOK_FOLDER,
  NOTEBOOK_REFUSAL,
  packRankedChunks,
  readAnswer,
  readSources,
  slidesNote,
  sourcesList,
  sourcesNotePath,
  spreadChunks,
  studioFileName,
  studioSystem,
  studyGuideNote,
  tableNote,
  TALK_BLIND,
  TALK_CHARS,
  talkOpening,
  talkOpenings,
  talkWords,
  timelineNote,
  whereWords,
  writeSources,
  scriptLines,
  type Chunk,
  type NotebookTalk,
  type ReadAnswer,
  type ScriptLine,
  type SemanticNoteHit,
  type SourceKind,
  type SourcesChoice,
  type StudioKind,
} from '../shared/notebook';
import { isAudioSourcePath, type NotebookUrlImportResult } from '../shared/notebook-sources';
import {
  isNotebookChatPath,
  notebookChatPath,
  notebookChatsDir,
  parseNotebookChat,
  safeChatId,
  serializeNotebookChat,
  summarizeNotebookChat,
  type NotebookChatSummary,
  type NotebookChatThread,
  type NotebookChatTurn,
} from '../shared/notebook-chats';
import { dueCards, hasCards, parseCards, readReview, schedule, stateWords, writeCards, writeQuiz, writeReview, type Card, type Grade, type QuizQuestion, type ReviewState } from '../shared/flashcards';
import { isSidecarPath, parseSidecar } from '../shared/pdf-highlights';
import { noteHighlights, pickResurface, type Highlight } from '../shared/resurface';

export interface NotebookSource {
  path: string;
  title: string;
  kind: SourceKind;
  ticked: boolean;
  /** Added by link from elsewhere (else one of the folder's own). */
  added: boolean;
  /** Added, but no longer in the notes (moved or deleted): shown so it can be taken off. */
  missing?: boolean;
}

export interface NotebookOutput {
  path: string;
  title: string;
  kind: StudioKind | 'answer' | 'found' | 'other';
  made: number;
  /** Flashcards: cards due now. */
  due?: number;
}

export interface NotebookState {
  folder: string;
  name: string;
  sources: NotebookSource[];
  outputs: NotebookOutput[];
  /** A web page or a video can be added by its link. */
  canFind: boolean;
  /** More sources than one question reads: the first ones count. */
  capped?: number;
}

export interface NotebookAudioInfo {
  scriptPath: string;
  audioPath: string | null;
  fileUrl: string | null;
  mime: string | null;
  lines: ScriptLine[];
  voices: string[];
  synthesized?: boolean;
}

export interface NotebookAnswer extends ReadAnswer {
  id: string;
  question: string;
  /** How many passages were read for it. */
  read: number;
  /** Ticked sources that were kept from the model. */
  left?: LeftOut;
}

export interface DueDeck {
  path: string;
  title: string;
  due: number;
  total: number;
}

export interface NotebookDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  requireCreate(): Promise<void>;
  vault(): Vault;
  index: VaultIndex;
  /** The one door for jobs (src/main/ai/jobs.ts). */
  jobs: Pick<Jobs, 'job' | 'sift' | 'give' | 'room'>;
  /** The chosen model in words, for how much it can be given. */
  modelName(): string | null;
  /** A document's words (PDF pages marked "\fpage N"), as the file index reads them. */
  readFile(abs: string, ext: string, size: number): Promise<ReadResult>;
  /** Writes a file in the notes as the person's own change (kept in recovery, the window told). */
  writeNote(rel: string, text: string): Promise<void>;
  /** A free name in a folder ("Briefing 21 Oct 2026 2.md" when the first is taken). */
  freeName(folder: string, base: string, ext: string): Promise<string>;
  /** Files never counted as sources (private notes, templates, excluded folders). */
  skip(rel: string): boolean;
  /** The way to hand words to a spoken chat that is open, or null: there is none, or it takes no words. */
  liveTalk?(id: string): ((text: string) => boolean) | null;
  today(): string;
  /** Optional semantic MeaningIndex for hybrid BM25 + semantic RRF retrieval. */
  meaning?: () => MeaningIndex;
  /** Optional query embedder returning a 384-d vector (or null when unavailable). */
  embedQuery?: (q: string) => Promise<Float32Array | null>;
  /** Optional cross-encoder reranker for re-scoring fused passages. */
  reranker?: () => MeaningRerankerLike | null;
  /** Optional local OCR store providing cached text for images and scanned PDF pages. */
  ocrStore?: () => Pick<OcrStore, 'get'> | null;
  /** Optional direct OCR text reader for a vault-relative file (overrides/supplements OcrStore & sidecars). */
  readOcr?: (rel: string, abs: string) => Promise<string | null> | string | null;
  /** Optional file deletion hook for removing persisted Notebook chat files cleanly. */
  deleteFile?: (rel: string) => Promise<boolean>;
  /** Optional audio transcription hook for standalone audio recording sources (.mp3/.wav/.m4a/.webm/.ogg). */
  transcribeAudio?: (absPath: string, ext: string) => Promise<string | null>;
  /** Optional Cloud/local Audio Overview synthesizer returning generated audio bytes to save beside the script. */
  synthesizeAudioOverview?: (o: {
    scriptPath: string;
    title: string;
    lines: ScriptLine[];
    voices: string[];
    format: 'wav' | 'mp3';
    onProgress?: (progress: number, status: string) => void;
  }) => Promise<{ bytes: Buffer; mime: string; ext: 'wav' | 'mp3' } | null>;
  /** Optional progress callback for Audio Overview synthesis. */
  onAudioProgress?: (info: { scriptPath: string; progress: number; status: string }) => void;
  /** Optional fetch / DNS overrides for deterministic tests of notebook:addUrl. */
  webFetch?: typeof fetch;
  webLookup?: HostLookup;
}

/** Passages as the door takes them, each with the id an answer cites it by. */
const passages = (given: readonly Chunk[], from: (c: Chunk) => string[]): Source[] =>
  given.map((c, i) => ({ path: c.path, id: `c${i + 1}`, title: whereWords(c) ? `${c.title}, ${whereWords(c)}` : c.title, words: c.text, with: from(c) }));

/** At most this many sources are read for one question (the first, in the list's order). */
const MAX_SOURCES = 400;

export const cleanFolder = (raw: unknown): string => {
  if (typeof raw !== 'string') throw new Error('Choose a folder.');
  const f = raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
  if (f.split('/').some((p) => p === '..' || p === '.')) throw new Error('Choose a folder.');
  return f;
};

/** A source's kind by its file. */
const kindOf = (rel: string): SourceKind =>
  extOf(rel) === 'md'
    ? 'note'
    : extOf(rel) === 'pdf'
      ? 'pdf'
      : isAudioSourcePath(rel)
        ? 'audio'
        : isImageSourcePath(rel)
          ? 'image'
          : 'doc';

/** Formats a cached OcrEntry into Notebook-ready text (preserving `\fpage N` markers for PDFs). */
export function formatOcrEntryForNotebook(entry: OcrEntry | null | undefined, isPdf: boolean): string {
  if (!entry || entry.state !== 'words' || !entry.pages || isPrivatePath(entry.rel)) return '';
  const pageNums = Object.keys(entry.pages)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1)
    .sort((a, b) => a - b);
  const parts: string[] = [];
  for (const p of pageNums) {
    const lines = (entry.pages[String(p)] ?? []).map((l) => l.text.trim()).filter(Boolean);
    if (!lines.length) continue;
    parts.push(isPdf ? `\fpage ${p}\n${lines.join('\n')}` : lines.join('\n'));
  }
  return parts.join('\n');
}

/** Merges native PDF text with OCR page text so scanned PDFs and mixed scanned pages keep exact page citations. */
export function mergePdfTextWithOcr(pdfText: string, ocrText: string): string {
  const cleanOcr = ocrText.trim();
  if (!cleanOcr) return pdfText;
  const cleanPdf = pdfText.replace(/^\f.*$/gm, '').trim();
  if (!cleanPdf) {
    return cleanOcr.startsWith('\f') ? cleanOcr : `\fpage 1\n${cleanOcr}`;
  }

  const splitPages = (raw: string): Map<number, string> => {
    const map = new Map<number, string>();
    let cur = 1;
    let buf: string[] = [];
    const flush = () => {
      const joined = buf.join('\n').trim();
      if (joined) map.set(cur, joined);
      buf = [];
    };
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\fpage\s+(\d+)/i.exec(line) ?? /^\[page\s+(\d+)\]$/i.exec(line.trim());
      if (m) {
        flush();
        cur = Number(m[1]);
        continue;
      }
      buf.push(line);
    }
    flush();
    return map;
  };

  const nativePages = splitPages(pdfText);
  const ocrPages = splitPages(ocrText);
  const allNums = [...new Set([...nativePages.keys(), ...ocrPages.keys()])].sort((a, b) => a - b);
  return allNums
    .map((n) => {
      const body = nativePages.get(n) || ocrPages.get(n) || '';
      return body ? `\fpage ${n}\n${body}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

const STUDIO_KINDS: readonly StudioKind[] = [
  'briefing',
  'mindmap',
  'flashcards',
  'quiz',
  'table',
  'audio',
  'slides',
  'timeline',
  'faq',
  'study-guide',
];
/** Whether a file is inside any Notebook folder at or below the notebook (each notebook's outputs & chats are its own). */
const inAnyNotebook = (rel: string, folder: string) => (folder ? rel.slice(folder.length + 1) : rel).split('/').slice(0, -1).includes(NOTEBOOK_FOLDER);

function cleanChatThreadInput(folder: string, raw: unknown): NotebookChatThread {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawTurns = Array.isArray(o.turns) ? o.turns : [];
  const turns: NotebookChatTurn[] = [];
  for (let i = 0; i < rawTurns.length && i < 200; i++) {
    const t = rawTurns[i] as Record<string, unknown> | null;
    if (!t || typeof t !== 'object') continue;
    const question = typeof t.question === 'string' ? t.question.slice(0, 4000) : '';
    const answer = typeof t.answer === 'string' ? t.answer.slice(0, 40_000) : '';
    const citations = Array.isArray(t.citations) ? (t.citations as NotebookChatTurn['citations']) : [];
    turns.push({
      id: typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 120) : `turn-${i + 1}`,
      question,
      answer,
      citations,
      ...(typeof t.refused === 'boolean' ? { refused: t.refused } : {}),
      ...(typeof t.read === 'number' && Number.isFinite(t.read) ? { read: Math.max(0, Math.floor(t.read)) } : {}),
      ...(typeof t.at === 'string' && t.at.trim() ? { at: t.at.trim().slice(0, 60) } : {}),
    });
  }
  const rawTitle = typeof o.title === 'string' ? o.title.trim() : '';
  const title = rawTitle || turns[0]?.question.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Notebook chat';
  const rawId = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : title;
  const id = safeChatId(rawId || randomUUID().slice(0, 12));
  const updated = typeof o.updated === 'string' && o.updated.trim() ? o.updated.trim() : new Date().toISOString();
  return { id, folder, title, updated, turns };
}

export class NotebookService {
  private chunkCache = new Map<string, { mtime: number; size: number; ocrStamp: string; chunks: Chunk[] }>();
  private answers = new Map<string, { folder: string; answer: NotebookAnswer }>();
  /** What was kept from the model for each page the Studio made (the last few). */
  private madeWithout = new Map<string, LeftOut>();

  // Cards in ordinary notes (3.1, 9 Dec 2026): their schedule is kept in .neuralvault/review.json, so the person's notes
  // stay as they wrote them; a notebook's flashcards note keeps its own in its properties, as before.
  private readonly SIDE = '.neuralvault/review.json';
  private side: Record<string, Record<string, string>> | null = null;
  private sideAt: string | null = null;

  constructor(private readonly d: NotebookDeps) {}

  private titleOf(rel: string): string {
    return kindOf(rel) === 'note' ? (this.d.index.get(rel)?.title ?? titleFromPath(rel)) : path.posix.basename(rel);
  }

  private nameOf(folder: string): string {
    return folder ? folder.split('/').pop()! : 'Your notes';
  }

  async readChoice(folder: string): Promise<SourcesChoice> {
    const rel = sourcesNotePath(folder);
    const text = this.d.index.content(rel) ?? (await this.d.vault().read(rel).catch(() => ''));
    return readSources(text);
  }

  async state(folder: string): Promise<NotebookState> {
    const v = this.d.vault();
    if (folder && !(await v.isFolder(folder).catch(() => false))) throw new Error(`There is no folder ${folder} in your notes.`);
    const all = await v.listAll();
    const choice = await this.readChoice(folder);
    const off = new Set(choice.off);
    const known = new Map(all.files.map((f) => [f.rel, f]));
    const sources: NotebookSource[] = [];
    for (const f of all.files) {
      if (!inFolder(f.rel, folder) || inAnyNotebook(f.rel, folder) || isNotebookChatPath(f.rel) || !isSourcePath(f.rel) || isPrivatePath(f.rel) || this.d.skip(f.rel)) continue;
      sources.push({ path: f.rel, title: this.titleOf(f.rel), kind: kindOf(f.rel), ticked: !off.has(f.rel), added: false });
    }
    for (const rel of choice.added) {
      if (sources.some((s) => s.path === rel) || isPrivatePath(rel) || isNotebookChatPath(rel)) continue;
      sources.push({ path: rel, title: this.titleOf(rel), kind: kindOf(rel), ticked: !off.has(rel), added: true, ...(known.has(rel) ? {} : { missing: true }) });
    }
    const dir = notebookDir(folder);
    const outputs: NotebookOutput[] = all.files
      .filter((f) => f.rel.startsWith(`${dir}/`) && !f.rel.slice(dir.length + 1).includes('/') && !isNotebookChatPath(f.rel) && f.rel !== sourcesNotePath(folder) && (f.kind === 'note' || (f.kind === 'canvas' && /\.canvas$/i.test(f.rel))))
      .map((f): NotebookOutput => {
        if (f.kind === 'canvas') return { path: f.rel, title: path.posix.basename(f.rel, '.canvas'), kind: 'mindmap' as const, made: f.mtime };
        const said = String(this.d.index.get(f.rel)?.props?.['notebook-kind'] ?? '');
        const kind = ([...STUDIO_KINDS, 'answer', 'found'] as const).find((k) => k === said) ?? 'other';
        const due = kind === 'flashcards' ? dueCards(this.d.index.content(f.rel) ?? '', this.d.today()).length : undefined;
        return { path: f.rel, title: this.titleOf(f.rel), kind, made: f.mtime, ...(due !== undefined ? { due } : {}) };
      })
      .sort((a, b) => b.made - a.made);
    const ticked = sources.filter((s) => s.ticked && !s.missing).length;
    return {
      folder,
      name: this.nameOf(folder),
      sources,
      outputs,
      canFind: true,
      ...(ticked > MAX_SOURCES ? { capped: MAX_SOURCES } : {}),
    };
  }

  async writeChoice(folder: string, choice: SourcesChoice): Promise<void> {
    await this.d.requireCreate();
    await this.d.writeNote(sourcesNotePath(folder), writeSources(this.nameOf(folder), choice));
  }

  /** Resolves cached local OCR text from OcrStore, explicit readOcr hook, or disk OCR sidecar. */
  private async cachedOcrText(rel: string, abs: string, isPdf: boolean): Promise<{ text: string; stamp: string }> {
    if (isPrivatePath(rel)) return { text: '', stamp: '' };
    const parts: string[] = [];
    let stamp = '';
    const storeEntry = this.d.ocrStore?.()?.get(rel);
    if (storeEntry) {
      stamp = `${storeEntry.state}:${storeEntry.at ?? 0}:${Object.keys(storeEntry.pages ?? {}).length}`;
      const fromStore = formatOcrEntryForNotebook(storeEntry, isPdf);
      if (fromStore) parts.push(fromStore);
    }
    if (!parts.length && this.d.readOcr) {
      const fromHook = await Promise.resolve(this.d.readOcr(rel, abs)).catch(() => null);
      if (fromHook && fromHook.trim()) {
        stamp = `hook:${fromHook.length}`;
        parts.push(fromHook.trim());
      }
    }
    if (!parts.length) {
      const sidecar = await readOcrSidecar(abs).catch(() => null);
      if (sidecar && sidecar.trim()) {
        stamp = `sidecar:${sidecar.length}`;
        parts.push(sidecar.trim());
      }
    }
    return { text: parts.join('\n').trim(), stamp };
  }

  /** One source's passages (read again only when the file or its cached OCR changed). */
  private async chunksOf(rel: string): Promise<Chunk[]> {
    const v = this.d.vault();
    const abs = v.absolute(rel);
    const st = await fsp
      .stat(abs)
      .then((x) => ({ mtime: x.mtimeMs, size: x.size }))
      .catch(() => null);
    if (!st) return [];
    const kind = kindOf(rel);
    const ocrInfo = kind === 'image' || kind === 'pdf' ? await this.cachedOcrText(rel, abs, kind === 'pdf') : { text: '', stamp: '' };
    const kept = this.chunkCache.get(rel);
    if (kept && kept.mtime === st.mtime && kept.size === st.size && kept.ocrStamp === ocrInfo.stamp) return kept.chunks;
    let chunks: Chunk[] = [];
    if (kind === 'note') chunks = chunkNote(rel, this.titleOf(rel), this.d.index.content(rel) ?? (await v.read(rel)));
    else if (kind === 'audio') {
      const text = await this.audioTranscriptText(rel, abs, st.size);
      if (text) chunks = chunkDocument(rel, this.titleOf(rel), text, 'audio');
    } else if (kind === 'image') {
      let text = ocrInfo.text;
      if (!text) {
        const read = await this.d.readFile(abs, extOf(rel), st.size).catch(() => ({ state: 'name' as const }));
        if ('text' in read && read.text) text = read.text;
      }
      if (text) chunks = chunkDocument(rel, this.titleOf(rel), text, 'image');
    } else if (kind === 'pdf') {
      const read = await this.d.readFile(abs, extOf(rel), st.size);
      const merged = mergePdfTextWithOcr(read.text ?? '', ocrInfo.text);
      if (merged) chunks = chunkDocument(rel, this.titleOf(rel), merged, 'pdf');
    } else {
      const read = await this.d.readFile(abs, extOf(rel), st.size);
      if (read.text) chunks = chunkDocument(rel, this.titleOf(rel), read.text, kind);
    }
    this.chunkCache.set(rel, { mtime: st.mtime, size: st.size, ocrStamp: ocrInfo.stamp, chunks });
    return chunks;
  }

  /** The note beside a recording that has it written down, if there is one. */
  private async transcriptOf(rel: string): Promise<{ path: string; text: string } | null> {
    const v = this.d.vault();
    const stem = rel.replace(/\.[^./]+$/, '');
    for (const candidate of [`${stem} (transcript).md`, `${stem}.transcript.md`, `${stem}.txt`, `${stem}.md`]) {
      if (isPrivatePath(candidate)) continue;
      const text = this.d.index.content(candidate)?.trim() ? this.d.index.content(candidate)! : await v.read(candidate).catch(() => '');
      if (text.trim()) return { path: candidate, text };
    }
    return null;
  }

  /** Reads a companion transcript note, optional transcription hook, or doc reader output for an audio source file. */
  private async audioTranscriptText(rel: string, abs: string, size: number): Promise<string> {
    const written = await this.transcriptOf(rel);
    if (written) return written.text;
    // The sound itself goes to a service to be written down, whichever model answers.
    if (this.d.transcribeAudio && this.d.jobs.give('recording', [{ path: rel }], 'cloud').given) {
      const transcribed = await this.d.transcribeAudio(abs, extOf(rel)).catch(() => null);
      if (transcribed && transcribed.trim()) return transcribed;
    }
    const read = await this.d.readFile(abs, extOf(rel), size).catch(() => ({ state: 'none', text: '' }));
    if (read.text && read.text.trim()) return read.text;
    return `Audio recording: ${this.titleOf(rel)} (${extOf(rel)}). Attach a companion transcript note to quote spoken details.`;
  }

  /** Imports a public Web URL or YouTube link into `<folder>/Notebook/Sources/` and auto-ticks it in `Sources.md`. */
  async addUrl(folder: string, rawUrl: unknown): Promise<NotebookUrlImportResult> {
    await this.d.requireCreate();
    const f = cleanFolder(folder);
    return importNotebookUrlSource({
      folder: f,
      url: rawUrl,
      today: this.d.today(),
      freeName: (dir, base, ext) => this.d.freeName(dir, base, ext),
      writeNote: (rel, text) => this.d.writeNote(rel, text),
      readChoice: (dir) => this.readChoice(dir),
      writeChoice: (dir, choice) => this.writeChoice(dir, choice),
      fetchImpl: this.d.webFetch,
      lookup: this.d.webLookup,
    });
  }

  /** Eagerly transcribes and indexes an audio source file dropped or added into a notebook. */
  async indexAudioSource(rawPath: unknown): Promise<{ path: string; chunks: number; transcribed: boolean }> {
    if (typeof rawPath !== 'string' || isPrivatePath(rawPath)) throw new Error('That audio file can’t be indexed.');
    const rel = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!isAudioSourcePath(rel)) return { path: rel, chunks: 0, transcribed: false };
    this.chunkCache.delete(rel);
    const chunks = await this.chunksOf(rel);
    const placeholderOnly =
      chunks.length === 1 && chunks[0]!.text.startsWith('Audio recording:') && chunks[0]!.text.includes('Attach a companion transcript');
    return { path: rel, chunks: chunks.length, transcribed: chunks.length > 0 && !placeholderOnly };
  }

  /** Resolves (or optionally synthesizes via Cloud/local hook) a generated .wav/.mp3 saved beside an Audio Overview script. */
  async audioInfo(
    rawPath: unknown,
    opts?: { synthesize?: boolean; format?: 'wav' | 'mp3' },
  ): Promise<NotebookAudioInfo> {
    if (typeof rawPath !== 'string' || isPrivatePath(rawPath)) throw new Error('That script can’t be found.');
    const rel = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const v = this.d.vault();
    const text = this.d.index.content(rel) ?? (await v.read(rel).catch(() => undefined));
    if (text === undefined) throw new Error('That script can’t be found.');
    const props = readProps(text);
    const voices = Array.isArray(props.voices) ? props.voices.map(String).slice(0, 2) : [];
    const lines = scriptLines(text);

    const candidates: { rel: string; mime: string }[] = [];
    if (typeof props.audio_file === 'string' && props.audio_file.trim()) {
      const declared = props.audio_file.trim().replace(/\\/g, '/').replace(/^\/+/, '');
      if (!declared.split('/').some((p) => p === '..' || p === '.') && !isPrivatePath(declared)) {
        candidates.push({ rel: declared, mime: /\.mp3$/i.test(declared) ? 'audio/mpeg' : 'audio/wav' });
      }
    }
    const base = rel.replace(/\.md$/i, '');
    candidates.push({ rel: `${base}.mp3`, mime: 'audio/mpeg' }, { rel: `${base}.wav`, mime: 'audio/wav' });

    for (const c of candidates) {
      const abs = v.resolve(c.rel);
      const st = await fsp.stat(abs).catch(() => null);
      if (st?.isFile() && st.size > 0) {
        return {
          scriptPath: rel,
          audioPath: c.rel,
          fileUrl: pathToFileURL(abs).href,
          mime: c.mime,
          lines,
          voices,
        };
      }
    }

    if (opts?.synthesize && this.d.synthesizeAudioOverview && lines.length) {
      await this.d.requireCreate();
      const format = opts.format === 'mp3' ? 'mp3' : 'wav';
      const produced = await this.d.synthesizeAudioOverview({
        scriptPath: rel,
        title: this.titleOf(rel),
        lines,
        voices,
        format,
        onProgress: (progress, status) => this.d.onAudioProgress?.({ scriptPath: rel, progress, status }),
      });
      if (produced && produced.bytes.length > 0) {
        const audioRel = `${base}.${produced.ext}`;
        const audioAbs = v.resolve(audioRel);
        await fsp.mkdir(path.dirname(audioAbs), { recursive: true });
        await fsp.writeFile(audioAbs, produced.bytes);
        return {
          scriptPath: rel,
          audioPath: audioRel,
          fileUrl: pathToFileURL(audioAbs).href,
          mime: produced.mime,
          lines,
          voices,
          synthesized: true,
        };
      }
    }

    return {
      scriptPath: rel,
      audioPath: null,
      fileUrl: null,
      mime: null,
      lines,
      voices,
    };
  }

  /** The ticked sources, each with the other note its words come from. */
  private async ticked(folder: string): Promise<{ name: string; sources: { path: string; with?: string[] }[] }> {
    const s = await this.state(folder);
    const ticked = s.sources.filter((x) => x.ticked && !x.missing).slice(0, MAX_SOURCES);
    if (!ticked.length) throw new Error('Tick at least one source first.');
    // A recording's words come from the note beside it, which has a level of its own.
    const sources: { path: string; with?: string[] }[] = [];
    for (const x of ticked) {
      const written = x.kind === 'audio' ? await this.transcriptOf(x.path) : null;
      sources.push({ path: x.path, ...(written ? { with: [written.path] } : {}) });
    }
    return { name: s.name, sources };
  }

  /** The ticked sources the model may read, in passages: the others are left out before any are chosen. */
  private async tickedChunks(folder: string, kind: 'notebook' | 'studio'): Promise<{ chunks: Chunk[]; name: string; tickedPaths: Set<string>; from(c: Chunk): string[]; left?: LeftOut }> {
    const { name, sources } = await this.ticked(folder);
    const { items, left, error } = this.d.jobs.sift(kind, sources);
    if (error) throw new Error(error);
    const chunks: Chunk[] = [];
    for (const x of items) chunks.push(...(await this.chunksOf(x.path)));
    const beside = new Map(items.map((x) => [x.path, x.with ?? []]));
    return { chunks, name, tickedPaths: new Set(beside.keys()), from: (c) => beside.get(c.path) ?? [], left };
  }

  /** The ticked sources handed to a spoken chat that is open and listening: the opening words of each that may go to its
   *  service, in the one message it takes. The line that comes back says how much it has, and never more. */
  async talk(folder: string, id: string): Promise<NotebookTalk> {
    const { name, sources } = await this.ticked(folder);
    const say = this.d.liveTalk?.(id);
    const blind = (left?: LeftOut, words = talkWords(0, sources.length, false)): NotebookTalk => ({ sources: [], words, ...(left ? { left } : {}) });
    if (!say) return blind();
    const { items, left: closed, error } = this.d.jobs.sift('talk', sources, 'cloud');
    if (error) return blind(closed, TALK_BLIND);
    const read: { source: (typeof items)[number]; chunks: Chunk[] }[] = [];
    for (const x of items) read.push({ source: x, chunks: await this.chunksOf(x.path) });
    // Taking a password out can make a piece longer than it was, so a message that comes out too long is made again shorter.
    for (let room = TALK_CHARS - talkOpening(sources.length, sources.length).length - FENCE_RULES.length - 250; room > 400; room -= 300) {
      const openings = talkOpenings(read, room, 160);
      if (!openings.length) break;
      const { given, left } = this.d.jobs.give('talk', openings.map((o) => ({ ...o.source, title: this.titleOf(o.source.path).slice(0, 60), words: o.words })), 'cloud');
      if (!given) break;
      const message = `${talkOpening(openings.length, sources.length)}\nThe notebook is “${given.name(name.slice(0, 80))}”. ${FENCE_RULES}\n\n${given.all}`;
      if (message.length > TALK_CHARS) continue;
      const without = allLeft(closed, left());
      if (!say(message)) return blind(without);
      return { sources: openings.map((o) => ({ path: o.source.path, title: this.titleOf(o.source.path) })), words: talkWords(openings.length, sources.length, openings.every((o) => o.whole)), ...(without ? { left: without } : {}) };
    }
    return blind(closed);
  }

  /** Collects semantic note hits restricted strictly to the notebook's ticked source paths. */
  private async semanticHitsFor(question: string, tickedPaths: ReadonlySet<string>): Promise<SemanticNoteHit[]> {
    const meaning = this.d.meaning?.();
    if (!meaning || meaning.size === 0 || !tickedPaths.size) return [];

    const exclude = new Set<string>();
    for (const p of meaning.paths()) {
      if (!tickedPaths.has(p) || isPrivatePath(p)) exclude.add(p);
    }

    const best = new Map<string, number>();
    if (this.d.embedQuery) {
      try {
        const qv = await this.d.embedQuery(question);
        if (qv && qv.length > 0) {
          for (const h of meaning.searchVector(Array.from(qv), { limit: 40, exclude, min: EMBED_SEARCH_MIN })) {
            if (tickedPaths.has(h.path) && !isPrivatePath(h.path)) {
              best.set(h.path, Math.max(best.get(h.path) ?? 0, h.score));
            }
          }
        }
      } catch {
        // Fall back to term vectors / lexical retrieval.
      }
    }
    if (!best.size || meaning.hasTermVectors()) {
      for (const h of meaning.search(question, { limit: 40, exclude, min: MEANING_SEARCH_MIN })) {
        if (tickedPaths.has(h.path) && !isPrivatePath(h.path)) {
          best.set(h.path, Math.max(best.get(h.path) ?? 0, h.score));
        }
      }
    }

    return [...best.entries()]
      .map(([p, score]) => ({ path: p, score }))
      .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  }

  /**
   * A question answered from the ticked sources only using Hybrid BM25 + semantic RRF retrieval (plus optional
   * cross-encoder reranking), reading as much of them as the model that answers has room for, and returning
   * the strict refusal when none of the ticked sources answer.
   */
  async ask(folder: string, question: string, previous = ''): Promise<NotebookAnswer> {
    const { chunks, tickedPaths, from, left } = await this.tickedChunks(folder, 'notebook');
    const system = notebookSystem(this.d.modelName());
    const { limit, maxChars } = notebookRoom(await this.d.jobs.room('notebook', system));

    const semanticHits = await this.semanticHitsFor(question, tickedPaths);
    const reranker = this.d.reranker?.() ?? null;
    const poolLimit = reranker ? Math.max(limit * 2, Math.min(RERANK_MAX, 30)) : limit;
    const poolChars = reranker ? Number.MAX_SAFE_INTEGER : maxChars;

    let ranked = fuseHybridChunks(chunks, `${question} ${previous}`.trim(), {
      limit: poolLimit,
      maxChars: poolChars,
      semanticHits,
    });

    if (reranker && ranked.length > 1) {
      try {
        const texts = ranked.map((r) => `${r.chunk.title}${r.chunk.heading ? ` › ${r.chunk.heading}` : ''}\n${r.chunk.text}`.slice(0, RERANK_MAX_TEXT_CHARS));
        const scores = await reranker.score(question, texts);
        if (scores && scores.length === ranked.length) ranked = applyChunkRerank(ranked, scores, limit, maxChars);
        else ranked = packRankedChunks(ranked, limit, maxChars);
      } catch {
        ranked = packRankedChunks(ranked, limit, maxChars);
      }
    } else if (reranker) {
      ranked = packRankedChunks(ranked, limit, maxChars);
    }

    const id = randomUUID();
    let answer: NotebookAnswer;
    if (!ranked.length) answer = { id, question, read: 0, text: NOTEBOOK_REFUSAL, citations: [], refused: true, ...(left ? { left } : {}) };
    else {
      const given = ranked.map((r) => r.chunk);
      const r = await this.d.jobs.job({
        kind: 'notebook',
        sources: passages(given, from),
        system,
        user: `${previous ? `(Their question before this one: ${previous})\n\n` : ''}${question}`,
      });
      if (r.reply === null) throw new Error(r.error ?? 'The model didn’t answer. Try again.');
      const without = allLeft(left, r.left);
      answer = { id, question, read: given.length, ...readAnswer(r.reply, given), ...(without ? { left: without } : {}) };
    }
    this.answers.set(id, { folder, answer });
    if (this.answers.size > 60) this.answers.delete(this.answers.keys().next().value!);
    return answer;
  }

  /** A Studio output made from passages spread across the ticked sources, saved in the notebook's folder. */
  async make(folder: string, kind: StudioKind): Promise<string> {
    await this.d.requireCreate();
    const { chunks, name, from, left } = await this.tickedChunks(folder, 'studio');
    const given = spreadChunks(chunks, notebookRoom(await this.d.jobs.room('studio', studioSystem(kind))).maxChars);
    if (!given.length) throw new Error('The ticked sources have no words to work from yet.');
    const { reply, error, left: hidden } = await this.d.jobs.job({
      kind: 'studio',
      sources: passages(given, from),
      system: studioSystem(kind),
      user: (g) => `${g.all}\n\nThe notebook is “${g.name(name)}”.`,
      shape: (r) => r,
      timeoutMs: 240_000,
      maxTokens: 7000,
    });
    if (!reply) throw new Error(error ?? 'The model didn’t answer. Try again.');
    const iso = this.d.today();
    const o = { folder, name, iso };
    let text: string;
    switch (kind) {
      case 'briefing':
        text = briefingNote(reply, given, o);
        break;
      case 'table':
        text = tableNote(reply, given, o);
        break;
      case 'audio':
        text = audioNote(reply, given, o);
        break;
      case 'slides':
        text = slidesNote(reply, given, o);
        break;
      case 'timeline':
        text = timelineNote(reply, given, o);
        break;
      case 'faq':
        text = faqNote(reply, given, o);
        break;
      case 'study-guide':
        text = studyGuideNote(reply, given, o);
        break;
      case 'mindmap':
        text = JSON.stringify(mindMapCanvas(reply, given), null, '\t');
        break;
      case 'flashcards': {
        const book = new CiteBook(given);
        const cards = (Array.isArray((reply as { cards?: unknown }).cards) ? (reply as { cards: unknown[] }).cards : [])
          .map((c) => (c && typeof c === 'object' ? (c as Record<string, unknown>) : {}))
          .filter((c) => typeof c.q === 'string' && typeof c.a === 'string' && c.q.trim() && c.a.trim())
          .slice(0, 30)
          .map((c) => ({ q: String(c.q).trim(), a: `${String(c.a).trim()}${book.links(c.cites)}` }));
        if (!cards.length) throw new Error('The model made no flashcards. Try again.');
        text = writeCards({ title: `Flashcards: ${name}`, folder, iso, cards, sources: sourcesList(book.all()) });
        break;
      }
      case 'quiz': {
        const book = new CiteBook(given);
        const questions: QuizQuestion[] = (Array.isArray((reply as { questions?: unknown }).questions) ? (reply as { questions: unknown[] }).questions : [])
          .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
          .map((x) => ({ q: String(x.q ?? '').trim(), choices: (Array.isArray(x.choices) ? x.choices : []).map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 6), answer: Number(x.answer), why: String(x.why ?? '').trim(), links: book.links(x.cites) }))
          .filter((x) => x.q && x.choices.length >= 2 && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < x.choices.length)
          .slice(0, 15);
        if (!questions.length) throw new Error('The model made no quiz questions. Try again.');
        text = writeQuiz({ title: `Quiz: ${name}`, folder, iso, questions, sources: sourcesList(book.all()) });
        break;
      }
    }
    const file = studioFileName(kind, iso);
    const ext = kind === 'mindmap' ? '.canvas' : '.md';
    const rel = await this.d.freeName(notebookDir(folder), file.slice(0, -ext.length), ext);
    await this.d.writeNote(rel, text);
    const without = allLeft(left, hidden);
    if (without) this.madeWithout.set(rel, without);
    if (this.madeWithout.size > 60) this.madeWithout.delete(this.madeWithout.keys().next().value!);
    return rel;
  }

  /** What was kept from the model for a page the Studio made in this session, or null. */
  leftOutOf(rel: unknown): LeftOut | null {
    return (typeof rel === 'string' && this.madeWithout.get(rel)) || null;
  }

  async saveAnswer(id: string): Promise<string> {
    await this.d.requireCreate();
    const kept = this.answers.get(id);
    if (!kept) throw new Error('That answer isn’t here any more. Ask again to save it.');
    if (kept.answer.refused) throw new Error('There is nothing to save: the sources didn’t say.');
    const iso = this.d.today();
    const rel = await this.d.freeName(notebookDir(kept.folder), studioFileName('answer', iso).slice(0, -3), '.md');
    await this.d.writeNote(rel, answerNote(kept.answer.question, kept.answer, { folder: kept.folder, iso }));
    return rel;
  }

  // ── Persistent Notebook chats (`<folder>/Notebook/Chats/<id>.md`) ────────────────────────────────────────────────

  async listChats(folder: string): Promise<NotebookChatSummary[]> {
    const f = cleanFolder(folder);
    const v = this.d.vault();
    const dirRel = notebookChatsDir(f);
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fsp.readdir(v.resolve(dirRel), { withFileTypes: true });
    } catch {
      return [];
    }
    const out: NotebookChatSummary[] = [];
    for (const e of entries) {
      if (!e.isFile() || !/\.md$/i.test(e.name)) continue;
      const rel = `${dirRel}/${e.name}`;
      if (isPrivatePath(rel)) continue;
      const text = this.d.index.content(rel) ?? (await v.read(rel).catch(() => ''));
      if (!text) continue;
      const id = e.name.replace(/\.md$/i, '');
      const parsed = parseNotebookChat(text, { folder: f, id, path: rel });
      if (parsed) out.push(summarizeNotebookChat(parsed, rel));
    }
    return out.sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));
  }

  async loadChat(folder: string, id: string): Promise<NotebookChatThread | null> {
    const f = cleanFolder(folder);
    if (!id || !id.trim()) return null;
    const slug = safeChatId(id);
    const rel = notebookChatPath(f, slug);
    if (isPrivatePath(rel)) return null;
    const text = this.d.index.content(rel) ?? (await this.d.vault().read(rel).catch(() => null));
    if (text === null) return null;
    return parseNotebookChat(text, { folder: f, id: slug, path: rel });
  }

  async saveChat(folder: string, thread: NotebookChatThread): Promise<NotebookChatSummary> {
    await this.d.requireCreate();
    const f = cleanFolder(folder);
    const normalized = cleanChatThreadInput(f, thread);
    const rel = notebookChatPath(f, normalized.id);
    if (isPrivatePath(rel)) throw new Error('Private folders cannot keep Notebook chats.');
    const markdown = serializeNotebookChat(normalized);
    await this.d.writeNote(rel, markdown);
    return summarizeNotebookChat(normalized, rel);
  }

  async deleteChat(folder: string, id: string): Promise<boolean> {
    await this.d.requireCreate();
    const f = cleanFolder(folder);
    if (!id || !id.trim()) return false;
    const rel = notebookChatPath(f, safeChatId(id));
    if (isPrivatePath(rel)) return false;
    if (this.d.deleteFile) return this.d.deleteFile(rel);
    const abs = this.d.vault().resolve(rel);
    try {
      await fsp.unlink(abs);
      this.d.index.delete(rel);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return false;
      throw err;
    }
  }

  // ── Flashcards, resurface & audio scripts ────────────────────────────────────────────────────────────────────────

  private sideFile(): string | null {
    try {
      return path.join(this.d.vault().root, ...this.SIDE.split('/'));
    } catch {
      return null;
    }
  }

  async sideAll(): Promise<Record<string, Record<string, string>>> {
    const file = this.sideFile();
    if (this.side && this.sideAt === file) return this.side;
    this.sideAt = file;
    try {
      const kept = file ? JSON.parse(await fsp.readFile(file, 'utf8')) : {};
      this.side = kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
    } catch {
      this.side = {};
    }
    return this.side!;
  }

  private sideReview(rel: string): Record<string, ReviewState> {
    const kept = this.side?.[rel] ?? {};
    return readReview(`---\nreview:\n${Object.entries(kept).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n`);
  }

  private isDeck(rel: string): boolean {
    return this.d.index.get(rel)?.props?.['notebook-kind'] === 'flashcards';
  }

  private reviewOf(rel: string, text: string): Record<string, ReviewState> {
    return this.isDeck(rel) ? readReview(text) : this.sideReview(rel);
  }

  private dueIn(rel: string, text: string, today: string): Card[] {
    const review = this.reviewOf(rel, text);
    return parseCards(text).filter((c) => !review[c.id] || review[c.id].due <= today);
  }

  /** Flashcard decks with cards due today, for Today: a notebook's flashcards notes, and since 3.1 any note with cards. */
  dueDecks(): DueDeck[] {
    const today = this.d.today();
    if (!this.side || this.sideAt !== this.sideFile()) void this.sideAll();
    const out: DueDeck[] = [];
    for (const m of this.d.index.allMeta()) {
      if (isPrivatePath(m.path) || isNotebookChatPath(m.path) || !m.path.endsWith('.md')) continue;
      const deck = m.props?.['notebook-kind'] === 'flashcards';
      const text = this.d.index.content(m.path) ?? '';
      if (!deck && (this.d.skip(m.path) || !hasCards(text))) continue;
      const due = this.dueIn(m.path, text, today).length;
      if (due) out.push({ path: m.path, title: m.title, due, total: parseCards(text).length });
    }
    return out.sort((a, b) => b.due - a.due || a.title.localeCompare(b.title));
  }

  async handful(): Promise<{ path: string; title: string; cards: (Card & { from: string })[]; due: string[]; review: Record<string, ReviewState> }> {
    const HANDFUL = 10;
    const today = this.d.today();
    await this.sideAll();
    const decks = this.dueDecks();
    const pool: { card: Card & { from: string }; due: string }[] = [];
    for (const deck of decks) {
      const text = this.d.index.content(deck.path) ?? '';
      const review = this.reviewOf(deck.path, text);
      for (const c of this.dueIn(deck.path, text, today)) pool.push({ card: { ...c, id: `${deck.path}#${c.id}`, from: deck.path }, due: review[c.id]?.due ?? '9999' });
    }
    pool.sort((a, b) => a.due.localeCompare(b.due));
    const cards = pool.slice(0, HANDFUL).map((p) => p.card);
    return { path: '', title: 'Today’s cards', cards, due: cards.map((c) => c.id), review: {} };
  }

  resurface(): (Highlight & { ago: number })[] {
    const all: Highlight[] = [];
    for (const m of this.d.index.allMeta()) {
      if (isPrivatePath(m.path) || isNotebookChatPath(m.path) || this.d.skip(m.path) || !m.path.endsWith('.md')) continue;
      const text = this.d.index.content(m.path) ?? '';
      if (isSidecarPath(m.path)) {
        try {
          const doc = parseSidecar(text);
          for (const h of doc.highlights) if (h.text && h.text.length >= 12) all.push({ text: h.text.replace(/\s+/g, ' ').trim().slice(0, 400), path: m.path, title: m.title.replace(/ \(highlights\)$/i, ''), pdf: m.path.replace(/ \(highlights\)\.md$/i, '.pdf'), page: h.page, id: h.id, mtime: m.mtime });
        } catch {
          // A sidecar that can't be read brings nothing back.
        }
        continue;
      }
      if (!text.includes('==')) continue;
      for (const t of noteHighlights(text)) all.push({ text: t, path: m.path, title: m.title, mtime: m.mtime });
    }
    const now = Date.now();
    return pickResurface(all, this.d.today(), now).map((h) => ({ ...h, ago: now - h.mtime }));
  }

  private flashcardsNote(raw: unknown): string {
    if (typeof raw !== 'string' || !/\.md$/i.test(raw) || isPrivatePath(raw)) throw new Error('Those flashcards can’t be found.');
    const rel = raw.replace(/\\/g, '/');
    if (this.d.index.get(rel)?.props?.['notebook-kind'] !== 'flashcards' && !hasCards(this.d.index.content(rel) ?? '')) throw new Error('That note has no flashcards.');
    return rel;
  }

  registerIpc(): void {
    const d = this.d;
    d.handle('notebook:state', (folder: unknown) => this.state(cleanFolder(folder)));
    d.handle('notebook:choose', async (folder: unknown, choice: unknown) => {
      const f = cleanFolder(folder);
      const c = (choice && typeof choice === 'object' ? choice : {}) as Partial<SourcesChoice>;
      const list = (v: unknown) =>
        [...new Set((Array.isArray(v) ? v : []).filter((p): p is string => typeof p === 'string' && isSourcePath(p) && !isPrivatePath(p) && !isNotebookChatPath(p)).map((p) => p.replace(/\\/g, '/')))].slice(0, 2000);
      await this.writeChoice(f, { added: list(c.added), off: list(c.off) });
      return this.state(f);
    });
    d.handle('notebook:ask', async (folder: unknown, question: unknown, previous: unknown) => {
      await d.requireCreate();
      const q = typeof question === 'string' ? question.trim().slice(0, 2000) : '';
      if (!q) throw new Error('Ask a question first.');
      return this.ask(cleanFolder(folder), q, typeof previous === 'string' ? previous.slice(0, 2000) : '');
    });
    d.handle('notebook:make', async (folder: unknown, kind: unknown) => {
      const k = STUDIO_KINDS.find((x) => x === kind);
      if (!k) throw new Error('That isn’t something the Studio makes.');
      return this.make(cleanFolder(folder), k);
    });
    d.handle('notebook:left-out', (rel: unknown) => this.leftOutOf(rel));
    d.handle('notebook:talk', (folder: unknown, id: unknown) => this.talk(cleanFolder(folder), typeof id === 'string' ? id : ''));
    d.handle('notebook:addUrl', async (folder: unknown, url: unknown) => this.addUrl(cleanFolder(folder), url));
    d.handle('notebook:audioUrl', async (scriptPath: unknown, opts: unknown) => {
      const o = opts && typeof opts === 'object' ? (opts as { synthesize?: boolean; format?: 'wav' | 'mp3' }) : undefined;
      return this.audioInfo(scriptPath, o);
    });
    d.handle('notebook:indexAudio', async (relPath: unknown) => this.indexAudioSource(relPath));
    d.handle('notebook:chats', (folder: unknown) => this.listChats(cleanFolder(folder)));
    d.handle('notebook:loadChat', (folder: unknown, id: unknown) => this.loadChat(cleanFolder(folder), typeof id === 'string' ? id : ''));
    d.handle('notebook:saveChat', (folder: unknown, thread: unknown) => this.saveChat(cleanFolder(folder), thread as NotebookChatThread));
    d.handle('notebook:deleteChat', (folder: unknown, id: unknown) => this.deleteChat(cleanFolder(folder), typeof id === 'string' ? id : ''));
    d.handle('notebook:deck', async (raw: unknown): Promise<{ path: string; title: string; cards: Card[]; due: string[]; review: Record<string, ReviewState> }> => {
      if (raw === '*today') return this.handful();
      const rel = this.flashcardsNote(raw);
      const text = d.index.content(rel) ?? '';
      await this.sideAll();
      return { path: rel, title: d.index.get(rel)?.title ?? titleFromPath(rel), cards: parseCards(text), due: this.dueIn(rel, text, d.today()).map((c) => c.id), review: this.reviewOf(rel, text) };
    });
    d.handle('notebook:grade', async (raw: unknown, id: unknown, grade: unknown) => {
      await d.requireCreate();
      const rel = this.flashcardsNote(raw);
      const g = (['again', 'hard', 'good', 'easy'] as const).find((x) => x === grade);
      if (!g || typeof id !== 'string') throw new Error('That grade can’t be kept.');
      const text = d.index.content(rel) ?? (await d.vault().read(rel));
      if (!parseCards(text).some((c) => c.id === id)) throw new Error('That card isn’t in the note any more.');
      await this.sideAll();
      const next = schedule(this.reviewOf(rel, text)[id], g as Grade, d.today());
      if (this.isDeck(rel)) await d.writeNote(rel, writeReview(text, id, next));
      else {
        const all = await this.sideAll();
        all[rel] = { ...(all[rel] ?? {}), [id]: stateWords(next) };
        const file = this.sideFile();
        if (!file) throw new Error('The review couldn’t be kept.');
        await fsp.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, JSON.stringify(all));
        await fsp.rename(tmp, file);
      }
      return next;
    });
    d.handle('notebook:due', async () => {
      await this.sideAll();
      return this.dueDecks();
    });
    d.handle('notebook:resurface', () => this.resurface());
    d.handle('notebook:script', (raw: unknown) => {
      if (typeof raw !== 'string' || isPrivatePath(raw)) throw new Error('That script can’t be found.');
      const text = d.index.content(raw.replace(/\\/g, '/'));
      if (text === undefined) throw new Error('That script can’t be found.');
      const voices = readProps(text).voices;
      return { lines: scriptLines(text), voices: Array.isArray(voices) ? voices.map(String).slice(0, 2) : [] };
    });
  }
}

export function registerNotebook(d: NotebookDeps): NotebookService {
  const service = new NotebookService(d);
  service.registerIpc();
  return service;
}
