// A note under the pointer in a list: how long it is, what it is joined to and what is still to do in it, then how it
// begins. A task is ticked here; the rest is a press away.

import { useEffect, useMemo, useState } from 'react';
import { lengthOf } from '../../../../../shared/note-shelf';
import { changedWords } from '../../../../../shared/notes-list';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import { renderMarkdown } from '../../../lib/markdownRender';
import { useApp } from '../../../state/store';
import { useJobs } from '../../work/jobs';
import { withoutProps } from '../note/changes';
import { StepLine } from '../projects/bits';
import { Facts } from './Facts';
import { useJoined } from './joined';

const EVERY: TaskFilter = { ...DEFAULT_FILTER, status: 'all' };

export function NearNote({ path }: { path: string }) {
  const mtime = useApp((s) => s.byPath.get(path)?.mtime);
  const [page, setPage] = useState<{ path: string; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.notes.read(path).then((text) => live && setPage({ path, text: withoutProps(text) }), () => live && setPage(null));
    return () => void (live = false);
  }, [path, mtime]);
  const joined = useJoined().get(path);
  const api = useJobs(EVERY);
  const tasks = (api.jobs ?? []).filter((j) => j.t.path === path);
  const open = tasks.filter((j) => !j.t.done);
  const html = useMemo(() => (page ? renderMarkdown(page.text.split('\n').slice(0, 60).join('\n'), { from: path, interactive: false }) : ''), [page, path]);
  if (!page || page.path !== path) return null;
  const { words, minutes } = lengthOf(page.text);
  const links = (joined?.out ?? 0) + (joined?.back ?? 0);
  const where = path.split('/').slice(0, -1).join(' / ');
  return (
    <div className="lb-look">
      <p className="d-facts">{where && <span>{where}</span>}{mtime !== undefined && <span>Changed {changedWords(mtime).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}</span>}</p>
      <Facts path={path} />
      <dl className="lb-sums">
        <div><dt>{words === 1 ? 'word' : 'words'}{minutes > 1 && `, ${minutes} minutes`}</dt><dd>{words.toLocaleString('en-AU')}</dd></div>
        <div title={joined ? `${joined.out} from it, ${joined.back} to it` : undefined}><dt>{links === 1 ? 'linked note' : 'linked notes'}</dt><dd data-nought={!links || undefined}>{links}</dd></div>
        <div><dt>{tasks.length && !open.length ? 'tasks done' : 'to do'}</dt><dd data-nought={!tasks.length || undefined}>{open.length || tasks.length}</dd></div>
      </dl>
      {open.length > 0 && <div className="pj-steps">{open.slice(0, 3).map((j) => <StepLine key={j.t.key} job={j} api={api} />)}</div>}
      <div className="markdown" inert dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
