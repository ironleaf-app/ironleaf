// Connecting an AI: who can answer, and the one or two things each has to be told. The same in Settings and on the Ask
// page, where there is nobody to ask until it is done.

import { useEffect, useRef, useState } from 'react';
import type { ModelConnectionKind, ModelsView } from '../../../../../shared/types';
import { Btn, Row, Rows } from '../../kit/parts';
import { usePolicyAllows } from './Managed';
import { Ask, type AskBox } from './parts';

type OwnKind = Exclude<ModelConnectionKind, 'ironleaf'>;
type Kind = { kind: OwnKind; name: string; say: string; url: string; key?: string; typed?: boolean };
const KINDS: readonly Kind[] = [
  { kind: 'anthropic', name: 'Anthropic', say: 'Claude, with your Anthropic key.', url: 'https://api.anthropic.com', key: 'sk-ant-…' },
  { kind: 'openai', name: 'OpenAI', say: 'OpenAI’s models, with your OpenAI key.', url: 'https://api.openai.com/v1', key: 'sk-…' },
  { kind: 'google', name: 'Google Gemini', say: 'Gemini, with your Google AI Studio key.', url: 'https://generativelanguage.googleapis.com/v1beta', key: 'Your Gemini key' },
  { kind: 'ollama', name: 'Ollama', say: 'Models running on this PC. No key.', url: 'http://127.0.0.1:11434/v1', typed: true },
  { kind: 'custom', name: 'Another address', say: 'Anything that speaks OpenAI’s language: a server of your own, OpenRouter, Groq.', url: '', key: 'Empty for a server on this PC', typed: true },
];
export const NOT_YOURS = 'Your organisation decides the connections here, so you can’t add your own.';

/** Those the organisation's or the team's policy allows (src/main/policy.ts, assertCanAddConnection). */
export function useKinds(): readonly Kind[] {
  const allows = usePolicyAllows();
  return allows.personalKeys ? KINDS.filter((k) => !allows.providers || allows.providers.includes(k.kind)) : [];
}

/** A model server's own list when it is short enough to offer all of it: nobody should have to tick the one they have. */
async function withModels(view: ModelsView, id: string): Promise<ModelsView> {
  if (view.connections.find((c) => c.id === id)?.models.length) return view;
  const list = await window.nv.models.listRemote(id).catch(() => []);
  return list.length > 0 && list.length <= 12 ? window.nv.models.updateConnection(id, { models: list.map((m) => m.id) }) : view;
}

export function Connect({ kinds, onAdded }: { kinds: readonly Kind[]; onAdded(view: ModelsView, id: string): void }) {
  const [k, setKind] = useState<Kind | null>(null);
  const here = useRef<HTMLDivElement>(null);
  const was = useRef<Kind | null>(null);
  // The keys go with it: into the first box when one is picked, and back to its row when it is put away.
  useEffect(() => {
    const at = k ? here.current?.querySelector('input') : was.current && here.current?.querySelectorAll<HTMLElement>('.d-row-main')[kinds.indexOf(was.current)];
    at?.focus();
    was.current = k;
  }, [k]);
  if (!k) return <div ref={here}><Rows name="Kinds of connection" choices={2}>{kinds.map((x) => <Row key={x.kind} name={x.name} say={x.say} onOpen={() => setKind(x)} />)}</Rows></div>;
  const boxes: AskBox[] = [
    ...(k.kind === 'custom' ? [{ id: 'name', name: 'What to call it', optional: true, placeholder: 'OpenRouter, or My server' }] : []),
    ...(k.typed ? [{ id: 'url', name: 'Address', value: k.url, placeholder: 'http://127.0.0.1:1234/v1' }] : []),
    ...(k.key ? [{ id: 'key', name: 'Key', secret: true, optional: k.kind === 'custom', placeholder: k.key, help: 'Kept encrypted on this PC and never shown again.' }] : []),
  ];
  const add = async (t: Record<string, string>) => {
    const key = t.key?.trim();
    const { id, view } = await window.nv.models.addConnection({ kind: k.kind, ...(t.name?.trim() ? { name: t.name.trim() } : {}), ...(k.typed ? { baseURL: t.url.trim() } : {}), ...(k.kind === 'custom' ? { noAuth: !key } : {}), ...(key ? { key } : {}) });
    const full = await withModels(view, id);
    setKind(null);
    onAdded(full, id);
  };
  return (
    <div className="set-connect" ref={here} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setKind(null); } }}>
      <p><b>{k.name}</b> {k.say}</p>
      <Ask key={k.kind} ok={`Add ${k.name}`} boxes={boxes} run={add}><Btn kind="quiet" data-esc-cancel onClick={() => setKind(null)}>Back</Btn></Ask>
    </div>
  );
}
