// What is on it: the note's parts, to put in another order, call something else or leave out, and each figure to show
// another way. The note keeps its own words and order.

import { useRef, useState } from 'react';
import { figureKind, writeFigure } from '../../../../../shared/figure';
import { figureId, kindOf, orderOf, sayFigure, type FigureBlock, type Made, type Recipe, type Story } from '../../../../../shared/press';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { Pick, Switch, Tool } from '../../kit/parts';
import type { Kept } from './kept';

export type FigureAt = { id: string; block: FigureBlock };
export const figuresOf = (story: Story): Map<string, FigureAt> => new Map(story.parts.flatMap((p) => {
  let n = 0;
  return p.blocks.flatMap((b) => (b.k === 'figure' ? [((id) => [id, { id, block: b }] as const)(figureId(p.id, ++n))] : []));
}));

/** Every way a figure can be shown. */
export function waysOf(f: FigureAt, recipe: Recipe, set: Kept['set']): MenuItem[] {
  const b = f.block;
  const now = recipe.shown?.[f.id] ?? (b.sure < 0.6 ? 'plain' : b.spec.kind);
  const show = (as: Recipe['shown'] extends Record<string, infer K> | undefined ? K : never) => set((r) => ({ ...r, shown: { ...r.shown, [f.id]: as } }));
  return [
    { heading: 'Show it as' },
    ...[...new Set([b.spec.kind, ...b.also])].map((k): MenuItem => ({ label: figureKind(k).name, checked: now === k, run: () => show(k) })),
    { separator: true },
    { label: b.table ? 'A plain table' : 'A plain list', checked: now === 'plain', run: () => show('plain') },
  ];
}

const without = <T,>(m: Record<string, T> | undefined, id: string): Record<string, T> | undefined => {
  const { [id]: _gone, ...rest } = m ?? {};
  return Object.keys(rest).length ? rest : undefined;
};

export function Parts({ story, recipe, made, set, on, onGo }: { story: Story; recipe: Recipe; made: Made | null; set: Kept['set']; on?: string; onGo(page: number): void }) {
  const parts = orderOf(story, kindOf(recipe.kind), recipe);
  const figures = figuresOf(story);
  const [held, setHeld] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const ids = parts.map((p) => p.id);
  const move = (id: string, to: number) => {
    const rest = ids.filter((x) => x !== id);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
    if (rest.join() !== ids.join()) set((r) => ({ ...r, order: rest }));
  };
  const drop = () => {
    if (held && over && held !== over.id) {
      const rest = ids.filter((x) => x !== held);
      move(held, rest.indexOf(over.id) + (over.after ? 1 : 0));
    }
    setHeld(null);
    setOver(null);
  };
  const hide = (id: string, hidden: boolean) => set((r) => ({ ...r, hide: hidden ? [...(r.hide ?? []), id] : r.hide?.filter((x) => x !== id) }));
  return (
    <ol ref={list} className="dn-parts" onDragOver={(e) => held && e.preventDefault()} onDrop={(e) => held && (e.preventDefault(), drop())}>
      {parts.map((p, i) => {
        const off = recipe.hide?.includes(p.id) ?? false;
        const page = made ? made.pages.findIndex((x) => x.parts.includes(p.id)) : -1;
        const name = recipe.heads?.[p.id] ?? p.title;
        const own = p.title || 'Before the first heading';
        const mine = [...figures.values()].filter((f) => f.id.slice(0, f.id.lastIndexOf('.')) === p.id);
        const menu = (): MenuItem[] => [
          { label: 'Put it first', disabled: i === 0, run: () => move(p.id, 0) },
          { label: 'Up one', hotkey: 'Alt+Up', disabled: i === 0, run: () => move(p.id, i - 1) },
          { label: 'Down one', hotkey: 'Alt+Down', disabled: i === parts.length - 1, run: () => move(p.id, i + 1) },
          { label: 'Put it last', disabled: i === parts.length - 1, run: () => move(p.id, parts.length) },
          { separator: true },
          { label: off ? 'Put it back in' : 'Leave it out', run: () => hide(p.id, !off) },
          { label: `Call it “${p.title}” again`, disabled: !recipe.heads?.[p.id], run: () => set((r) => ({ ...r, heads: without(r.heads, p.id) })) },
          { label: 'Leave out everything else', run: () => set((r) => ({ ...r, hide: ids.filter((x) => x !== p.id) })) },
        ];
        return (
          <li
            key={p.id}
            data-off={off || undefined}
            data-on={on === p.id || undefined}
            data-held={held === p.id || undefined}
            data-over={over?.id === p.id && held !== p.id ? (over.after ? 'after' : 'before') : undefined}
            onDragOver={(e) => {
              if (!held) return;
              const r = e.currentTarget.getBoundingClientRect();
              setOver({ id: p.id, after: e.clientY > r.top + r.height / 2 });
            }}
            onKeyDown={(e) => {
              if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
              e.preventDefault();
              e.stopPropagation();
              move(p.id, i + (e.key === 'ArrowUp' ? -1 : 1));
            }}
          >
            <div className="dn-part">
              <span className="dn-grip" draggable title="Drag it to another place" onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', own); setHeld(p.id); }} onDragEnd={() => (setHeld(null), setOver(null))}><Tool icon="grip" name={`Move ${own}: Alt with Up or Down`} tabIndex={0} /></span>
              {p.title ? (
                <textarea rows={1} aria-label={`What “${p.title}” is called on it`} value={name} disabled={off} spellCheck onChange={(e) => { const v = e.target.value.replace(/\n/g, ' '); set((r) => ({ ...r, heads: v.trim() && v !== p.title ? { ...r.heads, [p.id]: v } : without(r.heads, p.id) }), `head-${p.id}`); }} />
              ) : <span className="dn-before">{own}</span>}
              {page >= 0 && !off && <button type="button" className="dn-to" title={`Go to page ${page + 1}`} aria-label={`Go to page ${page + 1}`} onClick={() => onGo(page)}>{page + 1}</button>}
              {!off && !p.blocks.length && parts.some((x) => x.blocks.length) && <span className="dn-bare">Nothing in it yet</span>}
              <Tool icon="more" name={`More for ${own}`} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, menu())} />
              <Switch on={!off} name={`${own} is on it`} onChange={(v) => hide(p.id, !v)} />
            </div>
            {!off && mine.map((f) => {
              const shown = recipe.shown?.[f.id] ?? (f.block.sure < 0.6 ? 'plain' : f.block.spec.kind);
              const says = recipe.says?.[f.id];
              return (
                <div key={f.id} className="dn-figure">
                  <Pick name="Shown as" menu={() => waysOf(f, recipe, set)}>{shown === 'plain' ? (f.block.table ? 'Plain table' : 'Plain list') : figureKind(shown).name}</Pick>
                  {shown !== 'plain' && (
                    <textarea
                      rows={1}
                      aria-label="What it says"
                      placeholder={f.block.spec.title || sayFigure(f.block.spec, p.title) || 'What it shows, in a sentence'}
                      title={writeFigure(f.block.spec).slice(0, 400)}
                      value={says ?? ''}
                      onChange={(e) => { const v = e.target.value.replace(/\n/g, ' '); set((r) => ({ ...r, says: v ? { ...r.says, [f.id]: v } : without(r.says, f.id) }), `says-${f.id}`); }}
                    />
                  )}
                </div>
              );
            })}
          </li>
        );
      })}
    </ol>
  );
}
