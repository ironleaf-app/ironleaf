// Persistent Notebook chat threads stored as plain portable Markdown files under `<folder>/Notebook/Chats/<id>.md`
// (or `Notebook/Chats/<id>.md` for the root vault notebook). Each file has YAML frontmatter, human-readable
// `## Question` / answer / `### Sources` Markdown, and a lossless serialized turn payload inside an HTML comment so
// reloading restores every clickable Citation chip cleanly.

import { readProps } from './frontmatter';
import { NOTEBOOK_FOLDER, notebookDir, sourcesList, type Citation, type SourceKind } from './notebook';

export const NOTEBOOK_CHATS_FOLDER = 'Chats';

export interface NotebookChatTurn {
  id: string;
  question: string;
  answer: string;
  citations: Citation[];
  refused?: boolean;
  read?: number;
  at?: string;
}

export interface NotebookChatThread {
  id: string;
  folder: string;
  title: string;
  updated: string;
  turns: NotebookChatTurn[];
}

export interface NotebookChatSummary {
  id: string;
  folder: string;
  path: string;
  title: string;
  updated: string;
  turns: number;
  preview?: string;
}

const CHAT_TURN_MARKER = 'ironleaf-chat-turn:';

/** Converts an arbitrary id or title into a safe slug filename segment (never empty, never traversal). */
export function safeChatId(raw: string): string {
  const slug = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 80);
  if (!slug || slug === '.' || slug === '..') return 'chat';
  return slug;
}

/** Vault-relative folder where a notebook stores its saved chat threads. */
export function notebookChatsDir(folder: string): string {
  return `${notebookDir(folder)}/${NOTEBOOK_CHATS_FOLDER}`;
}

/** Vault-relative Markdown file path for one notebook chat thread. */
export function notebookChatPath(folder: string, id: string): string {
  return `${notebookChatsDir(folder)}/${safeChatId(id)}.md`;
}

/** True when a vault-relative path sits inside any `<folder>/Notebook/Chats/` (or root `Notebook/Chats/`) directory. */
export function isNotebookChatPath(rel: string): boolean {
  const segs = String(rel ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/');
  for (let i = 0; i < segs.length - 2; i++) {
    if (segs[i].toLowerCase() === NOTEBOOK_FOLDER.toLowerCase() && segs[i + 1].toLowerCase() === NOTEBOOK_CHATS_FOLDER.toLowerCase()) {
      return true;
    }
  }
  return false;
}

function escapeCommentJson(json: string): string {
  return json.replace(/-->/g, '--\\u003e').replace(/<!--/g, '\\u003c!--');
}

function unescapeCommentJson(raw: string): string {
  return raw.replace(/--\\u003e/g, '-->').replace(/\\u003c!--/g, '<!--');
}

function cleanCitation(raw: unknown): Citation | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const n = typeof c.n === 'number' && Number.isInteger(c.n) && c.n > 0 ? c.n : 0;
  const key = typeof c.key === 'string' ? c.key : '';
  const p = typeof c.path === 'string' ? c.path.replace(/\\/g, '/').replace(/^\/+/, '') : '';
  const title = typeof c.title === 'string' ? c.title : '';
  const kind: SourceKind = c.kind === 'pdf' || c.kind === 'doc' ? c.kind : 'note';
  const quote = typeof c.quote === 'string' ? c.quote : '';
  if (!n || !p) return null;
  return {
    n,
    key: key || `${p}#${n}`,
    path: p,
    title: title || p.split('/').pop() || p,
    kind,
    ...(typeof c.heading === 'string' && c.heading ? { heading: c.heading } : {}),
    ...(typeof c.page === 'number' && Number.isInteger(c.page) && c.page > 0 ? { page: c.page } : {}),
    ...(typeof c.line === 'number' && Number.isInteger(c.line) && c.line >= 0 ? { line: c.line } : {}),
    ...(typeof c.endLine === 'number' && Number.isInteger(c.endLine) && c.endLine >= 0 ? { endLine: c.endLine } : {}),
    quote,
  };
}

/** Serialises a Notebook Q&A thread into plain portable Markdown with lossless citation metadata. */
export function serializeNotebookChat(thread: NotebookChatThread): string {
  const id = safeChatId(thread.id);
  const title = (thread.title || thread.turns[0]?.question || 'Questions asked').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Questions asked';
  const updated = thread.updated || new Date().toISOString();
  const notebookVal = thread.folder || '/';

  const lines: string[] = [
    '---',
    'type: notebook-chat',
    `notebook: ${JSON.stringify(notebookVal)}`,
    `chat_id: ${JSON.stringify(id)}`,
    `title: ${JSON.stringify(title)}`,
    `updated: ${JSON.stringify(updated)}`,
    '---',
    `# ${title}`,
    '',
  ];

  for (const turn of thread.turns) {
    const qHeading = turn.question.replace(/\s+/g, ' ').trim().slice(0, 180) || 'Question';
    lines.push(`## ${qHeading}`, '');
    lines.push(turn.answer.trim(), '');
    if (turn.citations.length) {
      const srcMd = sourcesList(turn.citations).replace(/^## Sources\b/, '### Sources').trimEnd();
      lines.push(srcMd, '');
    }
    const payload: NotebookChatTurn = {
      id: turn.id,
      question: turn.question,
      answer: turn.answer,
      citations: turn.citations,
      ...(turn.refused !== undefined ? { refused: turn.refused } : {}),
      ...(turn.read !== undefined ? { read: turn.read } : {}),
      ...(turn.at ? { at: turn.at } : {}),
    };
    lines.push(`<!-- ${CHAT_TURN_MARKER} ${escapeCommentJson(JSON.stringify(payload))} -->`, '');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

/** Parses a persisted Notebook chat Markdown file back into a full thread with clickable Citation chips. */
export function parseNotebookChat(
  markdown: string,
  fallback?: { folder?: string; id?: string; path?: string },
): NotebookChatThread | null {
  const text = String(markdown ?? '');
  if (!text.trim()) return null;

  const props = readProps(text);
  const rawType = typeof props.type === 'string' ? props.type.trim().toLowerCase() : '';
  const hasMarker = text.includes(`<!-- ${CHAT_TURN_MARKER}`);
  if (rawType && rawType !== 'notebook-chat' && !hasMarker) return null;

  const rawNotebook = typeof props.notebook === 'string' ? props.notebook.trim() : '';
  const folder = rawNotebook === '/' ? '' : rawNotebook || fallback?.folder || '';
  const rawId = typeof props.chat_id === 'string' ? props.chat_id.trim() : '';
  const idFromPath = fallback?.path ? fallback.path.split('/').pop()?.replace(/\.md$/i, '') ?? '' : '';
  const id = safeChatId(rawId || fallback?.id || idFromPath || 'chat');
  const titleFromProp = typeof props.title === 'string' ? props.title.trim() : '';
  const h1Match = /^#\s+(.+?)\s*$/m.exec(text);
  const title = titleFromProp || h1Match?.[1]?.trim() || 'Questions asked';
  const updated = typeof props.updated === 'string' && props.updated.trim() ? props.updated.trim() : '';

  const turns: NotebookChatTurn[] = [];
  const commentRe = new RegExp(`<!--\\s*${CHAT_TURN_MARKER}\\s*([\\s\\S]*?)\\s*-->`, 'g');
  for (const m of text.matchAll(commentRe)) {
    try {
      const parsed = JSON.parse(unescapeCommentJson(m[1])) as Record<string, unknown>;
      const question = typeof parsed.question === 'string' ? parsed.question : '';
      const answer = typeof parsed.answer === 'string' ? parsed.answer : '';
      const citations = Array.isArray(parsed.citations) ? parsed.citations.map(cleanCitation).filter((c): c is Citation => !!c) : [];
      turns.push({
        id: typeof parsed.id === 'string' && parsed.id ? parsed.id : `turn-${turns.length + 1}`,
        question,
        answer,
        citations,
        ...(typeof parsed.refused === 'boolean' ? { refused: parsed.refused } : {}),
        ...(typeof parsed.read === 'number' && Number.isFinite(parsed.read) ? { read: parsed.read } : {}),
        ...(typeof parsed.at === 'string' && parsed.at ? { at: parsed.at } : {}),
      });
    } catch {
      // Skip corrupted turn comment.
    }
  }

  // Graceful Markdown-only fallback if a person edited the file manually and removed metadata comments.
  if (!turns.length && rawType === 'notebook-chat') {
    const body = text.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
    const sections = body.split(/^##\s+/m).slice(1);
    for (const sec of sections) {
      const nl = sec.indexOf('\n');
      if (nl < 0) continue;
      const question = sec.slice(0, nl).trim();
      const rest = sec.slice(nl + 1).split(/^###\s+Sources\b/m)[0].trim();
      if (question || rest) {
        turns.push({ id: `turn-${turns.length + 1}`, question, answer: rest, citations: [] });
      }
    }
  }

  return { id, folder, title, updated, turns };
}

export function summarizeNotebookChat(thread: NotebookChatThread, relPath: string): NotebookChatSummary {
  const last = thread.turns[thread.turns.length - 1];
  const preview = last?.question?.replace(/\s+/g, ' ').trim().slice(0, 120) || undefined;
  return {
    id: thread.id,
    folder: thread.folder,
    path: relPath,
    title: thread.title,
    updated: thread.updated,
    turns: thread.turns.length,
    ...(preview ? { preview } : {}),
  };
}
