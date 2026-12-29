// What there is to raise with whoever a note is with, as the page shows it: read again when the notes change, and what is
// ticked stays in its place, ticked, until the page is left, so a wrong tick is one press to take back.

import { useCallback, useEffect, useRef, useState } from 'react';
import { talkedLine, type RaiseItem } from '../../../../shared/raise';
import { anyTaskText } from '../../../../shared/tasks';
import { showError, useApp } from '../../state/store';

export interface Talk {
  who: string[];
  items: readonly RaiseItem[];
  ticked: ReadonlySet<string>;
  tick(x: RaiseItem, done: boolean): void;
  load(): void;
}
export function useTalk(path: string | undefined): Talk | null {
  const revision = useApp((s) => s.revision);
  const [got, setGot] = useState<{ path: string; who: string[]; items: readonly RaiseItem[] } | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const held = useRef(new Map<string, RaiseItem>());
  const first = useRef('');
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const load = useCallback(() => {
    if (!path) return;
    void window.nv.said.talk(path).then((t) => first.current === path && setGot((was) => {
      if (!t) return null;
      if (was?.path !== path) return { path, ...t };
      // What was ticked is gone from the notes' own list, and stays here where it was.
      const items = t.items.filter((x) => !held.current.has(x.key));
      was.items.forEach((x, i) => held.current.has(x.key) && items.splice(Math.min(i, items.length), 0, held.current.get(x.key)!));
      return { path, who: t.who, items };
    }), () => undefined);
  }, [path]);
  useEffect(() => () => { clearTimeout(wait.current); wait.current = undefined; }, []);
  useEffect(() => {
    if (first.current !== path) {
      first.current = path ?? '';
      clearTimeout(wait.current);
      wait.current = undefined;
      held.current = new Map();
      setTicked(new Set());
      setGot(null);
      return load();
    }
    wait.current ??= setTimeout(() => { wait.current = undefined; load(); }, 900);
  }, [path, revision, load]);

  const tick = (x: RaiseItem, done: boolean) => {
    const it = held.current.get(x.key) ?? x;
    const now = (raw: string) => (done ? held.current.set(x.key, { ...it, raw }) : held.current.delete(x.key));
    now(it.raw);
    setTicked((t) => { const next = new Set(t); if (done) next.add(x.key); else next.delete(x.key); return next; });
    const text = anyTaskText(it.raw);
    const write = async () => {
      if (x.kind === 'promised') return window.nv.said.gone(x.key, !done);
      if (x.kind === 'question') return window.nv.said.talked(x.key, !done);
      if (text !== null) return void now((await window.nv.tasks.tick(it.path, it.line, text, done)).line);
      const { did } = await window.nv.carry.put([{ path: it.path, line: it.line, text: it.raw, next: talkedLine(it.raw, done) }]);
      if (!did.length) throw new Error('That line has changed since.');
      now(did[0].next);
    };
    void write().catch((e) => {
      if (done) held.current.delete(x.key); else held.current.set(x.key, it);
      setTicked((t) => { const next = new Set(t); if (done) next.delete(x.key); else next.add(x.key); return next; });
      showError(e);
      load();
    });
  };
  return got && got.path === path ? { ...got, ticked, tick, load } : null;
}
