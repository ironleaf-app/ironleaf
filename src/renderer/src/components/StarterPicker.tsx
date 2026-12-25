// Starting from a ready-made set: what is it for, and what should its folder be called. Its notes, records and saved
// views are made there and the first one opens (state/starterTemplates.ts).

import { useState } from 'react';
import { STARTER_TEMPLATES, starterById } from '../../../shared/starter-templates';
import { setHolds } from '../../../shared/template-makes';
import { plural } from '../../../shared/words';
import { Field } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { startStarter, todayIso } from '../state/starterTemplates';

export function StarterPicker({ template, onClose }: { template?: string; onClose(): void }) {
  const [of, setOf] = useState(() => starterById(template ?? '') ?? STARTER_TEMPLATES[0]);
  const [folder, setFolder] = useState(of.folder);
  const [holds] = useState(() => STARTER_TEMPLATES.map((t) => setHolds(t, todayIso())));
  return (
    <Ask title="What would you like to start?" say="Each is a folder of your own notes, records and saved views, ready to change." ok={`Start ${of.name}`} onGo={folder.trim() ? () => startStarter(of.id, folder).then(onClose) : undefined} onClose={onClose}>
      <div className="sl-ways d-scroll" role="radiogroup" aria-label="Sets">
        {STARTER_TEMPLATES.map((t, i) => (
          <label key={t.id}>
            <input type="radio" name="starter" checked={t === of} onChange={() => (setOf(t), setFolder(t.folder))} />
            <b>{t.name}</b>
            <span>{t.words}</span>
            <small>{plural(holds[i].notes, 'note')}{holds[i].views.length > 0 && `, ${plural(holds[i].views.length, 'view')}`}</small>
          </label>
        ))}
      </div>
      <Field name="Its folder"><input className="d-box" value={folder} placeholder={of.folder} spellCheck={false} onChange={(e) => setFolder(e.target.value)} /></Field>
    </Ask>
  );
}
