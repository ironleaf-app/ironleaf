// A folder as a notebook (21 Oct 2026, gap G10; Phase 4A Universal Sources, Expanded Studio & Interactive Audio
// Briefing Player): on the left the folder's notes, PDFs, documents, audio recordings, and imported web/YouTube links
// with ticks choosing which count; in the middle questions answered only from the ticked sources with numbered chips
// that open the exact passage; on the right the Studio (briefing, mind map, flashcards, quiz, data table, audio
// overview, slide deck, timeline, Q&A, study guide) plus an interactive Audio Briefing player with "Ask the hosts".

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NotebookOutput, NotebookSource, NotebookState } from '../../../main/notebook';
import {
  buildAskHostsPayload,
  extractMindMapConcepts,
  folderOfNotebookTab,
  formatClockSeconds,
  isImageSourcePath,
  isSourcePath,
  NOTEBOOK_FOLDER,
  NOTEBOOK_REFUSAL,
  projectNotebookWords,
  STUDIO,
  whereWords,
  type MindMapConcepts,
  type ScriptLine,
  type StudioKind,
} from '../../../shared/notebook';
import { isAudioSourcePath } from '../../../shared/notebook-sources';
import { AiSetup } from '../components/AiSetup';
import { TalkPanel, type TalkSourceContext } from '../components/ironleaf-ai/TalkPanel';
import { fileIcon, Icon, type IconName } from '../components/Icon';
import { openMenu } from '../components/Menu';
import { pickFile } from '../components/Pickers';
import { PageError, PageLoading, RowsSkeleton } from '../components/PageStates';
import { NOT_READY_WORDS } from '../lib/assistantWords';
import { answerHtml } from '../lib/citedAnswer';
import { errorMessage } from '../lib/errors';
import { wikilinkFromClick } from '../lib/markdownRender';
import { whenAgo } from '../lib/projectLook';
import * as A from '../state/actions';
import { openModal } from '../state/modals';
import {
  activeChatIdOf,
  activeChatTitleOf,
  addUrlSource,
  chatTitleFromTurns,
  cycleAudioSpeed,
  deleteSavedChat,
  indexDroppedAudioSource,
  keepThread,
  listSavedChats,
  loadSavedChat,
  newChatId,
  openBeside,
  openFrom,
  openPassage,
  pauseAudioBriefing,
  saveNotebookChat,
  seekAudioBriefing,
  setActiveChat,
  startNewChat,
  stopReading,
  threadOf,
  toggleAudioBriefing,
  useAudioPlayer,
  type NotebookChatSummary,
  type Turn,
} from '../state/notebook';
import { projectInFolder } from '../state/projectWorkspace';
import { getState, showError, toast, useApp } from '../state/store';
import type { TabState } from '../state/workspace';
import '../styles/search-ask-87.css';
import { ViewHeader } from './ViewHeader';
import { ProjectWorkspace } from './workspace/ProjectWorkspace';

const KIND_ICONS: Record<NotebookOutput['kind'], IconName> = {
  briefing: 'outline',
  mindmap: 'canvas',
  flashcards: 'layers',
  quiz: 'help',
  table: 'table',
  audio: 'audio',
  slides: 'present',
  timeline: 'timeline',
  faq: 'help',
  'study-guide': 'book',
  answer: 'chat',
  found: 'globe',
  other: 'file',
};

const STUDIO_ICONS: Record<StudioKind, IconName> = {
  briefing: 'outline',
  mindmap: 'canvas',
  flashcards: 'layers',
  quiz: 'help',
  table: 'table',
  audio: 'audio',
  slides: 'present',
  timeline: 'timeline',
  faq: 'help',
  'study-guide': 'book',
};

interface HostPromptRequest {
  id: number;
  question: string;
  previous: string;
}

export function NotebookView({ tab }: { tab: TabState }) {
  const folder = folderOfNotebookTab(tab.path) ?? '';
  // A project's folder opens as the project's workspace (24 Oct 2026, Workstream 1 part D): its sections in an outline,
  // the notebook's sources, questions and Studio among them (views/workspace/ProjectWorkspace.tsx). Said in the page
  // (10.0 papercuts), so the door never reads as the wrong place.
  const project = useApp((s) => (s.notes.length ? projectInFolder(folder) : null));
  const projectName = useApp((s) => (project ? (s.byPath.get(project)?.label ?? s.byPath.get(project)?.title ?? A.titleOf(project)) : ''));
  if (project)
    return (
      <div className="nb-view">
        <p className="nb-door" role="note">
          <Icon name="info" size={13} /> {projectNotebookWords(projectName)}
        </p>
        <ProjectWorkspace tab={tab} project={project} />
      </div>
    );
  return <FolderNotebook tab={tab} folder={folder} />;
}

/** The notebook's three columns for a folder (also the workspace's Ask and Studio section). */
export function NotebookColumns({ folder }: { folder: string }) {
  const revision = useApp((s) => s.revision);
  const filesRevision = useApp((s) => s.filesRevision);
  const [nb, setNb] = useState<NotebookState | null>(null);
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [hostRequest, setHostRequest] = useState<HostPromptRequest | null>(null);
  const [liveTalk, setLiveTalk] = useState<{ open: boolean; turn: ScriptLine | null }>({ open: false, turn: null });
  const reqSeq = useRef(0);

  const askFromHosts = useCallback((userQuestion: string, turn: ScriptLine | null) => {
    const payload = buildAskHostsPayload({ turn, userQuestion });
    if (!payload.question) return;
    reqSeq.current += 1;
    setHostRequest({ id: reqSeq.current, ...payload });
  }, []);

  const askConcept = useCallback((concept: string) => {
    const clean = concept.trim();
    if (!clean) return;
    reqSeq.current += 1;
    setHostRequest({ id: reqSeq.current, question: `Explain ${clean} based on these sources`, previous: '' });
  }, []);

  const openLiveTalk = useCallback((turn: ScriptLine | null = null) => {
    pauseAudioBriefing();
    setLiveTalk({ open: true, turn });
  }, []);

  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        void window.nv.notebook.state(folder).then(
          (s) => live && (setNb(s), setFailed('')),
          (e) => live && setFailed(errorMessage(e)),
        ),
      nb ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [folder, revision, filesRevision, attempt]);
  if (failed) return <PageError title="Couldn't read the notebook" explainer={failed} retry={() => { setFailed(''); setAttempt((a) => a + 1); }} />;
  if (!nb)
    return (
      <PageLoading label="Reading the notebook…">
        <RowsSkeleton rows={4} />
      </PageLoading>
    );
  const activeSources = nb.sources.filter((s) => s.ticked && !s.missing);
  const ticked = activeSources.length;
  const talkContext: TalkSourceContext = {
    notebookName: nb.name,
    folder: nb.folder,
    sources: activeSources.map((s) => ({ path: s.path, title: s.title, kind: s.kind })),
    activeTurn: liveTalk.turn,
  };
  return (
    <>
      {/* As the notebook's own page says it: which sources the answers come from. */}
      <p className="nb-sub is-embedded">
        {ticked} of {nb.sources.length} {nb.sources.length === 1 ? 'source' : 'sources'} ticked · answers come only from them
        {nb.capped ? ` (the first ${nb.capped} are read)` : ''}
      </p>
      <div className="nb-cols is-embedded">
        <Sources nb={nb} onChange={setNb} />
        <Ask
          folder={folder}
          ticked={ticked}
          hostRequest={hostRequest}
          liveTalkOpen={liveTalk.open}
          talkContext={talkContext}
          onOpenLiveTalk={() => openLiveTalk(null)}
          onCloseLiveTalk={() => setLiveTalk({ open: false, turn: null })}
          onVoiceFallback={(q) => askFromHosts(q, liveTalk.turn)}
        />
        <Studio
          nb={nb}
          ticked={ticked}
          onAskHosts={askFromHosts}
          onTalkLive={openLiveTalk}
          onAskConcept={askConcept}
        />
      </div>
    </>
  );
}

function FolderNotebook({ tab, folder }: { tab: TabState; folder: string }) {
  const revision = useApp((s) => s.revision);
  const filesRevision = useApp((s) => s.filesRevision);
  const [nb, setNb] = useState<NotebookState | null>(null);
  const [failed, setFailed] = useState('');
  const [hostRequest, setHostRequest] = useState<HostPromptRequest | null>(null);
  const [liveTalk, setLiveTalk] = useState<{ open: boolean; turn: ScriptLine | null }>({ open: false, turn: null });
  const [compact, setCompact] = useState(false);
  const [activePane, setActivePane] = useState<'sources' | 'ask' | 'studio'>('sources');
  const viewRef = useRef<HTMLDivElement>(null);
  const reqSeq = useRef(0);
  const asked = useRef(folder);
  asked.current = folder;

  useEffect(() => {
    const el = viewRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setCompact(w < 960);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [nb !== null]);

  const askFromHosts = useCallback((userQuestion: string, turn: ScriptLine | null) => {
    const payload = buildAskHostsPayload({ turn, userQuestion });
    if (!payload.question) return;
    reqSeq.current += 1;
    setHostRequest({ id: reqSeq.current, ...payload });
    setActivePane('ask');
  }, []);

  const askConcept = useCallback((concept: string) => {
    const clean = concept.trim();
    if (!clean) return;
    reqSeq.current += 1;
    setHostRequest({ id: reqSeq.current, question: `Explain ${clean} based on these sources`, previous: '' });
    setActivePane('ask');
  }, []);

  const openLiveTalk = useCallback((turn: ScriptLine | null = null) => {
    pauseAudioBriefing();
    setLiveTalk({ open: true, turn });
    setActivePane('ask');
  }, []);

  const load = useCallback(
    () =>
      window.nv.notebook.state(folder).then(
        (s) => {
          if (asked.current !== folder) return;
          setNb(s);
          setFailed('');
        },
        (e) => asked.current === folder && setFailed(errorMessage(e)),
      ),
    [folder],
  );
  // Read again when the notes or files change (a little after, so a burst is read once).
  useEffect(() => {
    const t = setTimeout(() => void load(), nb ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, revision, filesRevision]);

  const header = <ViewHeader tab={{ ...tab, path: folder ? `${folder}/${NOTEBOOK_FOLDER}` : NOTEBOOK_FOLDER }} title="Research Notebook" />;
  if (failed)
    return (
      <div className="nb-view">
        {header}
        <PageError title="Couldn't read the notebook" explainer={failed} retry={() => void load()} />
      </div>
    );
  if (!nb)
    return (
      <div className="nb-view">
        {header}
        <PageLoading label="Reading the notebook…">
          <RowsSkeleton rows={4} />
        </PageLoading>
      </div>
    );
  const activeSources = nb.sources.filter((s) => s.ticked && !s.missing);
  const ticked = activeSources.length;
  const talkContext: TalkSourceContext = {
    notebookName: nb.name,
    folder: nb.folder,
    sources: activeSources.map((s) => ({ path: s.path, title: s.title, kind: s.kind })),
    activeTurn: liveTalk.turn,
  };
  return (
    <div ref={viewRef} className={`nb-view${compact ? ' is-compact' : ''}`} data-pane={compact ? activePane : 'all'}>
      {header}
      <header className="nb-head">
        <span className="nb-mark" aria-hidden="true">
          <Icon name="book" size={18} />
        </span>
        <div>
          <h1 className="nv-page-title">{nb.name}</h1>
          <p className="nv-page-lead nb-sub">
            {ticked} of {nb.sources.length} {nb.sources.length === 1 ? 'source' : 'sources'} ticked · answers come only from them
            {nb.capped ? ` (the first ${nb.capped} are read)` : ''}
          </p>
        </div>
      </header>
      {compact && (
        <div className="nb-compact-tabs" role="tablist" aria-label="Notebook sections">
          <button type="button" role="tab" aria-selected={activePane === 'sources'} className={`nb-compact-tab${activePane === 'sources' ? ' is-active' : ''}`} onClick={() => setActivePane('sources')}>
            <Icon name="files" size={14} />
            <span>Sources</span>
            <span className="nb-compact-count">{ticked}</span>
          </button>
          <button type="button" role="tab" aria-selected={activePane === 'ask'} className={`nb-compact-tab${activePane === 'ask' ? ' is-active' : ''}`} onClick={() => setActivePane('ask')}>
            <Icon name="chat" size={14} />
            <span>Ask</span>
          </button>
          <button type="button" role="tab" aria-selected={activePane === 'studio'} className={`nb-compact-tab${activePane === 'studio' ? ' is-active' : ''}`} onClick={() => setActivePane('studio')}>
            <Icon name="sparkle" size={14} />
            <span>Studio</span>
            {nb.outputs.length > 0 && <span className="nb-compact-count">{nb.outputs.length}</span>}
          </button>
        </div>
      )}
      <div className="nb-cols">
        <Sources nb={nb} onChange={setNb} />
        <Ask
          folder={folder}
          ticked={ticked}
          hostRequest={hostRequest}
          liveTalkOpen={liveTalk.open}
          talkContext={talkContext}
          onOpenLiveTalk={() => openLiveTalk(null)}
          onCloseLiveTalk={() => setLiveTalk({ open: false, turn: null })}
          onVoiceFallback={(q) => askFromHosts(q, liveTalk.turn)}
        />
        <Studio
          nb={nb}
          ticked={ticked}
          onAskHosts={askFromHosts}
          onTalkLive={openLiveTalk}
          onAskConcept={askConcept}
        />
      </div>
    </div>
  );
}

// ── Sources ──────────────────────────────────────────────────────────────────────────────────────────────────────

function Sources({ nb, onChange }: { nb: NotebookState; onChange(s: NotebookState): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [urlBox, setUrlBox] = useState<{ open: boolean; value: string; busy: boolean }>({ open: false, value: '', busy: false });
  const [finding, setFinding] = useState<{ topic: string; open: boolean; id?: string; words?: string }>({ topic: '', open: false });
  const [dropping, setDropping] = useState(false);
  const [srcQuery, setSrcQuery] = useState('');
  const needle = srcQuery.trim().toLowerCase();
  const matchesFilter = (s: NotebookSource) => !needle || s.title.toLowerCase().includes(needle) || s.path.toLowerCase().includes(needle);
  const own = nb.sources.filter((s) => !s.added && matchesFilter(s));
  const added = nb.sources.filter((s) => s.added && matchesFilter(s));
  const choice = (sources: NotebookSource[]) => ({ added: sources.filter((s) => s.added).map((s) => s.path), off: sources.filter((s) => !s.ticked).map((s) => s.path) });
  const save = (sources: NotebookSource[]) => {
    // Shown at once; written to the Sources note behind it. A failed write rolls the tick back to what the
    // notebook truly holds (9.2 uplift F41), never a tick the write never made.
    onChange({ ...nb, sources });
    window.nv.notebook.choose(nb.folder, choice(sources)).then(onChange, (err) => {
      showError(err);
      window.nv.notebook.state(nb.folder).then(onChange, () => undefined);
    });
  };
  const tick = (path: string, on: boolean) => save(nb.sources.map((s) => (s.path === path ? { ...s, ticked: on } : s)));
  const allOn = nb.sources.every((s) => s.ticked);
  const indexAudioFiles = async (rels: readonly string[]) => {
    const audioRels = rels.filter((p) => isAudioSourcePath(p));
    for (const rel of audioRels) {
      const name = A.nameOf(rel);
      toast(`Transcribing ${name}…`);
      const res = await indexDroppedAudioSource(rel).catch(() => ({ path: rel, chunks: 0, transcribed: false }));
      if (res.transcribed) {
        toast(`Transcribed and indexed ${name}.`);
      }
    }
  };
  const handleDropFiles = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropping(false);
    if (!canEdit) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    const paths = files.map((f) => window.nv.files.pathOf(f)).filter((p): p is string => typeof p === 'string' && p.length > 0);
    if (!paths.length) return;
    try {
      const imported = await window.nv.files.importPaths(paths, nb.folder);
      if (!imported.length) return;
      const fresh = await window.nv.notebook.state(nb.folder);
      onChange(fresh);
      const audioImported = imported.filter((rel) => isAudioSourcePath(rel));
      if (audioImported.length) {
        await indexAudioFiles(audioImported);
      } else {
        toast(`Added ${imported.length} ${imported.length === 1 ? 'source' : 'sources'} to ${nb.name}.`);
      }
    } catch (err) {
      showError(err);
    }
  };
  const add = async () => {
    const have = new Set(nb.sources.map((s) => s.path));
    const st = getState();
    const paths = [...st.notes.map((n) => n.path), ...st.files.filter((f) => f.kind !== 'note').map((f) => f.rel)].filter((p) => isSourcePath(p) && !have.has(p) && !p.split('/').slice(0, -1).includes(NOTEBOOK_FOLDER));
    const picked = await pickFile('Add a note, PDF, image, audio file or document as a source (it stays where it is)…', paths, (p) => (/\.md$/i.test(p) ? A.titleOf(p) : A.nameOf(p)));
    if (!picked) return;
    const kind: NotebookSource['kind'] = /\.md$/i.test(picked)
      ? 'note'
      : /\.pdf$/i.test(picked)
        ? 'pdf'
        : isAudioSourcePath(picked)
          ? 'audio'
          : isImageSourcePath(picked)
            ? 'image'
            : 'doc';
    save([...nb.sources, { path: picked, title: kind === 'note' ? A.titleOf(picked) : A.nameOf(picked), kind, ticked: true, added: true }]);
    if (kind === 'audio') void indexAudioFiles([picked]);
  };

  const importUrl = async () => {
    const raw = urlBox.value.trim();
    if (!raw || urlBox.busy) return;
    setUrlBox({ open: true, value: raw, busy: true });
    try {
      const imported = await addUrlSource(nb.folder, raw);
      setUrlBox({ open: false, value: '', busy: false });
      const fresh = await window.nv.notebook.state(nb.folder);
      onChange(fresh);
      const label = imported.kind === 'youtube' ? 'YouTube source added' : 'Web source added';
      toast(`${label}: “${imported.title}”.`, { label: 'Open', run: () => openBeside(imported.path) });
    } catch (err) {
      setUrlBox({ open: true, value: raw, busy: false });
      showError(err);
    }
  };

  // Optional host-app web search: its reply arrives as a note in the Notebook folder, already a source.
  useEffect(() => {
    if (!finding.id) return;
    const id = finding.id;
    const timer = setInterval(() => {
      void window.nv.notebook.findStatus(id).then((s) => {
        if (s.status === 'working') return;
        clearInterval(timer);
        setFinding({ topic: '', open: false });
        if (s.status === 'done' && s.path) toast('Sources found: they’re in the notebook now.', { label: 'Open', run: () => A.openPath(s.path!, { where: 'tab' }) });
        else toast(s.why ?? 'No sources were found this time.');
      }, () => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [finding.id]);
  const find = () => {
    const topic = finding.topic.trim();
    if (!topic) return;
    setFinding({ ...finding, words: 'Starting the search…' });
    window.nv.notebook.find(nb.folder, topic).then(
      (r) => setFinding({ topic, open: true, id: r.id, words: 'Searching the web. You can keep working; the sources arrive here.' }),
      (e) => {
        setFinding({ ...finding, words: undefined });
        showError(e);
      },
    );
  };

  const ticked = nb.sources.filter((s) => s.ticked && !s.missing).length;
  const row = (s: NotebookSource) => (
    <li key={s.path} className={`nb-src${s.ticked ? '' : ' is-off'}${s.missing ? ' is-missing' : ''}`}>
      <button type="button" className={`check${s.ticked && !s.missing ? ' done' : ''}`} disabled={!canEdit || s.missing} onClick={() => tick(s.path, !(s.ticked && !s.missing))} aria-label={`Use ${s.title}`} aria-pressed={s.ticked && !s.missing}>
        {s.ticked && !s.missing ? <Icon name="check" size={12} /> : ''}
      </button>
      {/* One click opens the source beside the notebook (t239: a click opens the document itself); Ctrl+click a new tab. */}
      <button
        type="button"
        className="nb-src-name"
        onClick={(e) => {
          if (s.missing) return;
          openFrom(s.path, e);
        }}
        onDoubleClick={(e) => {
          if (s.missing) return;
          openFrom(s.path, e);
        }}
        title={s.missing ? `${s.path} isn’t in your notes any more` : `${s.path}\nClick to open it beside the notebook`}
      >
        <Icon name={fileIcon(s.path)} size={14} />
        <span>{s.title}</span>
      </button>
      {!s.missing && (
        <button type="button" className="nb-src-open" title={`Open ${s.title}`} aria-label={`Open ${s.title}`} onClick={(e) => openFrom(s.path, e)}>
          <Icon name="pencil" size={11} />
        </button>
      )}
      {s.added && canEdit && (
        <button type="button" className="nb-src-x" title="Take off this notebook (the note stays where it is)" aria-label={`Take ${s.title} off this notebook`} onClick={() => save(nb.sources.filter((x) => x.path !== s.path))}>
          <Icon name="close" size={11} />
        </button>
      )}
    </li>
  );

  return (
    <aside
      className={`nb-pane nb-sources${dropping ? ' is-dropping' : ''}`}
      aria-label="Sources"
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDropping(false);
      }}
      onDrop={(e) => void handleDropFiles(e)}
    >
      <header className="nb-pane-head">
        <span className="glabel">
          Sources · {ticked} ticked
        </span>
        <button type="button" className="btn quiet nb-add" disabled={!canEdit} onClick={() => void add()} title="Add a note, PDF, audio recording or document as a source (it stays where it is)">
          + Add
        </button>
      </header>
      {canEdit && (
        <div className="nb-src-actions">
          {nb.sources.length > 1 && (
            <button type="button" className="nb-quiet" onClick={() => save(nb.sources.map((s) => ({ ...s, ticked: !allOn })))}>
              {allOn ? 'Untick all' : 'Tick all'}
            </button>
          )}
          {nb.canFind && (
            <button
              type="button"
              className={`nb-quiet${urlBox.open ? ' is-active' : ''}`}
              disabled={urlBox.busy}
              onClick={() => setUrlBox((prev) => ({ ...prev, open: !prev.open }))}
              aria-expanded={urlBox.open}
              title="Import a public web page or YouTube transcript as a source"
            >
              Add link / YouTube
            </button>
          )}
          {nb.canWebSearch && (
            <button type="button" className={`nb-quiet${finding.open ? ' is-active' : ''}`} disabled={!!finding.id} onClick={() => setFinding({ ...finding, open: !finding.open })} aria-expanded={finding.open} title="Search the web for sources">
              Find sources
            </button>
          )}
        </div>
      )}
      {urlBox.open && (
        <form
          className="nb-find nb-url-import"
          onSubmit={(e) => {
            e.preventDefault();
            void importUrl();
          }}
        >
          <input
            autoFocus
            type="url"
            value={urlBox.value}
            disabled={urlBox.busy}
            onChange={(e) => setUrlBox({ ...urlBox, value: e.currentTarget.value })}
            placeholder="https://… or YouTube link"
            aria-label="Web page or YouTube link"
          />
          <button type="submit" className="button primary" disabled={!urlBox.value.trim() || urlBox.busy}>
            {urlBox.busy ? 'Adding…' : 'Add'}
          </button>
        </form>
      )}
      {finding.open && nb.canWebSearch && (
        <form
          className="nb-find"
          onSubmit={(e) => {
            e.preventDefault();
            find();
          }}
        >
          <input autoFocus value={finding.topic} disabled={!!finding.id} onChange={(e) => setFinding({ ...finding, topic: e.currentTarget.value })} placeholder="What to look for on the web?" aria-label="What to look for" />
          {!finding.id && (
            <button type="submit" className="button primary" disabled={!finding.topic.trim()}>
              Search
            </button>
          )}
          {finding.words && <p className="nb-find-words">{finding.words}</p>}
        </form>
      )}
      {nb.sources.length > 8 && (
        <div className="nb-src-filter">
          <Icon name="search" size={13} />
          <input
            type="search"
            value={srcQuery}
            onChange={(e) => setSrcQuery(e.target.value)}
            placeholder="Filter sources…"
            aria-label="Filter sources"
          />
        </div>
      )}
      {nb.sources.length === 0 ? (
        <p className="nb-none">Nothing to read here yet. Add notes, PDFs, audio recordings or web links to start.</p>
      ) : own.length === 0 && added.length === 0 ? (
        <p className="nb-none">No sources match “{srcQuery.trim()}”.</p>
      ) : (
        <>
          {own.length > 0 && (
            <>
              <h3 className="nb-group">In this folder</h3>
              <ul className="nb-src-list card">{own.map(row)}</ul>
            </>
          )}
          {added.length > 0 && (
            <>
              <h3 className="nb-group">Added sources</h3>
              <ul className="nb-src-list card">{added.map(row)}</ul>
            </>
          )}
        </>
      )}
      <p className="nb-strict">Only ticked sources are read. Nothing else in the vault is touched.</p>
    </aside>
  );
}

// ── Ask ──────────────────────────────────────────────────────────────────────────────────────────────────────────

function Ask({
  folder,
  ticked,
  hostRequest,
  liveTalkOpen,
  talkContext,
  onOpenLiveTalk,
  onCloseLiveTalk,
  onVoiceFallback,
}: {
  folder: string;
  ticked: number;
  hostRequest: HostPromptRequest | null;
  liveTalkOpen: boolean;
  talkContext: TalkSourceContext;
  onOpenLiveTalk(): void;
  onCloseLiveTalk(): void;
  onVoiceFallback(question: string): void;
}) {
  const aiReady = useApp((s) => !!s.settings?.ai.ready);
  const aiNote = useApp((s) => s.settings?.ai.note ?? null);
  const canEdit = useApp((s) => s.canEdit);
  const [turns, setTurns] = useState<Turn[]>(() => threadOf(folder));
  const [chatId, setChatId] = useState<string | null>(() => activeChatIdOf(folder));
  const [chatTitle, setChatTitle] = useState<string>(() => activeChatTitleOf(folder));
  const [savedChats, setSavedChats] = useState<NotebookChatSummary[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const handledHostReq = useRef<number>(0);

  // Restore saved chats from <folder>/Notebook/Chats/ on open (falling back to in-memory turns when unavailable).
  useEffect(() => {
    const cachedTurns = threadOf(folder);
    const cachedId = activeChatIdOf(folder);
    const cachedTitle = activeChatTitleOf(folder);
    setTurns(cachedTurns);
    setChatId(cachedId);
    setChatTitle(cachedTitle);
    let alive = true;
    void listSavedChats(folder).then(async (list) => {
      if (!alive) return;
      setSavedChats(list);
      if (!list.length) return;
      const targetId = cachedId && list.some((c) => c.id === cachedId) ? cachedId : !cachedTurns.length ? list[0].id : null;
      if (!targetId) return;
      const loaded = await loadSavedChat(folder, targetId);
      if (!alive || !loaded) return;
      setTurns(loaded.turns);
      setChatId(loaded.id);
      setChatTitle(loaded.title);
    });
    return () => {
      alive = false;
    };
  }, [folder]);

  useEffect(() => {
    thread.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [turns.length, busy]);

  const set = (next: Turn[]) => {
    keepThread(folder, next);
    setTurns(next);
  };

  const persist = (id: string, title: string, completed: Turn[]) => {
    void saveNotebookChat(folder, {
      id,
      title,
      folder,
      turns: completed,
    }).then((summary) => {
      if (!summary) return;
      setSavedChats((prev) => [summary, ...prev.filter((c) => c.id !== summary.id)]);
    });
  };

  const openChat = (summary: NotebookChatSummary) => {
    if (busy) return;
    void loadSavedChat(folder, summary.id).then((loaded) => {
      if (!loaded) return;
      setTurns(loaded.turns);
      setChatId(loaded.id);
      setChatTitle(loaded.title);
    });
  };

  const beginNewChat = () => {
    if (busy) return;
    startNewChat(folder);
    setTurns([]);
    setChatId(null);
    setChatTitle('');
    box.current?.focus();
  };

  const removeActiveChat = () => {
    if (!chatId || busy || !canEdit) return;
    const targetId = chatId;
    void deleteSavedChat(folder, targetId).then(async () => {
      const remaining = savedChats.filter((c) => c.id !== targetId);
      setSavedChats(remaining);
      if (remaining.length) {
        const loaded = await loadSavedChat(folder, remaining[0].id);
        if (loaded) {
          setTurns(loaded.turns);
          setChatId(loaded.id);
          setChatTitle(loaded.title);
          return;
        }
      }
      startNewChat(folder);
      setTurns([]);
      setChatId(null);
      setChatTitle('');
    });
  };

  const submitQuestion = (rawQuestion: string, contextOverride?: string) => {
    const question = rawQuestion.trim();
    if (!question || busy || !aiReady || !canEdit || ticked === 0) return;
    const previous = contextOverride || [...turns].reverse().find((t) => t.answer && !t.answer.refused)?.question;
    const next = [...turns, { question }];
    const id = chatId ?? newChatId();
    const title = chatTitle || chatTitleFromTurns(next);
    setChatId(id);
    setChatTitle(title);
    setActiveChat(folder, id, title);
    set(next);
    setDraft('');
    setBusy(true);
    window.nv.notebook
      .ask(folder, question, previous)
      .then(
        (answer) => {
          const completed = [...next.slice(0, -1), { question, answer }];
          set(completed);
          persist(id, title, completed);
        },
        (e) => {
          const completed = [...next.slice(0, -1), { question, error: errorMessage(e) }];
          set(completed);
          persist(id, title, completed);
        },
      )
      .finally(() => {
        setBusy(false);
        box.current?.focus();
      });
  };

  // Triggered when the listener clicks "Ask the hosts" on the Audio Briefing player.
  useEffect(() => {
    if (!hostRequest || hostRequest.id === handledHostReq.current) return;
    handledHostReq.current = hostRequest.id;
    submitQuestion(hostRequest.question, hostRequest.previous);
  }, [hostRequest]);

  const send = () => submitQuestion(draft);

  const onClick = (e: React.MouseEvent, t: Turn) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('.nb-chip');
    if (chip && t.answer) {
      const c = t.answer.citations.find((x) => x.n === Number(chip.dataset.cite));
      if (c) openPassage(c);
      return;
    }
    const link = wikilinkFromClick(e);
    if (link !== null) {
      e.preventDefault();
      void A.openLink(link, '', e.ctrlKey || e.metaKey ? 'tab' : 'current');
    }
  };
  const saveAnswer = (t: Turn) =>
    t.answer &&
    window.nv.notebook.saveAnswer(t.answer.id).then(
      (path) => toast(`Saved as “${A.titleOf(path)}” in the Notebook folder.`, { label: 'Open', run: () => A.openPath(path, { where: 'tab' }) }),
      showError,
    );
  const blocked = !aiReady ? (aiNote ?? NOT_READY_WORDS) : ticked === 0 ? 'Tick at least one source to ask about.' : '';
  const hasSavedActive = !!chatId && savedChats.some((c) => c.id === chatId);

  return (
    <section className="nb-pane nb-ask" aria-label="Ask the sources">
      {(savedChats.length > 0 || turns.length > 0 || ticked > 0) && (
        <div className="nb-chatbar" role="toolbar" aria-label="Notebook chats">
          {savedChats.length > 0 && (
            <button
              type="button"
              className="btn quiet nb-chat-pick"
              aria-haspopup="menu"
              title="Switch saved notebook chat"
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  savedChats.map((c) => ({
                    label: c.title,
                    hint: `${c.turns} ${c.turns === 1 ? 'turn' : 'turns'}`,
                    checked: c.id === chatId,
                    run: () => openChat(c),
                  })),
                )
              }
            >
              <Icon name="chat" size={13} />
              <span className="clip">{chatTitle || savedChats[0].title}</span>
              <Icon name="chevronDown" size={12} />
            </button>
          )}
          <span className="nb-chatbar-sp" />
          <button
            type="button"
            className={`btn quiet nb-talk-live-btn${liveTalkOpen ? ' is-active' : ''}`}
            disabled={!canEdit || ticked === 0}
            onClick={() => (liveTalkOpen ? onCloseLiveTalk() : onOpenLiveTalk())}
            aria-pressed={liveTalkOpen}
            title={ticked > 0 ? 'Talk live with your ticked sources using your microphone' : 'Tick at least one source first'}
          >
            <Icon name="mic" size={13} /> Talk live with your sources
          </button>
          <button type="button" className="btn quiet nb-chat-new" disabled={busy || (!turns.length && !chatId)} onClick={beginNewChat} title="Start a new notebook chat">
            <Icon name="plus" size={13} /> New chat
          </button>
          {hasSavedActive && canEdit && (
            <button type="button" className="iconbtn nb-chat-del" disabled={busy} onClick={removeActiveChat} title="Delete this saved chat" aria-label="Delete this saved chat">
              <Icon name="trash" size={13} />
            </button>
          )}
        </div>
      )}
      {liveTalkOpen && (
        <div className="nb-live-talk-wrap">
          <TalkPanel
            title="Talk live with your sources"
            sourceContext={talkContext}
            onClose={onCloseLiveTalk}
            onAskFallback={canEdit && aiReady && ticked > 0 ? onVoiceFallback : undefined}
          />
        </div>
      )}
      <div className="nb-thread" ref={thread} aria-live="polite">
        {turns.length === 0 && !busy && (
          <div className="nb-ask-empty">
            <Icon name="sparkle" size={20} />
            <h2>Ask about these sources</h2>
            <p>Every answer comes only from the ticked sources. Each numbered chip opens the passage it came from; when they don’t say, you’re told so.</p>
          </div>
        )}
        {turns.map((t, i) => (
          <article key={i} className="nb-turn">
            <p className="nb-q">{t.question}</p>
            {t.error ? (
              <p className="nb-error">
                <Icon name="warning" size={14} /> {t.error}
              </p>
            ) : t.answer?.refused ? (
              <div className="nb-a is-refused">
                <Icon name="info" size={15} />
                <p>{NOTEBOOK_REFUSAL} Try other words, or tick more sources.</p>
              </div>
            ) : t.answer ? (
              <div className="nb-a">
                <div className="markdown nb-a-words" onClick={(e) => onClick(e, t)} dangerouslySetInnerHTML={{ __html: answerHtml(t.answer.text, t.answer.citations) }} />
                <div className="glabel nb-cites-head">
                  Sources for this answer · {t.answer.citations.length}
                </div>
                <ol className="nb-cites" aria-label="Sources for this answer">
                  {t.answer.citations.map((c) => (
                    <li key={c.n}>
                      <button type="button" className="nb-cite srcrow" onClick={() => openPassage(c)} title={`${c.title}${whereWords(c) ? `, ${whereWords(c)}` : ''}: “${c.quote}”`}>
                        <span className="gtile xs slate">{c.n}</span>
                        <span className="nb-cite-name clip">{c.title}</span>
                        <span className="n clip">· “{c.quote}”</span>
                      </button>
                    </li>
                  ))}
                </ol>
                <div className="nb-a-tools">
                  <span className="nb-a-from">
                    From {t.answer.read} {t.answer.read === 1 ? 'passage' : 'passages'}
                  </span>
                  {canEdit && (
                    <button type="button" className="btn" onClick={() => void saveAnswer(t)}>
                      <Icon name="filePlus" size={13} /> Save as a note
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(t.answer!.text).then(() => toast('Copied.'), showError)}>
                    <Icon name="copy" size={13} /> Copy
                  </button>
                </div>
              </div>
            ) : (
              <div className="nb-a is-busy" aria-busy="true">
                <span />
                <span />
                <span />
                <small>Reading the ticked sources…</small>
              </div>
            )}
          </article>
        ))}
      </div>
      {!aiReady && <AiSetup compact why={aiNote} />}
      <form
        className="nb-compose ask float"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <span className="tag slate">
          {ticked} {ticked === 1 ? 'source' : 'sources'}
        </span>
        <textarea
          ref={box}
          rows={1}
          value={draft}
          disabled={!!blocked || !canEdit}
          placeholder={blocked || 'Ask about the ticked sources…'}
          aria-label="Ask a question about the ticked sources"
          onChange={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button type="submit" className="nb-send send" disabled={!draft.trim() || busy || !!blocked} title="Ask (Enter)" aria-label="Ask">
          <Icon name="send" size={16} />
        </button>
      </form>
    </section>
  );
}

// ── Studio & Interactive Audio Briefing Player ───────────────────────────────────────────────────────────────────

function AudioBriefingCard({
  output,
  canAsk,
  onAskHosts,
  onTalkLive,
}: {
  output: NotebookOutput;
  canAsk: boolean;
  onAskHosts(question: string, turn: ScriptLine | null): void;
  onTalkLive(turn: ScriptLine | null): void;
}) {
  const player = useAudioPlayer();
  const isThis = player.path === output.path;
  const isPlaying = isThis && player.playing;
  const isPaused = isThis && player.paused;
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');

  const handleInterrupt = () => {
    if (isPlaying) pauseAudioBriefing();
    setAsking((prev) => !prev);
  };

  const submitInterrupt = () => {
    const q = question.trim();
    if (!q) return;
    onAskHosts(q, isThis ? player.currentTurn : null);
    setQuestion('');
    setAsking(false);
  };

  const progressInt = isThis ? Math.round(player.progress * 1000) : 0;
  const timeText = !isThis
    ? ''
    : player.mode === 'audio'
      ? `${formatClockSeconds(player.currentTime)} / ${formatClockSeconds(player.duration)}`
      : `${Math.min(player.lines.length, player.activeTurnIndex + 1)} / ${player.lines.length}`;

  return (
    <div className="nb-audio-player">
      <div className="nb-audio-controls">
        <button
          type="button"
          className={`nb-out-act${isPlaying ? ' is-on' : ''}`}
          disabled={isThis && player.loading}
          onClick={() => void toggleAudioBriefing(output.path).catch(showError)}
          aria-pressed={isPlaying}
          title={isPlaying ? 'Pause audio briefing' : isPaused ? 'Resume audio briefing' : 'Play audio briefing'}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={12} />
          <span>{isThis && player.loading ? (player.statusText || 'Generating two-host audio briefing…') : isPlaying ? 'Pause' : isPaused ? 'Resume' : 'Listen'}</span>
        </button>
        {isThis && (
          <>
            <button
              type="button"
              className="nb-out-act nb-audio-speed"
              onClick={() => cycleAudioSpeed()}
              title="Change playback speed"
              aria-label={`Playback speed ${player.speed}×`}
            >
              {player.speed}×
            </button>
            <button
              type="button"
              className="nb-out-act nb-audio-stop"
              onClick={() => {
                stopReading();
                setAsking(false);
              }}
              title="Stop audio briefing"
              aria-label="Stop audio briefing"
            >
              <Icon name="stop" size={11} />
            </button>
          </>
        )}
        <button
          type="button"
          className={`nb-out-act nb-audio-ask${asking ? ' is-on' : ''}`}
          disabled={!canAsk}
          onClick={handleInterrupt}
          aria-expanded={asking}
          title={canAsk ? 'Pause and ask a follow-up grounded in this turn and the ticked sources' : 'Tick a source and enable AI to ask the hosts'}
        >
          <Icon name="chat" size={12} /> Ask the hosts
        </button>
        <button
          type="button"
          className="nb-out-act nb-audio-live"
          disabled={!canAsk}
          onClick={() => {
            if (isPlaying) pauseAudioBriefing();
            onTalkLive(isThis ? player.currentTurn : null);
          }}
          title={canAsk ? 'Open live voice conversation seeded with your ticked sources' : 'Tick a source and enable AI to talk live'}
        >
          <Icon name="mic" size={12} /> Talk live with your sources
        </button>
      </div>

      {isThis && (
        <div className="nb-audio-scrub">
          <input
            type="range"
            min={0}
            max={1000}
            value={progressInt}
            onChange={(e) => seekAudioBriefing(Number(e.currentTarget.value) / 1000)}
            aria-label="Audio briefing progress"
          />
          {timeText && <span className="nb-audio-time">{timeText}</span>}
        </div>
      )}

      {isThis && player.loading && player.statusText && (
        <p className="nb-audio-paused-note" role="status">
          {player.statusText}
        </p>
      )}

      {isThis && !player.loading && player.mode === 'speech' && player.fallbackNotice && (
        <p className="nb-audio-paused-note" role="status">
          {player.fallbackNotice}
        </p>
      )}

      {isThis && player.currentTurn && (
        <p className="nb-audio-turn" title={player.currentTurn.text}>
          <strong>{player.currentTurn.voice}:</strong> {player.currentTurn.text}
        </p>
      )}

      {asking && (
        <form
          className="nb-audio-interrupt"
          onSubmit={(e) => {
            e.preventDefault();
            submitInterrupt();
          }}
        >
          {isThis && player.loading && player.statusText && (
        <p className="nb-audio-paused-note" role="status">
          {player.statusText}
        </p>
      )}

      {isThis && !player.loading && player.mode === 'speech' && player.fallbackNotice && (
        <p className="nb-audio-paused-note" role="status">
          {player.fallbackNotice}
        </p>
      )}

      {isThis && player.currentTurn && (
            <small className="nb-audio-paused-note">
              Paused at {player.currentTurn.voice}: “{player.currentTurn.text.slice(0, 72)}{player.currentTurn.text.length > 72 ? '…' : ''}”
            </small>
          )}
          <div className="nb-audio-interrupt-row">
            <input
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.currentTarget.value)}
              placeholder="Ask a follow-up question…"
              aria-label="Follow-up question for the hosts"
            />
            <button type="submit" className="button primary" disabled={!question.trim()}>
              Ask
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function MindMapConceptsCard({
  output,
  canAsk,
  defaultOpen,
  onAskConcept,
}: {
  output: NotebookOutput;
  canAsk: boolean;
  defaultOpen: boolean;
  onAskConcept(concept: string): void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [concepts, setConcepts] = useState<MindMapConcepts | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || concepts) return;
    let alive = true;
    setLoading(true);
    void window.nv.files
      .readText(output.path)
      .then((raw) => {
        if (alive) setConcepts(extractMindMapConcepts(raw));
      })
      .catch(() => {
        if (alive) setConcepts({ topic: '', branches: [], allConcepts: [] });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, output.path, concepts]);

  return (
    <div className="nb-mm-qa">
      <button
        type="button"
        className={`nb-out-act nb-mm-toggle${open ? ' is-on' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Explore mind map concepts and click any node to ask a grounded question"
      >
        <Icon name="sparkle" size={12} />
        <span>{open ? 'Hide concepts' : 'Explore concepts'}</span>
      </button>
      {open && (
        <div className="nb-mm-panel" role="region" aria-label={`Concepts in ${output.title}`}>
          {loading ? (
            <p className="nb-mm-hint">Reading concept nodes…</p>
          ) : !concepts || concepts.allConcepts.length === 0 ? (
            <p className="nb-mm-hint">Open the mind map canvas to view its nodes.</p>
          ) : (
            <>
              <p className="nb-mm-hint">Click any concept to ask a cited question in chat:</p>
              <div className="nb-mm-pills">
                {concepts.branches.length > 0
                  ? concepts.branches.map((branch) => (
                      <div key={branch.id} className="nb-mm-branch">
                        <button
                          type="button"
                          className="nb-mm-pill is-branch"
                          disabled={!canAsk}
                          title={`Ask: Explain ${branch.label} based on these sources`}
                          onClick={() => onAskConcept(branch.label)}
                        >
                          {branch.label}
                        </button>
                        {branch.leaves.map((leaf) => (
                          <button
                            key={`${branch.id}-${leaf}`}
                            type="button"
                            className="nb-mm-pill"
                            disabled={!canAsk}
                            title={`Ask: Explain ${leaf} based on these sources`}
                            onClick={() => onAskConcept(leaf)}
                          >
                            {leaf}
                          </button>
                        ))}
                      </div>
                    ))
                  : concepts.allConcepts.map((concept) => (
                      <button
                        key={concept}
                        type="button"
                        className="nb-mm-pill"
                        disabled={!canAsk}
                        title={`Ask: Explain ${concept} based on these sources`}
                        onClick={() => onAskConcept(concept)}
                      >
                        {concept}
                      </button>
                    ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Studio({
  nb,
  ticked,
  onAskHosts,
  onTalkLive,
  onAskConcept,
}: {
  nb: NotebookState;
  ticked: number;
  onAskHosts(question: string, turn: ScriptLine | null): void;
  onTalkLive(turn: ScriptLine | null): void;
  onAskConcept(concept: string): void;
}) {
  const aiReady = useApp((s) => !!s.settings?.ai.ready);
  const canEdit = useApp((s) => s.canEdit);
  const [making, setMaking] = useState<StudioKind | null>(null);
  const make = (kind: StudioKind) => {
    setMaking(kind);
    window.nv.notebook
      .make(nb.folder, kind)
      .then((path) => {
        const label = STUDIO.find((s) => s.kind === kind)!.label;
        toast(`${label} made in ${nb.name}’s Notebook folder.`, { label: kind === 'flashcards' ? 'Review' : 'Open', run: () => (kind === 'flashcards' ? openModal({ kind: 'review-cards', path }) : A.openPath(path, { where: 'tab' })) });
      }, showError)
      .finally(() => setMaking(null));
  };
  const why = !canEdit ? 'These notes are open for reading only.' : !aiReady ? NOT_READY_WORDS : ticked === 0 ? 'Tick at least one source first.' : '';
  const canAsk = canEdit && aiReady && ticked > 0;
  const outputs = useMemo(() => nb.outputs.slice(0, 30), [nb.outputs]);
  const newestMindMapPath = useMemo(() => outputs.find((o) => o.kind === 'mindmap')?.path ?? null, [outputs]);
  return (
    <aside className="nb-pane nb-studio" aria-label="Studio">
      <span className="glabel">Make from these sources</span>
      <div className="nb-make card">
        {STUDIO.map((s) => (
          <button type="button" key={s.kind} className={`nb-make-item${making === s.kind ? ' is-making' : ''}`} disabled={!!why || (!!making && making !== s.kind)} aria-busy={making === s.kind} onClick={() => making === null && make(s.kind)} title={why || `${s.label}: ${s.words}`}>
            <span className="gtile xs blue">
              <Icon name={STUDIO_ICONS[s.kind]} size={13} />
            </span>
            <span className="nb-make-label">{making === s.kind ? 'Making…' : s.label}</span>
          </button>
        ))}
      </div>
      {why && <p className="nb-foot">{why}</p>}
      <div className="glabel nb-made-head">
        Made · {outputs.length}
      </div>
      {outputs.length === 0 ? (
        <p className="nb-none">What the Studio makes is saved in {nb.folder ? `${nb.folder}/` : ''}Notebook, and listed here.</p>
      ) : (
        <ul className="nb-outs">
          {outputs.map((o) => (
            <li key={o.path} className={`nb-out card${o.kind === 'mindmap' ? ' is-mindmap' : ''}`}>
              <button type="button" className="nb-out-name" onClick={(e) => openFrom(o.path, e)} title={o.path}>
                <span className="gtile xs slate">
                  <Icon name={KIND_ICONS[o.kind]} size={13} />
                </span>
                <span className="clip">{o.title}</span>
                <small>{whenAgo(o.made)}</small>
              </button>
              {o.kind === 'flashcards' && (
                <button type="button" className="nb-out-act" onClick={() => openModal({ kind: 'review-cards', path: o.path })} title="Review these flashcards">
                  Review{o.due ? <span className="nb-due">{o.due}</span> : null}
                </button>
              )}
              {o.kind === 'audio' && (
                <AudioBriefingCard output={o} canAsk={canAsk} onAskHosts={onAskHosts} onTalkLive={onTalkLive} />
              )}
              {o.kind === 'mindmap' && (
                <MindMapConceptsCard
                  output={o}
                  canAsk={canAsk}
                  defaultOpen={o.path === newestMindMapPath}
                  onAskConcept={onAskConcept}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
