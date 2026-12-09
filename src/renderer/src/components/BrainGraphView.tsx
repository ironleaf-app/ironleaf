// The brain graph (9 Nov 2026; 10 Nov 2026, rings polished and the default, the living graph retired from
// the UI). One rounded brain with the fold down the middle: find a note by name, walk its neighbourhood by
// name with a breadcrumb back, focus a lobe, re-light with a lens, and read what the brain says. The layout
// is shared/brain-graph.ts (placed, deterministic, no simulation); the canvas is lib/brain-engine.ts (the
// still world drawn once, only pulses travelling). The app around the canvas stays in light theme.

import { plural } from '../../../shared/words';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BRAIN_LENSES,
  brainLayout,
  brainLensCount,
  brainLocalLayout,
  brainSearch,
  brainSummary,
  type BrainDesign,
  type BrainLens,
} from '../../../shared/brain-graph';
import {
  LIVING_LEGEND_SHOW,
  livingAreaName,
  livingAreaOf,
  livingLocal,
  livingNeighbours,
  livingProjectOf,
  livingScope,
  orderLivingAreas,
  placeLivingCard,
} from '../../../shared/living-graph';
import type { LineContext } from '../../../shared/types';
import { BrainEngine, graphAreaVar } from '../lib/brain-engine';
import { useGraphData } from '../state/graphData';
import { useApp } from '../state/store';
import { PageError } from './PageStates';
import { isEnterKey } from '../lib/enterKey';
import { Icon } from './Icon';
import '../styles/brain-graph.css';

/** The taken view per graph (the living graph's t69 kept views, carried to rings): the taken camera plus
 *  the legend switches, put back when the same view returns. Untaken views are never kept. Capped. */
interface KeptBrainView { cam: { cx: number; cy: number; k: number }; showRest: boolean; lens: BrainLens; focus: string | null }
// A view's placed model, kept by what places it (t102, 9 Nov 2026): every tab switch re-scoped the whole
// vault and re-laid the neighbourhood, though the same centres return again and again. The same inputs
// place the same model, so a return costs nothing; a new centre, generation or day places again. Capped.
interface BrainModelInputs {
  data: import('../../../shared/types').GraphData;
  settings: { prefs: { templatesFolder?: string; assetsFolder?: string; attachmentsFolder?: string }; dailyFolder?: string } | null | undefined;
  notes: readonly { path: string; mtime: number }[];
  files: readonly { rel: string; mtime: number }[];
  design: BrainDesign;
  showRest: boolean;
  local: boolean | undefined;
  centre: string | null;
  ownNames: readonly string[] | undefined;
  day: number;
  /** The note's own graph: how many steps out (1 to 3, 3.1). */
  depth: number;
}
const keptBrainModels: { inputs: BrainModelInputs; model: ReturnType<typeof buildBrainModel> }[] = [];
function keptBrainModel(inputs: BrainModelInputs): ReturnType<typeof buildBrainModel> {
  const at = keptBrainModels.findIndex(
    (e) =>
      e.inputs.data === inputs.data &&
      e.inputs.settings === inputs.settings &&
      e.inputs.notes === inputs.notes &&
      e.inputs.files === inputs.files &&
      e.inputs.design === inputs.design &&
      e.inputs.showRest === inputs.showRest &&
      e.inputs.local === inputs.local &&
      e.inputs.centre === inputs.centre &&
      e.inputs.ownNames === inputs.ownNames &&
      e.inputs.day === inputs.day &&
      e.inputs.depth === inputs.depth,
  );
  if (at >= 0) {
    const [hit] = keptBrainModels.splice(at, 1);
    keptBrainModels.unshift(hit);
    return hit.model;
  }
  const model = buildBrainModel(inputs);
  keptBrainModels.unshift({ inputs, model });
  while (keptBrainModels.length > 8) keptBrainModels.pop();
  return model;
}
/** Places a view's model from its inputs (pure but for the clock: recency reads the day). */
function buildBrainModel(inputs: BrainModelInputs): {
  layout: ReturnType<typeof brainLayout>;
  summary: string;
  recentTotal: number;
  lensCounts: Map<BrainLens, number>;
} {
  const { data, settings, notes, files, design, showRest, local, centre, ownNames, depth } = inputs;
  const store = {
    templatesFolder: settings?.prefs.templatesFolder,
    assetsFolder: settings?.prefs.assetsFolder,
    attachmentsFolder: settings?.prefs.attachmentsFolder,
    dailyFolder: settings?.dailyFolder ?? 'Daily',
  };
  const scoped = livingScope(data.nodes, data.links, { showRest, store, forceIds: centre ? [centre] : [] });
  const sub = local && centre ? livingLocal(scoped.nodes, scoped.links, centre, depth, ownNames ?? []) : scoped;
  const mtime = new Map<string, number>();
  for (const n of notes) mtime.set(n.path, n.mtime);
  for (const f of files) if (!mtime.has(f.rel)) mtime.set(f.rel, f.mtime);
  const personIds = new Set(data.nodes.filter((n) => n.id.startsWith('People/') || !!n.role).map((n) => n.id));
  const projectIds = new Set(data.nodes.filter((n) => n.id.startsWith('Projects/') || !!n.project).map((n) => n.id));
  const now = Date.now();
  const ins = sub.nodes.map((n) => ({
    id: n.id,
    title: n.title,
    person: personIds.has(n.id),
    project: projectIds.has(n.id) || !!livingProjectOf(n),
    mtime: mtime.get(n.id),
  }));
  const inLinks = sub.links.map((l) => ({ source: l.source, target: l.target }));
  // The note's own small graph centres (t151): the middle with one step round it and a faint second step,
  // coloured as the big graph (its ordered areas pass through, so the same area keeps its colour).
  const layout = local && centre
    ? (() => {
        const counts = new Map<string, number>();
        for (const n of scoped.nodes) counts.set(livingAreaOf(n.id), (counts.get(livingAreaOf(n.id)) ?? 0) + 1);
        return brainLocalLayout(centre, ins, inLinks, now, orderLivingAreas(counts), depth);
      })()
    : brainLayout(ins, inLinks, design, now);
  const recentByArea = new Map<string, number>();
  for (const n of layout.nodes) if (n.recent) recentByArea.set(n.area, (recentByArea.get(n.area) ?? 0) + 1);
  const ordered: [string, number][] = [...recentByArea].sort((a, b) => b[1] - a[1] || livingAreaName(a[0]).localeCompare(livingAreaName(b[0])));
  const recentTotal = ordered.reduce((t, [, c]) => t + c, 0);
  return {
    layout,
    summary: brainSummary({ recentByArea: ordered, recentTotal, looseCount: layout.loose.length }),
    recentTotal,
    lensCounts: new Map(BRAIN_LENSES.map((l) => [l.id, brainLensCount(l.id, layout.nodes)])),
  };
}
const keptBrainViews = new Map<string, KeptBrainView>();
const brainViewKeyOf = (compact: boolean | undefined, local: boolean | undefined, current: string | null): string =>
  `${compact ? 'c' : 'v'}:${local ? 'l' : ''}:${current ?? ''}`;
function keepBrainView(key: string, kept: KeptBrainView): void {
  keptBrainViews.delete(key);
  keptBrainViews.set(key, kept);
  while (keptBrainViews.size > 30) keptBrainViews.delete(keptBrainViews.keys().next().value!);
}

interface BrainGraphViewProps {
  revision: number;
  onOpen(path: string, newTab: boolean, line?: number): void;
  designInit?: BrainDesign;
  /** Kept for the compare page's panels (both lock to their design); the default view is rings, no switcher. */
  lockDesign?: boolean;
  onSummary?(summary: string): void;
  /** Open centred on this note (Ctrl+G or Centre here), with its neighbourhood lit. */
  centre?: string | null;
  onCentre?(id: string): void;
  /** The note's own small graph: scoped to two steps out, no legend over it. */
  compact?: boolean;
  local?: boolean;
  ownNames?: readonly string[];
  /** The note's own graph: steps out from the note, 1 to 3 (3.1, 9 Dec 2026). */
  depth?: number;
}

function ConnectionSources({ first, second, revision, onOpen }: {
  first: string;
  second: string;
  revision: number;
  onOpen: BrainGraphViewProps['onOpen'];
}) {
  const [lines, setLines] = useState<LineContext[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(6);
  useEffect(() => {
    let current = true;
    setLines(null);
    setFailed(false);
    void Promise.all([window.nv.index.backlinks(first), window.nv.index.backlinks(second)]).then(([incoming, outgoing]) => {
      if (!current) return;
      const matches = [...incoming.filter((entry) => entry.source === second), ...outgoing.filter((entry) => entry.source === first)];
      const unique = new Map(matches.map((entry) => [`${entry.source}:${entry.line}`, entry]));
      setLines([...unique.values()].sort((a, b) => a.source.localeCompare(b.source) || a.line - b.line));
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [first, second, revision, attempt]);

  return (
    <div className="bg-source-list" role="group" aria-label="Link passages">
      {failed ? (
        <button type="button" className="bg-source-passage" onClick={() => setAttempt((n) => n + 1)}>Try loading the passages again</button>
      ) : !lines ? (
        <span className="bg-source-status" role="status">Finding the source passages…</span>
      ) : lines.length ? (
        <>
          {lines.slice(0, visible).map((entry) => (
            <button type="button" className="bg-source-passage" key={`${entry.source}:${entry.line}`}
              onClick={(event) => onOpen(entry.source, event.ctrlKey || event.metaKey, entry.line)}>
              <span className="bg-source-label">{entry.sourceTitle} · {entry.prop || `line ${entry.line + 1}`}</span>
              <span>{entry.context.trim().slice(0, 240) || 'Open the source'}</span>
            </button>
          ))}
          {visible < lines.length && (
            <button type="button" className="bg-source-passage" onClick={() => setVisible((n) => n + 6)}>
              Show more passages ({lines.length - visible} left)
            </button>
          )}
        </>
      ) : (
        <span className="bg-source-status">Open either record to view its connections.</span>
      )}
    </div>
  );
}

/** "Changed" in the graph's filter: a slider of windows, all time first. */
const CHANGED_WINDOWS: readonly { days: number; words: string }[] = [
  { days: 0, words: 'Any time' },
  { days: 365, words: 'This year' },
  { days: 180, words: 'Last 6 months' },
  { days: 90, words: 'Last 3 months' },
  { days: 30, words: 'This month' },
  { days: 14, words: 'Last 2 weeks' },
  { days: 7, words: 'This week' },
  { days: 1, words: 'Today' },
];

export function BrainGraphView({ revision, onOpen, designInit = 'rings', onSummary, centre = null, onCentre, compact, local, ownNames, depth = 2 }: BrainGraphViewProps) {
  const { data, failed, reload } = useGraphData(revision);
  const settings = useApp((s) => s.settings);
  const notes = useApp((s) => s.notes);
  const files = useApp((s) => s.files);
  const design = designInit;
  const viewKey = brainViewKeyOf(compact, local, centre);
  const [lens, setLens] = useState<BrainLens>(() => keptBrainViews.get(viewKey)?.lens ?? 'all');
  const [focus, setFocus] = useState<string | null>(() => keptBrainViews.get(viewKey)?.focus ?? null);
  const [allAreas, setAllAreas] = useState(false);
  const [showRest, setShowRest] = useState(() => keptBrainViews.get(viewKey)?.showRest ?? false);
  const [showLoose, setShowLoose] = useState(false);
  const [tag, setTag] = useState('');
  const [changed, setChanged] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [allNeighbours, setAllNeighbours] = useState(false);
  const [sourcePair, setSourcePair] = useState<{ from: string; to: string } | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [cardPos, setCardPos] = useState<{ left: number; top: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BrainEngine | null>(null);
  const openRef = useRef(onOpen);
  const centreRef = useRef(onCentre);
  const trailRef = useRef(trail);
  openRef.current = onOpen;
  centreRef.current = onCentre;
  trailRef.current = trail;
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;
  const showRestRef = useRef(showRest);
  showRestRef.current = showRest;
  const lensRef = useRef(lens);
  lensRef.current = lens;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const restoredRef = useRef(false);

  const model = useMemo(() => {
    if (!data) return null;
    return keptBrainModel({
      data,
      settings,
      notes,
      files,
      design,
      showRest,
      local,
      centre,
      ownNames,
      day: Math.floor(Date.now() / 86400000),
      depth: Math.min(3, Math.max(1, Math.round(depth))),
    });
  }, [data, settings, notes, files, design, showRest, local, centre, ownNames, depth]);

  useEffect(() => {
    if (model && onSummary) onSummary(model.summary);
  }, [model, onSummary]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new BrainEngine(canvas, liveRef.current, {
      compact: !!compact,
      onOpen: (id, newTab) => openRef.current(id, newTab),
      onSelect: (id) => {
        setSelectedId(id);
        setAllNeighbours(false);
        if (id) setTrail((t) => (t[t.length - 1] === id ? t : [...t, id]));
        if (!id) setTrail([]);
      },
      onCentre: centreRef.current ? (id) => centreRef.current?.(id) : undefined,
    });
    engineRef.current = engine;
    (window as unknown as { __nvBrainGraph?: { snapshot(): unknown } }).__nvBrainGraph = { snapshot: () => engine.snapshot() };
    return () => {
      const s = engine.snapshot() as unknown as { taken: boolean; cam: { cx: number; cy: number; k: number } };
      if (s.taken) keepBrainView(viewKeyRef.current, { cam: { ...s.cam }, showRest: showRestRef.current, lens: lensRef.current, focus: focusRef.current });
      engineRef.current = null;
      engine.destroy();
      if ((window as unknown as { __nvBrainGraph?: unknown }).__nvBrainGraph) delete (window as unknown as { __nvBrainGraph?: unknown }).__nvBrainGraph;
    };
  }, [compact]);

  useEffect(() => {
    if (model) {
      engineRef.current?.setLayout(model.layout.nodes, model.layout.curves, model.layout.lobes, model.layout.looseAt);
      engineRef.current?.setCentre(centre);
    }
    if (model && !restoredRef.current) {
      restoredRef.current = true;
      const kept = keptBrainViews.get(viewKey);
      if (kept && engineRef.current) engineRef.current.restoreCamera(kept.cam);
    }
  }, [model, centre]);
  useEffect(() => {
    engineRef.current?.setLens(lens);
  }, [lens, model]);
  useEffect(() => {
    engineRef.current?.setShowLoose(showLoose);
  }, [showLoose, model]);

  // The filter (3.1, 9 Dec 2026): a tag and a changed-since window light their notes, the rest step back.
  const tagsById = useMemo(() => new Map((data?.nodes ?? []).map((n) => [n.id, n.tags ?? []])), [data]);
  const tagList = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of model?.layout.nodes ?? []) {
      if (n.loose && !showLoose) continue;
      for (const t of tagsById.get(n.id) ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60);
  }, [model, tagsById, showLoose]);
  const filterIds = useMemo(() => {
    const days = CHANGED_WINDOWS[changed]?.days ?? 0;
    if (!model || (!tag && !days)) return null;
    const mtimes = new Map<string, number>();
    if (days) for (const n of notes) mtimes.set(n.path, n.mtime);
    const since = Date.now() - days * 86400000;
    const want = tag.toLowerCase();
    const out = new Set<string>();
    for (const n of model.layout.nodes) {
      if (want && !(tagsById.get(n.id) ?? []).some((t) => t.toLowerCase() === want || t.toLowerCase().startsWith(`${want}/`))) continue;
      if (days && (mtimes.get(n.id) ?? 0) < since) continue;
      out.add(n.id);
    }
    return out;
  }, [model, tag, changed, notes, tagsById]);
  useEffect(() => {
    engineRef.current?.setFilter(filterIds);
  }, [filterIds, model]);
  useEffect(() => {
    engineRef.current?.setFocus(focus);
    engineRef.current?.refreshOverlays();
  }, [focus, model, allAreas]);
  useEffect(() => {
    if (canvasRef.current) canvasRef.current.dataset.design = design;
  }, [design]);

  // A new centre clears the card: the view reframed under it, so the card would sit on a stale point.
  useEffect(() => {
    setSelectedId(null);
    setTrail([]);
  }, [centre]);

  // The card follows the selected point as the camera moves.
  // The note's own small graph keeps no card (t151): one click opens, so nothing follows.
  useEffect(() => {
    if (!selectedId || compact) {
      setCardPos(null);
      return;
    }
    let raf = 0;
    let cur: { left: number; top: number } | null = null;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const anchor = engineRef.current?.cardAnchor(selectedId);
      if (!anchor) return;
      const box = cardRef.current?.getBoundingClientRect();
      const next = placeLivingCard(anchor.point, box?.width ?? 240, box?.height ?? 200, anchor.width, anchor.height, 220, anchor.label);
      if (!cur || cur.left !== next.left || cur.top !== next.top) {
        cur = next;
        setCardPos(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [selectedId, compact]);

  const titles = useMemo(() => (model?.layout.nodes ?? []).map((n) => ({ id: n.id, title: n.title })), [model]);
  const hits = useMemo(() => brainSearch(titles, query), [titles, query]);
  const byId = useMemo(() => new Map((model?.layout.nodes ?? []).map((n) => [n.id, n])), [model]);
  const cardNode = selectedId ? byId.get(selectedId) : undefined;
  const neighbours = useMemo(() => {
    if (!selectedId || !model) return [];
    const reasonsByNeighbour = new Map<string, Set<string>>();
    const writtenLinks = new Set<string>();
    for (const link of data?.links ?? []) {
      if (link.source !== selectedId && link.target !== selectedId) continue;
      const other = link.source === selectedId ? link.target : link.source;
      const neighbour = byId.get(other);
      if (!neighbour) continue;
      if (link.kind === 'link' || link.kinds?.includes('link')) writtenLinks.add(other);
      const reasons = reasonsByNeighbour.get(other) ?? new Set<string>();
      for (const reason of link.reasons ?? []) {
        if (cardNode && neighbour.title === cardNode.title && reason === `${neighbour.title} links to ${cardNode.title}`) reasons.add('Written link');
        else if (reason === `${neighbour.title} links to ${cardNode?.title}`) reasons.add('Links to this note');
        else if (reason === `${cardNode?.title} links to ${neighbour.title}`) reasons.add('Linked from this note');
        else reasons.add(reason);
      }
      if (!link.reasons?.length && link.kind === 'link') {
        reasons.add(link.source === selectedId ? 'Linked from this note' : 'Links to this note');
      }
      reasonsByNeighbour.set(other, reasons);
    }
    return livingNeighbours(selectedId, model.layout.curves).flatMap((id) => {
      const node = byId.get(id);
      return node ? [{ ...node, reasons: [...(reasonsByNeighbour.get(id) ?? [])], written: writtenLinks.has(id) }] : [];
    }).sort((a, b) => a.title.localeCompare(b.title, undefined, {numeric: true}));
  }, [selectedId, model, byId, data, cardNode]);
  const lobes = useMemo(() => [...(model?.layout.lobes ?? [])].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), [model]);
  const shownLobes = allAreas ? lobes : lobes.slice(0, LIVING_LEGEND_SHOW);
  const looseCount = model?.layout.loose.length ?? 0;

  const go = (id: string) => {
    setTrail((t) => (t[t.length - 1] === id ? t : [...t, id]));
    engineRef.current?.searchGo(id);
  };
  const walk = (id: string) => {
    setTrail((t) => (t[t.length - 1] === id ? t : [...t, id]));
    engineRef.current?.walkTo(id);
  };
  const back = () => {
    const t = trailRef.current;
    if (t.length <= 1) {
      engineRef.current?.select(null);
      return;
    }
    const next = t.slice(0, -1);
    setTrail(next);
    engineRef.current?.walkTo(next[next.length - 1]);
  };
  const toggleFocus = (area: string) => setFocus((f) => (f === area ? null : area));

  return (
    <div className={`bg${compact ? ' compact' : ''}`}>
      <canvas
        ref={canvasRef}
        className="bg-canvas"
        tabIndex={0}
        role="application"
        data-design={design}
        aria-label={model ? `Graph of ${plural(model.layout.nodes.length, 'note')}. Arrow keys walk between linked notes, Enter opens.` : 'Graph'}
      />
      <div ref={liveRef} className="bg-live" aria-live="polite" />
      {!compact && model && lobes.length > 0 && (
        <div className="bg-legend" role="group" aria-label="Areas in the graph">
          <div className="bg-head">Areas</div>
          <div className="bg-area-list">
            {shownLobes.map((l) => (
              <button
                key={l.area}
                type="button"
                className={`bg-row${focus === l.area ? ' is-on' : ''}`}
                aria-pressed={focus === l.area}
                title={focus === l.area ? 'Back to the whole graph' : `Zoom into ${l.name}`}
                onClick={() => toggleFocus(l.area)}
              >
                <span className="bg-dot" style={{ background: graphAreaVar(l.colour) }} aria-hidden="true" />
                <span className="bg-name">{l.name}</span>
                <span className="bg-count">{l.count}</span>
              </button>
            ))}
          </div>
          {lobes.length > LIVING_LEGEND_SHOW && (
            <button className="bg-more" type="button" aria-expanded={allAreas} onClick={() => setAllAreas((show) => !show)}>
              {allAreas ? 'Show fewer areas' : `Show all ${plural(lobes.length, 'area')}`}
            </button>
          )}
          {looseCount > 0 && (
            <button
              type="button"
              className={`bg-row bg-loose${focus === 'loose' ? ' is-on' : ''}`}
              aria-pressed={focus === 'loose'}
              title="See the notes not linked to anything"
              onClick={() => toggleFocus('loose')}
            >
              <span className="bg-dot is-hollow" aria-hidden="true" />
              <span className="bg-name">Loose thoughts</span>
              <span className="bg-count">{looseCount}</span>
            </button>
          )}
          {focus && (
            <button type="button" className="bg-whole" onClick={() => setFocus(null)}>
              Whole graph
            </button>
          )}
          <div className="bg-filter" role="group" aria-label="Filter the graph">
            <div className="bg-head">
              Filter
              {filterIds && <span className="bg-filter-count">{plural(filterIds.size, 'match', 'matches')}</span>}
            </div>
            <label className="bg-field">
              <span className="bg-field-name">Tag</span>
              <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Only notes with this tag">
                <option value="">Any tag</option>
                {tagList.map(([t, c]) => (
                  <option key={t} value={t}>#{t} ({c})</option>
                ))}
              </select>
            </label>
            <label className="bg-field">
              <span className="bg-field-name">Changed</span>
              <span className="bg-when">{CHANGED_WINDOWS[changed].words}</span>
              <input
                type="range"
                min={0}
                max={CHANGED_WINDOWS.length - 1}
                step={1}
                value={changed}
                onChange={(e) => setChanged(Number(e.target.value))}
                aria-label="Only notes changed in this window"
                aria-valuetext={CHANGED_WINDOWS[changed].words}
              />
            </label>
            {(tag || changed > 0) && (
              <button type="button" className="bg-whole" onClick={() => { setTag(''); setChanged(0); }}>
                Clear the filter
              </button>
            )}
          </div>
          <label className="bg-rest">
            <input type="checkbox" className="switch" checked={showRest} onChange={(e) => setShowRest(e.target.checked)} />
            <span>Show everything</span>
          </label>
          <label className="bg-rest bg-unlinked">
            <input type="checkbox" className="switch" checked={showLoose} onChange={(e) => setShowLoose(e.target.checked)} />
            <span>Show unlinked notes</span>
          </label>
        </div>
      )}
      {!compact && model && (
        <div className="bg-find" role="search">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (isEnterKey(e) && hits.length) {
                e.preventDefault();
                go(hits[0].id);
                setQuery('');
              } else if (e.key === 'Escape') {
                setQuery('');
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Find a note"
            aria-label="Find a note in the graph"
          />
          {query.trim().length >= 2 && (
            <div className="bg-hits" role="listbox" aria-label="Matching notes">
              {hits.length === 0 && <div className="bg-nohit">No note by that name. Try part of one.</div>}
              {hits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  role="option"
                  aria-selected="false"
                  className="bg-hit"
                  onClick={() => {
                    go(h.id);
                    setQuery('');
                  }}
                >
                  <span className="bg-hit-title">{h.title}</span>
                  <span className="bg-hit-area">{livingAreaName(livingAreaOf(h.id))}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!compact && model && (
        <div className="bg-lenses seg" role="tablist" aria-label="Lenses">
          {BRAIN_LENSES.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={lens === l.id}
              className={lens === l.id ? 'on' : ''}
              title={l.id === 'recent' ? 'Touched this week' : l.label}
              onClick={() => setLens(l.id)}
            >
              {l.id === 'recent' ? 'Recent' : l.label}
            </button>
          ))}
        </div>
      )}
      {cardNode && !compact && (
        <div
          ref={cardRef}
          className="bg-card"
          role="group"
          aria-label={cardNode.title}
          style={cardPos ? { left: cardPos.left, top: cardPos.top } : { visibility: 'hidden' as const }}
        >
          <div className="bg-card-title">{cardNode.title}</div>
          <div className="bg-card-sub">{cardNode.name} · {plural(cardNode.degree, 'link')}</div>
          {trail.length > 1 && (
            <div className="bg-trail" aria-label="Walk">
              <button type="button" className="bg-back" onClick={back}>Back</button>
              <span className="bg-trail-words">{trail.slice(-3).map((id) => byId.get(id)?.title ?? id).join(' › ')}</span>
            </div>
          )}
          {neighbours.length > 0 && (
            <div className="bg-neighbours" role="group" aria-label="Linked notes">
              {(allNeighbours ? neighbours : neighbours.slice(0, 8)).map((n) => {
                const sourcesOpen = sourcePair?.from === cardNode.id && sourcePair.to === n.id;
                return (
                  <div key={n.id}>
                    <div className="bg-neighbour-row">
                      <button type="button" className="bg-neighbour" onClick={() => walk(n.id)} title={`Walk to ${n.title}`}>
                        <span className="bg-dot" style={{ background: graphAreaVar(n.colour) }} aria-hidden="true" />
                        <span className="bg-connection">
                          <span className="bg-name">{n.title}</span>
                          {n.reasons.length > 0 && <span className="bg-reasons">{n.reasons.join(' · ')}</span>}
                        </span>
                      </button>
                      {n.written && (
                        <button type="button" className="bg-show-source" aria-expanded={sourcesOpen} aria-label={`Link passages for ${n.title}`}
                          title="Show link passages" onClick={() => setSourcePair(sourcesOpen ? null : { from: cardNode.id, to: n.id })}>
                          <Icon name="link" size={14} />
                        </button>
                      )}
                    </div>
                    {sourcesOpen && <ConnectionSources first={cardNode.id} second={n.id} revision={revision} onOpen={onOpen} />}
                  </div>
                );
              })}
            </div>
          )}
          {neighbours.length > 8 && (
            <button type="button" className="bg-more-connections" aria-expanded={allNeighbours} onClick={() => setAllNeighbours((show) => !show)}>
                {allNeighbours ? 'Show fewer' : `Show all ${plural(neighbours.length, 'connection')}`}
            </button>
          )}
          <div className="bg-card-actions">
            <button type="button" className="bg-card-open" onClick={(e) => openRef.current(cardNode.id, e.ctrlKey || e.metaKey)}>Open</button>
            {centreRef.current ? <button type="button" className="bg-card-centre" onClick={() => centreRef.current?.(cardNode.id)}>Centre here</button> : null}
          </div>
        </div>
      )}
      {!data && (failed
        ? <div className="bg-note"><PageError title="Couldn't load the graph" explainer="The connections are still there. They just wouldn't load." retry={reload} /></div>
        : <p className="bg-empty">Loading the graph…</p>)}
      {data && model && model.layout.nodes.length === 0 && (
        <p className="bg-empty">Nothing to show yet. Notes with links will sit here.</p>
      )}
    </div>
  );
}
