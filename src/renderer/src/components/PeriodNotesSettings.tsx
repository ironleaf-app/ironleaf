// Week, month and year notes in Settings (3.1, 9 Dec 2026; src/shared/periodic.ts): one row a period, its folder, its
// name and what it starts with, beside the day note's rows. The rows' titles are in lib/settingsSearch.ts.

import { useEffect, useState } from 'react';
import type { Prefs } from '../../../shared/prefs';
import { PERIOD_KEYS, PERIOD_WORDS, PERIODS, periodName, type Period } from '../../../shared/periodic';
import { Row } from './Settings';

function Field({ value, placeholder, label, width, onSave }: { value: string; placeholder: string; label: string; width: string; onSave(v: string): void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <input className="setting-input fn-period-input" style={{ width }} aria-label={label} title={label} value={draft} placeholder={placeholder} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onSave(draft)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

const PLACE: Record<Period, { folder: string; format: string; template: string }> = {
  week: { folder: 'Weekly', format: 'GGGG-[W]ww', template: 'Templates/Week' },
  month: { folder: 'Monthly', format: 'YYYY-MM', template: 'Templates/Month' },
  year: { folder: 'Yearly', format: 'YYYY', template: 'Templates/Year' },
};

export function PeriodNotesSettings({ prefs, set }: { prefs: Prefs; set(p: Partial<Prefs>): void }) {
  const now = new Date();
  return (
    <>
      <h3>Week, month and year notes</h3>
      {PERIODS.map((period) => {
        const k = PERIOD_KEYS[period];
        const words = PERIOD_WORDS[period];
        const example = `${prefs[k.folder] ? `${prefs[k.folder]}/` : ''}${periodName(period, now, prefs[k.format])}`;
        return (
          <Row key={period} title={words.title} hint={`This ${words.one}’s would be “${example}”. Folder, name, and the note it starts from ({{${period}}} and {{days}} filled in).`} stacked>
            <div className="field-row fn-period-fields">
              <Field label={`${words.title}: folder`} value={prefs[k.folder]} placeholder={PLACE[period].folder} width="9rem" onSave={(v) => set({ [k.folder]: v } as Partial<Prefs>)} />
              <Field label={`${words.title}: name`} value={prefs[k.format]} placeholder={PLACE[period].format} width="8rem" onSave={(v) => set({ [k.format]: v } as Partial<Prefs>)} />
              <Field label={`${words.title}: starts with`} value={prefs[k.template]} placeholder={PLACE[period].template} width="12rem" onSave={(v) => set({ [k.template]: v } as Partial<Prefs>)} />
            </div>
          </Row>
        );
      })}
    </>
  );
}
