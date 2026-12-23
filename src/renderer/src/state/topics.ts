// Topic-scoped change bus: partitions vault file-change events into narrow domain topics so secondary views
// subscribe only to what affects them instead of refetching on unrelated asset, canvas or comment edits.

import { useCallback, useSyncExternalStore } from 'react';

export type ChangeTopic =
  | 'notes'
  | 'tasks'
  | 'calendar'
  | 'comments'
  | 'people'
  | 'clients'
  | 'canvases'
  | 'notebooks'
  | 'views'
  | 'files';

export const ALL_TOPICS: readonly ChangeTopic[] = [
  'notes',
  'tasks',
  'calendar',
  'comments',
  'people',
  'clients',
  'canvases',
  'notebooks',
  'views',
  'files',
];

const GENERAL_MD_TOPICS: readonly ChangeTopic[] = ['notes', 'tasks', 'people', 'clients', 'notebooks', 'calendar'];

const revisions: Record<ChangeTopic, number> = {
  notes: 0,
  tasks: 0,
  calendar: 0,
  comments: 0,
  people: 0,
  clients: 0,
  canvases: 0,
  notebooks: 0,
  views: 0,
  files: 0,
};

const listeners = new Map<ChangeTopic, Set<() => void>>(ALL_TOPICS.map((t) => [t, new Set()]));

const normPath = (raw: string): string =>
  String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .trim();

/** Classifies vault-relative changed paths into the minimal set of affected change topics. */
export function classifyChangedPaths(paths: readonly string[]): ChangeTopic[] {
  const out = new Set<ChangeTopic>();
  for (const raw of paths) {
    const p = normPath(raw);
    if (!p) continue;
    const low = p.toLowerCase();
    const inNotebook = /(?:^|\/)notebook(?:\/|$)/.test(low);

    if (/(?:^|\/)\.neuralvault\/comments(?:\/|$)/.test(low)) {
      out.add('comments');
      continue;
    }
    if (/\.canvas$/.test(low)) {
      out.add('canvases');
      out.add('files');
      if (inNotebook) out.add('notebooks');
      continue;
    }
    if (/\.(?:view\.json|base)$/.test(low)) {
      out.add('views');
      out.add('files');
      continue;
    }
    if (inNotebook) {
      out.add('notebooks');
      out.add(/\.md$/.test(low) ? 'notes' : 'files');
      continue;
    }
    if (/\.md$/.test(low)) {
      const base = low.split('/').pop() ?? low;
      if (/(?:^|\/)meetings\//.test(low) || /(?:^|\/)daily\//.test(low) || /^\d{4}-\d{2}-\d{2}\.md$/.test(base)) {
        out.add('calendar');
        out.add('notes');
        out.add('tasks');
        continue;
      }
      if (/(?:^|\/)clients\//.test(low)) {
        out.add('clients');
        out.add('notes');
        out.add('tasks');
        continue;
      }
      if (/(?:^|\/)people\//.test(low)) {
        out.add('people');
        out.add('notes');
        out.add('tasks');
        continue;
      }
      for (const topic of GENERAL_MD_TOPICS) out.add(topic);
      continue;
    }
    out.add('files');
  }
  return [...out];
}

/** Current monotonic revision counter for one topic. */
export function topicRevision(topic: ChangeTopic): number {
  return revisions[topic];
}

/** Bumps the given topics and notifies each distinct subscriber once. */
export function bumpTopics(topics: readonly ChangeTopic[]): void {
  const unique = [...new Set(topics)];
  if (!unique.length) return;
  const toNotify = new Set<() => void>();
  for (const topic of unique) {
    revisions[topic] += 1;
    const bucket = listeners.get(topic);
    if (bucket) {
      for (const fn of bucket) toNotify.add(fn);
    }
  }
  for (const fn of toNotify) fn();
}

/** Classifies a batch of vault paths and bumps only the topics they affect. */
export function bumpTopicsForPaths(paths: readonly string[]): ChangeTopic[] {
  const topics = classifyChangedPaths(paths);
  if (topics.length) bumpTopics(topics);
  return topics;
}

/** Subscribes to changes on any of the given topics. */
export function subscribeTopics(topics: readonly ChangeTopic[], fn: () => void): () => void {
  const unique = [...new Set(topics)];
  for (const topic of unique) listeners.get(topic)?.add(fn);
  return () => {
    for (const topic of unique) listeners.get(topic)?.delete(fn);
  };
}

/** React hook returning a revision number that increments only when one of the requested topics changes. */
export function useTopicRevision(topics: readonly ChangeTopic[]): number {
  const key = [...new Set(topics)].sort().join(',');
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = key ? (key.split(',') as ChangeTopic[]) : [];
      return subscribeTopics(list, notify);
    },
    [key],
  );
  const getSnapshot = useCallback(() => {
    if (!key) return 0;
    let total = 0;
    for (const topic of key.split(',') as ChangeTopic[]) total += revisions[topic];
    return total;
  }, [key]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
