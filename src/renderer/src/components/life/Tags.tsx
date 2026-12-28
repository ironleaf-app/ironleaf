// Every tag, to put a new name on, make one with another, or take off, in all the notes at once.

import { useEffect, useMemo, useState } from 'react';
import { similarTags, type TagUse } from '../../../../shared/tags';
import { plural } from '../../../../shared/words';
import { Btn, Find, None, Row, Rows, Wait } from '../../desk/kit/parts';
import { Ask } from '../../desk/sheets/places/Ask';
import { many, some } from '../../desk/sheets/today/say';
import * as A from '../../state/actions';
import { loadNotes, showError, toast, useApp } from '../../state/store';
import { confirm, prompt } from '../Dialogs';

export function Tags({ onClose, start }: { onClose(): void; start?: string }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [tags, setTags] = useState<TagUse[] | null>(null);
  const [find, setFind] = useState(start ?? '');
  useEffect(() => void window.nv.life.tags.list().then(setTags, () => setTags([])), [revision]);
  const alike = useMemo(() => (tags ? similarTags(tags) : []), [tags]);
  const words = find.trim().toLowerCase().replace(/^#/, '');
  const shown = useMemo(() => (tags ?? []).filter((t) => t.tag.toLowerCase().includes(words)).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)), [tags, words]);
  const run = (job: Promise<{ words: string }>) => void job.then(async (r) => (toast(r.words), await loadNotes()), showError);
  const rename = async (t: TagUse) => {
    const to = (await prompt(`A new name for #${t.tag}`, { value: t.tag, message: 'It changes in every note. The name of a tag you have already makes the two one.', ok: 'Rename it' }))?.trim().replace(/^#/, '');
    if (to && to !== t.tag) run(window.nv.life.tags.rename(t.tag, to));
  };
  const takeOff = async (t: TagUse) => {
    if (await confirm(`Take #${t.tag} off ${plural(t.count, 'note')}?`, { message: 'Only the tag goes. Everything else in the notes stays as written, and an earlier version of each is kept.', ok: 'Take it off', danger: true })) run(window.nv.life.tags.remove(t.tag));
  };
  return (
    <Ask title="Tags" say={tags?.length ? `${some(tags.length, 'tag', 'tags', true)}. What you change here changes in every note.` : undefined} no="Done" onClose={onClose}>
      {!tags ? <Wait name="Reading your tags" /> : !tags.length ? <None title="No tags yet.">Write a word with # in front of it in any note.</None> : (
        <>
          <Find value={find} onChange={setFind} placeholder="Find a tag" autoFocus />
          {alike.length > 0 && !words && (
            <details className="pl-more">
              <summary>{alike.length === 1 ? 'Two tags look like one' : `${many(alike.length, true)} pairs look like one tag`}</summary>
              <ul className="pl-names">{alike.map(([a, b]) => <li key={`${a.tag} ${b.tag}`} className="sl-chosen"><span>#{b.tag} and #{a.tag}</span><Btn disabled={!canEdit} onClick={() => run(window.nv.life.tags.rename(b.tag, a.tag))}>Make both #{a.tag}</Btn></li>)}</ul>
            </details>
          )}
          <div className="sl-list d-scroll">
            <Rows name="Tags">
              {shown.map((t) => (
                <Row
                  key={t.tag}
                  name={`#${t.tag}`}
                  aside={plural(t.count, 'note')}
                  title={`Everything tagged #${t.tag}`}
                  onOpen={(e) => (onClose(), A.openTag(t.tag, A.whereOf(e)))}
                  menu={() => [
                    { label: 'Rename it', icon: 'pencil', disabled: !canEdit, run: () => void rename(t) },
                    { label: 'Take it off every note', icon: 'close', danger: true, disabled: !canEdit, run: () => void takeOff(t) },
                  ]}
                />
              ))}
            </Rows>
            {!shown.length && <p className="d-said">No tag has “{words}” in it.</p>}
          </div>
        </>
      )}
    </Ask>
  );
}
