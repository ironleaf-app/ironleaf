// What a new set of notes shows above Today until it is under way: the first sheet while nothing is in it, a short list
// of things worth trying that ticks itself off, and what was found in a folder opened from somewhere else. Each goes for
// good when it is put away.

import { useEffect, useMemo, useReducer, useState } from 'react';
import { MOVING_IN_MIN_NOTES, shouldShowMovingIn } from '../../../../../shared/areas';
import { isDayShaped } from '../../../../../shared/days';
import { isPersonNote } from '../../../../../shared/tasks';
import type { NoteMeta } from '../../../../../shared/types';
import { isOwnNote, type FoundVault } from '../../../../../shared/vault-place';
import { joinNames, plural } from '../../../../../shared/words';
import { bringFrom } from '../../../components/FirstRun';
import { openMenu } from '../../../components/Menu';
import { errorMessage } from '../../../lib/errors';
import { POPOUT } from '../../../lib/popout';
import * as A from '../../../state/actions';
import { openStarterPicker } from '../../../state/abilities';
import { useAreas } from '../../../state/areas';
import { openBizSetup } from '../../../state/bizSetups';
import { startPractice } from '../../../state/clients';
import { useWorkspace } from '../../../state/layout';
import { openPeople } from '../../../state/life';
import { openModal } from '../../../state/modals';
import { openTypePage } from '../../../state/noteTypes';
import { loadSettings, showError, toast, useApp, usePrefs } from '../../../state/store';
import { activeTab } from '../../../state/workspace';
import { Btn, Part, Row, Rows, Tick } from '../../kit/parts';
import { Welcome } from '../first/Welcome';

interface Guide {
  begun?: boolean;
  hidden?: boolean;
  tried?: Record<string, boolean>;
}
const read = (key: string): Guide => JSON.parse(localStorage.getItem(key) ?? '{}') as Guide;

/** What was tried and put away, kept in this window for the notes that are open. */
function useGuide() {
  const key = `ironleaf.first-run.${useApp((s) => s.vault?.path) ?? ''}`;
  const [, again] = useReducer((n: number) => n + 1, 0);
  const guide = read(key);
  const save = (next: Guide) => {
    localStorage.setItem(key, JSON.stringify({ ...read(key), ...next }));
    again();
  };
  return { ...guide, begin: () => save({ begun: true }), hide: () => save({ hidden: true }), try: (id: string, on = true) => save({ tried: { ...read(key).tried, [id]: on } }) };
}
type GuideNow = ReturnType<typeof useGuide>;

const openFound = (v: FoundVault) =>
  window.nv.place.openFound(v.path).then(async (done) => {
    if (!done) return;
    await loadSettings();
    toast(done.words);
  });

/** The first sheet, over a set of notes with nothing in it yet. */
function First({ guide }: { guide: GuideNow }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [found, setFound] = useState<FoundVault | null>(null);
  useEffect(() => void window.nv.place.status().then((s) => setFound(s.found), () => undefined), []);
  const say = (err: unknown) => setFailed(errorMessage(err));
  const then = (run: () => void) => () => {
    guide.begin();
    run();
  };
  return (
    <Welcome
      recent={[]}
      error={failed}
      found={found}
      onFound={() => void openFound(found!).catch(say)}
      onPick={() => void window.nv.vault.pick().catch(say)}
      onOpenRecent={() => undefined}
      onDemo={() => void window.nv.vault.demo().catch(say)}
      onBring={(app) => then(() => bringFrom(app.id))()}
      onTeams={then(() => A.openTeam('join'))}
      onFresh={then(() => void A.newNote())}
      onShut={guide.begin}
    />
  );
}

/** The made-up notes: whose they are, and the way back. */
function Demo() {
  return (
    <Part
      name="These notes are made up"
      acts={
        <>
          <Btn kind="quiet" onClick={() => A.openPath('Start here.md')}>What to try</Btn>
          <Btn onClick={() => void window.nv.vault.library().catch(showError)}>Go to my own notes</Btn>
        </>
      }
    >
      <p className="d-said">They belong to Fernhill Studio, which does not exist. Change anything you like: your own notes are kept somewhere else.</p>
    </Part>
  );
}

function Tries({ guide, written }: { guide: GuideNow; written: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const uses = (e: React.MouseEvent) =>
    openMenu(e.currentTarget as HTMLElement, [
      { label: 'Money, a house, study and more', icon: 'layers', run: () => (guide.try('pack'), openModal({ kind: 'settings', section: 'modules' })) },
      { label: 'A business', icon: 'briefcase', disabled: !canEdit, run: () => (guide.try('pack'), openBizSetup()) },
      { separator: true },
      { heading: 'An accounting or bookkeeping practice' },
      { label: 'Set it up, empty', icon: 'folder', disabled: !canEdit, run: () => void startPractice(false).then((made) => made && guide.try('pack')) },
      { label: 'Set it up with five made-up clients', icon: 'people', disabled: !canEdit, run: () => void startPractice(true).then((made) => made && guide.try('pack')) },
    ]);
  const all: { id: string; name: string; say: string; run(e: React.MouseEvent): void }[] = [
    { id: 'note', name: 'Write something down', say: 'A new page opens. It saves itself, and closing it empty leaves nothing behind.', run: () => void A.newNote() },
    { id: 'capture', name: 'Catch a thought from anywhere', say: 'Ctrl+Alt+N opens a small box over whatever you are doing.', run: () => (guide.try('capture'), void window.nv.capture.show()) },
    { id: 'pack', name: 'Say what you use it for', say: 'Money, a house, a business: each adds its own pages, and only when you ask.', run: uses },
    { id: 'template', name: 'Start from a template', say: 'A trip, a reading list, habits, a meeting.', run: () => (guide.try('template'), openStarterPicker()) },
    { id: 'bring', name: 'Bring in notes you have', say: 'From another app or a folder, with their links, tags and tasks.', run: () => (guide.try('bring'), A.openImport()) },
    { id: 'abilities', name: 'See what the assistant can do', say: 'It answers from your own notes, and does what you tell it, with Undo.', run: () => (guide.try('abilities'), A.openAbilities()) },
  ];
  const done = (id: string) => (id === 'note' && written) || !!guide.tried?.[id];
  const ticked = all.filter((t) => done(t.id)).length;
  if (ticked === all.length) return null;
  return (
    <Part name="Worth trying" count={ticked ? `${ticked} of ${all.length} done` : undefined} acts={<Btn kind="quiet" onClick={guide.hide}>Put this list away</Btn>}>
      <Rows className="tm-tries" name="Worth trying">
        {all.map((t) => <Row key={t.id} name={t.name} say={done(t.id) ? undefined : t.say} done={done(t.id)} tick={<Tick on={done(t.id)} name={`${t.name}: done`} disabled={t.id === 'note' && written} onChange={(on) => guide.try(t.id, on)} />} onOpen={t.run} />)}
      </Rows>
    </Part>
  );
}

/** A folder of notes opened as it is: what was found in it, said once. */
function MovedIn({ own }: { own: NoteMeta[] }) {
  const areas = useAreas();
  const [fresh, setFresh] = useState<{ projects: number; open: number; adoptable: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const seen = await window.nv.state.load<{ seen?: boolean }>('moving-in').then((v) => !!v?.seen, () => false);
      const projects = seen ? 1 : await window.nv.projects.list().then((p) => p.length, () => 0);
      if (projects || !live) return;
      const [open, adoptable] = await Promise.all([window.nv.tasks.view().then((v) => v.facets.counts.open, () => 0), window.nv.place.status().then((s) => !!s.adoptable, () => false)]);
      if (live) setFresh({ projects, open, adoptable });
    })();
    return () => {
      live = false;
    };
  }, []);
  if (!fresh || !shouldShowMovingIn(own.length, areas, fresh.projects, false)) return null;
  const folders = new Set(own.map((n) => n.path.slice(0, Math.max(0, n.path.lastIndexOf('/')))).filter(Boolean)).size;
  const days = own.filter((n) => isDayShaped(n.path)).length;
  const people = own.filter((n) => isPersonNote(n.path, n.props)).length;
  const found = [`${plural(own.length, 'note')}${folders ? ` in ${plural(folders, 'folder')}` : ''}`, days && plural(days, 'daily note'), fresh.open && plural(fresh.open, 'open task'), people && plural(people, 'person', 'people')].filter((x): x is string => !!x);
  const hide = () => {
    setFresh(null);
    void window.nv.state.save('moving-in', { seen: true }).catch(() => undefined);
  };
  const adopt = () => window.nv.place.adoptOpen().then((info) => (setFresh({ ...fresh, adoptable: false }), toast(`Ironleaf opens “${info.name}” from now on.`)), showError);
  return (
    <Part name="Your notes are here" acts={<Btn kind="quiet" onClick={hide}>Put this away</Btn>}>
      <p className="d-said">Ironleaf found {joinNames(found)}. Everything is as you left it: nothing was renamed, moved or rewritten.{fresh.adoptable && ' Keep using this folder, and Ironleaf puts its settings and templates in it too.'}</p>
      <div className="d-bar tm-doors">
        {fresh.adoptable && <Btn kind="main" onClick={() => void adopt()}>Keep using this folder</Btn>}
        <Btn onClick={() => openTypePage('note')}>Look through them</Btn>
        {days > 0 && <Btn onClick={() => openTypePage('daily')}>Daily notes</Btn>}
        {fresh.open > 0 && <Btn onClick={() => A.openTasks()}>Tasks</Btn>}
        {people > 0 && <Btn onClick={() => openPeople()}>People</Btn>}
      </div>
    </Part>
  );
}

export function FirstDays() {
  const notes = useApp((s) => s.notes);
  const demo = useApp((s) => !!s.vault?.demo);
  const canEdit = useApp((s) => s.canEdit);
  const front = activeTab(useWorkspace()).type;
  const templates = usePrefs().templatesFolder;
  const own = useMemo(() => notes.filter((n) => isOwnNote(n.path, templates)), [notes, templates]);
  const guide = useGuide();
  if (demo) return <Demo />;
  // No notes at all means they are not read yet: a new set holds its first note.
  if (!notes.length || POPOUT) return null;
  if (!own.length && canEdit && !guide.begun && !guide.hidden && !guide.tried) return front === 'today' ? <First guide={guide} /> : null;
  return own.length >= MOVING_IN_MIN_NOTES ? <MovedIn own={own} /> : !guide.hidden && <Tries guide={guide} written={own.length > 0} />;
}
