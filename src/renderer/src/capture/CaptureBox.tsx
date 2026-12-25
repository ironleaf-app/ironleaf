// Quick capture (src/main/capture.ts opens it over whatever the person is doing): a slip to write a note or a task on,
// with a picture of the screen, spoken words or files if wanted. Which project it goes in is suggested, and said in
// words before it is saved. Escape puts it away; what was written waits a couple of minutes.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { chosenSuggestion, parseDue, planCapture, projectNotesFolder, suggestProjects, type CaptureContext, type CaptureKind, type CaptureSaved } from '../../../shared/capture';
import { isFinished } from '../../../shared/finished';
import { HOUSE } from '../../../shared/looks';
import { Btn, PickOne, Tick, Tool } from '../desk/kit/parts';
import { captureApi, dictate, fieldTarget } from '../lib/dictation';
import { isEnterKey } from '../lib/enterKey';
import { errorMessage } from '../lib/errors';
import { wordsMatch } from '../lib/fuzzy';
import { usePickerHover } from '../lib/usePickerHover';
import { wear } from '../lib/wear';
import { CaptureDictation } from './Dictation';

const api = () => window.nv.capture;
/** What was written is kept this long after the slip is put away. */
const KEEP_DRAFT_MS = 2 * 60 * 1000;
const SAVED_MS = 6500;
const ANOTHER = '*';

interface Draft {
  kind: CaptureKind;
  text: string;
  pictures: { id: string; name: string; thumb: string; width: number; height: number }[];
  files: string[];
  /** The project chosen ('' is none); undefined follows the suggestion. */
  picked?: string;
  ignoreDue: boolean;
}
type Project = CaptureContext['projects'][number];

const EMPTY: Draft = { kind: 'note', text: '', pictures: [], files: [], ignoreDue: false };
const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Every project, to find one by its name. */
function Projects({ of, name, current, onPick }: { of: Project[]; name(p: Project): string; current: string; onPick(path: string): void }) {
  const [find, setFind] = useState('');
  const [at, setAt] = useState(0);
  const rows = useRef<HTMLDivElement>(null);
  const list = useMemo(() => {
    const q = find.trim().toLowerCase();
    // What is finished comes last.
    return [...of].filter((p) => !q || wordsMatch(q, p.name)).sort((a, b) => Number(isFinished(a.status)) - Number(isFinished(b.status)) || a.name.localeCompare(b.name));
  }, [of, find]);
  useEffect(() => setAt(0), [find]);
  const hover = usePickerHover(rows, '[aria-selected="true"]', at, setAt);
  return (
    <div className="sl-finder">
      <input
        autoFocus
        className="d-box"
        placeholder="Find a project"
        aria-label="Find a project"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
          if (!step && !(isEnterKey(e) && list[at])) return;
          e.preventDefault();
          e.stopPropagation();
          if (step) setAt((i) => (list.length ? (i + step + list.length) % list.length : 0));
          else onPick(list[at].path);
        }}
      />
      <div className="d-scroll" role="listbox" aria-label="Projects" ref={rows}>
        {list.map((p, i) => (
          <button key={p.path} type="button" role="option" tabIndex={-1} aria-selected={i === at} onMouseEnter={() => hover(i)} onClick={() => onPick(p.path)}>
            <span><b>{name(p)}</b></span>
            <small>{p.path === current ? 'Chosen' : p.status}</small>
          </button>
        ))}
        {!list.length && <p>No project is called that.</p>}
      </div>
    </div>
  );
}

export function CaptureBox() {
  const [ctx, setCtx] = useState<CaptureContext | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [windowTitle, setWindowTitle] = useState<string | null>(null);
  const [saved, setSaved] = useState<CaptureSaved | null>(null);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [over, setOver] = useState(false);
  const [shownAt, setShownAt] = useState(0);
  const shell = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const hiddenAt = useRef(0);
  const last = useRef<Draft | null>(null);
  const timer = useRef(0);
  const now = useRef({ ctx, saved });
  now.current = { ctx, saved };
  const write = () => requestAnimationFrame(() => field.current?.focus());
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const dress = () => {
    const { theme = 'light', look } = now.current.ctx ?? {};
    wear({ look: look ?? { look: HOUSE, lookChanges: {}, looks: [] }, dark: theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) });
  };
  const load = useCallback(async () => {
    const next = await api().context();
    now.current.ctx = next;
    setCtx(next);
    setWindowTitle(next.windowTitle);
    dress();
  }, []);
  // Each time it is shown: the projects and the look as they are now, and a clean slip after a save or a long wait.
  useEffect(() => {
    void load();
    const offs = [
      api().onShown(() => {
        void load();
        if (now.current.saved || (hiddenAt.current && Date.now() - hiddenAt.current > KEEP_DRAFT_MS))
          setDraft((d) => {
            d.pictures.forEach((p) => void api().dropPicture(p.id));
            return { ...EMPTY, kind: d.kind };
          });
        setSaved(null);
        setSaid('');
        setFinding(false);
        setShownAt(Date.now());
      }),
      api().onHidden(() => {
        hiddenAt.current = Date.now();
        setWindowTitle(null);
      }),
      api().onWindow(setWindowTitle),
    ];
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', dress);
    return () => {
      offs.forEach((off) => off());
      media.removeEventListener('change', dress);
    };
  }, [load]);
  useEffect(() => {
    if (!saved) field.current?.focus();
  }, [shownAt, saved]);
  // The window is as tall as the slip.
  useLayoutEffect(() => {
    const el = shell.current!;
    const seen = new ResizeObserver(() => void api().resize(Math.ceil(el.getBoundingClientRect().height)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // The words, and the window the person was in, suggest where it goes; what they choose stays.
  const suggested = useMemo(() => (ctx ? suggestProjects({ text: draft.text, windowTitle, projects: ctx.projects, recent: ctx.recent, now: ctx.now, max: 3 }) : []), [ctx, draft.text, windowTitle]);
  const path = draft.picked ?? chosenSuggestion(suggested)?.path ?? '';
  const project = ctx?.projects.find((p) => p.path === path);
  const twice = (name: string) => (ctx?.projects.filter((p) => p.name === name).length ?? 0) > 1;
  const callIt = (p: { path: string; name: string }) => (twice(p.name) ? `${p.name}, in ${ctx?.projects.find((x) => x.path === p.path)?.folderName ?? projectNotesFolder(p.path)}` : p.name);
  const due = draft.kind === 'task' && !draft.ignoreDue ? parseDue(draft.text.split('\n')[0], new Date()) : null;
  const toAssets = ctx?.toAssets ?? false;
  const things = draft.pictures.length + draft.files.length;
  const plan = ctx && planCapture({ kind: draft.kind, text: draft.text, ignoreDue: draft.ignoreDue, project: project ? { path: project.path, name: project.name, pcFolder: project.hasFolder ? 'folder' : null } : null, pictures: draft.pictures.length, files: draft.files.length, toAssets, noProject: ctx.noProject, dailyPath: 'today', inboxPath: 'Inbox.md', attachmentsFor: () => '', now: new Date() });
  const it = things > 1 ? 'files' : draft.pictures.length ? 'picture' : 'file';
  const goes = !plan ? '' : plan.nextStep ? `A next step in ${project!.name}` : plan.newNote ? `A new note in ${project!.name}` : plan.append ? (plan.append.place === 'daily' ? 'Added to today’s note' : 'Added to your Inbox') : plan.attach?.place === 'assets' ? 'Kept with your files' : plan.attach && project ? `Kept in ${project.name}’s Captures` : '';
  const withIt = !plan?.attach || !(plan.nextStep || plan.newNote || plan.append) ? '' : `, the ${it} ${plan.attach.place === 'assets' ? 'with your files' : plan.attach.place === 'pc' ? 'in its folder on this PC' : plan.newNote ? 'beside it' : plan.append ? 'with it' : 'in its Captures'}`;
  const ready = !busy && !!ctx && (!!draft.text.trim() || (draft.kind === 'note' && things > 0));
  // Words that point at two projects alike are said, so the choice is the person's.
  const top = suggested[0];
  const alike = !project && top?.evidence === 'words' ? suggested.filter((s) => s.evidence === 'words' && s.score === top.score).length : 0;

  const close = () => void api().close();
  // What was saved stays while it is being read.
  const closeWhenIdle = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (shell.current?.matches(':hover, :focus-within')) closeWhenIdle();
      else close();
    }, SAVED_MS);
  };
  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setSaid('');
    try {
      const r = await api().save({ kind: draft.kind, text: draft.text, project: project?.path ?? null, pictures: draft.pictures.map((p) => p.id), files: draft.files, toAssets: things > 0 && toAssets, ignoreDue: draft.ignoreDue });
      last.current = { ...draft, picked: path };
      setSaved(r);
      setFinding(false);
      setDraft({ ...EMPTY, kind: draft.kind });
      closeWhenIdle();
    } catch (err) {
      setSaid(errorMessage(err));
    }
    setBusy(false);
  };
  /** Taken back, with the words on the slip again to change and save. */
  const undo = async () => {
    window.clearTimeout(timer.current);
    const words = await api().undo(saved!.undo).catch((err: unknown) => errorMessage(err));
    if (last.current) setDraft(last.current);
    setSaved(null);
    setSaid(words === 'Undone.' ? 'Undone. Change it and save it again, or press Escape to leave it.' : words);
    write();
  };
  const picture = (r: Awaited<ReturnType<ReturnType<typeof api>['snip']>>) => {
    if (r && 'words' in r) setSaid(r.words);
    else if (r) setDraft((d) => ({ ...d, pictures: [...d.pictures, r] }));
  };
  const snip = async () => {
    setBusy(true);
    setSaid('');
    picture(await api().snip().catch((err: unknown) => ({ words: errorMessage(err) })));
    setBusy(false);
    write();
  };
  const words = (text: string) => setDraft((d) => ({ ...d, text, ignoreDue: d.ignoreDue && !!parseDue(text, new Date()) }));
  const speak = () => field.current && void dictate(fieldTarget(field.current, words), (heard) => setSaid(heard ?? ''), captureApi(), { prefs: { meetingMic: ctx?.dictateMic ?? '', dictationClean: ctx?.dictateClean !== false }, notify: setSaid });
  const addFiles = (list: FileList) => {
    const paths = [...list].map((f) => window.nv.files.pathOf(f)).filter((p): p is string => !!p);
    if (!paths.length) return setSaid('Drop files from File Explorer to bring them in.');
    setDraft((d) => ({ ...d, files: [...new Set([...d.files, ...paths])].slice(0, 20) }));
  };
  const setKind = (kind: CaptureKind) => (set({ kind, ignoreDue: false }), write());
  const goTo = (to: string) => {
    if (to === ANOTHER) return setFinding(true);
    set({ picked: to });
    setFinding(false);
    write();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const held = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') finding ? (setFinding(false), write()) : close();
      else if (saved && held && e.key.toLowerCase() === 'z') void undo();
      else if (saved && e.key === 'Enter' && saved.open) void api().open(saved.open);
      else if (!saved && held && e.key === 'Enter') void save();
      else if (!saved && held && e.key.toLowerCase() === 't' && !e.shiftKey) setKind(draft.kind === 'task' ? 'note' : 'task');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const choices = [...(project && !suggested.some((s) => s.path === project.path) ? [{ path: project.path, name: project.name, reason: 'Chosen' }] : []), ...suggested];
  return (
    <div
      ref={shell}
      className="sl-cap"
      role="dialog"
      aria-label="Quick capture"
      data-over={over || undefined}
      onDragOver={(e) => {
        if (saved) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!saved && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
      }}
    >
      {saved ? (
        <div className="sl-kept" role="status">
          <p><b>{saved.words}</b>{saved.detail && <small>{saved.detail}</small>}</p>
          <Btn kind="quiet" title="Ctrl+Z" onClick={() => void undo()}>Undo</Btn>
          {saved.open && <Btn kind="main" autoFocus onClick={() => void api().open(saved.open)}>Open it</Btn>}
        </div>
      ) : (
        <>
          <textarea
            ref={field}
            value={draft.text}
            rows={draft.kind === 'task' ? 1 : 3}
            spellCheck
            placeholder={draft.kind === 'task' ? 'What needs doing? Say when, like “by Friday”' : 'Write it down'}
            aria-label={draft.kind === 'task' ? 'The task' : 'The note'}
            onChange={(e) => words(e.target.value)}
            onPaste={(e) => {
              const file = [...e.clipboardData.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
              if (!file) return;
              e.preventDefault();
              void file.arrayBuffer().then((b) => api().addPicture(new Uint8Array(b))).then(picture);
            }}
            onKeyDown={(e) => {
              // A task is one line, so Enter saves it.
              if (draft.kind !== 'task' || !isEnterKey(e) || e.shiftKey || e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              void save();
            }}
          />
          {due && <p className="d-said">Due {due.words}, from “{due.phrase}”. <button type="button" className="d-link" onClick={() => set({ ignoreDue: true })}>That isn’t a date</button></p>}
          {things > 0 && (
            <ul className="sl-with">
              {draft.pictures.map((p) => (
                <li key={p.id}>
                  <img src={p.thumb} alt={p.name} />
                  <Tool icon="close" size={13} name="Take the picture off" onClick={() => (void api().dropPicture(p.id), set({ pictures: draft.pictures.filter((x) => x.id !== p.id) }))} />
                </li>
              ))}
              {draft.files.map((f) => (
                <li key={f} title={f}>
                  <span>{nameOf(f)}</span>
                  <Tool icon="close" size={13} name={`Take ${nameOf(f)} off`} onClick={() => set({ files: draft.files.filter((x) => x !== f) })} />
                </li>
              ))}
            </ul>
          )}
          <div className="sl-goes">
            <PickOne
              name="Where it goes"
              value={finding ? ANOTHER : path}
              onChange={goTo}
              of={[...choices.map((c) => ({ id: c.path, label: callIt(c), title: c.reason })), { id: '', label: ctx?.noProject === 'inbox' ? 'Inbox' : 'Today’s note' }, ...(ctx && ctx.projects.length > choices.length ? [{ id: ANOTHER, label: 'Another project' }] : [])]}
            />
            {alike > 1 && <p className="d-said">{top!.reason}, which is on {alike === 2 ? 'two' : alike} of your projects.</p>}
          </div>
          {finding && ctx && <Projects of={ctx.projects} name={callIt} current={path} onPick={goTo} />}
          {things > 0 && <label className="sl-tick"><Tick on={toAssets} name={`Keep the ${it} with your files and pictures`} onChange={(on) => (setCtx((c) => c && { ...c, toAssets: on }), void api().remember({ toAssets: on }))} /><span>Keep the {it} with your files and pictures</span></label>}
          {said && <p className="d-said" role="status">{said}</p>}
          <footer>
            <Tool icon="scissors" name="Take a picture of part of the screen" disabled={busy} onClick={() => void snip()} />
            <Tool icon="mic" name="Speak instead of typing" onClick={speak} />
            <p className="d-said">{goes}{withIt}</p>
            <PickOne<CaptureKind> name="What it is" value={draft.kind} onChange={setKind} of={[{ id: 'note', label: 'Note', title: 'Ctrl+T changes it' }, { id: 'task', label: 'Task', title: 'Ctrl+T changes it' }]} />
            <Btn kind="main" title={draft.kind === 'task' ? 'Enter' : 'Ctrl+Enter'} disabled={!ready} onClick={() => void save()}>Save the {draft.kind}</Btn>
          </footer>
          <CaptureDictation />
        </>
      )}
    </div>
  );
}
