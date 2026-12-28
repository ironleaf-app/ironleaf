// What can be made from the ticked sources: a briefing, cards to learn from, a recording. On a clean page each stands
// with what it comes to; once there are answers to read, they stand by name down the side.

import { useState } from 'react';
import { STUDIO, type StudioKind } from '../../../../../shared/notebook';
import { Icon, type IconName } from '../../../components/Icon';
import { openModal } from '../../../state/modals';
import { openBeside } from '../../../state/notebook';
import { showError, toast, useApp } from '../../../state/store';
import { Btn, Part, Row, Rows } from '../../kit/parts';

const ICONS: Record<StudioKind, IconName> = { briefing: 'outline', mindmap: 'canvas', flashcards: 'layers', quiz: 'help', table: 'table', audio: 'audio', slides: 'present', timeline: 'timeline', faq: 'chat', 'study-guide': 'book' };

export const learnFrom = (path: string) => openModal({ kind: 'review-cards', path });

export interface Making {
  now: StudioKind | null;
  make(kind: StudioKind): void;
}

/** One thing is made at a time, wherever on the page it was asked for. */
export function useMaking(folder: string): Making {
  const [now, setNow] = useState<StudioKind | null>(null);
  const make = (kind: StudioKind) => {
    const { label } = STUDIO.find((s) => s.kind === kind)!;
    setNow(kind);
    window.nv.notebook.make(folder, kind).then((path) => toast(`${label} made.`, { label: 'Open', run: () => (kind === 'flashcards' ? learnFrom(path) : openBeside(path)) }), showError).finally(() => setNow(null));
  };
  return { now, make };
}

/** Why nothing can be made just now. That there is no assistant is said once, by the box to ask in. */
const useWhy = (why: string) => useApp((s) => (s.settings?.ai.ready ? why : ''));

export function ToMake({ of: { now, make }, why }: { of: Making; why: string }) {
  const said = useWhy(why);
  return (
    <Part name="Or make something from them">
      <p className="d-said">{said || 'It is kept with your answers, and says where each part of it came from.'}</p>
      <Rows name="What can be made" className="cv-make">
        {STUDIO.map((s) => <Row key={s.kind} lead={<Icon name={ICONS[s.kind]} size={17} />} name={s.label} say={s.words} facts={now === s.kind && 'Making it…'} onOpen={why || now ? undefined : () => make(s.kind)} />)}
      </Rows>
    </Part>
  );
}

export function ToMakeByName({ of: { now, make }, why }: { of: Making; why: string }) {
  const said = useWhy(why);
  return (
    <Part name="Make">
      <p className="cv-make-names">{STUDIO.map((s) => <Btn key={s.kind} kind="quiet" title={s.words} disabled={!!why || !!now} onClick={() => make(s.kind)}>{now === s.kind ? 'Making it…' : s.label}</Btn>)}</p>
      {said && <p className="d-said">{said}</p>}
    </Part>
  );
}
