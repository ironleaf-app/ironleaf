// The real door for one-shot jobs (src/main/ai/jobs.ts) with a stand-in for the model behind it, for the tests of the
// jobs that go through it. `json` and `turns` answer as AiService's askJson and askTurns do; `text` is a written answer.
// `closed` is what the gate refuses: a list of paths, or a function of a path and where its words would go. `holds` is the
// size the connection gives for the model.
import { load } from './desk-load.mjs';

const HERE = { id: 'desk', baseURL: 'http://127.0.0.1:11434/v1' };
const SERVICE = { id: 'service', baseURL: 'https://api.example.com/v1' };

let loading;
let loaded;
export async function door(o) {
  loaded = await (loading ??= load('src/main/ai/jobs.ts'));
  return doorNow(o);
}
/** The same without waiting, once `door()` has been awaited (a `before` hook). */
export function doorNow({ json, text, turns, closed = [], to = 'cloud', ready = { ready: true }, small, gate, now, holds, room, provider } = {}) {
  const { makeJobs } = loaded;
  const shut = typeof closed === 'function' ? closed : (p) => closed.includes(p);
  /** What reached the model, and what the trail says. */
  const sent = [];
  const trail = [];
  const model = { provider: provider ?? (to === 'here' ? 'desk' : 'service'), model: 'big' };
  const jobs = makeJobs({
    asks: (m) => ({
      askJson: async (system, user, timeoutMs, maxTokens, opts) => {
        sent.push({ model: m, system, user, timeoutMs, maxTokens, opts });
        return json ? json(system, user, timeoutMs, maxTokens, opts) : { reply: null, error: 'No stand-in answers this.' };
      },
      askTurns: async (system, messages, opts) => {
        sent.push({ model: m, system, messages, user: messages.at(-1).text, maxTokens: opts.maxTokens, opts });
        if (turns) return turns(system, messages, opts);
        const words = typeof text === 'function' ? await text(system, messages.at(-1).text, opts) : text;
        return typeof words === 'string' ? { text: words, stopReason: 'stop' } : { stopReason: 'stop', text: '', ...words };
      },
    }),
    models: { effectiveChoice: (c) => c ?? null, view: () => ({ connections: [HERE, SERVICE] }), contextWindowFor: async () => holds ?? null, ...(room ? { room } : {}), ...(small ? { small: () => small } : {}) },
    model: () => model,
    ready: () => ready,
    gate:
      gate ??
      ((dest) => ({
        who: 'side-chat',
        name: 'The side chat',
        to: dest,
        key: () => dest,
        level: () => 'health',
        sees: (p) => !!p && !/^private notes(\/|$)/i.test(p) && !shut(p, dest),
        allowsLevel: () => true,
        whyNot: () => null,
        check: () => {},
        note: () => {},
        lot: (rels, action, detail) => trail.push({ rels, action, detail }),
        listed: () => {},
      })),
    ...(now ? { now } : {}),
  });
  return { ...jobs, sent, trail };
}

/** The blocks in what was sent: their kind, name and words. */
export const blocks = (sent) => [...sent.matchAll(/<([a-z]+)-([0-9a-f]{12})(?: id="([^"]*)")? from="([^"]*)">\n([\s\S]*?)\n<\/\1-\2>/g)].map((m) => ({ kind: m[1], tag: m[2], ...(m[3] ? { id: m[3] } : {}), from: m[4], words: m[5] }));
/** What was sent outside every block: only the app's own words and the person's belong there. */
export const outside = (sent) => sent.replace(/<([a-z]+-[0-9a-f]{12})[^>]*>\n[\s\S]*?\n<\/\1>/g, '');
