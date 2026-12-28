// What a conversation needs worked out: which channels are between two people, and what is being typed after @ or [[.

import type { ChannelMessage, TeamChannel } from '../../../../../shared/team-channels';

export const CHANNEL_QUICK_REACTIONS = ['👍', '✅', '🔥', '👀', '🎉', '❤️'] as const;

export interface ComposerTrigger {
  kind: 'mention' | 'note';
  query: string;
  start: number;
  end: number;
}

/** True when a channel represents a 1:1 Direct Message conversation. */
export function isDmChannel(ch: Pick<TeamChannel, 'slug' | 'name' | 'topic'> & { kind?: string }): boolean {
  if (ch.kind === 'dm') return true;
  if (/^dm-/i.test(ch.slug || '') || /^dm-/i.test(ch.name || '')) return true;
  return /^direct message with /i.test(ch.topic || '');
}

/** Human-readable contact display name for a 1:1 Direct Message channel. */
export function dmDisplayName(ch: Pick<TeamChannel, 'slug' | 'name' | 'topic'>): string {
  const fromTopic = /^direct message with (.+)$/i.exec((ch.topic || '').trim())?.[1]?.trim();
  if (fromTopic) return fromTopic;
  return (ch.name || ch.slug || '').replace(/^dm[-_:\s]+/i, '').replace(/-/g, ' ').trim() || 'Direct message';
}

/** Detects an active `@Person` or `[[Note` autocomplete trigger right before `caret`. */
export function detectComposerAutocomplete(text: string, caret: number): ComposerTrigger | null {
  const pos = Math.max(0, Math.min(text.length, caret));
  const before = text.slice(0, pos);
  const noteMatch = /\[\[([^\]\r\n]{0,60})$/.exec(before);
  if (noteMatch) {
    return {
      kind: 'note',
      query: noteMatch[1] ?? '',
      start: pos - noteMatch[0].length,
      end: pos,
    };
  }
  const mentionMatch = /(?:^|[\s(])@([A-Za-z0-9._' -]{0,36})$/.exec(before);
  if (mentionMatch) {
    const query = mentionMatch[1] ?? '';
    const atIndex = before.lastIndexOf('@');
    if (atIndex >= 0 && !query.includes('  ')) {
      return {
        kind: 'mention',
        query,
        start: atIndex,
        end: pos,
      };
    }
  }
  return null;
}

/** Replaces the active `@` or `[[` trigger with a selected teammate mention or note wikilink. */
export function applyComposerAutocomplete(
  text: string,
  trigger: Pick<ComposerTrigger, 'kind' | 'start' | 'end'>,
  value: string,
): { text: string; caret: number } {
  const insertion =
    trigger.kind === 'note'
      ? `[[${value}]] `
      : /\s/.test(value)
        ? `@"${value}" `
        : `@${value} `;
  const next = `${text.slice(0, trigger.start)}${insertion}${text.slice(trigger.end)}`;
  return { text: next, caret: trigger.start + insertion.length };
}

/** Filters root messages by pinned state and case-insensitive search query across body & author. */
export function filterChannelMessages(
  roots: readonly ChannelMessage[],
  opts: { pinnedOnly: boolean; query: string },
): ChannelMessage[] {
  const q = opts.query.trim().toLowerCase();
  return roots.filter((m) => {
    if (opts.pinnedOnly && !m.pinned) return false;
    if (!q) return true;
    return m.body.toLowerCase().includes(q) || m.authorName.toLowerCase().includes(q);
  });
}
