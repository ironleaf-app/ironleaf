// Settings: a short list of sections beside one column of plain rows. The box at the top finds any setting by plain
// words and goes to it. Everything saves as it changes.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { PageGuard } from '../Guard';
import { commandEntries, PACK_PART_ENTRIES, resolveSection, searchSettings, SETTINGS_GROUPS, SETTINGS_INDEX, withoutAi, type SettingEntry, type SettingsSectionId } from '../../lib/settingsSearch';
import { listedCommands } from '../../state/commands';
import { setWorkspace } from '../../state/layout';
import { takeSettingsDoor, useSettingsDoor } from '../../state/modals';
import * as W from '../../state/workspace';
import { Find, None, Row, Rows, SheetPage } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { About } from './settings/About';
import { Account } from './settings/Account';
import { Assistant } from './settings/Assistant';
import { Capture } from './settings/Capture';
import { Days } from './settings/Days';
import { Keys } from './settings/Keys';
import { Look } from './settings/Look';
import { Managed } from './settings/Managed';
import { Notes } from './settings/Notes';
import { Packs } from './settings/Packs';
import { walk } from './settings/parts';
import { Privacy } from './settings/Privacy';
import { Sync } from './settings/Sync';
import { Writing } from './settings/Writing';
import { useAi } from '../../state/ai';

const PAGES: Record<SettingsSectionId, () => ReactNode> = { general: Notes, writing: Writing, look: Look, home: Days, 'quick-add': Capture, models: Assistant, packs: Packs, backups: Sync, privacy: Privacy, keys: Keys, account: Account, about: About };
const LABELS = Object.fromEntries(SETTINGS_GROUPS.map((g) => [g.id, g.label])) as Record<SettingsSectionId, string>;

/** Goes to a setting: what hides it opens, it is brought to the middle, marked for a moment, and has the keyboard. */
function land(page: HTMLElement, title: string): boolean {
  const row = page.querySelector<HTMLElement>(`[data-setting="${CSS.escape(title)}"]`) ?? [...page.querySelectorAll('h2')].find((h) => h.textContent?.trim() === title)?.closest<HTMLElement>('section, div');
  if (!row) return false;
  for (let el = row.closest('details'); el; el = el.parentElement?.closest('details') ?? null) el.open = true;
  row.scrollIntoView({ block: 'center' });
  row.dataset.found = '';
  setTimeout(() => delete row.dataset.found, 2000);
  row.querySelector<HTMLElement>('button, input, select, textarea, summary')?.focus({ preventScroll: true });
  return true;
}

export function SettingsSheet({ tab }: SheetProps) {
  const at = resolveSection(tab.path);
  const [query, setQuery] = useState('');
  const [sought, setSought] = useState<{ title: string; or?: string } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const door = useSettingsDoor();
  const ai = useAi();
  const index = useMemo(() => [...(ai ? SETTINGS_INDEX : withoutAi(SETTINGS_INDEX)), ...PACK_PART_ENTRIES, ...commandEntries(listedCommands())], [ai]);
  const hits = useMemo(() => searchSettings(query, index, LABELS, 24).map((h) => h.entry), [query, index]);

  // A link that named a row (state/modals.ts): asked once, taken once.
  useEffect(() => {
    if (!door) return;
    setQuery('');
    setSought({ title: door.row, or: SETTINGS_INDEX.find((e) => e.title === door.row)?.fallbackTitle });
    takeSettingsDoor();
  }, [door]);
  // A section may still be reading what it shows, so the row is looked for until it is there.
  useEffect(() => {
    if (!sought) return;
    let frame = 0;
    let tries = 0;
    const look = () => {
      if (!page.current || land(page.current, sought.title) || (++tries > 60 && (land(page.current, sought.or ?? '') || tries > 61))) return setSought(null);
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [sought, at]);

  const go = (section: SettingsSectionId) => {
    setQuery('');
    setWorkspace((ws) => W.updateTab(ws, tab.id, { path: section }));
  };
  const goTo = (e: SettingEntry) => {
    go(e.section);
    setSought({ title: e.title, or: e.fallbackTitle });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const on = e.target as HTMLElement;
    if (e.key === '/' && !on.closest('input, textarea, [contenteditable], .keys-recording')) {
      e.preventDefault();
      find.current?.focus();
    }
    // Escape puts a small form away, and the button that opened it has the keyboard again.
    const row = e.key === 'Escape' ? on.closest<HTMLElement>('.set-row') : null;
    const cancel = row?.querySelector<HTMLElement>('[data-esc-cancel]');
    if (!cancel) return;
    cancel.click();
    requestAnimationFrame(() => row!.querySelector<HTMLElement>('button, input, select')?.focus());
  };
  const first = () => page.current?.querySelector<HTMLElement>('.d-row-main')?.focus();
  const Page = PAGES[at];

  return (
    <div className="set-sheet" onKeyDown={onKeyDown}>
      <SheetPage
        tab={tab}
        title="Settings"
        lede="Everything here saves as you change it."
        acts={
          <span className="set-find" onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0] && goTo(hits[0])}>
            <Find value={query} onChange={setQuery} placeholder="Find a setting" onDown={first} box={find} />
          </span>
        }
      >
        <div className="set-page">
          <nav className="set-list" aria-label="Sections" onKeyDown={(e) => walk(e, [...e.currentTarget.querySelectorAll('button')])}>
            {SETTINGS_GROUPS.map((g) => (
              <button key={g.id} type="button" tabIndex={g.id === at ? 0 : -1} data-page-landing={g.id === at ? '' : undefined} aria-current={g.id === at && !query ? 'page' : undefined} onClick={() => go(g.id)}>{g.label}</button>
            ))}
          </nav>
          <div className="set-col" ref={page} key={query ? 'found' : at} data-section={at}>
            {!query ? (
              // One section that fails leaves the list and the find box, and every other section, working.
              <PageGuard name={`settings-${at}`}>
                <Managed section={at} />
                <Page />
              </PageGuard>
            ) : hits.length ? (
              <Rows name="Settings found">
                {hits.map((h) => <Row key={`${h.section}:${h.command ?? h.title}`} name={h.title} say={h.hint} aside={LABELS[h.section]} onOpen={() => goTo(h)} />)}
              </Rows>
            ) : (
              <None title="Nothing by those words">Try another word for it: “night” finds Theme, and “microphone” finds Dictation.</None>
            )}
          </div>
        </div>
      </SheetPage>
    </div>
  );
}
