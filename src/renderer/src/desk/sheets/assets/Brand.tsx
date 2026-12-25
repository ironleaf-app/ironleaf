// The brand kit: a business's logos, colours and fonts, as its documents, the assistant and anything made here use them.
// Several can be kept; one is the default, and an area or a project can have its own.

import { useEffect, useMemo, useRef, useState } from 'react';
import { BRAND_ROLES, cleanHex, isEmptyKit, kitId, type AssetListing, type BrandKit, type NamedBrandKit } from '../../../../../shared/assets';
import { brandKitHint, brandPreviewHtml } from '../../../../../shared/brand-document';
import { isProjectProps } from '../../../../../shared/project-file';
import { confirm, prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { pickFile } from '../../../components/Pickers';
import { pageLetters } from '../../../lib/letters';
import { fileUrl } from '../../../lib/resolve';
import { useAreas } from '../../../state/areas';
import { useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { addKit, clearAreaKit, clearProjectKit, openAsset, removeKit, saveKit, setAreaKit, setDefaultKit, setProjectKit } from '../../../views/assets/actions';
import { pickAsset } from '../../../views/assets/AssetPicker';
import { Crumbs } from '../../../views/ViewHeader';
import { Btn, Part, Pick, PickOne, Row, Rows, SheetPage, Tool, Wait } from '../../kit/parts';
import { Beside, Fact, Facts, Saved } from '../places/parts';
import { Art } from './Art';

const NEW_COLOUR = '#8b877c';
const nameOf = (k: { name?: string } | null | undefined) => k?.name?.trim() || 'Unnamed kit';
const kitsOf = (l: AssetListing): NamedBrandKit[] => (l.kits?.length ? l.kits : isEmptyKit(l.brand) ? [] : [{ ...l.brand, id: kitId(l.brand.name) }]);
/** One thing in a list changed, or gone with null. */
const change = <T,>(list: readonly T[], at: number, to: Partial<T> | null): T[] => (to ? list.map((x, i) => (i === at ? { ...x, ...to } : x)) : list.filter((_, i) => i !== at));

/** The first page of a made-up document in this kit, as Export to PDF would draw it. */
function Sample({ brand }: { brand: BrandKit }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const html = useMemo(() => brandPreviewHtml(brand, fileUrl, pageLetters()), [brand]);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / 794)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <div ref={box} className="pl-sample" style={{ height: 1123 * scale }}>
        <iframe title="How your documents look" srcDoc={html} sandbox="allow-same-origin" scrolling="no" style={{ transform: `scale(${scale})` }} tabIndex={-1} />
      </div>
      <p className="d-said">{brandKitHint(brand) ?? 'Every document you export looks like this.'}</p>
    </>
  );
}

/** What prints in which kit: each area's choice, and the projects given this one. */
function Uses({ listing, kits, kit }: { listing: AssetListing; kits: NamedBrandKit[]; kit: NamedBrandKit }) {
  const canEdit = useApp((s) => s.canEdit);
  const notes = useApp((s) => s.notes);
  const areas = useAreas()?.areas ?? [];
  const projects = useMemo(() => new Map(notes.filter((n) => isProjectProps(n.props)).map((n) => [n.path, n.label || n.title])), [notes]);
  const of = listing.brandAreas ?? {};
  const usual = `The usual one, ${nameOf(kits.find((k) => k.id === listing.brandDefault))}`;
  const mine = Object.entries(listing.brandProjects ?? {}).filter(([, id]) => id === kit.id).map(([path]) => path);
  const give = async () => {
    const path = await pickFile(`Which project uses ${nameOf(kit)}?`, [...projects.keys()], (p) => projects.get(p) ?? p);
    if (path) await setProjectKit(path, kit.id);
  };
  return (
    <Part name="Where it’s used" acts={canEdit && projects.size > 0 && <Btn kind="quiet" onClick={() => void give()}>Give it to a project</Btn>}>
      <Rows name="Areas and projects" className="pl-uses">
        {areas.map((a) => (
          <Row key={a.id} name={a.name} aside={
            <Pick name={`${a.name}’s kit`} disabled={!canEdit} menu={() => [
              { label: usual, checked: !(a.id in of), run: () => void clearAreaKit(a.id) },
              { label: 'No brand', checked: of[a.id] === null, run: () => void setAreaKit(a.id, null) },
              { separator: true },
              ...kits.map((k) => ({ label: nameOf(k), checked: of[a.id] === k.id, run: () => void setAreaKit(a.id, k.id) })),
            ]}>{!(a.id in of) ? 'The usual one' : of[a.id] === null ? 'No brand' : nameOf(kits.find((k) => k.id === of[a.id]))}</Pick>
          } />
        ))}
        {mine.map((path) => (
          <Row key={path} name={projects.get(path) ?? path} facts="Project" aside={
            <Pick name="Its kit" disabled={!canEdit} menu={() => [...kits.map((k) => ({ label: nameOf(k), checked: k.id === kit.id, run: () => void setProjectKit(path, k.id) })), { separator: true } as const, { label: 'Use its area’s', run: () => void clearProjectKit(path) }]}>{nameOf(kit)}</Pick>
          } />
        ))}
      </Rows>
    </Part>
  );
}

export function Brand({ tab, listing, onLeave }: { tab: TabState; listing: AssetListing | null; onLeave(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [picked, setPicked] = useState(() => localStorage.getItem('nv-brand-kit') ?? '');
  const crumb = <Crumbs trail={[{ key: 'files', label: 'Files and pictures', onClick: onLeave }]} />;
  if (!listing) return <SheetPage tab={tab} title="Brand kit" crumb={crumb}><Wait /></SheetPage>;
  const kits = kitsOf(listing);
  const kit = kits.find((k) => k.id === picked) ?? kits.find((k) => k.id === listing.brandDefault) ?? kits[0] ?? null;
  const brand: BrandKit = kit ?? listing.brand;
  const byPath = new Map(listing.assets.map((a) => [a.path, a]));
  const save = (patch: Partial<BrandKit>) => void saveKit(kit?.id ?? null, { ...brand, ...patch });
  const go = (id: string) => (localStorage.setItem('nv-brand-kit', id), setPicked(id));
  const another = async () => {
    const name = await prompt('What is the business called?', { ok: 'Add the kit', message: 'Or the part of it this kit is for.' });
    const made = name?.trim() ? await addKit(name.trim()) : null;
    if (made) go(made.id);
  };
  const setLogo = (role: string, path: string | null) => save({ logos: Object.fromEntries([...Object.entries(brand.logos).filter(([r]) => r !== role), ...(path ? [[role, path]] : [])]) });
  const chooseLogo = (role: (typeof BRAND_ROLES)[number]) => void pickAsset({ title: `Choose your ${role.label.toLowerCase()}`, pictures: true }).then((a) => a && setLogo(role.id, a.path));
  const isDefault = kit?.id === listing.brandDefault;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      crumb={crumb}
      title="Brand kit"
      lede={kits.length > 1 && kit ? (isDefault ? `${nameOf(kit)} is the usual one: anything without its own kit uses it.` : `${nameOf(kit)}, for the areas and projects you give it to.`) : 'Your logos, colours and fonts. Your documents use them, and the assistant knows them as “our logo” and “our colours”.'}
      acts={kit && <Btn disabled={!canEdit} onClick={() => void another()}>Add another kit</Btn>}
      menu={kit ? (): MenuItem[] => [
        { label: 'Make it the usual one', icon: 'check', disabled: !canEdit || isDefault, run: () => void setDefaultKit(kit.id) },
        { label: `Remove ${nameOf(kit)}`, icon: 'trash', danger: true, disabled: !canEdit || kits.length < 2, run: () => void confirm(`Remove ${nameOf(kit)}?`, { message: 'Its areas and projects go back to the usual kit. The logos stay in your files.', ok: 'Remove it', danger: true }).then((yes) => void (yes && removeKit(kit.id))) },
      ] : undefined}
    >
      <Beside name="How your documents look" look={<Sample brand={brand} />}>
        {kits.length > 1 && <div className="d-bar"><PickOne name="Which kit" value={kit!.id} onChange={go} of={kits.map((k) => ({ id: k.id, label: nameOf(k) }))} /></div>}
        <Facts>
          <Fact name="Business name"><Saved name="Business name" value={brand.name ?? ''} placeholder="As it is written" disabled={!canEdit} onSave={(name) => save({ name: name || undefined })} /></Fact>
          <Fact name="Foot of each page"><Saved name="Foot of each page" value={brand.footer ?? ''} placeholder="Confidential, internal use" disabled={!canEdit} onSave={(footer) => save({ footer: footer || undefined })} /></Fact>
        </Facts>
        <Part name="Logos">
          <div className="pl-wall">
            {BRAND_ROLES.map((r) => {
              const a = brand.logos[r.id] ? byPath.get(brand.logos[r.id]!) : undefined;
              return (
                <button key={r.id} type="button" className="pl-print" disabled={!canEdit} onClick={(e) => (a ? openMenu(e.currentTarget, [{ label: 'Choose another', icon: 'image', run: () => chooseLogo(r) }, { label: 'Open the file', icon: 'external', run: () => openAsset(a) }, { label: 'Take it out', icon: 'close', run: () => setLogo(r.id, null) }]) : chooseLogo(r))}>
                  {a ? <Art a={{ ...a, role: r.id }} /> : <span className="pl-art" data-empty><i>Choose one</i></span>}
                  <b>{r.label}</b>
                  <small>{r.hint}</small>
                </button>
              );
            })}
          </div>
        </Part>
        <Part name="Colours" acts={canEdit && <Btn kind="quiet" onClick={() => save({ colours: [...brand.colours, { name: 'New colour', hex: NEW_COLOUR }] })}>Add a colour</Btn>}>
          <ul className="pl-chips">
            {brand.colours.map((c, i) => (
              <li key={i}>
                <input type="color" value={c.hex} disabled={!canEdit} aria-label={`Change ${c.name}`} onChange={(e) => save({ colours: change(brand.colours, i, { hex: e.target.value }) })} />
                <b><Saved name="Its name" value={c.name} disabled={!canEdit} onSave={(name) => save({ colours: change(brand.colours, i, { name: name || c.hex }) })} /></b>
                <small><Saved name="Its code" value={c.hex} disabled={!canEdit} onSave={(v) => { const hex = cleanHex(v); if (hex) save({ colours: change(brand.colours, i, { hex }) }); }} /></small>
                <p><Saved name="What it’s for" value={c.use ?? ''} placeholder="What it’s for" disabled={!canEdit} onSave={(use) => save({ colours: change(brand.colours, i, { use: use || undefined }) })} /></p>
                {canEdit && <Tool icon="close" size={13} name={`Take out ${c.name}`} onClick={() => save({ colours: change(brand.colours, i, null) })} />}
              </li>
            ))}
          </ul>
          {!brand.colours.length && <p className="d-said">None yet. Add them by their code, or press a colour found in your logo.</p>}
        </Part>
        <Part name="Fonts" acts={canEdit && <Btn kind="quiet" onClick={() => save({ fonts: [...brand.fonts, { name: brand.fonts.length ? 'Another font' : 'Heading font' }] })}>Add a font</Btn>}>
          <ul className="pl-fonts">
            {brand.fonts.map((f, i) => (
              <li key={i}>
                <span aria-hidden="true" style={/^[\p{L}\p{N} ._-]{1,80}$/u.test(f.name) ? { fontFamily: `"${f.name}", var(--prose)` } : undefined}>Aa</span>
                <b><Saved name="Font name" value={f.name} disabled={!canEdit} onSave={(name) => name && save({ fonts: change(brand.fonts, i, { name }) })} /></b>
                <p><Saved name="What it’s for" value={f.use ?? ''} placeholder="Headings, or everything else" disabled={!canEdit} onSave={(use) => save({ fonts: change(brand.fonts, i, { use: use || undefined }) })} /></p>
                {canEdit && <Tool icon="close" size={13} name={`Take out ${f.name}`} onClick={() => save({ fonts: change(brand.fonts, i, null) })} />}
              </li>
            ))}
          </ul>
          {!brand.fonts.length && <p className="d-said">None yet. Name the fonts your business uses.</p>}
        </Part>
        {kit && <Uses listing={listing} kits={kits} kit={kit} />}
      </Beside>
    </SheetPage>
  );
}
