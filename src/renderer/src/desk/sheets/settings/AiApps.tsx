// Other AI apps on this PC (Claude, ChatGPT, Cursor and the like) using the notes through Ironleaf: off until switched
// on, reading only or changing too, each app's set-up to paste, and everything they did, with Undo. The server is
// src/main/mcp-local.ts and src/main/mcp-http.ts.

import { useEffect, useState } from 'react';
import type { ActivityView, LocalMcpLevel } from '../../../../../shared/agent-access';
import { MCP_HTTP_PORT, MCP_SETUP_APPS, mcpClaudeCodeCommand, mcpSetupJson } from '../../../../../shared/mcp-local';
import { confirm } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { agoWords, refreshAgents, setAgentsState, useAgents, useNow } from '../../../state/agents';
import { openModal } from '../../../state/modals';
import { docs } from '../../../state/docs';
import { loadFiles, loadNotes, showError, toast, useApp } from '../../../state/store';
import { RULES_FILE, rulesFile } from '../../../../../shared/writing-rules';
import { Btn, PickOne, Row, Rows, Switch } from '../../kit/parts';
import { usePolicyAllows } from './Managed';
import { Box, Setting, useRead } from './parts';

function Paste({ text }: { text: string }) {
  return (
    <div className="set-paste">
      <pre>{text}</pre>
      <Btn kind="quiet" onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Copied.'), showError)}>Copy</Btn>
    </div>
  );
}

function Did({ list }: { list: ActivityView[] }) {
  const now = useNow(30_000);
  const [all, setAll] = useState(false);
  const undo = (id: string) => void window.nv.agents.undo(id).then(toast, showError).finally(() => void refreshAgents());
  return (
    <Setting
      name="What they did"
      say={list.length ? undefined : 'Nothing yet. Every change another app makes shows here, with Undo.'}
      below={
        list.length > 0 && (
          <>
            <Rows name="What other AI apps did">
              {(all ? list : list.slice(0, 8)).map((e) => {
                const at = e.project?.path ?? e.note;
                return <Row key={e.id} name={e.words} facts={<><span>{e.agentName}</span><span>{agoWords(e.at, now)}</span></>} aside={e.undone ? 'Undone' : e.outcome === 'denied' || e.outcome === 'expired' ? 'Refused' : ''} onOpen={at ? () => A.openPath(at) : undefined} acts={e.canUndo && !e.undone && <Btn kind="quiet" onClick={() => undo(e.id)}>Undo</Btn>} />;
              })}
            </Rows>
            {!all && list.length > 8 && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {list.length}</Btn>}
          </>
        )
      }
    />
  );
}

/** For a program that works in the folder of notes itself: it asks Ironleaf nothing, so it is told in a file it looks for. */
function Rules() {
  const there = useApp((s) => s.byPath.has(RULES_FILE));
  const canEdit = useApp((s) => s.canEdit);
  const write = async () => {
    await docs.writeThrough(RULES_FILE, rulesFile(), 'rules');
    await Promise.all([loadNotes(), loadFiles()]);
    toast('Written. It stays out of your lists.', { label: 'Open', run: () => A.openPath(RULES_FILE) });
  };
  return (
    <Setting name="Rules for writing in your notes" say="A file at the top of your notes that says how to write in them: plainly, one note for each thing, and nothing of yours taken out. AI apps that work in the folder itself read it first. What they changed shows in Changes.">
      {there ? <Btn onClick={() => A.openPath(RULES_FILE)}>Open it</Btn> : <Btn disabled={!canEdit} onClick={() => void write().catch(showError)}>Write the file</Btn>}
    </Setting>
  );
}

export function AiApps() {
  const state = useAgents();
  const allows = usePolicyAllows();
  const mcp = state?.localMcp;
  // The command may be written after this page first opened, so it is looked for again when switched on.
  const [outside] = useRead(() => window.nv.external.state(), mcp?.on);
  useEffect(() => void refreshAgents(), []);
  if (!state || !mcp) return null;
  const save = (patch: { on?: boolean; level?: LocalMcpLevel; http?: boolean; port?: number }) => void window.nv.agents.localMcp(patch).then(setAgentsState, showError);
  const http = state.localMcpHttp;
  const byUrl = mcp.http && http?.on ? { url: http.url, token: http.token } : null;
  const command = outside?.cli ?? state.localMcpCommand ?? '';
  const port = mcp.port ?? MCP_HTTP_PORT;
  const newToken = async () => {
    if (await confirm('Make a new token?', { message: 'Every app given the old one stops reaching your notes until you paste the new one.', ok: 'Make a new one' })) void window.nv.agents.localMcpToken().then(setAgentsState, showError);
  };
  const keepPort = (typed: string) => {
    const n = Number(typed);
    if (n >= 1024 && n <= 65535) save({ port: n });
    else toast('A port is a number from 1024 to 65535.');
  };
  return (
    <>
      <Setting name="Let AI apps use your notes" say="Claude, ChatGPT, Cursor, VS Code and others on this PC can search and read them. Private notes and Secrets are never in reach.">
        <Switch on={mcp.on} name="Let AI apps use your notes" onChange={(on) => save({ on })} />
      </Setting>
      {mcp.on && (
        <>
          <Setting name="What they may do" say={mcp.level === 'edit' ? 'Read, and make and change notes, tasks and projects. Every change is listed here, with Undo.' : 'Look, search and read. Nothing is changed.'}>
            <PickOne<LocalMcpLevel> name="What they may do" value={mcp.level} of={[{ id: 'read', label: 'Only read' }, ...(allows.mcpWrite ? [{ id: 'edit' as const, label: 'Read and change' }] : [])]} onChange={(level) => save({ level })} />
          </Setting>
          <Setting name="Set up an app" say={command || byUrl ? 'Paste what each one needs, then start it again.' : 'What to paste shows here once Ironleaf is installed on this PC.'} below={
            MCP_SETUP_APPS.map((app) => {
              const url = app.id === 'claude-desktop' ? null : byUrl;
              return (command || url) && (
                <details key={app.id} className="set-past">
                  <summary><b>{app.name}</b></summary>
                  <p className="d-said">{app.words}</p>
                  {app.id === 'claude-code' && <Paste text={mcpClaudeCodeCommand(command, url)} />}
                  <Paste text={mcpSetupJson(app.id, command, url)} />
                </details>
              );
            })
          } />
          <details className="set-more">
            <summary>For apps that connect by address</summary>
            <div>
              <Setting name="Local URL" say={!mcp.http ? 'An address on this PC only, with a token.' : (http?.problem ?? (http?.on ? 'Listening, on this PC only.' : 'Starting.'))} below={mcp.http && http && <><Paste text={http.url} /><Paste text={`Authorization: Bearer ${http.token}`} /></>}>
                {mcp.http && <Btn kind="quiet" onClick={() => void newToken()}>Make a new token…</Btn>}
                <Switch on={!!mcp.http} name="Local URL" onChange={(on) => save({ http: on })} />
              </Setting>
              {mcp.http && <Setting name="Port" say={`${MCP_HTTP_PORT} unless another program needs it.`}><Box name="Port" value={String(port)} onSave={keepPort} /></Setting>}
            </div>
          </details>
        </>
      )}
      <Rules />
      <Setting name="Find assistant work" say="Notes, files and reports another assistant saved in a folder, brought in.">
        <Btn onClick={() => openModal({ kind: 'assistant-work' })}>Look for some…</Btn>
      </Setting>
      {(mcp.on || state.activity.length > 0) && <Did list={state.activity} />}
    </>
  );
}
