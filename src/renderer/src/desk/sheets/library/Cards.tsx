// The notes as cards: the first picture in each, or its first lines as a small page.

import { useMemo } from 'react';
import { firstPicture, kindIdOf, type NoteSet } from '../../../../../shared/note-shelf';
import { readCover } from '../../../../../shared/note-page';
import type { NoteListRow } from '../../../../../shared/notes-list';
import { Icon } from '../../../components/Icon';
import { openMenu } from '../../../components/Menu';
import { renderMarkdown } from '../../../lib/markdownRender';
import { fileUrl, isImage, resolveFile } from '../../../lib/resolve';
import { saidName } from '../../work/notes';
import { withoutProps } from '../note/changes';
import { walkCards } from '../view/walk';
import { CardFacts } from './Facts';
import { folderOf, type Hand, NameOf, Picker, Pin, whenOf } from './List';
import { textOf } from './words';

/** The first lines of some writing as they stand on its page, small. */
export function SmallPage({ text, from }: { text: string; from: string }) {
  const html = useMemo(() => renderMarkdown(withoutProps(text).trim().split('\n').slice(0, 26).join('\n'), { from, interactive: false }), [text, from]);
  return <div className="lb-small markdown" inert dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A bill or a goal is its facts first; a note is its words. */
const isThing = (r: NoteListRow): boolean => !['note', 'doc', 'daily'].includes(kindIdOf(r));

function Front({ r, big }: { r: NoteListRow; big?: boolean }) {
  const text = textOf(r.path);
  const cover = readCover(r.props?.cover);
  const target = cover?.kind === 'picture' ? cover.path : text === undefined ? null : firstPicture(text);
  const picture = target && resolveFile(target, r.path);
  if (picture && isImage(picture)) return <img src={fileUrl(picture)} alt="" loading="lazy" draggable={false} />;
  const page = withoutProps(text ?? '').trim() ? <SmallPage text={text!} from={r.path} /> : !isThing(r) && <p className="d-said">{text === undefined ? '' : 'Nothing written yet.'}</p>;
  return isThing(r) ? <><CardFacts path={r.path} most={big ? 5 : 3} />{page}</> : page;
}

function Card({ r, hand, big }: { r: NoteListRow; hand: Hand; big?: boolean }) {
  const kind = hand.kind(kindIdOf(r));
  const folder = folderOf(r, hand.within);
  return (
    <div className="lb-card" data-path={r.path} data-on={hand.chosen.has(r.path) || undefined} draggable onDragStart={(e) => hand.lift(e, r)} onPointerEnter={() => hand.near(r)} onFocus={() => hand.near(r)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, hand.menu(r)))}>
      <div className="lb-front" aria-hidden="true"><Front r={r} big={big} /></div>
      <Picker r={r} hand={hand} />
      <Pin r={r} hand={hand} />
      <button type="button" className="lb-open" title={r.path} aria-label={saidName(r)} onClick={(e) => hand.open(e, r)} onAuxClick={(e) => e.button === 1 && hand.open(e, r)}><NameOf r={r} hand={hand} /></button>
      <small><span title={kind.one}><Icon name={kind.icon} size={14} />{folder || kind.one}</span><span>{whenOf(r)}</span></small>
    </div>
  );
}

/** One group runs on from the last, its heading over its first card: a month of two notes leaves no half line blank. */
export function Cards({ sets, hand, big }: { sets: readonly NoteSet[]; hand: Hand; big?: boolean }) {
  return (
    <div className="lb-cards lb-run" data-big={big || undefined} data-picking={hand.chosen.size > 0 || undefined} onKeyDown={walkCards}>
      {sets.map((s) => (
        <ul key={s.id} aria-label={s.label}>
          {s.rows.map((r, i) => (
            <li key={r.path}>
              {!big && i === 0 && <h2 className="d-sub">{s.label}<span className="d-count">{s.rows.length}</span></h2>}
              <Card r={r} hand={hand} big={big} />
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
