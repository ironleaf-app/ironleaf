// Capture: the ways into the notes from elsewhere. The box over any app, lines sent to a place, meetings, the browser,
// a mailbox and the phone.

import { useEffect, useMemo } from 'react';
import type { MailInConfig } from '../../../../../main/mail-in';
import { acceleratorOf, DEFAULT_CAPTURE_KEY, keyWords } from '../../../../../shared/capture';
import { captureFlowCommandId, DEFAULT_HEADING, MAX_FLOWS, TARGET_WORDS, type CaptureFlow, type FlowTarget } from '../../../../../shared/capture-flows';
import { codeWords } from '../../../../../shared/clipper';
import { qrMatrix, qrPath } from '../../../../../shared/qr';
import { plural } from '../../../../../shared/words';
import { pickFile } from '../../../components/Pickers';
import { formatHotkey } from '../../../lib/hotkeys';
import { uniqueId } from '../../../lib/ids';
import * as A from '../../../state/actions';
import { CAPTURE_COMMANDS } from '../../../state/captureFlows';
import { typeOfPath } from '../../../state/noteTypes';
import { switchMic, useMics } from '../../../state/recorder';
import { showError, toast, useApp, usePrefs } from '../../../state/store';
import { Btn, Field, Part, PickOne, Switch, Tool } from '../../kit/parts';
import { Ask, Box, Choice, Combo, More, OnOff, set, Setting, useAct, useRead, when } from './parts';

const copy = (words: string) => void navigator.clipboard.writeText(words).then(() => toast('Copied.'), showError);

function QuickCapture() {
  const { captureKey } = usePrefs();
  const [status, setStatus] = useRead(() => window.nv.capture.status());
  // The main side takes hold of the key a moment after it is saved.
  useEffect(() => {
    const t = setTimeout(() => void window.nv.capture.status().then(setStatus), 200);
    return () => clearTimeout(t);
  }, [captureKey]);
  const keep = (combo: string) => {
    const key = acceleratorOf(combo);
    if (key) set({ captureKey: key });
    else toast('Use Ctrl, Alt or the Windows key with another key, so typing never opens it.');
  };
  return (
    <>
      <Setting name="Quick capture" say="A small box over whatever you’re doing, for a note, a next step or a picture of the screen.">
        {captureKey && <Btn kind="quiet" onClick={() => void window.nv.capture.show()}>Try it</Btn>}
        <Switch on={!!captureKey} name="Quick capture" onChange={(on) => set({ captureKey: on ? DEFAULT_CAPTURE_KEY : '' })} />
      </Setting>
      {captureKey && (
        <Setting name="Its keys" say={status?.words}>
          {captureKey !== DEFAULT_CAPTURE_KEY && <Tool icon="undo" name={`Back to ${keyWords(DEFAULT_CAPTURE_KEY)}`} onClick={() => set({ captureKey: DEFAULT_CAPTURE_KEY })} />}
          <Combo name="Quick capture" keys={keyWords(captureKey)} onKeys={keep} />
        </Setting>
      )}
    </>
  );
}

/** Places a line goes from anywhere in Ironleaf, each with its own keys if wanted. */
function Flows() {
  const { captureFlows: flows, hotkeys } = usePrefs();
  const notes = useApp((s) => s.notes);
  const projects = useMemo(() => notes.filter((n) => typeOfPath(n.path)?.id === 'project').sort((a, b) => a.title.localeCompare(b.title)), [notes]);
  const save = (captureFlows: CaptureFlow[]) => set({ captureFlows });
  const change = (i: number, patch: Partial<CaptureFlow>) => save(flows.map((f, n) => (n === i ? { ...f, ...patch } : f)));
  const aim = async (i: number, target: FlowTarget) => {
    const note = target === 'note' ? await pickFile('Which note?', notes.map((n) => n.path), A.titleOf) : undefined;
    if (target !== 'note' || note) change(i, { target, note: note ?? undefined, project: '', heading: DEFAULT_HEADING[target] });
  };
  const keysFor = (i: number, combo?: string) => {
    const { [captureFlowCommandId(i)]: _, ...rest } = hotkeys;
    set({ hotkeys: combo ? { ...rest, [captureFlowCommandId(i)]: combo } : rest });
  };
  const open = CAPTURE_COMMANDS[0];
  return (
    <>
      <Setting name="Send a line somewhere" find="Capture flows" say={<>{formatHotkey(hotkeys[open.id] || open.hotkey || '')} adds a line to one of these with the time on it, without opening the note.</>}>
        <Btn disabled={flows.length >= MAX_FLOWS} title={flows.length >= MAX_FLOWS ? `${MAX_FLOWS} is the most` : undefined} onClick={() => save([...flows, { id: uniqueId('flow'), name: 'Inbox', target: 'inbox', heading: DEFAULT_HEADING.inbox, stamp: 'date-time', kind: 'line' }])}>Add a place</Btn>
      </Setting>
      {flows.map((f, i) => (
        <details key={f.id} className="set-flow">
          <summary>
            <b>{f.name}</b>
            <span>{f.target === 'note' ? A.titleOf(f.note ?? '') : f.target === 'project-log' && f.project ? A.titleOf(f.project) : TARGET_WORDS[f.target]}</span>
          </summary>
          <div className="set-three">
            <Field name="Its name"><Box name="Its name" value={f.name} onSave={(name) => change(i, { name: name || TARGET_WORDS[f.target] })} /></Field>
            <Field name="Where it goes"><Choice name="Where it goes" value={f.target} of={Object.entries(TARGET_WORDS) as [FlowTarget, string][]} onChange={(t) => void aim(i, t)} /></Field>
            {f.target === 'project-log' && <Field name="Which project"><Choice name="Which project" value={f.project ?? ''} of={[['', 'Ask each time'], ...projects.map((p) => [p.path, p.title] as const)]} onChange={(project) => change(i, { project })} /></Field>}
            <Field name="Under the heading"><Box name="Under the heading" value={f.heading} onSave={(heading) => change(i, { heading: heading || DEFAULT_HEADING[f.target] })} /></Field>
            <Field name="With"><Choice name="With" value={f.stamp} of={[['date-time', 'The date and time'], ['time', 'The time']]} onChange={(stamp) => change(i, { stamp })} /></Field>
            <Field name="As"><Choice name="As" value={f.kind} of={[['line', 'A line'], ['task', 'A task']]} onChange={(kind) => change(i, { kind })} /></Field>
          </div>
          <div className="set-ask-acts">
            <Combo name={f.name} keys={formatHotkey(hotkeys[captureFlowCommandId(i)] ?? '')} onKeys={(combo) => keysFor(i, combo)} />
            {f.target === 'note' && <Btn kind="quiet" onClick={() => void aim(i, 'note')}>Another note…</Btn>}
            {hotkeys[captureFlowCommandId(i)] && <Btn kind="quiet" onClick={() => keysFor(i)}>No keys</Btn>}
            <Btn kind="quiet" onClick={() => save(flows.filter((_, n) => n !== i))}>Remove</Btn>
          </div>
        </details>
      ))}
    </>
  );
}

function Meetings() {
  const { meetingMic, meetingAudio } = usePrefs();
  const mics = useMics();
  const known = mics.some((m) => m.id === meetingMic);
  return (
    <>
      <Setting name="Meeting microphone">
        <Choice name="Meeting microphone" value={known ? meetingMic : ''} of={[...(mics.some((m) => !m.id) ? [] : [['', 'The PC’s own choice'] as const]), ...mics.map((m) => [m.id, m.label] as const)]} onChange={(id) => void switchMic(id).catch(showError)} />
      </Setting>
      <Setting name="After notes are made" say="A recording that couldn’t all be written down is always kept.">
        <PickOne name="After notes are made" value={meetingAudio} of={[{ id: 'keep', label: 'Keep the recording' }, { id: 'delete', label: 'Put it in Recently deleted' }]} onChange={(meetingAudio) => set({ meetingAudio, meetingAudioChosen: true })} />
      </Setting>
      {window.nv.window.platform === 'win32' && <OnOff of="meetingSystemAudio" name="Record the PC’s sound too" say="The other people on a call, as well as your microphone." />}
    </>
  );
}

function Clipper() {
  const on = usePrefs().clipperEnabled !== false;
  const [status, setStatus] = useRead(() => window.nv.clipper.status());
  return (
    <>
      <Setting name="Web clipper" say="Pages, selections and screenshots from Chrome or Edge, into your notes. It talks only to this PC.">
        <Switch on={on} name="Web clipper" onChange={(next) => (set({ clipperEnabled: next }), void window.nv.clipper.set(next).then(setStatus, showError))} />
      </Setting>
      {on && status && (
        <Setting name="Pairing code" say={<>Load the clipper’s folder in the browser once, then type this code into it. {status.paired ? `${plural(status.paired, 'browser')} paired.` : 'No browser paired yet.'}</>}>
          <code className="set-key">{codeWords(status.code)}</code>
          <Btn kind="quiet" onClick={() => copy(status.code)}>Copy</Btn>
          <Btn onClick={() => void window.nv.clipper.reveal()}>Show the folder</Btn>
        </Setting>
      )}
    </>
  );
}

function MailIn() {
  const api = window.nv.mailIn;
  const [view, setView] = useRead(() => api.status());
  const [busy, act] = useAct();
  useEffect(() => api.onChanged(setView), []);
  if (!view) return null;
  const save = (patch: Partial<MailInConfig>, pass = '') => act(async () => setView(await api.set(patch, pass)));
  const ready = !!view.host && !!view.user && view.hasPassword;
  return (
    <>
      <Setting
        name="Mail to Ironleaf"
        say="Forward anything to a mailbox of your own and it lands in your Inbox, attachments and all."
        below={
          view.on && (
            <Ask
              ok={ready ? 'Save' : 'Connect'}
              boxes={[
                { id: 'host', name: 'Mail server', value: view.host, placeholder: 'imap.example.com' },
                { id: 'port', name: 'Port', value: String(view.port) },
                { id: 'user', name: 'User name', value: view.user },
                { id: 'pass', name: 'App password', secret: true, optional: view.hasPassword, placeholder: view.hasPassword ? 'Kept on this PC' : '', help: view.canKeep ? 'Kept in this PC’s protected store, and only ever sent to that server.' : 'This PC can’t protect a saved password right now, so it won’t be kept.' },
              ]}
              run={async (t) => {
                await api.set({ host: t.host, port: Number(t.port) || 993, user: t.user }, t.pass);
                setView(await api.check());
              }}
            >
              {view.host && <Btn kind="quiet" onClick={() => void act(async () => setView(await api.forget()))}>Forget this mailbox</Btn>}
            </Ask>
          )
        }
      >
        <Switch on={view.on} name="Mail to Ironleaf" onChange={(on) => void save({ on })} />
      </Setting>
      {view.on && ready && (
        <>
          <Setting name="Last look" say={view.checking ? 'Looking now.' : `${view.lastChecked ? `${when(view.lastChecked)}. ` : 'Not yet. '}${view.words}${view.landed ? ` ${plural(view.landed, 'message')} filed so far.` : ''}`}>
            <Btn disabled={busy || view.checking} onClick={() => void act(async () => setView(await api.check()))}>Look now</Btn>
            <Choice name="Check every" value={String(view.every)} of={[['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['30', 'Every 30 minutes'], ['60', 'Every hour']]} onChange={(every) => void save({ every: Number(every) })} />
          </Setting>
          <Setting name="Folder to watch" say="Only unread mail in this folder or label is taken.">
            <Box name="Folder to watch" value={view.folder} onSave={(folder) => void save({ folder })} />
          </Setting>
          <Setting name="After it’s in your Inbox">
            <PickOne name="After it’s in your Inbox" value={view.after} of={[{ id: 'read', label: 'Mark it read' }, { id: 'move', label: 'Move it' }]} onChange={(after) => void save({ after })} />
            {view.after === 'move' && <Box name="Move it to" value={view.moveTo} onSave={(moveTo) => void save({ moveTo })} />}
          </Setting>
        </>
      )}
    </>
  );
}

function Code({ link }: { link: string }) {
  const m = useMemo(() => qrMatrix(link), [link]);
  return <svg className="set-code" viewBox={`-4 -4 ${m.length + 8} ${m.length + 8}`} role="img" aria-label="Code to point your phone at" shapeRendering="crispEdges"><path d={qrPath(m)} /></svg>;
}

function Phone() {
  const api = window.nv.phoneCapture;
  const [view, setView] = useRead(() => api.status());
  const [busy, act] = useAct();
  if (!view) return null;
  const run = (work: () => ReturnType<typeof api.status>) => void act(async () => setView(await work()));
  return (
    <>
      <Setting
        name="Capture from your phone"
        say="A small page on your own Wi-Fi for a note, a task or a photo. No app to install."
        below={
          view.on && (
            <div className="set-phone">
              {view.link && <Code link={view.link} />}
              <div className="d-prose">
                <p>Point your phone’s camera at the code, then add the page to its home screen. {view.words}</p>
                {view.link && <p><span className="set-path">{view.link}</span> <button type="button" className="d-link" onClick={() => copy(view.link)}>Copy it</button></p>}
                <p>Anyone on your network with this link can add notes, tasks and photos to your Inbox{view.today ? ', and read today’s tasks and agenda' : ''}. They can’t open your notes. Turn it off or make a new link and it stops at once.</p>
              </div>
            </div>
          )
        }
      >
        {view.on && <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.renew())}>Make a new link</Btn>}
        <Switch on={view.on} name="Capture from your phone" onChange={(on) => run(() => api.set(on))} />
      </Setting>
      {view.on && (
        <Setting name="Today on the phone" say="The page shows today’s tasks and agenda as well, to read. Private notes never.">
          <Switch on={view.today} name="Today on the phone" onChange={(on) => run(() => api.setToday(on))} />
        </Setting>
      )}
    </>
  );
}

export function Capture() {
  const { captureNoProject } = usePrefs();
  return (
    <>
      <Part name="From anywhere on this PC">
        <QuickCapture />
        <Setting name="With no project" say="Where a note or a task goes when you don’t say.">
          <PickOne name="With no project" value={captureNoProject} of={[{ id: 'inbox', label: 'The Inbox' }, { id: 'daily', label: 'Today’s note' }]} onChange={(captureNoProject) => set({ captureNoProject, captureNoProjectChosen: true })} />
        </Setting>
        <OnOff of="captureToAssets" name="Pictures and files go to your assets" say="Off keeps them with their note, or in the project’s own folder." />
      </Part>
      <Part name="Meetings"><Meetings /></Part>
      <Part name="From elsewhere">
        <Clipper />
        <Phone />
        <MailIn />
      </Part>
      <More><Flows /></More>
    </>
  );
}
