// A dashboard on a big screen: the page alone, kept up to date, going round the others if asked. The controls come with the
// pointer or a key and leave again; Escape goes back.

import { useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_DASH_FILTERS, readDashboardV2, type DashboardV2, type ShowModeSettings } from '../../../../../shared/dash-widgets';
import { readBoardText } from '../../../../../shared/project-canvas';
import * as A from '../../../state/actions';
import { useDashSnapshot } from '../../../state/dashState';
import { useApp } from '../../../state/store';
import { None, Pick, Tool, Wait } from '../../kit/parts';
import { useViewFile } from '../view/useViewFile';
import { Pieces } from './Pieces';
import { readReport, savedDashboards } from './saved';

const FRESH = [[0, 'Kept as it is'], [30, 'Fresh every 30 seconds'], [60, 'Fresh every minute'], [300, 'Fresh every 5 minutes']] as const;
const NEXT = [[0, 'Stays on this one'], [15, 'Next after 15 seconds'], [30, 'Next after 30 seconds'], [60, 'Next after a minute'], [120, 'Next after 2 minutes']] as const;

export function Show({ first, v2, onKeep, onClose }: { first: string; v2: DashboardV2; onKeep(next: ShowModeSettings): void; onClose(): void }) {
  const files = useApp((s) => s.files);
  const [all, setAll] = useState([first]);
  // Only the ones made of pieces can be shown, so those are the ones it goes round.
  useEffect(() => {
    let on = true;
    const paths = savedDashboards(files).map((f) => f.rel);
    void Promise.all(paths.map(readReport)).then((read) => on && setAll(paths.filter((p, i) => read[i] || p === first)));
    return () => void (on = false);
  }, [files, first]);
  const [path, setPath] = useState(first);
  const [fresh, setFresh] = useState(v2.showMode?.refreshSec ?? 60);
  const [turn, setTurn] = useState(v2.showMode?.rotate ? v2.showMode.rotateSec ?? 30 : 0);
  const [tick, setTick] = useState(0);
  const [awake, setAwake] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const step = (by: number) => setPath((p) => all[(all.indexOf(p) + by + all.length) % all.length] ?? p);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = box.current!;
    // In the top layer nothing on the desk can cover or bend it, and menus still open over it.
    el.showPopover();
    el.focus();
    void document.documentElement.requestFullscreen?.().catch(() => {});
    return () => void (document.fullscreenElement && document.exitFullscreen().catch(() => {}));
  }, []);
  useEffect(() => {
    if (!fresh) return;
    const id = setInterval(() => setTick((n) => n + 1), fresh * 1000);
    return () => clearInterval(id);
  }, [fresh]);
  useEffect(() => {
    if (!turn || all.length < 2) return;
    const id = setInterval(() => step(1), turn * 1000);
    return () => clearInterval(id);
  }, [turn, all, path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!awake) return;
    const id = setTimeout(() => setAwake(false), 3500);
    return () => clearTimeout(id);
  }, [awake, tick]);
  const keep = (more: { fresh?: number; turn?: number }) => {
    const [f, t] = [more.fresh ?? fresh, more.turn ?? turn];
    setFresh(f);
    setTurn(t);
    onKeep({ refreshSec: f, rotate: t > 0, rotateSec: t || 30 });
  };

  return (
    <div
      ref={box}
      popover="manual"
      tabIndex={-1}
      className="rc rc-show"
      role="dialog"
      aria-label={A.titleOf(path)}
      data-awake={awake || undefined}
      onPointerMove={() => setAwake(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        setAwake(true);
        if (e.key === 'Escape') close.current();
        else if (e.key === 'ArrowRight' && all.length > 1) step(1);
        else if (e.key === 'ArrowLeft' && all.length > 1) step(-1);
      }}
    >
      <header className="d-bar">
        <h1>{A.titleOf(path)}</h1>
        <span className="d-gap" />
        <Pick name="How fresh" menu={() => FRESH.map(([n, label]) => ({ label, checked: fresh === n, run: () => keep({ fresh: n }) }))}>{FRESH.find(([n]) => n === fresh)?.[1] ?? `Fresh every ${fresh} seconds`}</Pick>
        {all.length > 1 && (
          <>
            <Pick name="Going round" menu={() => NEXT.map(([n, label]) => ({ label, checked: turn === n, run: () => keep({ turn: n }) }))}>{NEXT.find(([n]) => n === turn)?.[1] ?? `Next after ${turn} seconds`}</Pick>
            <Tool icon="back" name="The one before" onClick={() => step(-1)} />
            <Tool icon="forward" name="The next one" onClick={() => step(1)} />
          </>
        )}
        <Tool icon="close" name="Back to the desk" onClick={onClose} />
      </header>
      <Shown key={path} path={path} tick={tick} />
    </div>
  );
}

function Shown({ path, tick }: { path: string; tick: number }) {
  const { text, failed } = useViewFile(path);
  const v2 = useMemo(() => (text ? readDashboardV2(readBoardText(text).board) : null), [text]);
  const widgets = v2?.widgets ?? [];
  const { snapshot, cache, loading, refresh } = useDashSnapshot(useMemo(() => widgets.flatMap((w) => w.data?.viewPath ?? []), [v2]), tick); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed || (text !== null && !v2)) return <None title="This one can’t be shown here">Open it on the desk and make it a report page first.</None>;
  if (loading) return <Wait lines={9} name="Counting it up" />;
  return <Pieces widgets={widgets} from={path} snapshot={snapshot} cache={cache} filters={v2?.filters ?? EMPTY_DASH_FILTERS} onFound={() => {}} onChanged={refresh} />;
}
