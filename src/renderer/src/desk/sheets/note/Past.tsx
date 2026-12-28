// How a note used to read. Every version kept lies along one line, oldest at the left and now at the right: move along
// it and the page goes back with you, in its own type, with what has changed since marked where it stands.

import { useEffect, useMemo, useRef, useState } from 'react';
import { authorWords } from '../../../../../shared/versions';
import type { Snapshot } from '../../../../../shared/types';
import { hydrate } from '../../../lib/hydrate';
import { renderMarkdown } from '../../../lib/markdownRender';
import { showError, toast } from '../../../state/store';
import { Btn, None, Switch, Wait } from '../../kit/parts';
import { showMarks, weave, withoutProps } from './changes';

const clock = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
const year = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

export function whenWords(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  const at = clock.format(d);
  if (days === 0) return `Today, ${at}`;
  if (days === 1) return `Yesterday, ${at}`;
  return `${d.getFullYear() === now.getFullYear() ? day.format(d) : year.format(d)}, ${at}`;
}

interface Props {
  path: string;
  title: string;
  now: string;
  canEdit: boolean;
  onPut(text: string): void;
  onClose(): void;
}

export function Past({ path, title, now, canEdit, onPut, onClose }: Props) {
  /** Oldest first, so later is further right. */
  const [kept, setKept] = useState<Snapshot[] | null>(null);
  const [at, setAt] = useState(0);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [marks, setMarks] = useState(true);
  const body = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    window.nv.recovery.versions(path).then(
      (v) => {
        if (!alive) return;
        const list = v.toSorted((a, b) => a.time - b.time);
        setKept(list);
        // The newest copy is usually the page as it stands: start one back, where there is something to see.
        setAt(Math.max(0, list.length - 2));
        requestAnimationFrame(() => range.current?.focus());
      },
      (err) => {
        showError(err);
        if (alive) setKept([]);
      },
    );
    return () => {
      alive = false;
    };
  }, [path]);

  const shown = kept?.[at];
  useEffect(() => {
    if (!kept || !shown) return;
    let alive = true;
    // The one asked for first, then its neighbours, so stepping along never waits.
    void (async () => {
      for (const v of [shown, kept[at - 1], kept[at + 1]]) {
        if (!v || texts[v.id] !== undefined) continue;
        const t = await window.nv.recovery.read(path, v.id).catch(() => null);
        if (!alive) return;
        if (t !== null) setTexts((m) => ({ ...m, [v.id]: t }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [kept, at, path]); // eslint-disable-line react-hooks/exhaustive-deps -- texts only grows

  const then = shown ? texts[shown.id] : undefined;
  const page = useMemo(() => {
    if (then === undefined) return null;
    const bare = (t: string) => {
      const h = /^\s*#\s+(.+?)\s*(?:\r?\n|$)/.exec(t);
      return h && h[1].trim().toLowerCase() === title.trim().toLowerCase() ? t.slice(h[0].length) : t;
    };
    const old = bare(withoutProps(then));
    if (!marks) return { html: renderMarkdown(old, { from: path, interactive: false }), out: 0, put: 0 };
    const both = weave(old, bare(withoutProps(now)));
    return { ...both, html: showMarks(renderMarkdown(both.text, { from: path, interactive: false })) };
  }, [then, now, marks, path, title]);
  useEffect(() => {
    if (body.current && page) void hydrate(body.current);
  }, [page]);

  const put = () => {
    if (!shown || then === undefined) return;
    const before = now;
    onPut(then);
    onClose();
    toast(`“${title}” reads as it did ${whenWords(shown.time).toLowerCase()}.`, { label: 'Undo', run: () => onPut(before) });
  };

  if (!kept) return <Wait lines={6} />;
  if (!kept.length)
    return (
      <div className="d-page">
        <None title="No earlier versions yet" act={<Btn kind="main" onClick={onClose}>Back to the note</Btn>}>A copy is kept as you write and each time anything else changes this note, so there will be one to go back to soon.</None>
      </div>
    );
  const same = !!page && marks && page.out === 0 && page.put === 0;
  const who = authorWords(shown?.by);
  return (
    <div
      className="n-past"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="n-past-page d-scroll">
        <div className="reading-page">
          <h1 className="d-title n-title">{title}</h1>
          {page ? <div ref={body} className="markdown reading-body" dangerouslySetInnerHTML={{ __html: page.html }} /> : <Wait lines={5} />}
        </div>
      </div>
      <div className="n-past-line">
        <p>
          <b>{shown && whenWords(shown.time)}</b>
          <span>{shown?.from === 'git' ? (shown.message ?? 'From the backup') : who}</span>
          <span>{same ? 'The same as now' : page && marks ? 'Struck out has gone since, underlined is new' : ''}</span>
        </p>
        <div className="n-past-track">
          <input ref={range} type="range" min={0} max={kept.length - 1} step={1} value={at} aria-label="Go back through this note" aria-valuetext={shown ? `${whenWords(shown.time)}, ${who}` : undefined} onChange={(e) => setAt(Number(e.target.value))} />
          <span className="n-past-ticks" aria-hidden="true">
            {kept.map((v, i) => {
              const first = i === 0 || new Date(kept[i - 1].time).toDateString() !== new Date(v.time).toDateString();
              return <i key={v.id} data-day={first || undefined} data-on={i === at || undefined} />;
            })}
          </span>
        </div>
        <div className="n-past-acts">
          <label><Switch on={marks} name="Mark what changed since" onChange={setMarks} /> What changed since</label>
          <span className="d-head-gap" />
          <Btn kind="quiet" onClick={onClose}>Back to now</Btn>
          {canEdit && <Btn kind="main" disabled={then === undefined || then === now} onClick={put}>Put this one back</Btn>}
        </div>
      </div>
    </div>
  );
}
