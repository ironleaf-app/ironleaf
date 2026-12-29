// A project's life played over the whole window. The same drawing, with the same run (play.ts), is what is saved as a web
// page, so what is sent is what was seen.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { placeOn, railOf, type Film, type Scene } from '../../../../shared/project-ways/film';
import { fullDay } from '../../../../shared/noticed/say';
import { Icon } from '../../components/Icon';
import { Btn, Tool } from '../../desk/kit/parts';
import { fileUrl, resolveAny } from '../../lib/resolve';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import { filmPage } from './filmPage';
import { play } from './play';

export function FilmSlip({ with: given, onClose }: SlipOf) {
  const film = given as Film;
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;
  // A picture that isn't in the notes any more takes its scene with it.
  const f = useMemo(() => {
    let at = 0;
    const scenes = film.scenes.filter((s) => !s.pic || resolveAny(s.pic.target, s.pic.from)).map((s) => { const x = { ...s, at }; at = Math.round((at + s.secs) * 10) / 10; return x; });
    return { ...film, scenes, secs: at };
  }, [film]);
  const rail = useMemo(() => railOf(f), [f]);

  useEffect(() => {
    const el = box.current!;
    const back = document.activeElement;
    // In the top layer nothing on the desk can cover or bend it.
    el.showPopover();
    stage.current!.focus();
    const run = play(stage.current!, matchMedia('(prefers-reduced-motion: reduce)').matches);
    return () => { run.stop(); if (back instanceof HTMLElement) back.focus(); };
  }, []);

  const go = (from: NonNullable<Scene['from']>) => { onClose(); void (from.line === undefined ? A.openPath(from.path, { where: 'current' }) : A.openAtLine(from.path, from.line, 'current')); };
  const save = async () => {
    setSaving(true);
    try {
      const to = await window.nv.ways.film(`${f.name}, as it was built`, await filmPage(stage.current!, f.name));
      if (to) toast('Saved. It opens in any browser, on its own.', { label: 'Show the file', run: () => void window.nv.ways.show(to).catch(showError) });
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const words = (said: string, from: Scene['from']) => (from ? <button type="button" data-go title="Open where it is written" onClick={() => go(from)}>{said}</button> : said);
  return (
    <div ref={box} popover="manual" className="x-film-room" role="dialog" aria-label={`${f.name}, as it was built`} onKeyDown={(e) => { if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), close.current()); }}>
      <div ref={stage} className="x-film" data-secs={f.secs} tabIndex={-1}>
        <div className="x-film-scenes" aria-live="polite">
          {f.scenes.map((s, i) => (
            <section key={i} className="x-film-scene" data-at={s.at} data-is={s.is} data-till={s.day} data-x={placeOn(f, s.day).toFixed(4)}>
              {s.pic && <img className="x-film-pic" src={fileUrl(resolveAny(s.pic.target, s.pic.from)!)} alt={s.words} />}
              <div className="x-film-said">
                <p className="x-film-over">{s.over}{s.is !== 'title' && s.is !== 'end' && <span>{fullDay(s.day, s.day)}</span>}</p>
                {s.is === 'title' ? <h1 data-long={s.words.length > 44 || undefined}>{s.words}</h1> : s.words && <h2 data-long={s.words.length > 70 || undefined}>{words(s.words, s.from)}</h2>}
                {s.lines && <ul className="x-film-done">{s.lines.map((l, n) => <li key={n} style={{ '--i': n } as CSSProperties}><svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" /></svg><span>{words(l.words, l.from)}</span></li>)}</ul>}
                {s.say && <p className="x-film-say">{s.say}</p>}
              </div>
            </section>
          ))}
        </div>
        <div className="x-film-foot">
          {f.people.length > 0 && <p className="x-film-who">{f.people.slice(0, 14).map((x) => <span key={x.name} data-day={x.day}>{x.name}</span>)}</p>}
          <div className="x-film-rail" aria-hidden="true" style={{ '--most': rail.most, '--n': rail.cols.length } as CSSProperties}>
            <div className="x-film-cols">{rail.cols.map((c) => <span key={c.from}>{c.done.map((d, n) => <i key={n} data-day={d.day} title={d.words} />)}</span>)}</div>
            <div className="x-film-now"><i /></div>
            <div className="x-film-months">{rail.months.map((m) => <span key={m.at} style={{ left: `${m.at * 100}%` }}>{m.name}</span>)}</div>
          </div>
          <div className="x-film-keys">
            <button type="button" data-back aria-label="The one before" title="The one before (left arrow)"><Icon name="back" size={16} /></button>
            <button type="button" data-play aria-label="Pause"><span className="x-film-play"><Icon name="play" size={16} /></span><span className="x-film-pause"><Icon name="pause" size={16} /></span></button>
            <button type="button" data-next aria-label="The next one" title="The next one (right arrow)"><Icon name="forward" size={16} /></button>
            <input type="range" min={0} max={f.secs} step={0.1} defaultValue={0} aria-label="Where it is" />
            <span data-said>0:00</span>
          </div>
        </div>
      </div>
      <div className="x-film-acts">
        <Btn kind="quiet" disabled={saving} title="One file that plays in any browser. It holds the words and pictures you see here, and nothing else" onClick={() => void save()}>Save as a web page</Btn>
        <Tool icon="close" name="Close (Esc)" onClick={onClose} />
      </div>
    </div>
  );
}
