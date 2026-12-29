// What is chosen on the map: what it says, and what it is linked to and in which words. With a second one, the way there.

import { useEffect, useMemo, useState } from 'react';
import { changedWords, snippetFor } from '../../../../../shared/notes-list';
import { plainText } from '../../../../../shared/plain-text';
import type { GraphLink } from '../../../../../shared/types';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import type * as W from '../../../state/workspace';
import { Btn, Tool } from '../../kit/parts';
import type { Scene } from '../../map/draw';
import { many } from '../today/say';
import { passage } from '../../../../../shared/words';

/** The line that links each note to this one, whichever of the two it is written in. */
function useLines(id: string, text: string): ReadonlyMap<string, string> {
  const revision = useApp((s) => s.revision);
  const [lines, setLines] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    const own = text.split('\n');
    void Promise.all([window.nv.index.outgoing(id), window.nv.index.backlinks(id)]).then(([out, back]) => {
      if (!live) return;
      const said = [...out.flatMap((l) => (l.resolved && l.line ? [[l.resolved, own[l.line]] as const] : [])), ...back.flatMap((l) => (l.prop ? [] : [[l.source, l.context] as const]))];
      setLines(new Map(said.map(([path, line]) => [path, plainText(line)] as const).filter(([, line]) => line)));
    }, () => undefined);
    return () => void (live = false);
  }, [id, text, revision]);
  return lines;
}

export function Card({ id, to, way, scene, links, sort, onGo, onTo, onClose, onOpen }: { id: string; to: string | null; way: string[] | null; scene: Scene; links: GraphLink[]; sort: { name: string; ink: string }; onGo(id: string): void; onTo(id: string | null): void; onClose(): void; onOpen(id: string, where?: W.Where): void }) {
  const meta = useApp((s) => s.byPath.get(id));
  const [text, setText] = useState('');
  useEffect(() => {
    let live = true;
    if (meta) void window.nv.notes.read(id).then((t) => live && setText(t), () => undefined);
    return () => void (live = false);
  }, [id, meta]);
  const say = useMemo(() => (meta && text ? snippetFor(meta, text) : ''), [meta, text]);
  const lines = useLines(id, text);
  const name = (x: string) => scene.by.get(x)?.lines.join(' ') ?? A.titleOf(x);
  const why = (a: string, b: string) => {
    const l = links.find((x) => (x.source === a && x.target === b) || (x.source === b && x.target === a));
    const r = l?.reasons?.find((x) => !/ links to /.test(x));
    return r ?? (l?.source === a ? 'Linked from here' : 'Links here');
  };
  const near = Array.from(scene.near.get(id) ?? []).toSorted((a, b) => scene.by.get(b)!.weight - scene.by.get(a)!.weight);
  const folder = id.split('/').slice(0, -1).join(' / ');
  return (
    <aside className="m-card d-scroll" aria-label={name(id)}>
      <Tool icon="close" name="Put it away" className="m-close" onClick={onClose} />
      <h2>{name(id)}</h2>
      <p className="m-facts">
        <span className="m-sort"><i style={{ color: sort.ink }} />{sort.name}</span>
        {folder && folder !== sort.name && <span>{folder}</span>}
        {meta && <span>{changedWords(meta.mtime)}</span>}
      </p>
      {to ? (
        <>
          <p className="d-said">{way ? `${many(way.length - 1, true)} ${way.length === 2 ? 'step' : 'steps'} to ${name(to)}.` : `Nothing joins it to ${name(to)}.`}</p>
          {way && (
            <ol className="m-way">
              {way.slice(1).map((x, i) => (
                <li key={x}><button type="button" onClick={() => onOpen(x)}><b>{name(x)}</b><small>{why(way[i], x)}</small></button></li>
              ))}
            </ol>
          )}
          <Btn kind="quiet" onClick={() => onTo(null)}>Back to its links</Btn>
        </>
      ) : (
        <>
          {say && <p className="m-say">{say}</p>}
          <Btn kind="main" onClick={(e) => onOpen(id, A.whereOf(e))}>Open</Btn>
          {near.length > 0 && (
            <>
              <h3>{`${many(near.length, true)} ${near.length === 1 ? 'link' : 'links'}`}</h3>
              <ul>
                {near.slice(0, 40).map((x) => (
                  <li key={x}><button type="button" onClick={() => onGo(x)} onDoubleClick={() => onOpen(x)}><b>{name(x)}</b>{lines.has(x) && lines.get(x) !== say && <q>{passage(lines.get(x)!, 140)}</q>}<small>{why(id, x)}</small></button></li>
                ))}
              </ul>
              <p className="d-said m-hint">Hold Shift and press another note to see the way between them.</p>
            </>
          )}
        </>
      )}
    </aside>
  );
}
