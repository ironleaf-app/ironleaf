// Down the side of a notebook: what it reads (ticked ones count), and under it what has been kept or made from them.

import { useState } from 'react';
import type { NotebookOutput, NotebookSource, NotebookState } from '../../../../../main/notebook';
import { extractMindMapConcepts, isImageSourcePath, isSourcePath, NOTEBOOK_FOLDER, STUDIO, type StudioKind } from '../../../../../shared/notebook';
import { isAudioSourcePath } from '../../../../../shared/notebook-sources';
import { plural } from '../../../../../shared/words';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { pickFile } from '../../../components/Pickers';
import { whenAgo } from '../../../lib/projectLook';
import * as A from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { addUrlSource, indexDroppedAudioSource, openBeside, openFrom, toggleAudioBriefing, useAudioPlayer } from '../../../state/notebook';
import { getState, showError, toast, useApp } from '../../../state/store';
import { Btn, Find, None, Part, Row, Rows, Tick, Tool } from '../../kit/parts';

type Change = (next: NotebookState) => void;
const kindOf = (p: string): NotebookSource['kind'] => (/\.md$/i.test(p) ? 'note' : /\.pdf$/i.test(p) ? 'pdf' : isAudioSourcePath(p) ? 'audio' : isImageSourcePath(p) ? 'image' : 'doc');
const nameOf = (p: string) => (/\.md$/i.test(p) ? A.titleOf(p) : A.nameOf(p));

/** Recordings are written out, so they can be read and quoted. */
async function hear(paths: string[]) {
  for (const p of paths.filter(isAudioSourcePath)) {
    toast(`Writing out ${A.nameOf(p)}…`);
    const r = await indexDroppedAudioSource(p).catch(() => null);
    if (r?.transcribed) toast(`${A.nameOf(p)} is written out.`);
  }
}

export function Sources({ nb, onChange }: { nb: NotebookState; onChange: Change }) {
  const canEdit = useApp((s) => s.canEdit);
  const [find, setFind] = useState('');
  const [over, setOver] = useState(false);
  const words = find.trim().toLowerCase();
  const shown = nb.sources.filter((s) => `${s.title} ${s.path}`.toLowerCase().includes(words));
  const on = (s: NotebookSource) => s.ticked && !s.missing;
  const read = nb.sources.filter(on).length;
  const fresh = async () => onChange(await window.nv.notebook.state(nb.folder));

  /** Shown at once; if it can't be written the ticks go back to what the notebook truly holds. */
  const save = (sources: NotebookSource[]) => {
    onChange({ ...nb, sources });
    window.nv.notebook.choose(nb.folder, { added: sources.filter((s) => s.added).map((s) => s.path), off: sources.filter((s) => !s.ticked).map((s) => s.path) }).then(onChange, (e) => {
      showError(e);
      void fresh().catch(() => {});
    });
  };
  const fromNotes = async () => {
    const have = new Set(nb.sources.map((s) => s.path));
    const { notes, files } = getState();
    const all = [...notes.map((n) => n.path), ...files.filter((f) => f.kind !== 'note').map((f) => f.rel)].filter((p) => isSourcePath(p) && !have.has(p) && !p.split('/').slice(0, -1).includes(NOTEBOOK_FOLDER));
    const path = await pickFile('Add a note, PDF, picture, recording or document', all, nameOf);
    if (!path) return;
    save([...nb.sources, { path, title: nameOf(path), kind: kindOf(path), ticked: true, added: true }]);
    void hear([path]);
  };
  const fromWeb = async () => {
    const url = (await prompt('Add a web page or a video', { placeholder: 'Paste its link', ok: 'Add' }))?.trim();
    if (!url) return;
    try {
      const got = await addUrlSource(nb.folder, url);
      await fresh();
      toast(`${got.title} is a source now.`, { label: 'Open', run: () => openBeside(got.path) });
    } catch (e) {
      showError(e);
    }
  };
  const drop = async (files: File[]) => {
    try {
      const got = await window.nv.files.importPaths(files.map((f) => window.nv.files.pathOf(f)).filter(Boolean), nb.folder);
      if (!got.length) return;
      await fresh();
      toast(`${plural(got.length, 'source', 'sources')} added.`);
      void hear(got);
    } catch (e) {
      showError(e);
    }
  };

  const adding = (): MenuItem[] => [
    { label: 'From your notes and files…', icon: 'notes', run: () => void fromNotes() },
    ...(nb.canFind ? [{ label: 'A web page or a video…', icon: 'link' as const, run: () => void fromWeb() }] : []),
    { separator: true },
    { label: 'Tick them all', icon: 'check', disabled: nb.sources.every((s) => s.ticked), run: () => save(nb.sources.map((s) => ({ ...s, ticked: true }))) },
    { label: 'Untick them all', icon: 'minus', disabled: nb.sources.every((s) => !s.ticked), run: () => save(nb.sources.map((s) => ({ ...s, ticked: false }))) },
  ];
  return (
    <div className="cv-sources" data-over={over || undefined} onDragOver={(e) => canEdit && e.dataTransfer.types.includes('Files') && (e.preventDefault(), e.stopPropagation(), setOver(true))} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)} onDrop={(e) => { if (!over) return; e.preventDefault(); e.stopPropagation(); setOver(false); void drop([...e.dataTransfer.files]); }}>
      <Part name="Sources" count={nb.sources.length ? `${read} of ${nb.sources.length}` : undefined} acts={canEdit && <Tool icon="plus" name="Add a source" onClick={(e) => openMenu(e.currentTarget, adding())} />}>
        {nb.sources.length > 8 && <Find value={find} onChange={setFind} placeholder="Find a source" />}
        {!nb.sources.length ? <None title="Nothing to read here yet" act={canEdit && <Btn onClick={(e) => openMenu(e.currentTarget, adding())}>Add a source</Btn>}>Notes, PDFs, recordings and web pages. You can drop files here too.</None> : (
          <Rows name="Sources">
            {shown.map((s) => (
              <Row
                key={s.path} name={s.title} done={!on(s)} title={s.missing ? 'It isn’t in your notes any more' : 'Open it beside the notebook'}
                lead={<Tick on={on(s)} name={`Read ${s.title}`} disabled={!canEdit || s.missing} onChange={(next) => save(nb.sources.map((x) => (x.path === s.path ? { ...x, ticked: next } : x)))} />}
                facts={s.missing ? 'Gone from your notes' : s.added ? 'Added' : undefined}
                onOpen={s.missing ? undefined : (e) => openFrom(s.path, e)}
                menu={s.added && canEdit ? () => [{ label: 'Take it off this notebook', run: () => save(nb.sources.filter((x) => x.path !== s.path)) }] : undefined}
              />
            ))}
          </Rows>
        )}
      </Part>
    </div>
  );
}

/** Answers kept as notes, and what the assistant made from the sources: a briefing, cards to learn from, a recording. */
export function Kept({ nb, why, onAsk }: { nb: NotebookState; why: string; onAsk(about: string): void }) {
  const [making, setMaking] = useState<StudioKind | null>(null);
  const player = useAudioPlayer();
  const review = (path: string) => openModal({ kind: 'review-cards', path });
  const make = (kind: StudioKind, label: string) => {
    setMaking(kind);
    window.nv.notebook.make(nb.folder, kind).then((path) => toast(`${label} made.`, { label: 'Open', run: () => (kind === 'flashcards' ? review(path) : openBeside(path)) }), showError).finally(() => setMaking(null));
  };
  const about = async (o: NotebookOutput, at: HTMLElement) => {
    const { branches, allConcepts } = await window.nv.files.readText(o.path).then(extractMindMapConcepts, () => ({ branches: [], allConcepts: [] as string[] }));
    const one = (label: string): MenuItem => ({ label, run: () => onAsk(label) });
    if (!allConcepts.length) return void toast('Nothing on that map can be read yet.');
    openMenu(at, branches.length ? branches.map((b) => ({ ...one(b.label), ...(b.leaves.length ? { submenu: [one(b.label), { separator: true as const }, ...b.leaves.map(one)] } : {}) })) : allConcepts.map(one));
  };
  const acts = (o: NotebookOutput) =>
    o.kind === 'flashcards' ? <Btn onClick={() => review(o.path)}>{o.due ? `Learn ${o.due}` : 'Learn'}</Btn>
    : o.kind === 'audio' ? <Tool icon={player.path === o.path && player.playing ? 'pause' : 'play'} name={player.path === o.path && player.playing ? 'Pause' : 'Listen'} onClick={() => void toggleAudioBriefing(o.path).catch(showError)} />
    : o.kind === 'mindmap' ? <Tool icon="chat" name="Ask about something on it" disabled={!!why} onClick={(e) => void about(o, e.currentTarget)} />
    : undefined;
  return (
    <Part name="Kept" count={nb.outputs.length || undefined} acts={<Btn kind="quiet" disabled={!!making} onClick={(e) => openMenu(e.currentTarget, [...(why ? [{ heading: why }] : []), ...STUDIO.map((s) => ({ label: s.label, disabled: !!why, run: () => make(s.kind, s.label) }))])}>{making ? 'Making it…' : 'Make'}</Btn>}>
      {!nb.outputs.length ? <p className="d-said">Answers you keep land here as notes, and whatever you have made from the sources: a briefing, a quiz, a mind map.</p> : (
        <Rows name="Kept">{nb.outputs.slice(0, 30).map((o) => <Row key={o.path} name={o.title} facts={whenAgo(o.made)} acts={acts(o)} onOpen={(e) => openFrom(o.path, e)} />)}</Rows>
      )}
    </Part>
  );
}
