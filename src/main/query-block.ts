// The ```query block on the main side (3.1 wave B, #1; src/shared/query-block.ts says what it reads). Notes, tasks
// and typed lines come from the index (every note's words are already in memory); the rows are kept until a note
// changes, so a note with several blocks reads the notes once.

import type { VaultIndex } from './indexer';
import type { TasksService } from './tasks';
import { inFolder } from '../shared/paths';
import { withFields } from '../shared/inline-fields';
import type { PropValue } from '../shared/frontmatter';
import { lineRecords } from '../shared/line-records';
import { parseQueryBlock, runQueryBlock, type QueryResult, type QueryRow } from '../shared/query-block';
import { isoOf } from '../shared/hub';

export interface QueryBlockHost {
  index: VaultIndex;
  tasks: TasksService;
  templatesFolder(): string;
  now?(): number;
}

const dayOf = (ms: number | undefined) => (ms ? isoOf(ms) : null);

export class QueryBlockService {
  private kept: { generation: number; notes: QueryRow[]; lines: QueryRow[] } | null = null;

  constructor(private host: QueryBlockHost) {}

  private rows(): { notes: QueryRow[]; lines: QueryRow[] } {
    const index = this.host.index;
    const generation = index.generation();
    if (this.kept?.generation === generation) return this.kept;
    const templates = this.host.templatesFolder() || '';
    const notes: QueryRow[] = [];
    const lines: QueryRow[] = [];
    for (const m of index.allMeta()) {
      if ((templates && inFolder(m.path, templates)) || index.isExcluded(m.path)) continue;
      const content = index.content(m.path) ?? '';
      const fields: Record<string, PropValue> = {};
      const props = withFields((m.props ?? {}) as Record<string, PropValue>, content);
      for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined && typeof v !== 'object') fields[k.toLowerCase()] = v;
      else if (Array.isArray(v)) fields[k.toLowerCase()] = v;
      fields.tags = [...new Set([...(m.tags ?? []).map((t) => t.replace(/^#/, ''))])];
      fields.modified = dayOf(m.mtime);
      if (m.born) fields.created = dayOf(m.born);
      if (!fields.type) fields.type = 'note';
      const title = m.label || m.title;
      notes.push({ kind: 'note', title, path: m.path, fields });
      for (const r of lineRecords(m.path, content)) {
        lines.push({ kind: 'line', title: r.text, path: m.path, line: r.line, fields: { ...r.fields, type: r.type, text: r.text, note: title, tags: fields.tags, modified: fields.modified } });
      }
    }
    this.kept = { generation, notes, lines };
    return this.kept;
  }

  run(source: string): QueryResult & { today: string } {
    const today = isoOf(this.host.now?.() ?? Date.now());
    const words = String(source ?? '');
    // Long blocks read whole up to 12,000 letters; past that the block says what was left out (3.1 review).
    const q = parseQueryBlock(words.slice(0, 12000));
    if (words.length > 12000) q.unread.push('the words after the first 12,000 letters');
    const res = runQueryBlock(
      q,
      {
        notes: () => this.rows().notes,
        lines: () => this.rows().lines,
        tasks: () => this.host.tasks.view().tasks,
      },
      today,
    );
    return { ...res, today };
  }
}

/** The block's one IPC channel. */
export function registerQueryBlock(handle: (channel: string, fn: (...args: any[]) => unknown) => void, svc: () => QueryBlockService): void {
  handle('query:run', (source: unknown) => svc().run(typeof source === 'string' ? source : ''));
}
