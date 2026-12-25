// What can be done with an answer: keep it, copy it, put it in a note, or have it again another way. And the files that
// went with a question.

import { useEffect, useState } from 'react';
import { withoutMarks } from '../../../../../shared/ask-marks';
import type { ChatAttachment, ChatResult } from '../../../../../shared/types';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { sizeWords } from '../../../lib/attach';
import { plainWords } from '../../../lib/plainWords';
import * as A from '../../../state/actions';
import { askInChat, removeAnswer, retryChat, startAgain, type ChatMessage } from '../../../state/chat';
import { toast, useApp } from '../../../state/store';
import { focusLine } from '../../lineFocus';
import { Btn, Tool } from '../../kit/parts';
import { addToNote, keepAsNote, keptAs, putInNote } from './keep';

const ANOTHER_WAY: [string, string][] = [
  ['Shorter', 'Say that again, shorter.'],
  ['With more detail', 'Say that again with more detail.'],
  ['As a list', 'Say that again as a short list.'],
  ['In plainer words', 'Say that again in plainer words.'],
];

/** What an answer took, for whoever wants to know: "12,400 tokens, about 2c". */
export function usedWords(u: NonNullable<ChatResult['used']>): string {
  const tokens = `${(u.in + u.out).toLocaleString('en-AU')} tokens`;
  if (u.cost === undefined) return tokens;
  if (!u.cost) return `${tokens}, free`;
  if (u.cost < 0.01) return `${tokens}, less than 1c`;
  return `${tokens}, about ${u.cost.toLocaleString('en-AU', { style: 'currency', currency: u.currency ?? 'USD' })}`;
}

export function After({ m, question, last, busy, note }: { m: ChatMessage; question: string; last: boolean; busy: boolean; note?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  useApp((s) => s.byPath);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => toast('That couldn’t be copied.'));
  const words = withoutMarks(m.content);
  const kept = keptAs(m);
  const add = (): MenuItem[] => [
    ...(note ? [{ label: `“${A.titleOf(note)}”, where you’re writing`, run: () => putInNote(m, note) }] : []),
    { label: 'Today’s note', run: () => void addToNote(m, () => window.nv.daily.open()) },
    { label: 'Another note…', run: () => void addToNote(m, async () => (await import('../../../components/FilesMove')).chooseNote('', 'Which note should it go in?')) },
  ];
  const again = (): MenuItem[] => [
    { label: 'The same question', run: () => void retryChat() },
    { label: 'Change the question…', run: () => focusLine(question) },
    { separator: true },
    ...ANOTHER_WAY.map(([label, ask]) => ({ label, run: () => askInChat(ask, m.note) })),
  ];
  const more = (): MenuItem[] => [
    { label: 'Copy as plain words', run: () => copy(plainWords(words)) },
    ...(last && canEdit ? [{ label: 'Make tasks from it', run: () => askInChat('Turn your last answer into tasks and add them.', m.note) }] : []),
    { separator: true },
    { label: 'Start a new conversation', run: startAgain },
    { label: 'Take this out of the conversation', danger: true, run: () => removeAnswer(m.id) },
    ...(m.used ? [{ separator: true as const }, { heading: usedWords(m.used) }] : []),
  ];
  return (
    <div className="a-after" data-last={last || undefined}>
      {canEdit && <Btn kind="quiet" title={kept ? `Kept as “${A.titleOf(kept)}”` : undefined} onClick={() => void keepAsNote(m, question)}>{kept ? 'Open the note' : 'Keep as a note'}</Btn>}
      <Btn kind="quiet" onClick={() => copy(words)}>{copied ? 'Copied' : 'Copy'}</Btn>
      {canEdit && <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, add())}>Add to a note</Btn>}
      {last && !busy && <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, again())}>Ask again</Btn>}
      <Tool icon="more" name="More" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, more())} />
    </div>
  );
}

const pages = (a: ChatAttachment) => (a.pageCount && a.pageCount > (a.pages?.length ?? 0) ? `first ${a.pages!.length} of ${a.pageCount} pages` : a.pages?.length === 1 ? '1 page' : `${a.pages?.length} pages`);
/** How much of a file went: its size, or the part of it that fitted. */
export const howMuch = (a: ChatAttachment): string => (a.kind === 'pages' && a.pages ? pages(a) : a.cut ? 'only its first part' : sizeWords(a.size));

/** The files that went with a question: pictures as pictures, large when pressed, and the rest by name. */
export function Files({ files }: { files: readonly ChatAttachment[] }) {
  const [large, setLarge] = useState<string | null>(null);
  return (
    <ul className="a-files">
      {files.map((a) => (
        <li key={a.id}>
          {a.kind === 'image' && a.data ? (
            <button type="button" aria-label={large === a.id ? `Make ${a.name} small` : `See ${a.name} large`} data-large={large === a.id || undefined} onClick={() => setLarge(large === a.id ? null : a.id)}>
              <img src={`data:${a.mediaType};base64,${a.data}`} alt={a.name} />
            </button>
          ) : (
            <span><b>{a.name}</b> {howMuch(a)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
