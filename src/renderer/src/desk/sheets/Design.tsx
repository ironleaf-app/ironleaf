// Design: a note made into something to hand over. Every kind of page Ironleaf can make, drawn with the note's own words
// in the person's own brand before anything is asked of an AI, so it is chosen by sight. The AI then writes it to fit
// (components/DesignDialog.tsx).

import { useEffect, useMemo, useRef, useState } from 'react';
import { DESIGN_KINDS, DESIGN_REFERENCES, PREVIEW, designPreview, designReference, designTheme, type DesignKindInfo, type DesignStartIn } from '../../../../shared/design-doc';
import { exampleOf } from '../../../../shared/design-exemplars';
import { fillFromNote, fillsPage } from '../../../../shared/design-fill';
import { chooseVariant, renderTemplate } from '../../../../shared/design-templates';
import { isPrivatePath } from '../../../../shared/private';
import { pickFile } from '../../components/Pickers';
import { pageLetters } from '../../lib/letters';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { openModal } from '../../state/modals';
import { designInputFor, noteKit } from '../../state/share';
import { getState, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { openBrandKit } from '../../views/assets/insert';
import { Btn, Pick, PickOne, SheetPage } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { saidTitle } from '../work/notes';
import { pageOf } from './design/tab';

type Input = Pick<DesignStartIn, 'content' | 'kit' | 'logos' | 'brandName'>;

/** One kind of page in one style, drawn in a frame that can run nothing. */
function Drawn({ kind, look, from }: { kind: DesignKindInfo; look: string; from: Input }) {
  const box = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0.25);
  const html = useMemo(() => {
    const style = designReference(look);
    const own = fillFromNote(kind, from.content);
    const { fill, content, variant } = fillsPage(own, from.content) ? { fill: own, content: from.content, variant: chooseVariant(kind, own, from.content) } : exampleOf(kind);
    const brandName = from.brandName || (content === from.content ? '' : 'Crumb and Co');
    const layout = renderTemplate(fill, { kind, content, brandName, cover: style?.cover ?? 'band', variant });
    return designPreview({ kind, theme: designTheme(from.kit, style?.id), layout, blocks: content.blocks, logos: from.logos, brandName, title: content.title, foot: content.foot, fonts: pageLetters() });
  }, [kind, look, from]);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setScale(e.contentRect.width / PREVIEW.w));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <span ref={box} className="dn-drawn" aria-hidden="true" style={{ aspectRatio: `${PREVIEW.w} / ${PREVIEW.h}` }}>
      <iframe title={kind.name} srcDoc={html} sandbox="allow-same-origin" scrolling="no" tabIndex={-1} loading="lazy" style={{ width: PREVIEW.w, height: PREVIEW.h, transform: `scale(${scale})` }} />
    </span>
  );
}

export function DesignSheet({ tab }: SheetProps) {
  const path = pageOf(tab);
  const note = useApp((s) => (path ? s.byPath.get(path) : undefined));
  const ready = useApp((s) => s.settings?.ai.ready !== false);
  const kits = useApp((s) => s.revision);
  const [look, setLook] = useState(() => localStorage.getItem('nv-design-look') ?? '');
  const [from, setFrom] = useState<Input | null>(null);
  const style = designReference(look);
  useEffect(() => {
    let live = true;
    const read = async (): Promise<Input> => {
      const input = note ? await designInputFor(note.path, 'report', '').catch(() => null) : null;
      if (input) return input;
      const { kit } = await noteKit('');
      return { content: { ...exampleOf(DESIGN_KINDS[0]).content, blocks: [] }, kit, logos: {}, brandName: kit?.name?.trim() ?? '' };
    };
    void read().then((x) => live && setFrom(x));
    return () => void (live = false);
    // Changed notes and files are read again: the brand is among them.
  }, [note?.path, note?.mtime, kits]);

  const choose = async (): Promise<string | null> => {
    const s = getState();
    const recent = s.notes.filter((n) => !isPrivatePath(n.path)).toSorted((a, b) => b.mtime - a.mtime).map((n) => n.path);
    const got = await pickFile('Which note should it be made from?', recent, (p) => saidTitle(s.byPath.get(p)?.title ?? A.titleOf(p)));
    if (got) setWorkspace((ws) => W.updateTab(ws, tab.id, { path: `design:${got}` }));
    return got;
  };
  const make = async (kind: DesignKindInfo) => {
    const of = note?.path ?? (await choose());
    if (of) openModal({ kind: 'design', path: of, as: kind.id, look });
  };
  const wear = (next: string) => (localStorage.setItem('nv-design-look', next), setLook(next));
  const own = !!note && !!from && fillsPage(fillFromNote(DESIGN_KINDS[0], from.content), from.content);
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Design"
      lede="A note made into something to hand over. Pick a page, and your AI writes it to fit, prints it and checks it over."
      acts={<Btn onClick={openBrandKit}>{from?.kit ? 'Your brand' : 'Set up your brand'}</Btn>}
    >
      {!ready && <p className="dn-need">It needs an AI to write the words. <button type="button" className="d-link" onClick={() => A.openSettings('models')}>Connect one</button></p>}
      <div className="dn-bar">
        <p>
          <span>Made from</span> <Pick name="Which note" menu={() => []} onClick={() => void choose()}>{note ? saidTitle(note.title, note.label) : 'Choose a note'}</Pick>
        </p>
        <PickOne name="Style" value={look} onChange={wear} of={[{ id: '', label: 'Ironleaf’s own' }, ...DESIGN_REFERENCES.map((r) => ({ id: r.id, label: r.name }))]} />
      </div>
      <div className="dn-pages">
        {DESIGN_KINDS.map((k) => (
          <button key={k.id} type="button" onClick={() => void make(k)}>
            {from ? <Drawn kind={k} look={look} from={from} /> : <span className="dn-drawn" style={{ aspectRatio: `${PREVIEW.w} / ${PREVIEW.h}` }} />}
            <b>{k.name}</b>
            <span>{k.line}</span>
          </button>
        ))}
      </div>
      <p className="d-said" data-foot>
        {style?.line ?? 'Serif headlines, a calm column to read, and your brand’s colours.'} {own ? 'Shown with the note’s own words, before the AI has written them to fit.' : note ? 'There isn’t enough in this note to show yet, so these have made-up words.' : 'Shown with made-up words until you choose a note.'}
      </p>
    </SheetPage>
  );
}
