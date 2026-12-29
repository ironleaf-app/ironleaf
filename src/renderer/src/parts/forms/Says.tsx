// Under a PDF that is a form with boxes, when the notes answer some of them: how many, and one press to go through them.

import { useEffect, useState } from 'react';
import { inWords, plural } from '../../../../shared/noticed/say';
import { isPrivatePath } from '../../../../shared/private';
import { Btn, Tool } from '../../desk/kit/parts';
import { showError, useApp } from '../../state/store';
import { openForm } from './open';
import { answersFor, readForm, type FormRead } from './read';

const keyOf = (path: string): string => `form\n${path}`;

export function FormSays({ path }: { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [read, setRead] = useState<FormRead | null>(null);
  const [n, setN] = useState({ of: 0, has: 0 });
  useEffect(() => {
    if (isPrivatePath(path)) return;
    let live = true;
    void (async () => {
      const got = await readForm(path);
      const empty = got.boxes.filter((b) => !b.left && !b.value);
      if (empty.length < 3) return;
      const [answers, left] = await Promise.all([answersFor(empty, got.about), window.nv.noticed.ask<boolean>('left', keyOf(path))]);
      if (live && !left) (setRead(got), setN({ of: empty.length, has: empty.filter((b) => answers[b.key]?.value).length }));
    })().catch(() => undefined);
    return () => void (live = false);
  }, [path]);
  // One or two it could guess at are no reason to speak.
  if (!read || !canEdit || n.has < 2) return null;
  return (
    <div className="n-bar x-below gf-under" role="status">
      <p>This is a form with {plural(n.of, 'empty box', 'empty boxes')}. Your notes answer {n.has === n.of ? 'all of them' : inWords(n.has)}.</p>
      <Btn onClick={() => openForm(path, read)}>Fill it in</Btn>
      <Tool icon="close" name="Leave it as it is" onClick={() => (setRead(null), void window.nv.noticed.not(keyOf(path)).catch(showError))} />
    </div>
  );
}
