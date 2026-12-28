// Starting from a ready-made set: what is it for, and what should its folder be called. Its notes, records and saved
// views are made there and the first one opens (state/starterTemplates.ts).

import { useMemo, useState } from 'react';
import { STARTER_TEMPLATES, starterById } from '../../../shared/starter-templates';
import { setHolds } from '../../../shared/template-makes';
import { joinNames, plural } from '../../../shared/words';
import { Field } from '../desk/kit/parts';
import { SmallPage } from '../desk/sheets/library/Cards';
import { Ask } from '../desk/sheets/places/Ask';
import { SetPicture } from '../desk/sheets/templates/SetPicture';
import { startStarter, todayIso } from '../state/starterTemplates';

export function StarterPicker({ template, onClose }: { template?: string; onClose(): void }) {
  const asked = starterById(template ?? '');
  const [of, setOf] = useState(() => asked ?? STARTER_TEMPLATES[0]);
  const [folder, setFolder] = useState(of.folder);
  const holds = useMemo(() => setHolds(of, todayIso()), [of]);
  const { first } = holds;
  return (
    <Ask
      wide
      className="sl-sets"
      title={asked ? `Set up ${asked.name}` : 'What would you like to start?'}
      say={asked ? asked.words : 'Each is a folder of your own notes and views, with examples to write over.'}
      ok={asked ? 'Set it up' : `Start ${of.name}`}
      onGo={folder.trim() ? () => startStarter(of.id, folder).then(onClose) : undefined}
      onClose={onClose}
    >
      <div className="sl-set" data-one={!!asked || undefined}>
        {!asked && (
          <div className="sl-ways d-scroll" role="radiogroup" aria-label="Sets">
            {STARTER_TEMPLATES.map((t) => (
              <label key={t.id}>
                <input type="radio" name="starter" checked={t === of} onChange={() => (setOf(t), setFolder(t.folder))} />
                <b>{t.name}</b>
                <span>{t.words}</span>
              </label>
            ))}
          </div>
        )}
        <div className="sl-look">
          {'def' in first ? <div className="pl-leafed tp-set" inert><SetPicture of={first} book={holds.book} today={todayIso()} big /></div> : <div className="lb-front" inert><SmallPage text={first.text} from={of.id} /></div>}
          <small>{plural(holds.notes, 'note')}{holds.views.length > 0 && ` and ${plural(holds.views.length, 'view')}: ${joinNames(holds.views)}`}</small>
        </div>
      </div>
      <Field name="Its folder"><input className="d-box" value={folder} placeholder={of.folder} spellCheck={false} onChange={(e) => setFolder(e.target.value)} /></Field>
    </Ask>
  );
}
