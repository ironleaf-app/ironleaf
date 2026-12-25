// One answer from the notes, asked for on a page that isn't the conversation. It only looks: nothing in the notes can be
// changed by it. It reads as it comes, and can be carried on in a conversation without asking twice.

import { useEffect, useRef, useState } from 'react';
import { addStep } from '../../../../shared/chat-steps';
import { errorMessage } from '../../lib/errors';
import type { ChatMessage } from '../../state/chat';

export interface OneAnswer {
  question: string;
  m: ChatMessage;
}

export function useAnswer(): { answer: OneAnswer | null; ask(question: string): void; stop(): void; clear(): void } {
  const [answer, setAnswer] = useState<OneAnswer | null>(null);
  const now = useRef('');
  const to = (id: string, change: (m: ChatMessage) => ChatMessage) => now.current === id && setAnswer((a) => a && { ...a, m: change(a.m) });
  const letGo = () => {
    if (now.current) void window.nv.ai.cancel(now.current).catch(() => undefined);
    now.current = '';
  };
  useEffect(() => letGo, []);
  useEffect(() => {
    const offs = [
      window.nv.on.chatDelta(({ requestId, text }) => to(requestId, (m) => ({ ...m, content: m.content + text }))),
      window.nv.on.chatStep(({ requestId, step, clearText }) => to(requestId, (m) => ({ ...m, content: clearText ? '' : m.content, steps: addStep(m.steps ?? [], step) }))),
    ];
    return () => offs.forEach((off) => off());
  }, []);
  return {
    answer,
    ask(question) {
      letGo();
      const id = crypto.randomUUID();
      now.current = id;
      setAnswer({ question, m: { id, role: 'assistant', content: '', pending: true } });
      window.nv.ai
        .chat(id, [{ role: 'user', content: question }], { scope: 'all', answerOnly: true })
        .catch((err: unknown) => ({ text: '', sources: [], error: errorMessage(err) }))
        .then((r) => {
          const { text, ...rest } = r;
          to(id, (m) => ({ ...m, ...rest, content: text || m.content, pending: false }));
          if (now.current === id) now.current = '';
        });
    },
    stop() {
      letGo();
      setAnswer((a) => a && { ...a, m: { ...a.m, pending: false, stopped: true } });
    },
    clear() {
      letGo();
      setAnswer(null);
    },
  };
}
