// Choosing one of the files kept here, from anywhere: a note's "Picture from assets", a logo in the brand kit. The keys
// move over the wall while you type, and Enter chooses.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { filterAssets, isPicture, type AssetEntry, type AssetKind } from '../../../../shared/assets';
import { Btn, Find, None, PickOne, Slip, Wait } from '../../desk/kit/parts';
import { Art, bareName, KINDS } from '../../desk/sheets/assets/Art';
import { reloadAssets, useAssets } from './store';

interface Ask {
  title: string;
  pictures: boolean;
  resolve(a: AssetEntry | null): void;
}
let current: Ask | null = null;
const listeners = new Set<() => void>();
const say = (next: Ask | null) => ((current = next), listeners.forEach((fn) => fn()));

/** The file chosen, or null. */
export function pickAsset({ title = 'Put in a picture or a file', pictures = false }: { title?: string; pictures?: boolean } = {}): Promise<AssetEntry | null> {
  current?.resolve(null);
  void reloadAssets();
  return new Promise((resolve) => say({ title, pictures, resolve }));
}
function answer(a: AssetEntry | null): void {
  const ask = current;
  say(null);
  ask?.resolve(a);
}

const MOST = 240;

function Choosing({ ask }: { ask: Ask }) {
  const listing = useAssets((s) => s.listing);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<AssetKind | 'all'>('all');
  const [at, setAt] = useState(0);
  const wall = useRef<HTMLDivElement>(null);
  const all = useMemo(() => (listing?.assets ?? []).filter((a) => !ask.pictures || isPicture(a.name)), [listing, ask]);
  const some = useMemo(() => filterAssets(all, { query, kind }, 'recent').slice(0, MOST), [all, query, kind]);
  const kinds = KINDS.filter((k) => all.some((a) => a.kind === k.id));
  useEffect(() => setAt(0), [query, kind]);
  useEffect(() => void wall.current?.children[at]?.scrollIntoView({ block: 'nearest' }), [at]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('[role=radiogroup]')) return;
    const wide = wall.current ? getComputedStyle(wall.current).gridTemplateColumns.split(' ').length : 1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide }[e.key];
    if (step) setAt((i) => Math.max(0, Math.min(some.length - 1, i + step)));
    else if (e.key === 'Enter' && some[at]) answer(some[at]);
    else return;
    e.preventDefault();
  };
  return (
    <Slip wide name={ask.title} onClose={() => answer(null)}>
      <div className="d-slip-in" onKeyDown={onKeyDown}>
        <h2>{ask.title}</h2>
        <div className="d-bar sl-bar">
          <Find autoFocus value={query} onChange={setQuery} placeholder="Find by name or tag" />
          {kinds.length > 1 && <PickOne<AssetKind | 'all'> name="Which files" value={kind} onChange={setKind} of={[{ id: 'all', label: 'All' }, ...kinds.map((k) => ({ id: k.id, label: k.many }))]} />}
        </div>
        {!listing ? <Wait name="Reading your files" /> : !some.length ? (
          <None title={all.length ? `Nothing is called “${query}”.` : `No ${ask.pictures ? 'pictures' : 'files'} yet.`}>{!all.length && 'Add them on the Files and pictures page, and they’re here to use.'}</None>
        ) : (
          <div ref={wall} className="pl-wall sl-wall" role="listbox" aria-label="Files">
            {some.map((a, i) => (
              <button key={a.path} type="button" role="option" className="pl-print" aria-selected={i === at} aria-current={i === at || undefined} tabIndex={-1} title={a.name} onPointerEnter={() => setAt(i)} onClick={() => answer(a)}>
                <Art a={a} />
                <b>{bareName(a.name)}</b>
              </button>
            ))}
          </div>
        )}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={() => answer(null)}>Cancel</Btn>
          <Btn kind="main" disabled={!some[at]} onClick={() => answer(some[at])}>Use {some[at] ? `“${bareName(some[at].name)}”` : 'it'}</Btn>
        </div>
      </div>
    </Slip>
  );
}

export function AssetPickerHost() {
  const ask = useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => current);
  return ask && <Choosing ask={ask} />;
}
