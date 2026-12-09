// Keep in touch (3.1 wave C, 9 Dec 2026; src/shared/keep-in-touch.ts, src/main/contacts.ts). On Today: the people due
// a contact ("You haven't met Ana in 7 weeks"), each with their page, the prep pack one click away and "In touch
// today"; and the birthdays and anniversaries of the next fortnight. On a person page: a pill to say how often.

import { useEffect, useState } from 'react';
import { CADENCE_CHOICES, cadenceOf, cadenceWords, type KeepInTouchView } from '../../../../shared/keep-in-touch';
import { confirm } from '../../components/Dialogs';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import { initials, personHue } from '../../lib/projectLook';
import * as A from '../../state/actions';
import { askInChat } from '../../state/chat';
import { openPersonPage } from '../../state/peek';
import { showError, toast, useApp } from '../../state/store';

const where = (e: { ctrlKey?: boolean; metaKey?: boolean }) => (e.ctrlKey || e.metaKey ? 'tab' : 'current');
const SHOWN = 5;

/** Today's card: who is due a contact, and the days to remember. Nothing shows when there is neither. */
export function KeepInTouch() {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [view, setView] = useState<KeepInTouchView | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void window.nv.contacts.keepInTouch().then((v) => live && setView(v), () => undefined), view ? 1200 : 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  if (!view || (!view.due.length && !view.dates.length)) return null;
  const due = all ? view.due : view.due.slice(0, SHOWN);
  const touched = (path: string, name: string) =>
    void window.nv.contacts.touched(path).then(
      () => toast(`Noted: in touch with ${name.split(/\s+/)[0]} today.`),
      (err) => showError(err),
    );
  return (
    <section className="td-section kit-card" data-section="keepintouch" aria-labelledby="td-h-keepintouch">
      <header className="td-section-head">
        <h2 id="td-h-keepintouch">Keep in touch</h2>
        {view.due.length > 0 && <span className="td-count">{view.due.length}</span>}
        <span className="td-section-hint">{view.due.length ? 'Longest first' : 'Coming up'}</span>
      </header>
      {view.dates.length > 0 && (
        <ul className="kit-dates" aria-label="Birthdays and anniversaries">
          {view.dates.map((d) => (
            <li key={`${d.kind}\n${d.name}`}>
              <button type="button" className="kit-date" data-kind={d.kind} data-today={d.in === 0 || undefined} title={d.path ? `Open ${d.name}` : d.name} disabled={!d.path} onClick={(e) => d.path && A.openPath(d.path, { where: where(e) })}>
                <span className="kit-date-day" aria-hidden="true">
                  <b>{Number(d.day.slice(8, 10))}</b>
                  <span>{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.day.slice(5, 7)) - 1]}</span>
                </span>
                <span className="kit-date-line">
                  <Icon name={d.kind === 'birthday' ? 'star' : 'heart'} size={12} />
                  {d.line}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {due.length > 0 && (
        <ul className="kit-due">
          {due.map((p) => (
            <li key={p.id} className="kit-row">
              <span className="kit-avatar pc-avatar" style={{ ['--hue' as string]: personHue(p.name) }} aria-hidden="true">
                {initials(p.name)}
              </span>
              <button type="button" className="kit-main" title={`Everything about ${p.name}`} onClick={(e) => openPersonPage(p.id, where(e))}>
                <span className="kit-line">{p.line}</span>
                <span className="kit-sub">
                  {p.everyWords[0].toUpperCase()}
                  {p.everyWords.slice(1)}
                  {p.last ? ` · last: ${p.last.what}` : ''}
                </span>
              </button>
              <span className="kit-acts">
                <button type="button" className="btn quiet kit-act" title={`Prep for talking with ${p.name}`} onClick={() => askInChat(`Prep me for catching up with ${p.name}: what is open between us, what we last talked about, and a good opening line.`, p.path)}>
                  <Icon name="sparkle" size={12} /> Prep
                </button>
                {p.path && (
                  <button type="button" className="btn quiet kit-act" disabled={!canEdit} title="Say you were in touch today" onClick={() => touched(p.path!, p.name)}>
                    <Icon name="check" size={12} /> In touch today
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {view.due.length > SHOWN && (
        <button type="button" className="td-more kit-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${view.due.length}`}
        </button>
      )}
    </section>
  );
}

/** A person page's pill: how often to keep in touch, with the choices and "In touch today" in its menu. */
export function KeepInTouchPill({ path, name }: { path: string; name: string }) {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const canEdit = useApp((s) => s.canEdit);
  const days = cadenceOf(props as Record<string, unknown> | undefined);
  const set = (n: number | null) =>
    void window.nv.contacts.setCadence(path, n).then(
      (w) => toast(w ? `Keeping in touch with ${name.split(/\s+/)[0]} ${w}.` : 'No reminder to keep in touch.'),
      (err) => showError(err),
    );
  return (
    <button
      type="button"
      className={`pill ${days ? 'green' : 'outline'} kit-pill`}
      disabled={!canEdit}
      title="How often to be in touch: Today reminds you when it has been longer"
      onClick={(e) =>
        openMenu(e.currentTarget, [
          ...CADENCE_CHOICES.map((c) => ({ label: `Keep in touch ${c.words}`, icon: (days && Math.abs(days - c.days) <= 1 ? 'check' : 'clock') as 'check' | 'clock', run: () => set(c.days) })),
          { separator: true },
          { label: 'In touch today', icon: 'people' as const, run: () => void window.nv.contacts.touched(path).then(() => toast(`Noted: in touch with ${name.split(/\s+/)[0]} today.`), (err) => showError(err)) },
          ...(days ? [{ label: 'No reminder', icon: 'close' as const, run: () => set(null) }] : []),
        ])
      }
    >
      <Icon name="clock" size={12} /> {days ? `Keep in touch ${cadenceWords(days)}` : 'Keep in touch…'}
    </button>
  );
}

/** Contacts in: a .vcf file chosen, what it would do said plainly, then added on a yes. */
export async function importContacts(): Promise<void> {
  try {
    const text = await window.nv.contacts.pickVcf();
    if (!text) return;
    const p = await window.nv.contacts.importPreview(text);
    if (!p.make.length && !p.update.length) {
      toast(p.same ? `Everyone in that file is already in People (${p.same}).` : 'No contacts found in that file.');
      return;
    }
    const names = p.make.slice(0, 6).join(', ') + (p.make.length > 6 ? ` and ${p.make.length - 6} more` : '');
    const ok = await confirm(`Add these contacts to People?`, {
      message: `${p.words}${p.make.length ? ` New: ${names}. They go in ${p.folder}.` : ''}${p.update.length ? ` Pages that gain details keep everything they have; only missing details are added.` : ''}`,
      ok: p.make.length ? `Add ${p.make.length}` : 'Fill in details',
    });
    if (!ok) return;
    const done = await window.nv.contacts.importVcf(text);
    toast(done.words);
  } catch (err) {
    showError(err);
  }
}

/** Contacts out: every person page as one .vcf file. */
export async function exportContacts(): Promise<void> {
  try {
    const r = await window.nv.contacts.exportVcf();
    if (!r.count) toast('There are no people pages to save yet.');
    else if (r.path) toast(`Saved ${r.count} ${r.count === 1 ? 'person' : 'people'} as contacts.`);
  } catch (err) {
    showError(err);
  }
}
