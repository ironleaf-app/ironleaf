// A room's first use (3.1 rooms 2, 9 Dec 2026). An empty room stood as a head, one grey line and a bare half page:
// an empty Family room showed its week of "Free" days, a stray Albums line and a "Home card · Nothing on today" pair
// on one row, and nothing under them. Every room now opens, while it holds nothing, on one full-width band: what the
// room is for in one line, how it fills itself, two to four one-click starters that make real records (the room's
// own forms or lists, never made-up rows), and the catalogue's example record, labelled as an example, so the
// person sees what a kept record looks like. The band runs the page's width in three columns on a wide window and
// folds to two, then one.

import type { CSSProperties } from 'react';
import { moduleInfo, partOn } from '../../../../shared/life-modules';
import { Icon, type IconName } from '../../components/Icon';
import { openSettings } from '../../state/actions';
import { useModules } from '../../state/modules';
import { keyWordsFor } from '../../../../shared/key-protection';

/** Even rows for the room's parts: four or fewer in one row, up to eight in two, more in three. */
export const partCols = (n: number): number => (n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3));

export interface RoomStarter {
  icon: IconName;
  /** The starter's words, as a verb ("Add someone", "Start a reading list"). */
  title: string;
  /** One short line under it: what it makes. */
  line: string;
  run(): void;
}

export function RoomStart({ id, icon, title, line, starters, canEdit = true, example = true }: {
  /** The room's catalogue id (life-modules.ts): its fills line and example come from there. */
  id: string;
  icon: IconName;
  /** What the room is for, in one line. */
  title: string;
  /** What it keeps, one sentence. */
  line?: string;
  starters: RoomStarter[];
  canEdit?: boolean;
  /** Show the catalogue's example record beside the starters. */
  example?: boolean;
}) {
  const info = moduleInfo(id);
  const switches = useModules();
  const ex = example ? info?.example : undefined;
  // What the room keeps (its parts that are on): the rest of the page says what each one does, so a first look
  // reads as the room's map rather than a band over an empty page.
  const parts = (info?.parts ?? []).filter((p) => partOn(switches, id, p.id));
  return (
    // A region, not a <section>: the w3b pages pair their sections two across, and the band must not count as one.
    <div role="region" className={`rs31${ex ? '' : ' no-example'}`} aria-label={`Start ${info?.name ?? 'this room'}`}>
      <div className="rs31-intro">
        <span className="rs31-tile" aria-hidden="true"><Icon name={icon} size={22} /></span>
        <h2 className="rs31-title">{title}</h2>
        {line && <p className="rs31-line">{line}</p>}
        {info?.fills && <p className="rs31-fills"><b>Fills itself.</b> {info.fills}</p>}
      </div>
      <div className="rs31-starts" role="group" aria-label="Ways to start">
        <p className="rs31-kicker">Start with one click</p>
        <div className="rs31-grid">
          {starters.slice(0, 4).map((s, i) => (
            <button key={s.title} type="button" className={`rs31-starter t${i % 4}`} disabled={!canEdit} onClick={s.run} title={canEdit ? undefined : 'This vault is read-only here'}>
              <span className="rs31-starter-ic" aria-hidden="true"><Icon name={s.icon} size={18} /></span>
              <span className="rs31-starter-words">
                <b>{s.title}</b>
                <span>{s.line}</span>
              </span>
              <span className="rs31-starter-go" aria-hidden="true"><Icon name="plus" size={14} /></span>
            </button>
          ))}
        </div>
      </div>
      {ex && (
        <figure className="rs31-example" aria-label="An example record">
          <figcaption>Looks like this <i>example</i></figcaption>
          <b className="rs31-ex-title">{ex.title}</b>
          <ul>{ex.lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </figure>
      )}
      {parts.length > 1 && info && (
        <div className="rs31-parts">
          <div className="rs31-parts-head">
            <p className="rs31-kicker">What {info.name} keeps</p>
            <p className="rs31-kept">{keyWordsFor(info.kept, window.nv.window.platform)}</p>
            <button type="button" className="text-button rs31-parts-set" onClick={() => openSettings('packs', 'current', info.name)}>Choose what it keeps</button>
          </div>
          <ul className="rs31-part-grid" style={{ '--rs-cols': partCols(parts.length) } as CSSProperties}>
            {parts.map((p) => (
              <li key={p.id} className="rs31-part">
                <b>{p.name}</b>
                <span>{p.words}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
