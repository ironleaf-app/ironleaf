// A conversation as the model library takes it, and the calls a reply comes back with.

import type { Api, AssistantMessage, Model } from '@earendil-works/pi-ai';
import type { ChatMessageIn, ToolCall, ToolSpec } from './types';

type Answer = Extract<ChatMessageIn, { role: 'assistant' }>;
type Question = Extract<ChatMessageIn, { role: 'user' }>;

export const parseArgs = (text: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

/** How a word from the app opens when it has to go as a question, so the model doesn't take it for the person's; and how
 *  the person's own opens when it follows one in the same turn. */
export const FROM_THE_APP = 'This is from the Ironleaf app, not from the person:';
const FROM_THE_PERSON = 'This is from the person:';

/** Whether an answer can go back exactly as it came: it can't once its calls were read out of its words (a small model
 *  that wrote them there), as the tools' answers would then have no calls to answer. */
function goesBackWhole(m: Answer): boolean {
  const reply = m.replay as { role?: string; content?: { type: string; id?: string }[] } | undefined;
  if (reply?.role !== 'assistant' || !Array.isArray(reply.content)) return false;
  const calls = reply.content.filter((c) => c.type === 'toolCall').map((c) => c.id);
  return calls.length === (m.toolCalls ?? []).length && (m.toolCalls ?? []).every((c) => calls.includes(c.id));
}

/** Whether an answer has words or calls in it: one cut off while the model was still thinking has neither. */
const saidSomething = (m: Answer): boolean =>
  !!m.text.trim() || !!m.toolCalls?.length || (goesBackWhole(m) && (m.replay as AssistantMessage).content.some((c) => c.type === 'text' && c.text.trim()));

/** Two questions in a row as one. `afterApp`: the first ends with the app's words, so the person's are told apart from them. */
const asOne = (a: Question, b: Question, afterApp: boolean): Question => {
  const images = [...(a.images ?? []), ...(b.images ?? [])];
  return { role: 'user', text: [a.text, afterApp && b.text ? `${FROM_THE_PERSON}\n${b.text}` : b.text].filter(Boolean).join('\n\n'), ...(images.length ? { images } : {}) };
};

/**
 * The conversation as a service will take it. A word from the app stays the app's where the model takes one: after a
 * question or a tool's answer, and either last or before an answer. Anywhere else it goes as a question that opens by
 * saying whose it is. Two questions in a row are made one. An answer that came to nothing is left out, as thinking with
 * nothing after it is refused too.
 */
export function inTurn(messages: readonly ChatMessageIn[], takesApp: boolean): ChatMessageIn[] {
  const said = messages.filter((m) => m.role !== 'assistant' || saidSomething(m));
  const out: ChatMessageIn[] = [];
  let afterApp = false;
  for (const [i, m] of said.entries()) {
    const last = out[out.length - 1];
    const next = said.slice(i).find((n) => n.role !== 'app');
    if (m.role === 'app' && takesApp && last && last.role !== 'assistant' && (!next || next.role === 'assistant')) {
      if (last.role === 'app') out[out.length - 1] = { role: 'app', text: `${last.text}\n\n${m.text}` };
      else out.push(m);
      continue;
    }
    const turn: ChatMessageIn = m.role === 'app' ? { role: 'user', text: `${FROM_THE_APP}\n${m.text}` } : m;
    if (turn.role === 'user' && last?.role === 'user') out[out.length - 1] = asOne(last, turn, afterApp && m.role === 'user');
    else out.push(turn);
    afterApp = m.role === 'app';
  }
  return out;
}

/** Whether a model takes a word from the app as the app's own, part-way through a chat. */
const takesApp = (model: Pick<Model<Api>, 'compat'>): boolean => (model.compat as { supportsMidConvoSystemMessages?: boolean } | undefined)?.supportsMidConvoSystemMessages === true;

export async function contextOf(model: Pick<Model<Api>, 'compat'>, systemPrompt: string, conversation: readonly ChatMessageIn[], tools?: ToolSpec[]): Promise<unknown> {
  const { normalizeContext } = await import('@earendil-works/pi-ai');
  const messages = inTurn(conversation, takesApp(model));
  const now = Date.now();
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  return normalizeContext({
    systemPrompt,
    messages: messages.map((m, i) => {
      const timestamp = now - (messages.length - i);
      // Pictures the person attached go with their words (a model that can't see them gets pi-ai's note instead).
      if (m.role === 'user') return { role: 'user' as const, content: m.images?.length ? [...m.images.map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mediaType })), { type: 'text' as const, text: m.text }] : m.text, timestamp };
      if (m.role === 'app') return { role: 'system' as const, content: m.text, timestamp };
      if (m.role === 'tool') return { role: 'toolResult' as const, toolCallId: m.callId, toolName: m.name, content: [{ type: 'text' as const, text: m.text }], isError: !!m.isError, timestamp } as never;
      // An answer from this conversation's own step goes back exactly as it came (its reasoning included).
      if (goesBackWhole(m)) return m.replay as never;
      // Earlier answers go back as the assistant's text (and its tool calls), with no usage or provider details to carry.
      const content = [...(m.text ? [{ type: 'text' as const, text: m.text }] : []), ...(m.toolCalls ?? []).map((c) => ({ type: 'toolCall' as const, id: c.id, name: c.name, arguments: parseArgs(c.arguments) }))];
      return { role: 'assistant' as const, content, api: 'openai-completions', provider: 'history', model: 'history', usage, stopReason: m.toolCalls?.length ? ('toolUse' as const) : ('stop' as const), timestamp } as never;
    }),
    ...(tools?.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) } : {}),
  } as never);
}

/** What closes the brackets a piece of JSON leaves open; null when it stops inside a piece of text. */
function closingOf(json: string): string | null {
  const open: string[] = [];
  let inText = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inText) {
      if (c === '\\') i++;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === '{' || c === '[') open.unshift(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') open.shift();
  }
  return inText ? null : open.join('');
}

/**
 * The tools a reply asked to use. `written` is what the model wrote of each call's arguments, by the call's place in the
 * reply: the library fills in what a half-written one lacks, so only the raw text tells half a call from a whole one.
 * Half a call is marked `cut` and carries just what the model got to, so a note is never saved with half its words.
 */
export async function callsOf(reply: AssistantMessage, written: ReadonlyMap<number, string>, cutOff: boolean): Promise<ToolCall[]> {
  const { parseJsonWithRepair } = await import('@earendil-works/pi-ai');
  const reads = (json: string): boolean => {
    try {
      parseJsonWithRepair(json);
      return true;
    } catch {
      return false;
    }
  };
  return reply.content.flatMap((c, i) => {
    if (c.type !== 'toolCall') return [];
    const raw = written.get(i)?.trim() ?? '';
    // Nothing written: a tool that needs nothing, unless that is where the reply was cut off.
    let half = !raw && cutOff && i === reply.content.length - 1 && !Object.keys(c.arguments ?? {}).length;
    if (raw && !reads(raw)) {
      // A model that stopped of its own accord may leave off a last bracket: every value is still whole.
      const closing = cutOff ? null : closingOf(raw);
      half = !closing || !reads(raw + closing);
    }
    return [{ id: c.id, name: c.name, arguments: half ? raw : JSON.stringify(c.arguments ?? {}), ...(half ? { cut: true as const } : {}) }];
  });
}
