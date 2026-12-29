// Look: how the whole window is dressed. Twenty-eight looks to start from and the person's own, then every part of the one being
// worn, each changed where it stands. Nothing here has a sample to imagine from: the window is the sample.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ACCENTS, CORNERS, COVERS, DESKS, EDGES, INKS, LETTERS, LOOKS, PAPERS, ROOMS, SHELVES, drawnAs, type Colours, type Look } from '../../../../shared/looks';
import { INTERFACE_SIZES, nearestSize, sizeWords } from '../../../../shared/interface-size';
import { openMenu, type MenuItem } from '../../components/Menu';
import { Icon } from '../../components/Icon';
import * as A from '../../state/actions';
import { usePrefs } from '../../state/store';
import { Btn, Part, PickOne, SheetPage, Tool, Word } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { PartsOfLife } from './look/Parts';
import { Small } from './look/Small';
import { Jump } from './projects/Jump';
import { changeLook, keepAsOwn, keepInOwn, mixColour, openLookFile, pickColour, putBack, removeOwn, renameOwn, saveAsFile, useDark, useLook, wearLook } from './look/worn';
import { Choice, set, Setting } from './settings/parts';

/** The arrow keys go from one to the next, and up and down a row. */
function walk(e: KeyboardEvent<HTMLElement>): void {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')];
  const at = all.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  const wide = Math.max(1, all.findIndex((x) => x.getBoundingClientRect().top > all[0].getBoundingClientRect().top + 4));
  const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide }[e.key];
  if (!by || !all[at + by]) return;
  e.preventDefault();
  all[at + by].focus();
}

const TEXT = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26];

function Card({ look, on, say, dark, menu }: { look: Look; on: boolean; say: ReactNode; dark: boolean; menu?(): MenuItem[] }) {
  return (
    <div className="lk-look" onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu())))}>
      <button type="button" role="radio" aria-checked={on} onClick={() => wearLook(look.id)}>
        <Small parts={look.parts} dark={dark} />
        <b>{look.name}</b>
        <span>{say}</span>
      </button>
      {menu && <Tool icon="more" name={`More for ${look.name}`} onClick={(e) => openMenu(e.currentTarget, menu())} />}
    </div>
  );
}

const COLOURS: readonly { role: keyof Colours; name: string; say: string; of: readonly (readonly [string, string])[] }[] = [
  { role: 'accent', name: 'Colour', say: 'What you can press, and where you are.', of: ACCENTS },
  { role: 'paper', name: 'Paper', say: 'What your notes are written on.', of: PAPERS },
  { role: 'desk', name: 'Desk', say: 'What the pages lie on.', of: DESKS },
  { role: 'ink', name: 'Ink', say: 'Every word.', of: INKS },
];

/** Colours by name, drawn as they would be at this time of day, then one of the person's own. */
function Swatches({ role, name, of, dark }: { role: keyof Colours; name: string; of: readonly (readonly [string, string])[]; dark: boolean }) {
  const { parts, lookChanges } = useLook();
  const mixed = dark && !!lookChanges.night?.[role];
  const chosen = mixed ? undefined : of.find(([hex]) => hex === parts[role])?.[0];
  const drawn = useMemo(() => of.map(([hex]) => drawnAs(parts, role, hex, dark)), [of, parts, role, dark]);
  const now = (dark && parts.night[role]) || drawnAs(parts, role, parts[role], dark);
  const later = useRef(0);
  useEffect(() => () => clearTimeout(later.current), []);
  return (
    <div className="lk-swatches" role="radiogroup" aria-label={name} onKeyDown={walk}>
      {of.map(([hex, called], i) => (
        <button key={hex} type="button" role="radio" aria-checked={hex === chosen} aria-label={called} title={called} style={{ background: drawn[i] }} onClick={() => pickColour(role, hex)} />
      ))}
      <label className="lk-mix" data-on={!chosen || undefined} title="A colour of your own">
        <input
          type="color"
          aria-label={`${name}: a colour of your own`}
          value={now}
          onChange={(e) => {
            // The picker says every colour it passes over: the last of each moment is enough.
            const hex = e.target.value;
            clearTimeout(later.current);
            later.current = window.setTimeout(() => mixColour(role, hex, dark), 70);
          }}
        />
        <Icon name="plus" size={14} />
      </label>
    </div>
  );
}

export function LookSheet({ tab }: SheetProps) {
  const prefs = usePrefs();
  const dark = useDark();
  const { look, looks, base, parts, changed, own } = useLook();
  const file = useRef<HTMLInputElement>(null);
  const near = TEXT.reduce((a, b) => (Math.abs(b - prefs.fontSize) < Math.abs(a - prefs.fontSize) ? b : a));
  const fonts = [prefs.uiFont, prefs.textFont, prefs.codeFont].filter(Boolean);
  const files: MenuItem[] = [
    { label: 'Save this look as a file', icon: 'download', run: () => saveAsFile(changed ? `My ${base.name}` : base.name, parts) },
    { label: 'Open a look from a file…', icon: 'folderOpen', run: () => file.current?.click() },
  ];
  const ownMenu = (l: Look): MenuItem[] => [
    { label: 'Rename…', icon: 'edit', run: () => void renameOwn(l.id) },
    { label: 'Save as a file', icon: 'download', run: () => saveAsFile(l.name, l.parts) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, run: () => removeOwn(l.id) },
  ];
  // The shelf with the look that is on comes first when the page opens, and stays put while others are tried.
  const [shelves] = useState(() => SHELVES.toSorted((a, b) => Number(b.id === (base.shelf ?? 'paper')) - Number(a.id === (base.shelf ?? 'paper'))));
  const on = (id: string) => LOOKS.filter((l) => (l.shelf ?? 'paper') === id);
  const to = [...shelves.map((s) => ({ ...s, n: on(s.id).length })), ...(looks.length ? [{ id: 'yours', name: 'Yours', n: looks.length }] : []), { id: 'make', name: 'Make it yours' }, { id: 'life', name: 'Parts of life' }];
  const says = (l: Look, words: string) => (l.id !== look ? words : changed ? 'On now, with your changes.' : 'On now.');
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Look"
      lede="Start from any of these, then change whatever you like. The whole window follows as you go."
      menu={() => files}
      acts={<PickOne name="Light or dark" value={prefs.theme} of={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Match this PC' }]} onChange={(theme) => set({ theme })} />}
    >
      <Jump to={to} onGo={(id) => document.getElementById(`look-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })} />
      {shelves.map((shelf) => (
        <Part key={shelf.id} id={`look-${shelf.id}`} name={shelf.name} count={on(shelf.id).length}>
          <div className="lk-looks" role="radiogroup" aria-label={shelf.name} onKeyDown={walk}>
            {on(shelf.id).map((l) => <Card key={l.id} look={l} on={l.id === look} say={says(l, l.say)} dark={dark} />)}
          </div>
        </Part>
      ))}
      {looks.length > 0 && (
        <Part id="look-yours" name="Yours" count={looks.length}>
          <div className="lk-looks" role="radiogroup" aria-label="Your looks" onKeyDown={walk}>
            {looks.map((l) => <Card key={l.id} look={l} on={l.id === look} say={says(l, l.say)} dark={dark} menu={() => ownMenu(l)} />)}
          </div>
        </Part>
      )}

      <Part id="look-make" name="Make it yours">
        {COLOURS.map((c) => (
          <Setting key={c.role} name={c.name} say={c.say}>
            <Swatches {...c} dark={dark} />
          </Setting>
        ))}
        <Setting
          name="Letters"
          say={fonts.length ? <>You’ve also chosen {fonts.join(' and ')} in <Word onClick={() => A.openSettings('look')}>Settings</Word>, which comes first.</> : undefined}
          below={
            <div className="lk-letters" role="radiogroup" aria-label="Letters" onKeyDown={walk}>
              {LETTERS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={l.id === parts.letters} onClick={() => changeLook({ letters: l.id })}>
                  <b style={{ fontFamily: l.head }}>{l.name}</b>
                  <span style={{ fontFamily: l.prose }}>{l.say}</span>
                  <small style={{ fontFamily: l.fact }}>Friday 14 May, 3:05 pm</small>
                </button>
              ))}
            </div>
          }
        />
        <Setting name="Corners"><PickOne name="Corners" value={parts.corners} of={CORNERS.map((c) => ({ id: c.id, label: c.name }))} onChange={(corners) => changeLook({ corners })} /></Setting>
        <Setting name="Space" say="How much room there is around things."><PickOne name="Space" value={parts.room} of={ROOMS.map((c) => ({ id: c.id, label: c.name }))} onChange={(room) => changeLook({ room })} /></Setting>
        <Setting name="Desk cover"><PickOne name="Desk cover" value={parts.cover} of={COVERS.map((c) => ({ id: c.id, label: c.name }))} onChange={(cover) => changeLook({ cover })} /></Setting>
        <Setting name="Pages" say="Lifted off the desk with a shadow, or flat with a fine line."><PickOne name="Pages" value={parts.edges} of={EDGES.map((c) => ({ id: c.id, label: c.name }))} onChange={(edges) => changeLook({ edges })} /></Setting>
        <Setting name="Size of everything"><Choice name="Size of everything" value={String(nearestSize(prefs.zoom))} of={INTERFACE_SIZES.map((z) => [String(z), sizeWords(z)] as const)} onChange={(z) => set({ zoom: Number(z) })} /></Setting>
        <Setting name="Size of the words in notes"><Choice name="Size of the words in notes" value={String(near)} of={TEXT.map((n) => [String(n), `${n} px`] as const)} onChange={(n) => set({ fontSize: Number(n) })} /></Setting>
      </Part>
      <PartsOfLife />
      <p className="d-said" data-foot>
        A look is a small file you can give to someone. <Word onClick={() => saveAsFile(changed ? `My ${base.name}` : base.name, parts)}>Save this one</Word>, or{' '}
        <Word onClick={() => file.current?.click()}>open one you were sent</Word>.
      </p>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => (e.target.files?.[0] && void openLookFile(e.target.files[0]), (e.target.value = ''))} />
      {changed && (
        <div className="lk-kept" role="status">
          <span>{base.name}, with your changes.</span>
          <Btn kind="quiet" onClick={putBack}>Put it back</Btn>
          {own && <Btn onClick={() => void keepAsOwn()}>Keep as another…</Btn>}
          <Btn kind="main" onClick={() => (own ? keepInOwn() : void keepAsOwn())}>{own ? 'Keep the changes' : 'Keep as my own…'}</Btn>
        </div>
      )}
    </SheetPage>
  );
}
