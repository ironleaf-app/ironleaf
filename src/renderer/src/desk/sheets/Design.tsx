// Design: a note made into something to hand over. First as every kind of page there is, to choose by sight; then on the
// workbench (design/Maker.tsx), where every part of it can be moved, renamed, left out or shown another way. No AI is
// needed for any of it; one can write the headline and captions when it is asked to.

import { useEffect, useRef, useState } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import { pickFile } from '../../components/Pickers';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { setWorkspace } from '../../state/layout';
import { getState, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import type { SheetProps } from '../sheet';
import { saidTitle } from '../work/notes';
import { Choose } from './design/Choose';
import { useFrom } from './design/from';
import { keep, keptFor, lastStyle, useRecipe, wearStyle } from './design/kept';
import { droppedWords, Maker, wrongWords } from './design/Maker';
import { pageOf } from './design/tab';

export function DesignSheet({ tab }: SheetProps) {
  const path = pageOf(tab);
  const note = useApp((s) => (path ? s.byPath.get(path) : undefined));
  const ready = useApp((s) => s.settings?.ai.ready !== false);
  const from = useFrom(note?.path);
  const kept = useRecipe(note?.path);
  const [choosing, setChoosing] = useState(false);
  const [style, setStyle] = useState(lastStyle);
  const [ai, setAi] = useState({ busy: false, wrong: '', said: '' });
  const request = useRef('');
  useEffect(() => () => void (request.current && window.nv.design.cancel(request.current)), []);
  useEffect(() => setAi({ busy: false, wrong: '', said: '' }), [path]);

  const choose = async (): Promise<string | null> => {
    const s = getState();
    const recent = s.notes.filter((n) => !isPrivatePath(n.path)).toSorted((a, b) => b.mtime - a.mtime).map((n) => n.path);
    const got = await pickFile('Which note should it be made from?', recent, (p) => saidTitle(s.byPath.get(p)?.title ?? A.titleOf(p)));
    if (got) setWorkspace((ws) => W.updateTab(ws, tab.id, { path: `design:${got}` }));
    return got;
  };
  const begin = async (kind: string) => {
    const brand = from?.input.accent ? { brand: true } : {};
    if (note) {
      kept.begin(kept.recipe ? { ...kept.recipe, kind, style } : { kind, style, ...brand });
      return setChoosing(false);
    }
    // Chosen before there was a note: it is what the note opens as.
    const s = getState();
    const recent = s.notes.filter((n) => !isPrivatePath(n.path)).toSorted((a, b) => b.mtime - a.mtime).map((n) => n.path);
    const got = await pickFile('Which note should it be made from?', recent, (p) => saidTitle(s.byPath.get(p)?.title ?? A.titleOf(p)));
    if (!got) return;
    keep(got, { ...(keptFor(got) ?? brand), kind, style });
    setWorkspace((ws) => W.updateTab(ws, tab.id, { path: `design:${got}` }));
  };
  const suggest = async (words: string, free: boolean) => {
    if (!from || !note || ai.busy) return;
    const id = `design-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    request.current = id;
    setAi({ busy: true, wrong: '', said: '' });
    try {
      await docs.settle();
      const recipe = kept.recipe ?? { kind: 'report', style, ...(from.input.accent ? { brand: true } : {}) };
      const got = await window.nv.design.suggest(id, { ...from.input, recipe }, words, free);
      if (request.current !== id) return;
      wearStyle(got.recipe.style);
      setStyle(got.recipe.style);
      kept.begin(got.recipe);
      setChoosing(false);
      setAi({ busy: false, wrong: '', said: `${got.say || 'Done.'}${droppedWords(got.dropped)}${got.left ? ` ${got.left.words}` : ''}` });
    } catch (err) {
      if (request.current === id) setAi({ busy: false, wrong: wrongWords(err), said: '' });
    }
    if (request.current === id) request.current = '';
  };
  const stop = () => void window.nv.design.cancel(request.current);

  if (note && path && kept.recipe && !choosing)
    return (
      <Maker
        tab={tab}
        path={path}
        name={saidTitle(note.title, note.label)}
        from={from}
        kept={{ ...kept, recipe: kept.recipe }}
        ai={{ ready, ...ai, ask: (words) => void suggest(words, false), stop }}
        onChoose={() => (setStyle(kept.recipe!.style), setChoosing(true))}
        onNote={() => void choose()}
      />
    );
  return (
    <Choose
      tab={tab}
      from={from}
      name={note ? saidTitle(note.title, note.label) : undefined}
      style={style}
      onStyle={(id) => (wearStyle(id), setStyle(id))}
      onNote={() => void choose()}
      onKind={(k) => void begin(k)}
      ai={{ ready, busy: ai.busy, wrong: ai.wrong, go: () => void suggest('', true), stop }}
      back={kept.recipe ? { kind: kept.recipe.kind, go: () => setChoosing(false) } : undefined}
    />
  );
}
