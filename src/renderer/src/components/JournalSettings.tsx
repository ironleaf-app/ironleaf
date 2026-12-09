// Settings › Home › Journal (3.1 wave B, #20): the prompts the journal rotates through, one a line, and whether each
// new day note starts with the day's prompt. Kept in the vault (main/journal.ts), so they travel with the notes.

import { useEffect, useState } from 'react';
import type { JournalSettings } from '../../../shared/journal';
import { DEFAULT_PROMPTS } from '../../../shared/journal';
import { showError, toast } from '../state/store';
import { Row, Toggle } from './Settings';

export function JournalRows() {
  const [s, setS] = useState<JournalSettings | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    window.nv.waveB.journal().then((v) => (setS(v.settings), setText(v.settings.prompts.join('\n'))), () => undefined);
  }, []);
  if (!s) return null;
  const save = (patch: Partial<JournalSettings>) =>
    void window.nv.waveB.journalSave(patch).then((next) => (setS(next), setText(next.prompts.join('\n'))), showError);
  return (
    <>
      <h3>Journal</h3>
      <Row title="Journal prompts" stacked hint="One a line. The journal shows one a day, in turn. Type / then Journal in any note to see it with your streak.">
        <textarea
          className="setting-input wb-prompts-input"
          aria-label="Journal prompts, one a line"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const prompts = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            if (prompts.join('\n') !== s.prompts.join('\n')) save({ prompts: prompts.length ? prompts : DEFAULT_PROMPTS }), toast('Prompts kept.');
          }}
        />
      </Row>
      <Row title="Prompt in each new day note" hint="Each new day note starts with the day’s prompt as a heading.">
        <Toggle label="Prompt in each new day note" value={s.addToDaily} onChange={(addToDaily) => save({ addToDaily })} />
      </Row>
    </>
  );
}
