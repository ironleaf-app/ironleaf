// Links a note could have, suggested by the model (the Links panel's "Suggest links"): the note's own words and the titles
// of the notes that look related to it, through the one door for jobs. Nothing is written: each is offered with a button.

import { isPrivatePath } from '../shared/private';
import type { AiLinkResult, AiLinkSuggestion } from '../shared/types';
import { gateIndex } from './agent-gate';
import type { Jobs } from './ai/jobs';
import type { VaultIndex } from './indexer';

const MAX_NOTE_CHARS = 60_000;

const LINK_SYSTEM = `You help connect notes in a personal knowledge base. Given one note and a list of other notes' titles, suggest links that would genuinely help someone move between related ideas. Prefer a few strong links over many weak ones. Never suggest a title that isn't in the list.

Reply with JSON only, no other text, in exactly this shape:
{"suggestions":[{"target":"<exact title from the list>","phrase":"<text copied exactly from the note that should become the link, or an empty string if the link belongs in a related-notes list instead>","reason":"<one short sentence on why these notes are related>"}]}`;

export async function suggestLinks(d: { index: VaultIndex; jobs: Pick<Jobs, 'job' | 'sift' | 'gateFor'> }, path: string, content: string): Promise<AiLinkResult> {
  const none = (error: string, truncated = false): AiLinkResult => ({ suggestions: [], truncated, error });
  if (isPrivatePath(path)) return none('Private notes aren’t sent to the AI.');
  const closed = d.jobs.sift('links', [{ path, needed: true }]).error;
  if (closed) return none(closed);
  // Only notes this model may read are offered: a title says something too.
  const gate = d.jobs.gateFor('links');
  if (!gate) return none('Open your notes first.');
  const index = gateIndex(d.index, gate);
  const candidates = new Map<string, string>();
  for (const r of index.related(path, 40)) candidates.set(r.title, r.path);
  for (const m of index.mentionsIn(path, content)) candidates.set(m.targetTitle, m.target);
  if (!candidates.size) return none('No other notes look related yet.');

  const truncated = content.length > MAX_NOTE_CHARS;
  const { reply, error, left } = await d.jobs.job({
    kind: 'links',
    sources: [{ path, title: index.get(path)?.title ?? path, words: content.slice(0, MAX_NOTE_CHARS), needed: true }],
    system: LINK_SYSTEM,
    user: (g) => `${g.all}\n\n${g.fence([...candidates.keys()].map((t) => `- ${t}`).join('\n'), { from: 'Titles of other notes' })}\n\nSuggest up to 8 links from the first note to the notes in the list.`,
    shape: (r) => {
      const list = (r as { suggestions?: unknown } | null)?.suggestions;
      return Array.isArray(list) ? (list as ({ target?: unknown; phrase?: unknown; reason?: unknown } | null)[]) : null;
    },
  });
  if (!reply) return none(error ?? 'The model’s answer couldn’t be read. Try again.', truncated);
  const suggestions = reply.flatMap((s): AiLinkSuggestion[] => {
    const target = typeof s?.target === 'string' ? candidates.get(s.target) : undefined;
    if (!target) return [];
    const phrase = typeof s!.phrase === 'string' && s!.phrase && content.includes(s!.phrase) ? s!.phrase : '';
    return [{ target, targetTitle: String(s!.target), phrase, reason: typeof s!.reason === 'string' ? s!.reason : '' }];
  });
  return { suggestions, truncated, ...(left ? { left } : {}) };
}
