// The map: every note where it belongs, near what it links to, in the colour of its area or its kind. Press a line of the
// key and only those stay lit. Point at a note for its links, press it for what they are, press again to open it. Choose
// two and it shows the way between them.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { fitsKey, inksOf, type Keyed, type KeyPicks, type KeyShelf, keySums, NO_KEYS } from '../../../../shared/map-key';
import type { GraphLink, GraphNode, NoteMeta } from '../../../../shared/types';
import { openMenu, type MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { useGraphData } from '../../state/graphData';
import { fileMenu } from '../../state/menus';
import { getState, showError, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { ViewHeader } from '../../views/ViewHeader';
import type { SheetProps } from '../sheet';
import type { OnShelf } from '../kit/figures';
import { openNoPage } from '../../parts/find/NoPage';
import { Btn, Find, None, Pick, Tool, Wait } from '../kit/parts';
import { LEADING, NAME, namePlaces, surveyed, wrap, type Drawn, type Scene } from '../map/draw';
import { layMap, route, type MapLayout, type Place } from '../map/lay';
import { Stage } from '../map/stage';
import { saidTitle } from '../work/notes';
import { type Choice, ShelfAside, ShelfBar } from './library/Shelves';
import { Card } from './map/Card';
import { savePicture } from './map/picture';
import { type By, useSorting } from './map/sorts';
import { many } from './today/say';
import { keep, kept as keptAs } from './view/book';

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
const BYS: Record<By, string> = { area: 'Colour by area', kind: 'Colour by kind' };
/** The mark each sort of thing is drawn with, for the key. */
const SHAPE: Record<Drawn['kind'], OnShelf['shape']> = { note: 'dot', project: undefined, person: 'ring', day: 'bar', file: 'dot', missing: 'dash' };
const SHAPE_WORDS: Partial<Record<Drawn['kind'], string>> = { project: 'A project', person: 'A person or organisation', day: 'A day', missing: 'Not written yet' };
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
        return { id: n.id, ...named(saidTitle(n.title, meta?.label)), kind: kindOf(n, meta), weight: near.get(n.id)?.size ?? 0, age: days < 8 ? 0 : days < 92 ? 1 : 2, late: n.health === 'off track' || n.health === 'at risk', tags: n.tags };
      });
      const owner = new Map(nodes.map((n) => [n.id, n.owner]));
      const layout: MapLayout = layMap(notes.map((n) => ({ id: n.id, w: n.w, h: n.lines.length * LEADING, owner: owner.get(n.id) })), lines, was.at, was.pins);
      const by = new Map(notes.map((n) => [n.id, n]));
      const heads = new Set<string>();
      const names = layout.regions.map((r) => {
        if (!r.hub) return r.ids.length ? 'On their own' : '';
        // A project gives its country its name, if it is anything like the heart of it.
        const hub = by.get(r.hub)!;
        const project = r.ids.map((id) => by.get(id)!).filter((n) => n.kind === 'project').sort((a, b) => b.weight - a.weight)[0];
        const head = project && project.weight * 2.2 >= hub.weight ? project : hub;
        heads.add(head.id);
        return head.lines.join(' ');
      });
      keepPlaces(layout.at, was.pins);
      const where = namePlaces(pen ?? document.createElement('canvas').getContext('2d')!, notes, layout, names, getComputedStyle(document.documentElement).getPropertyValue('--head'), Math.max(500, innerWidth - 560), Math.max(320, innerHeight - 280));
      setScene({ notes, by, lines, near, layout, land: surveyed(notes, layout, where), names, heads, places: where });
    });
    return () => void (live = false);
  }, [data, byPath, show]);
  const moved = (id: string) =>
    void places().then(({ pins }) => {
      if (!scene) return;
      keepPlaces(scene.layout.at, new Set([...pins, id]));
      setScene({ ...scene, land: surveyed(scene.notes, scene.layout, scene.places) });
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
  const [picks, setPicks] = useState<KeyPicks>(NO_KEYS);
  const [asked, setAsked] = useState<By | null>(() => keptAs<By | null>('nv-map-by', null));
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
  const about = tab.path && scene?.by.has(tab.path) ? tab.path : null;
  useEffect(() => {
    if (!about || !scene) return;
    choose(about);
    stage.current?.see([about, ...(scene.near.get(about) ?? [])], false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [about, !!scene]);

  // ── The key ──
  const sorting = useSorting();
  const drawn = useMemo(() => scene?.notes ?? [], [scene]);
  // By area where most of them are in one; else by what they are.
  const inAreas = useMemo(() => drawn.filter((n) => sorting.area.of(n)).length, [drawn, sorting]);
  const by: By = !inAreas ? 'kind' : (asked ?? (inAreas * 2 >= drawn.length ? 'area' : 'kind'));
  const { of, name, own } = sorting[by];
  const keyed = useMemo(() => drawn.map((n): Keyed => ({ id: n.id, sort: of(n), tags: n.tags })), [drawn, of]);
  const inks = useMemo(() => inksOf(keySums(keyed, 'sort', NO_KEYS).filter((s) => s.id).map((s) => ({ id: s.id, own: own(s.id) }))), [keyed, own]);
  useEffect(() => stage.current?.tint(new Map(keyed.flatMap((n) => (inks.has(n.sort) ? [[n.id, inks.get(n.sort)!] as const] : [])))), [keyed, inks]);

  const way = useMemo(() => (scene && on && to ? route(scene.lines, on, to) : null), [scene, on, to]);
  const also = useMemo(() => {
    if (!hits && !since) return undefined;
    const from = Date.now() - since * 864e5;
    const byPath = getState().byPath;
    return (n: Keyed) => (!hits || hits.has(n.id)) && (!since || (byPath.get(n.id)?.mtime ?? 0) >= from);
  }, [hits, since]);
  const found = useMemo(() => (also || picks.sort.length || picks.tag.length ? new Set(keyed.filter((n) => fitsKey(n, picks) && (!also || also(n))).map((n) => n.id)) : null), [keyed, picks, also]);
  useEffect(() => stage.current?.mark({ on: scene && on && scene.by.has(on) ? on : null, route: way, found }), [scene, on, way, found]);
  useEffect(() => {
    if (way) stage.current?.see(way);
  }, [way]);
  useEffect(() => {
    if (query || picks !== NO_KEYS) choose(null);
  }, [query, picks]);
  useEffect(() => stage.current?.only(found), [found]);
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
  const inkOf = (sort: string) => (inks.has(sort) ? `var(--m-${inks.get(sort)})` : 'var(--ink-4)');
  const written = new Map(drawn.flatMap((n) => n.tags.map((t) => [t.toLowerCase(), t] as const)));
  const kindBy = new Map(keyed.map((k, i) => [k.sort, drawn[i].kind]));
  const shelf = (id: KeyShelf, words: [many: string, one: string], line: (id: string) => Omit<OnShelf, 'id' | 'n' | 'name'> & { name: string }): Choice => {
    const sums = keySums(keyed, id, picks, also);
    return { id, many: words[0], one: words[1], of: sums.map((s) => ({ id: s.id, n: s.n, ...line(s.id) })), top: sums[0]?.all, value: picks[id], onChange: (next) => setPicks({ ...picks, [id]: next }) };
  };
  const key = [
    shelf('sort', by === 'area' ? ['Areas', 'Area'] : ['Kinds', 'Kind'], (id) => ({ name: name(id), mark: inkOf(id), shape: by === 'area' ? 'dot' : SHAPE[kindBy.get(id) ?? 'note'] })),
    shelf('tag', ['Tags', 'Tag'], (id) => ({ name: written.get(id) ?? id, menu: () => [{ label: 'Open the tag’s page', icon: 'tag', run: () => A.openTag(written.get(id) ?? id) }] })),
  ].filter((s) => s.of.length > (s.id === 'sort' ? 1 : 0));
  const shapes = (Object.keys(SHAPE_WORDS) as Drawn['kind'][]).filter((k) => drawn.some((n) => n.kind === k));
  const showAll = () => (setQuery(''), setSince(0), setPicks(NO_KEYS));
  const menu = (): MenuItem[] => [
    { label: 'Lay it out afresh', icon: 'refresh', run: () => ((kept = Promise.resolve(NOWHERE)), setShow({ ...show }), stage.current?.home()) },
    { label: 'Save as a picture', icon: 'image', run: () => savePicture(canvas.current, Array.from(inks, ([sort, ink]) => ({ name: name(sort), ink: stage.current?.inks[ink] ?? '' }))) },
    { label: 'Subjects with no page…', icon: 'search', run: openNoPage },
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
            {!scene ? '' : count < 3 ? 'It draws itself as your notes link to each other.' : found ? <>{`${found.size ? many(found.size, true) : 'None'} of ${count.toLocaleString('en-AU')} notes.`} <button type="button" className="d-link" onClick={showAll}>Show them all</button></> : <>{`${many(count, true)} notes in ${many(land)} ${land === 1 ? 'group' : 'groups'}.`} {alone && <button type="button" className="d-link" onClick={() => stage.current?.see(alone.ids)}>{`${many(alone.ids.length, true)} ${alone.ids.length === 1 ? 'is' : 'are'} linked to nothing.`}</button>}</>}
          </p>
          <span className="d-gap" />
          <Find value={query} onChange={setQuery} placeholder="Find on the map" box={find} onDown={() => canvas.current?.focus()} />
          {count >= 3 && <ShelfBar of={key.filter((s) => s.id === 'tag')} />}
          {inAreas > 0 && count >= 3 && <Pick name="How it is coloured" menu={() => (Object.keys(BYS) as By[]).map((id) => ({ label: BYS[id], checked: id === by, run: () => (setAsked(id), keep('nv-map-by', id), setPicks({ ...picks, sort: [] })) }))}>{BYS[by]}</Pick>}
          <Pick name="Changed" menu={() => SINCE.map(([label, days]) => ({ label, icon: since === days ? 'check' : undefined, run: () => setSince(days) }))}>{SINCE.find(([, d]) => d === since)![0]}</Pick>
          <Pick name="What it shows" menu={() => showing.map(([k, label]) => ({ label, icon: show[k] ? 'check' : undefined, run: () => set({ ...show, [k]: !show[k] }) }))}>Show</Pick>
        </header>
        <div className="m-body" data-key={count >= 3 || undefined}>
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
          {scene && on && scene.by.has(on) && <Card key={on} id={on} to={to} way={way} scene={scene} links={links} sort={{ name: name(of(scene.by.get(on)!)), ink: inkOf(of(scene.by.get(on)!)) }} onGo={choose} onTo={setTo} onClose={() => (choose(null), canvas.current?.focus())} onOpen={open} />}
          {count >= 3 && key[0]?.id === 'sort' && (
            <div className="m-strip" role="group" aria-label={key[0].many}>
              {key[0].of.filter((s) => inks.has(s.id)).map((s) => <button key={s.id} type="button" aria-pressed={picks.sort.includes(s.id)} title={`${s.name}: ${s.n}`} onClick={() => key[0].onChange(picks.sort.includes(s.id) ? picks.sort.filter((x) => x !== s.id) : [...picks.sort, s.id])}><i data-shape={s.shape} style={{ color: s.mark }} />{s.name}</button>)}
            </div>
          )}
          {found && !found.size && <p className="m-said d-said" role="status">Nothing on the map for that.</p>}
        </div>
        {count >= 3 && (
          <ShelfAside
            name="The key to the map"
            of={key}
            foot={
              <ul className="m-marks">
                {by === 'area' && shapes.map((k) => <li key={k}><i data-shape={SHAPE[k]} />{SHAPE_WORDS[k]}</li>)}
                {drawn.some((n) => n.late) && <li><i data-late />Late, or at risk</li>}
                <li>A name fades as its note goes unchanged.</li>
              </ul>
            }
          />
        )}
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
