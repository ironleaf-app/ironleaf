// Settings › Packs (8.7 w4a, 30 Oct 2026; src/shared/life-modules.ts): every life module in the catalogue as one row —
// its glyph, its name, one plain line, and its on/off switch at the right edge. Off by default; switched off a pack
// hides and keeps everything it holds. Tapping a row opens its details: where its records are kept, who may read them,
// a switch for each of its parts, and its page. Generic: a module added to the catalogue shows here.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DEFAULT_AREAS } from '../../../shared/areas';
import { LIFE_MODULES, moduleOn, partOn, type LifeModule } from '../../../shared/life-modules';
import { moduleById, moduleFolder, type ModuleOffer } from '../../../shared/module-records';
import { useAreas } from '../state/areas';
import { ModuleTour } from '../views/modules/ModuleTour';
import { openPath } from '../state/actions';
import { levelLabel } from '../../../shared/sensitivity';
import { openModule, setModule, useModules } from '../state/modules';
import { closeModal } from '../state/modals';
import { plural } from '../../../shared/words';
import { showError, useApp } from '../state/store';
import { Icon, type IconName } from './Icon';
import { Toggle } from './Settings';
import { keyWordsFor } from '../../../shared/key-protection';

function PackRow({ m, areaName, folder, offer, onNotNow, reveal, revealAt, open, setOpen, lock }: { m: LifeModule; areaName: string; folder: string; offer?: ModuleOffer; onNotNow(): void; reveal?: string; revealAt?: number; open: boolean; setOpen(next: (was: boolean) => boolean): void; lock: boolean }) {
  const switches = useModules();
  const canEdit = useApp((s) => s.canEdit);
  useEffect(() => {
    if (reveal === m.name || m.parts.some((part) => part.name === reveal)) setOpen(() => true);
  }, [m, reveal, revealAt]);
  const on = moduleOn(switches, m.id);
  // A pack the vault shows it would use says so under its line (8 Nov 2026, calm Today: the "switch on a
  // pack" offers moved here from Today). The switch beside it takes it; Not now puts it away.
  const offered = !on && offer && canEdit;
  // 3.1.1 (10 Dec 2026): one card shape for every pack, so a row of cards lines up: the glyph, the name with its parts
  // and the switch on the top line (the switch always in the same spot), the line under it, and a foot pinned to the
  // card's bottom (why the notes would use it, or Open for a pack that is on). Words wrap; nothing is cut with dots.
  return (
    <section className={`packrow${on ? ' is-on' : ''}${open ? ' is-open' : ''}${offered ? ' is-offered' : ''}`} data-setting={m.name} aria-labelledby={`ms-${m.id}`}>
      <div className="packrow-top">
        <span className={`gtile sm slate ms-${m.id}`} aria-hidden="true">
          <Icon name={m.icon as IconName} size={15} />
        </span>
        <button type="button" className="packrow-words" id={`ms-${m.id}`} aria-expanded={open} onClick={() => setOpen((o) => !o)} title={m.words}>
          <span className="ms-pack-heading"><span className="nm">{m.name}</span>
            {/* 3.2 settings: every pack names its count, even with none, so the row reads the same throughout. */}
            <span className="ms-part-count">{plural(m.parts.length, 'part')}</span>
            <Icon name={open ? 'chevronDown' : 'chevron'} size={13} />
          </span>
          <span className="ds">{m.words}</span>
        </button>
        <span className="packrow-ctl">
          <Toggle value={on} label={`${m.name} on`} onChange={(v) => void setModule(m.id, v).catch(showError)} />
        </span>
      </div>
      {/* 3.2 settings: every card keeps its foot row, so a row of cards lines up; off, Open stands disabled
        with why. */}
      <div className="packrow-foot">
        {offered && <span className="ms-offer"><Icon name="sparkle" size={12} /><span>{offer.why}</span></span>}
        {on ? (
          <button type="button" className="text-button ms-open" onClick={() => { closeModal(); openModule(m.id); }}>
            Open {m.name}
            <Icon name="forward" size={12} />
          </button>
        ) : (
          <button type="button" className="text-button ms-open" disabled title={`Switch on ${m.name} to open it`}>
            Open {m.name}
            <Icon name="forward" size={12} />
          </button>
        )}
      </div>
      {open && (
        <div className="packrow-open">
          <p className="ms-where">
            <Icon name="layers" size={12} />
            <span>
              In the {areaName} area{folder ? <>, kept in {folder}</> : null}
            </span>
          </p>
          <p className="ms-kept">
            <Icon name="lock" size={12} />
            <span>
              {keyWordsFor(m.kept, window.nv.window.platform)} Level: <strong>{levelLabel(m.level)}</strong>.
            </span>
          </p>
          {m.parts.length > 0 && (
            <div className="ms-parts" role="group" aria-label={`${m.name}: its parts`}>
              {!on && <p className="ms-part-help">Turn on {m.name} to use these parts.</p>}
              {m.parts.map((p) => (
                <label key={p.id} className="ms-part" data-setting={p.name} tabIndex={-1}>
                  <input type="checkbox" className="switch small" checked={partOn(switches, m.id, p.id)} disabled={!on || !canEdit} onChange={(e) => void setModule(m.id, e.target.checked, p.id).catch(showError)} />
                  <span>
                    <strong>{p.name}</strong>
                    <em>{p.words}</em>
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="ms-actions">
            {/* Show me around is a preview, including for a pack that is switched off. */}
            <ModuleTour module={m} sep={false} />
            {!!offer?.matches?.length && <details>
              <summary>Preview matching notes ({offer.matches.length})</summary>
              {offer.matches.map(path => <p key={path}><button type="button" className="text-button" onClick={() => { closeModal(); openPath(path); }}>{path}</button></p>)}
            </details>}
            {offered && (
              <button type="button" className="text-button" disabled={lock} onClick={onNotNow}>
                Hide suggestion
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function ModulesSettings({ reveal, revealAt }: { reveal?: string; revealAt?: number }) {
  const switches = useModules();
  const revision = useApp((s) => s.revision);
  const vault = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const [filter, setFilter] = useState<'all' | 'enabled' | 'available'>('all');
  useEffect(() => { if (reveal) setFilter('all'); }, [reveal, revealAt]);
  const enabled = LIFE_MODULES.filter((m) => moduleOn(switches, m.id)).length;
  const filters = [
    { id: 'all', label: 'All packs', count: LIFE_MODULES.length },
    { id: 'enabled', label: 'Enabled', count: enabled },
    { id: 'available', label: 'Available', count: LIFE_MODULES.length - enabled },
  ] as const;
  const [offers, setOffers] = useState<ModuleOffer[]>([]);
  useEffect(() => setOffers([]), [vault]);
  // The packs the vault shows it would use (the same read Today used to offer from): each off pack says why
  // under its line. Never again once put away.
  useEffect(() => {
    if (!vault) return;
    let live = true;
    const t = window.setTimeout(async () => {
      const inbox = await window.nv.life.inbox.list().then((r) => r.items.map((i) => i.words), () => [] as string[]);
      const list = await window.nv.recmod.offers(inbox).catch(() => [] as ModuleOffer[]);
      if (live) setOffers(list);
    }, 600);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [revision, vault, switches]);
  const notNow = (module: string) => void window.nv.recmod.setOptions(module, { dismissed: true }).then(() => setOffers((o) => o.filter((x) => x.module !== module)), showError);
  // Where each pack's records are kept in this vault (its area's folder), so a pack is never a thing apart from the
  // vault's areas (8.0 Phase 5).
  const config = useAreas();
  const areas = config?.areas ?? null;
  const areaName = (m: LifeModule) => areas?.find((a) => a.id === m.area)?.name ?? DEFAULT_AREAS.find((a) => a.id === m.area)?.name ?? m.area;
  const folderOf = (m: LifeModule) => (moduleById(m.id) ? moduleFolder(m.id, areas) : '');
  // The packs this vault's notes already use but that are off (3.1.1, 10 Dec 2026). Packs follow the vault now (its
  // settings, src/shared/vault-settings.ts), and each PC's old list is brought in when it opens the vault; a pack the
  // notes use that no PC ever switched on stays off until the person says so: the page names them plainly and turns
  // them all on in one go, instead of looking broken.
  const suggested = LIFE_MODULES.map((m) => ({ m, o: offers.find((x) => x.module === m.id) })).filter((x): x is { m: LifeModule; o: ModuleOffer } => !!x.o && !moduleOn(switches, x.m.id)).sort((a, b) => b.o.count - a.o.count);
  // 3.2: while Turn on all runs, its chips and each row's Hide suggestion wait, so the list it turns on can't change under it.
  const [turning, setTurning] = useState(false);
  // Which cards are open (an open card takes a whole row of the grid for its parts).
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());
  const openSetter = (id: string) => (next: (was: boolean) => boolean) => setOpenIds((have) => { const on = next(have.has(id)); if (on === have.has(id)) return have; const out = new Set(have); if (on) out.add(id); else out.delete(id); return out; });
  const turnOnSuggested = async () => {
    setTurning(true);
    try {
      for (const s of suggested) await setModule(s.m.id, true);
    } catch (err) {
      showError(err);
    } finally {
      setTurning(false);
    }
  };
  // The grid's last row is never left with a lone card and a hole: a quiet "how packs work" tile takes the cells
  // left over (its span is worked out from the grid's own column count, so it fits every window width).
  const list = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(1);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const count = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length));
    count();
    const ro = new ResizeObserver(count);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = LIFE_MODULES.filter((m) => filter === 'all' || moduleOn(switches, m.id) === (filter === 'enabled'));
  const left = shown.filter((m) => !openIds.has(m.id)).length % cols;
  const fillSpan = left ? cols - left : cols;
  const n = suggested.length;
  return (
    <>
      {canEdit && n > 0 && (
        <div className="ms-suggest" role="group" aria-label="Packs your notes use">
          <span className="ms-suggest-icon" aria-hidden="true"><Icon name="sparkle" size={16} /></span>
          <div className="ms-suggest-words">
            <strong>
              {enabled === 0 ? 'No packs are on for this vault yet. ' : ''}
              Your notes already use {n === 1 ? suggested[0].m.name : `${n} packs`}.
            </strong>
            <span>Packs you turn on here are on for this vault on every computer. Your notes and files are all still there.</span>
            <span className="ms-suggest-chips">
              {suggested.map(({ m, o }) => (
                <button key={m.id} type="button" className="ms-suggest-chip" title={o.why} disabled={turning} onClick={() => void setModule(o.module, true).catch(showError)}>
                  <Icon name={m.icon as IconName} size={13} />
                  Turn on {m.name}
                  <span className="ms-suggest-count">{o.count} {o.count === 1 ? 'note' : 'notes'}</span>
                </button>
              ))}
            </span>
          </div>
          <button type="button" className="btn pri ms-suggest-all" disabled={turning} onClick={() => void turnOnSuggested()}>
            {n === 1 ? `Turn on ${suggested[0].m.name}` : `Turn on all ${n}`}
          </button>
        </div>
      )}
      <div className="ms-filters" role="group" aria-label="Filter packs">
        {filters.map(({ id, label, count }) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      <div className="ms-list" ref={list}>
        {shown.map((m) => (
          <PackRow key={m.id} m={m} reveal={reveal} revealAt={revealAt} areaName={areaName(m)} folder={folderOf(m)} offer={offers.find((o) => o.module === m.id)} onNotNow={() => notNow(m.id)} open={openIds.has(m.id)} setOpen={openSetter(m.id)} lock={turning} />
        ))}
        {filter === 'enabled' && enabled === 0 && <p className="ms-list-empty">No packs are on yet. Choose Available to see them all, or turn on the ones your notes use above.</p>}
        {filter === 'available' && enabled === LIFE_MODULES.length && <p className="ms-list-empty">All packs are on.</p>}
        {shown.length > 0 && (
          <aside className="ms-fill" style={{ gridColumn: `span ${fillSpan}` }} aria-label="How packs work">
            <Icon name="layers" size={15} />
            <span>
              <strong>How packs work.</strong> Each pack adds its own pages, record types and Today cards. Off hides it everywhere; your notes stay where they are. Open a card for its parts and where it keeps things.
            </span>
          </aside>
        )}
      </div>
    </>
  );
}
