// The map: every note where it belongs, near what it links to, with its name. Point at one for its links, press it for
// what they are, press again to open it. Choose two and it shows the way between them.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { changedWords, snippetFor } from '../../../../shared/notes-list';
import type { GraphLink, GraphNode, NoteMeta } from '../../../../shared/types';
import { openMenu, type MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { useGraphData } from '../../state/graphData';
import { fileMenu } from '../../state/menus';
import { getState, showError, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { ViewHeader } from '../../views/ViewHeader';
import type { SheetProps } from '../sheet';
import { Btn, Find, None, Pick, Tool, Wait } from '../kit/parts';
import { LEADING, NAME, surveyed, wrap, type Drawn, type Scene } from '../map/draw';
import { layMap, route, type MapLayout, type Place } from '../map/lay';
import { Stage } from '../map/stage';
import { saidTitle } from '../work/notes';
import { many } from './today/say';

/** What the map shows beside plain notes. */
interface Show {
  days: boolean;
  people: boolean;
  files: boolean;
  missing: boolean;
  /** Notes linked to nothing. */
  alone: boolean;
  hidden: boolean;
}
const SHOW: Show = { days: true, people: true, files: false, missing: false, alone: true, hidden: false };
const SHOW_WORDS: Record<keyof Show, string> = { days: 'Days', people: 'People and organisations', files: 'Files', missing: 'Notes not written yet', alone: 'Notes linked to nothing', hidden: 'Templates and hidden folders' };
const SINCE: [string, number][] = [['Any time', 0], ['This week', 7], ['This month', 31], ['This year', 366]];

const readShow = (): Show => {
  try {
    return { ...SHOW, ...(JSON.parse(localStorage.getItem('d-map-show') ?? '{}') as Partial<Show>) };
  } catch {
    return SHOW;
  }
};

const isDay = (n: GraphNode) => /^\d{4}-\d{2}-\d{2}$/.test(n.title) || /^\d{4}-W\d{2}$/.test(n.title);
const kindOf = (n: GraphNode, meta?: NoteMeta): Drawn['kind'] => {
  if (n.kind === 'missing') return 'missing';
  if (n.kind === 'file') return 'file';
  if (n.project) return 'project';
  if (isDay(n)) return 'day';
  const type = String(meta?.props?.type ?? '');
  return type === 'person' || type === 'organisation' ? 'person' : 'note';
};

let pen: CanvasRenderingContext2D | null = null;
/** A name in lines, and how wide it stands. */
function named(name: string): { lines: string[]; w: number } {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `600 ${NAME}px ${getComputedStyle(document.documentElement).getPropertyValue('--head')}`;
  const lines = wrap(pen, name, 176);
  return { lines, w: Math.ceil(Math.max(...lines.map((l) => pen!.measureText(l).width))) };
}

interface Kept {
  at: Record<string, [number, number]>;
  /** The notes someone moved by hand. */
  pins?: string[];
}
interface Stood {
  at: ReadonlyMap<string, Place>;
  pins: ReadonlySet<string>;
}
const NOWHERE: Stood = { at: new Map(), pins: new Set() };
/** Where things stood last time, read once. */
let kept: Promise<Stood> | null = null;
const places = () => (kept ??= window.nv.state.load<{ map?: Kept }>('graph').then((s) => ({ at: new Map(Object.entries(s?.map?.at ?? {}).map(([id, [x, y]]) => [id, { x, y }])), pins: new Set(s?.map?.pins) }), () => NOWHERE));
let saving: ReturnType<typeof setTimeout> | undefined;
function keepPlaces(at: ReadonlyMap<string, Place>, pins: ReadonlySet<string>): void {
  kept = Promise.resolve({ at: new Map(at), pins });
  clearTimeout(saving);
  saving = setTimeout(() => {
    void window.nv.state.load<Record<string, unknown>>('graph').catch(() => null).then((s) => window.nv.state.save('graph', { ...(s ?? {}), map: { at: Object.fromEntries([...at].map(([id, p]) => [id, [Math.round(p.x), Math.round(p.y)]])), pins: [...pins].filter((id) => at.has(id)) } satisfies Kept })).catch(() => undefined);
  }, 900);
}

function useScene(show: Show): { scene: Scene | null; links: GraphLink[]; failed: boolean; reload(): void; moved(id: string): void } {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const { data, failed, reload } = useGraphData(useDeferredValue(revision));
  const [scene, setScene] = useState<Scene | null>(null);
  const links = useMemo(() => data?.links ?? [], [data]);
  useEffect(() => {
    if (!data) return;
    let live = true;
    void Promise.all([places(), document.fonts.ready]).then(([was]) => {
      if (!live) return;
      const now = Date.now();
      const ok = (n: GraphNode): boolean => {
        if (n.kind === 'tag') return false;
        if ((n.template || n.quiet) && !show.hidden) return false;
        const kind = kindOf(n, byPath.get(n.id));
        return kind === 'day' ? show.days : kind === 'person' ? show.people : kind === 'file' ? show.files : kind === 'missing' ? show.missing : true;
      };
      const every = data.nodes.filter(ok);
      const has = new Set(every.map((n) => n.id));
      const lines = data.links.filter((l) => has.has(l.source) && has.has(l.target) && l.source !== l.target).map((l) => ({ a: l.source, b: l.target, strength: l.strength ?? 1 }));
      const near = new Map<string, Set<string>>();
      for (const l of lines) {
        near.set(l.a, (near.get(l.a) ?? new Set()).add(l.b));
        near.set(l.b, (near.get(l.b) ?? new Set()).add(l.a));
      }
      const nodes = show.alone ? every : every.filter((n) => near.has(n.id));
      const notes: Drawn[] = nodes.map((n) => {
        const meta = byPath.get(n.id);
        const days = meta ? (now - meta.mtime) / 864e5 : 400;
        return { id: n.id, ...named(saidTitle(n.title, meta?.label)), kind: kindOf(n, meta), weight: near.get(n.id)?.size ?? 0, age: days < 8 ? 0 : days < 92 ? 1 : 2, late: n.health === 'off track' || n.health === 'at risk' };
      });
      const owner = new Map(nodes.map((n) => [n.id, n.owner]));
      const layout: MapLayout = layMap(notes.map((n) => ({ id: n.id, w: n.w, h: n.lines.length * LEADING, owner: owner.get(n.id) })), lines, was.at, was.pins);
      const by = new Map(notes.map((n) => [n.id, n]));
      const names = layout.regions.map((r) => {
        if (!r.hub) return r.ids.length ? 'On their own' : '';
        // A project gives its country its name, if it is anything like the heart of it.
        const hub = by.get(r.hub)!;
        const project = r.ids.map((id) => by.get(id)!).filter((n) => n.kind === 'project').sort((a, b) => b.weight - a.weight)[0];
        return (project && project.weight * 2.2 >= hub.weight ? project : hub).lines.join(' ');
      });
      keepPlaces(layout.at, was.pins);
      setScene({ notes, by, lines, near, layout, land: surveyed(notes, layout), names });
    });
    return () => void (live = false);
  }, [data, byPath, show]);
  const moved = (id: string) =>
    void places().then(({ pins }) => {
      if (!scene) return;
      keepPlaces(scene.layout.at, new Set([...pins, id]));
      setScene({ ...scene, land: surveyed(scene.notes, scene.layout) });
    });
  return { scene, links, failed, reload, moved };
}

export function MapSheet({ tab }: SheetProps) {
  const [show, setShow] = useState(readShow);
  const { scene, links, failed, reload, moved } = useScene(show);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const find = useRef<HTMLInputElement>(null);
  const [on, setOn] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [since, setSince] = useState(0);
  const hits = useHits(query);
  const chosen = useRef(on);
  chosen.current = on;
  const put = useRef(moved);
  put.current = moved;

  const open = (id: string, where: W.Where = 'current') => void A.openPath(id, { where });
  const choose = (id: string | null) => {
    setOn(id);
    setTo(null);
  };

  useEffect(() => {
    if (!canvas.current) return;
    const s = new Stage(canvas.current, {
      onChoose: (id, second) => {
        if (id && second && chosen.current && id !== chosen.current) setTo(id);
        else choose(id);
      },
      onOpen: (id, beside) => open(id, beside ? 'tab' : 'current'),
      onMenu: (id, e) => openMenu(e, [{ label: 'Open', icon: 'file', run: () => open(id) }, { label: chosen.current && chosen.current !== id ? 'The way here from what is chosen' : 'Show its links', icon: 'link', run: () => (chosen.current && chosen.current !== id ? setTo(id) : choose(id)) }, { separator: true }, ...fileMenu(id)]),
      onMoved: (id) => put.current(id),
    });
    stage.current = s;
    return () => {
      s.dispose();
      stage.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!scene]);
  useEffect(() => void (scene && stage.current?.set(scene)), [scene]);

  // Opened on a note: the map comes to it.
  const asked = tab.path && scene?.by.has(tab.path) ? tab.path : null;
  useEffect(() => {
    if (!asked || !scene) return;
    choose(asked);
    stage.current?.see([asked, ...(scene.near.get(asked) ?? [])], false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, !!scene]);

  const way = useMemo(() => (scene && on && to ? route(scene.lines, on, to) : null), [scene, on, to]);
  const found = useMemo(() => {
    if (!scene || (!hits && !since)) return null;
    const from = Date.now() - since * 864e5;
    const byPath = getState().byPath;
    return new Set(scene.notes.filter((n) => (!hits || hits.has(n.id)) && (!since || (byPath.get(n.id)?.mtime ?? 0) >= from)).map((n) => n.id));
  }, [scene, hits, since]);
  useEffect(() => stage.current?.mark({ on: scene && on && scene.by.has(on) ? on : null, route: way, found }), [scene, on, way, found]);
  useEffect(() => {
    if (way) stage.current?.see(way);
  }, [way]);
  useEffect(() => {
    if (query) choose(null);
  }, [query]);
  useEffect(() => {
    if (found?.size && found.size < 40) stage.current?.see(found);
  }, [found]);
  // The card takes the right-hand side (the foot, on a narrow sheet), so what is chosen moves out from under it.
  useEffect(() => {
    const wide = canvas.current?.clientWidth ?? 0;
    stage.current?.beside(on && wide >= 640 ? Math.min(340, wide * 0.46) : 0);
    if (on && on !== tab.path) stage.current?.bring(on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  const alone = scene?.layout.regions.find((r) => !r.hub);
  const count = scene?.notes.length ?? 0;
  const land = scene ? scene.layout.regions.length - (alone ? 1 : 0) : 0;
  const set = (next: Show) => {
    setShow(next);
    try {
      localStorage.setItem('d-map-show', JSON.stringify(next));
    } catch {
      // Remembering is a convenience.
    }
  };
  const showing = Object.entries(SHOW_WORDS) as [keyof Show, string][];
  const menu = (): MenuItem[] => [
    { label: 'Lay it out afresh', icon: 'refresh', run: () => ((kept = Promise.resolve(NOWHERE)), setShow({ ...show }), stage.current?.home()) },
    { label: 'Save as a picture', icon: 'image', run: () => void savePicture(canvas.current) },
  ];

  return (
    <>
      <ViewHeader tab={tab} menu={menu} hideName>
        <Tool icon="fit" name="Show all of it" onClick={() => (choose(null), stage.current?.home())} />
      </ViewHeader>
      <div className="d-fill m-page">
        <header className="m-top">
          <h1 className="d-title" tabIndex={-1}>Map</h1>
          <p className="d-lede">
            {!scene ? '' : count < 3 ? 'It draws itself as your notes link to each other.' : <>{`${many(count, true)} notes in ${many(land)} ${land === 1 ? 'group' : 'groups'}.`} {alone && <button type="button" className="d-link" onClick={() => stage.current?.see(alone.ids)}>{`${many(alone.ids.length, true)} ${alone.ids.length === 1 ? 'is' : 'are'} linked to nothing.`}</button>}</>}
          </p>
          <span className="d-gap" />
          <Find value={query} onChange={setQuery} placeholder="Find on the map" box={find} onDown={() => canvas.current?.focus()} />
          <Pick name="Changed" menu={() => SINCE.map(([label, days]) => ({ label, icon: since === days ? 'check' : undefined, run: () => setSince(days) }))}>{SINCE.find(([, d]) => d === since)![0]}</Pick>
          <Pick name="What it shows" menu={() => showing.map(([k, label]) => ({ label, icon: show[k] ? 'check' : undefined, run: () => set({ ...show, [k]: !show[k] }) }))}>Show</Pick>
        </header>
        <div className="m-field" data-busy={!scene || undefined}>
          {failed ? (
            <None title="The map couldn’t be read." act={<Btn onClick={reload}>Try again</Btn>} />
          ) : !scene ? (
            <Wait name="Drawing the map" />
          ) : count < 3 ? (
            <None title="Not much to draw yet.">Write [[ in a note to link it to another. Three linked notes make the first country.</None>
          ) : (
            <canvas
              ref={canvas}
              tabIndex={0}
              role="application"
              aria-label={`Map of ${count} notes. Arrow keys go from note to note, Enter opens one, plus and minus come closer and go back, 0 shows all of it.`}
              onKeyDown={(e) => {
                if (e.key !== '/') return;
                e.preventDefault();
                find.current?.focus();
              }}
            />
          )}
          {scene && count >= 3 && (
            <div className="m-zoom" role="group" aria-label="How close">
              <Tool icon="plus" name="Closer" onClick={() => stage.current?.closer(1.5)} />
              <Tool icon="minus" name="Further back" onClick={() => stage.current?.closer(1 / 1.5)} />
            </div>
          )}
          {scene && on && scene.by.has(on) && <Card key={on} id={on} to={to} way={way} scene={scene} links={links} onGo={choose} onTo={setTo} onClose={() => (choose(null), canvas.current?.focus())} onOpen={open} />}
          {found && !found.size && <p className="m-said d-said" role="status">Nothing on the map for that.</p>}
        </div>
      </div>
    </>
  );
}

/** Notes that hold the words, by name or anywhere in them. */
function useHits(query: string): ReadonlySet<string> | null {
  const [hits, setHits] = useState<ReadonlySet<string> | null>(null);
  const typed = query.trim();
  useEffect(() => {
    if (typed.length < 2) return setHits(null);
    let live = true;
    const t = setTimeout(() => void window.nv.index.search(typed).then((r) => live && setHits(new Set(r.map((h) => h.path))), showError), 160);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [typed]);
  return hits;
}

/** What is chosen: what it says, and what it is linked to and why. With a second one, the way there. */
function Card({ id, to, way, scene, links, onGo, onTo, onClose, onOpen }: { id: string; to: string | null; way: string[] | null; scene: Scene; links: GraphLink[]; onGo(id: string): void; onTo(id: string | null): void; onClose(): void; onOpen(id: string, where?: W.Where): void }) {
  const meta = useApp((s) => s.byPath.get(id));
  const [say, setSay] = useState('');
  useEffect(() => {
    let live = true;
    if (meta) void window.nv.notes.read(id).then((text) => live && setSay(snippetFor(meta, text)), () => undefined);
    return () => void (live = false);
  }, [id, meta]);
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
      <p className="m-facts">{[folder, meta && changedWords(meta.mtime)].filter(Boolean).map((f) => <span key={f as string}>{f}</span>)}</p>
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
                  <li key={x}><button type="button" onClick={() => onGo(x)} onDoubleClick={() => onOpen(x)}><b>{name(x)}</b><small>{why(id, x)}</small></button></li>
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

async function savePicture(canvas: HTMLCanvasElement | null): Promise<void> {
  if (!canvas) return;
  const flat = document.createElement('canvas');
  flat.width = canvas.width;
  flat.height = canvas.height;
  const ctx = flat.getContext('2d')!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sheet');
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(canvas, 0, 0);
  const a = document.createElement('a');
  a.href = flat.toDataURL('image/png');
  a.download = 'Map of my notes.png';
  a.click();
}
