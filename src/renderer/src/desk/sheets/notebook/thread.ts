// The questions asked of one notebook and their answers, kept in its Notebook folder, and an answer taken apart into its
// paragraphs with the passages each one rests on.

import { useEffect, useState } from 'react';
import type { Citation, ReadAnswer } from '../../../../../shared/notebook';
import { answerHtml } from '../../../lib/citedAnswer';
import { errorMessage } from '../../../lib/errors';
import * as N from '../../../state/notebook';
import { toast } from '../../../state/store';

type Turn = N.Turn;

export interface Thread {
  folder: string;
  turns: Turn[];
  title: string;
  id: string | null;
  saved: N.NotebookChatSummary[];
  busy: boolean;
  ask(question: string, previous?: string): Promise<void>;
  open(id: string): Promise<void>;
  clean(): void;
  drop(): Promise<void>;
  rubOut(t: Turn): void;
}

const inHand = (folder: string) => ({ turns: N.threadOf(folder), id: N.activeChatIdOf(folder), title: N.activeChatTitleOf(folder) });
/** Questions still being answered, by notebook: the answer is kept even when the page was left meanwhile. */
const asking = new Map<string, Promise<void>>();

export function useThread(folder: string): Thread {
  const [at, setAt] = useState(() => inHand(folder));
  const [saved, setSaved] = useState<N.NotebookChatSummary[]>([]);
  const [busy, setBusy] = useState(() => asking.has(folder));

  // The page last open, else the newest kept one.
  useEffect(() => {
    let alive = true;
    void asking.get(folder)?.then(() => alive && (setAt(inHand(folder)), setBusy(false)));
    void N.listSavedChats(folder).then(async (all) => {
      if (!alive) return;
      setSaved(all);
      const now = inHand(folder);
      const id = now.turns.length ? null : (all.find((c) => c.id === now.id) ?? all[0])?.id;
      const got = id ? await N.loadSavedChat(folder, id) : null;
      if (alive && got) setAt(got);
    });
    return () => void (alive = false);
  }, [folder]);

  const put = (turns: Turn[], id = N.activeChatIdOf(folder) ?? N.newChatId(), title = N.activeChatTitleOf(folder) || N.chatTitleFromTurns(turns)) => {
    N.setActiveChat(folder, id, title);
    N.keepThread(folder, turns);
    setAt({ turns, id, title });
    return { id, title };
  };
  /** On paper, and in its file; a page with nothing left on it has none. */
  const keep = async (turns: Turn[], id?: string, title?: string) => {
    const now = put(turns, id, title);
    const kept = turns.length ? await N.saveNotebookChat(folder, { ...now, folder, turns }) : void (await N.deleteSavedChat(folder, now.id));
    setSaved((all) => [...(kept ? [kept] : []), ...all.filter((c) => c.id !== now.id)]);
  };
  const clean = () => {
    N.startNewChat(folder);
    setAt({ turns: [], id: null, title: '' });
  };

  return {
    ...at,
    folder,
    saved,
    busy,
    async ask(question, previous = at.turns.findLast((t) => t.answer && !t.answer.refused)?.question) {
      if (asking.has(folder)) return;
      const waiting: Turn = { question };
      put([...at.turns, waiting]);
      setBusy(true);
      const going = window.nv.notebook.ask(folder, question, previous).then((answer) => ({ question, answer }), (e) => ({ question, error: errorMessage(e) })).then((turn) => keep(N.threadOf(folder).map((t) => (t === waiting ? turn : t))));
      asking.set(folder, going);
      await going.finally(() => asking.delete(folder));
      setBusy(false);
    },
    async open(id) {
      const got = await N.loadSavedChat(folder, id);
      if (got) setAt(got);
    },
    clean,
    async drop() {
      const { turns, id, title } = at;
      if (!id) return;
      await N.deleteSavedChat(folder, id);
      toast('That page of questions is gone.', { label: 'Undo', run: () => void keep(turns, id, title) });
      const rest = saved.filter((c) => c.id !== id);
      setSaved(rest);
      const got = rest[0] && (await N.loadSavedChat(folder, rest[0].id));
      if (got) setAt(got);
      else clean();
    },
    rubOut(t) {
      const { turns, id, title } = at;
      const i = turns.indexOf(t);
      const left = turns.filter((x) => x !== t);
      void keep(left);
      toast('Rubbed out.', { label: 'Undo', run: () => {
        const now = N.activeChatIdOf(folder) === id ? N.threadOf(folder) : left;
        void keep([...now.slice(0, i), t, ...now.slice(i)], id ?? undefined, title);
      } });
    },
  };
}

/** Each paragraph of an answer with the passages it rests on; a passage stands where it is first called on. */
export function claims(answer: ReadAnswer): { html: string; from: Citation[] }[] {
  const { body } = new DOMParser().parseFromString(answerHtml(answer.text, answer.citations), 'text/html');
  const said = new Set<number>();
  return [...body.children].map((el) => ({
    html: el.outerHTML,
    from: [...el.querySelectorAll<HTMLElement>('[data-cite]')].flatMap((chip) => {
      const n = Number(chip.dataset.cite);
      const c = said.has(n) ? undefined : answer.citations.find((x) => x.n === n);
      said.add(n);
      return c ? [c] : [];
    }),
  }));
}
