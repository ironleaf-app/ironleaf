// What goes along from earlier in the conversation. It always opens with something the person said, never with half an
// exchange; the newest turns go whole while they fit, and older questions are named in a line, so a long chat never
// becomes too long to answer and never fails for being long.

import { cleanAttachments } from '../../shared/chat-attach';
import type { ChatTurn } from '../../shared/types';

/** The most turns taken from the window: far more than ever fit, so what goes is decided here and not by a count. */
const TURNS = 200;

/** A conversation as the window hands it over, checked: it opens with something the person said, whatever its length. */
export function cleanTurns(history: unknown): ChatTurn[] {
  if (!Array.isArray(history)) return [];
  const paths = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string').map((p) => p.slice(0, 400)).slice(0, 24) : []);
  const turns = history.slice(-TURNS).flatMap((t): ChatTurn[] => {
    if ((t?.role !== 'user' && t?.role !== 'assistant') || typeof t?.content !== 'string') return [];
    if (t.role === 'user') return [{ role: 'user', content: t.content, ...(t.attachments ? { attachments: cleanAttachments(t.attachments) } : {}) }];
    return [{ role: 'assistant', content: t.content, ...(t.did ? { did: { read: paths(t.did.read), changed: paths(t.did.changed), ...(t.did.came?.length ? { came: paths(t.did.came) } : {}) } } : {}) }];
  });
  const first = turns.findIndex((t) => t.role === 'user');
  return first < 0 ? [] : turns.slice(first);
}

/** Rough size of words in tokens, on the careful side. */
export const tokens = (text: string): number => Math.ceil(text.length / 3.4);

/** A picture's rough size in tokens. */
const PICTURE = 1_600;

export const turnSize = (t: ChatTurn): number =>
  tokens(t.content) + (t.attachments ?? []).reduce((n, a) => n + tokens(a.text ?? '') + (a.kind === 'image' ? PICTURE : 0) + (a.pages?.length ?? 0) * PICTURE, 0) + 8;

const firstLine = (text: string, most = 120) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > most ? `${line.slice(0, most).replace(/\s+\S*$/, '')}…` : line;
};

export interface Past {
  /** The turns that go whole, the first of them the person's. Never the question being asked now. */
  turns: ChatTurn[];
  /** The questions before those, in a line each, for the model to know of. */
  earlier: string;
  /** What the answers in it read and changed, so the same things aren't looked up again. */
  did: string;
}

/**
 * The past of a conversation that fits in `room` tokens. `turns` ends just before the question being asked; the last
 * exchange is kept whatever its size (cut to fit), as the question may lean on it.
 */
export function pastFor(turns: readonly ChatTurn[], room: number): Past {
  // An answer's own marks point at that answer's sources: they mean nothing in the next.
  const past = turns.filter((t) => t.content.trim() || t.attachments?.length).map((t) => (t.role === 'assistant' ? { ...t, content: t.content.replace(/\[\^\d+\]/g, '') } : t));
  let from = past.length;
  let used = 0;
  // Back a whole exchange at a time: a question with the answers that follow it.
  for (let i = past.length - 1; i >= 0; i--) {
    used += turnSize(past[i]);
    if (past[i].role !== 'user') continue;
    if (used > room && from < past.length) break;
    from = i;
    if (used > room) break;
  }
  let kept = past.slice(from);
  // Two questions in a row (the first was stopped, or failed): one turn, so what is sent takes turns as it should.
  kept = kept.reduce<ChatTurn[]>((out, t) => {
    const last = out[out.length - 1];
    if (last && last.role === t.role) out[out.length - 1] = { ...last, content: `${last.content}\n\n${t.content}`.trim(), attachments: [...(last.attachments ?? []), ...(t.attachments ?? [])], did: { read: [...(last.did?.read ?? []), ...(t.did?.read ?? [])], changed: [...(last.did?.changed ?? []), ...(t.did?.changed ?? [])], came: [...(last.did?.came ?? []), ...(t.did?.came ?? [])] } };
    else out.push(t);
    return out;
  }, []);
  if (kept.length && used > room) {
    // One exchange bigger than the room: its words are cut, the newest answer keeping the most.
    const each = Math.max(400, Math.floor((room * 3.4) / kept.length));
    kept = kept.map((t) => ({ role: t.role, content: t.content.length > each ? `${t.content.slice(0, each)}\n… (cut short)` : t.content, ...(t.did ? { did: t.did } : {}) }));
  }
  const older = past.slice(0, from).filter((t) => t.role === 'user').slice(-12);
  const names = (list: string[]) => [...new Set(list)].slice(-16).join('; ');
  const read = names(past.flatMap((t) => t.did?.read ?? []));
  const changed = names(past.flatMap((t) => t.did?.changed ?? []));
  const came = names(past.flatMap((t) => t.did?.came ?? []));
  return {
    turns: kept,
    earlier: older.length ? `Earlier in this chat they also asked: ${older.map((t) => `“${firstLine(t.content)}”`).join('; ')}.` : '',
    did: [read ? `Your answers so far in this chat read: ${read}.` : '', changed ? `They made or changed: ${changed}.` : '', came ? `What came of what you put to them, whatever your words above say: ${came}.` : ''].filter(Boolean).join(' '),
  };
}
