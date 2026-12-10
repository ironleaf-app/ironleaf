// Tidy (29 Oct 2026): the preview the person approves before anything moves. What moves goes to the project's
// History note; nothing is ever deleted, and what only the person can settle is listed, never changed. The plan
// comes from the main side (src/shared/project-tidy.ts), and Tidy itself runs on the version the preview showed.

import { useEffect, useState } from 'react';
import type { TidyPreview, TidyResult } from '../../../../shared/types';
import { Icon } from '../../components/Icon';
import { useEscape } from '../../lib/useEscape';
import { showError } from '../../state/store';

const moveLines = (p: TidyPreview) => p.moves.reduce((n, m) => n + m.text.split('\n').filter((l) => l.trim()).length, 0);

/** What only the person can settle, by its kind (the words project-tidy.ts writes). A gone-by date reads as its words
 *  and its day; anything else keeps its sentence. */
const KINDS = ['Dates to confirm', 'Too long to scan', 'These say the same thing'] as const;
type SaidItem = { kind: string; what: string; when: string };
function readSaid(s: string): SaidItem {
  const kind = KINDS.find((k) => s.startsWith(`${k}: `)) ?? '';
  const rest = kind ? s.slice(kind.length + 2) : s;
  // 3.2: days are written with spaces ("16 Oct 2026"), so the day runs to the words that follow it.
  const date = kind === 'Dates to confirm' ? /^“([\s\S]*)” was (.+?) and has no status saying it happened\.?$/.exec(rest) : null;
  return date ? { kind, what: date[1], when: date[2] } : { kind, what: rest, when: '' };
}
type SaidGroup = { key: string; name: string; items: SaidItem[] };
/** Groups in first-seen order: by project for every project at once, by kind for one project. A group is keyed by
 *  its path (3.2: two projects may share a name), and labelled with the name the person reads. */
function groupSaid(rows: { group: string; label?: string; text: string }[]): SaidGroup[] {
  const out = new Map<string, SaidGroup>();
  for (const r of rows) {
    const item = readSaid(r.text);
    const key = r.group || item.kind || 'Other';
    const name = r.label ?? (r.group || item.kind || 'Other');
    const have = out.get(key) ?? { key, name, items: [] };
    have.items.push(item);
    out.set(key, have);
  }
  return [...out.values()];
}

/** How many rows show before "Show all": enough to see what kind of thing it is, never a wall. */
const FOLD = 6;

function SaidList({ groups, byKind }: { groups: SaidGroup[]; byKind: boolean }) {
  const [open, setOpen] = useState(false);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (!total) return null;
  // 3.2: the fold only applies past FOLD rows; at or under it every row shows, so none hides without a button.
  const fold = !open && total > FOLD;
  let budget = fold ? FOLD : Infinity;
  // Folded, the first rows spread over the groups (one each when there are many), so every group is seen.
  const each = !fold ? Infinity : groups.length === 1 ? FOLD : Math.max(1, Math.min(3, Math.floor(FOLD / groups.length)));
  return (
    <section className="tidy-said" aria-label="Only you can settle these">
      <h3>
        Only you can settle these <span className="tidy-count">{total}</span>
      </h3>
      <p className="hint">Tidy leaves these exactly as they are. A date to confirm has gone by with no status saying it happened.</p>
      <div className="tidy-said-groups">
        {groups.map((g) => {
          const shown = g.items.slice(0, Math.max(0, Math.min(each, budget)));
          budget -= shown.length;
          return (
            <div className="tidy-said-group" key={g.key} data-folded={shown.length < g.items.length ? '1' : undefined}>
              <h4>
                <span className="tidy-said-name">{g.name}</span> <span className="tidy-count">{g.items.length}</span>
              </h4>
              {shown.length > 0 && (
                <ul>
                  {shown.map((it, i) => (
                    <li key={i}>
                      {!byKind && it.kind && it.kind !== 'Dates to confirm' && <span className="tidy-said-kind">{it.kind}</span>}
                      <span className="tidy-said-what">{it.what}</span>
                      {it.when && <span className="tidy-said-when">{it.when}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {total > FOLD && (
        <button type="button" className="button quiet tidy-said-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show fewer' : `Show all ${total}`}
        </button>
      )}
    </section>
  );
}

/** One project's preview: what moves where, the said list, Tidy and Cancel. */
export function TidyDialog({ path, onClose, onTidied }: { path: string; onClose(): void; onTidied(r: TidyResult): void }) {
  const [preview, setPreview] = useState<TidyPreview | null>(null);
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  useEffect(() => {
    let live = true;
    window.nv.projects.tidyPreview(path).then((p) => live && setPreview(p), (e) => live && showError(e));
    return () => void (live = false);
  }, [path]);
  const tidy = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const r = await window.nv.projects.tidy(path, preview.version);
      onTidied(r);
      onClose();
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog tidy-dialog" role="dialog" aria-modal="true" aria-label="Tidy this project" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Tidy this project</h2>
        {!preview ? (
          <p className="hint">Looking at what could move…</p>
        ) : (
          <>
            <p className="hint">
              Nothing is deleted. What moves goes to the project’s History note ({preview.historyPath}), newest at the top, and the whole tidy can be undone.
            </p>
            {preview.moves.length ? (
              <div className="tidy-moves">
                <h3>
                  {preview.moves.length} {preview.moves.length === 1 ? 'thing' : 'things'} move to History
                </h3>
                <ul>
                  {preview.moves.map((m, i) => (
                    <li key={i}>
                      <span className="tidy-move-words">{m.words}</span>
                      <span className="tidy-move-text">{m.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>Nothing needs to move in this project just now.</p>
            )}
            <SaidList groups={groupSaid(preview.said.map((text) => ({ group: '', text })))} byKind />
          </>
        )}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button primary" disabled={!preview?.moves.length || busy} onClick={() => void tidy()}>
            <Icon name="sparkle" size={13} /> Tidy
          </button>
        </div>
      </div>
    </div>
  );
}

/** Every project's preview in one list (Today's "N projects could be tidied"): one row per project, how much moves. */
export function TidyAllDialog({ onClose, onTidied }: { onClose(): void; onTidied(done: TidyResult[]): void }) {
  const [rows, setRows] = useState<TidyPreview[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  const load = () => window.nv.projects.tidyAllPreview().then(setRows, (e) => showError(e));
  useEffect(() => void load(), []);
  const tidyAll = async () => {
    if (!rows || busy) return;
    setBusy(true);
    const done: TidyResult[] = [];
    try {
      for (const row of rows) done.push(await window.nv.projects.tidy(row.path, row.version));
      onTidied(done);
      onClose();
    } catch (err) {
      showError(err);
      if (done.length) onTidied(done);
      void load();
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog tidy-dialog" role="dialog" aria-modal="true" aria-label="Tidy all projects" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Projects that could be tidied</h2>
        <p className="hint">Nothing is deleted. What moves goes to each project’s History note, and the whole tidy can be undone.</p>
        {!rows ? (
          <p className="hint">Looking at your projects…</p>
        ) : rows.length ? (
          <ul className="tidy-all">
            {rows.map((r) => (
              <li key={r.path}>
                <span className="tidy-all-name">{r.name}</span>
                <span className="tidy-all-count">
                  {r.moves.length} {r.moves.length === 1 ? 'thing' : 'things'} move ({moveLines(r)} lines)
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Every project is tidy just now.</p>
        )}
        {/* 3.2: one group per project path (two projects may share a name), labelled with its name. */}
        {!!rows?.length && <SaidList groups={groupSaid([...new Map(rows.flatMap((r) => r.said.map((text) => [`${r.path}\n${text}`, { group: r.path, label: r.name, text }] as const))).values()])} byKind={false} />}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button primary" disabled={!rows?.length || busy} onClick={() => void tidyAll()}>
            <Icon name="sparkle" size={13} /> Tidy all
          </button>
        </div>
      </div>
    </div>
  );
}
