// The templates gallery (3.1 wave B, #23; src/shared/template-gallery.ts): ready-made templates by kind, each with a
// live preview and one-click Use, the starter sets beside them, and template packs (a folder of templates as a .zip)
// to share and bring in. Local only.

import { useEffect, useMemo, useState } from 'react';
import { filterGallery, galleryPreview, GALLERY_KINDS, type GalleryKind, type GalleryTemplate } from '../../../../shared/template-gallery';
import { STARTER_TEMPLATES } from '../../../../shared/starter-templates';
import { startFromTemplate } from '../../state/templates';
import { openModal } from '../../state/modals';
import { loadNotes, showError, toast, useApp } from '../../state/store';
import { confirm } from '../../components/Dialogs';
import { Icon } from '../../components/Icon';

type Kind = GalleryKind | 'all' | 'sets';

function Card({ g, onUse, canEdit }: { g: GalleryTemplate; onUse(g: GalleryTemplate): void; canEdit: boolean }) {
  const kind = GALLERY_KINDS.find((k) => k.id === g.kind)?.label ?? '';
  return (
    <article className={`gl-card is-${g.kind}`}>
      <div className="gl-preview" aria-hidden="true">
        <pre>{galleryPreview(g.body)}</pre>
      </div>
      <div className="gl-card-body">
        <span className="gl-kind">{kind}</span>
        <h3 className="gl-name">{g.name}</h3>
        <p className="gl-about">{g.about}</p>
      </div>
      <div className="gl-card-acts">
        <button type="button" className="btn pri small" disabled={!canEdit} onClick={() => onUse(g)}>
          Use
        </button>
      </div>
    </article>
  );
}

export function TemplateGallery({ project }: { project?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [kind, setKind] = useState<Kind>('all');
  const [q, setQ] = useState('');
  const [folders, setFolders] = useState<{ folder: string; count: number }[]>([]);
  const [packFrom, setPackFrom] = useState('');
  const shown = useMemo(() => (kind === 'sets' ? [] : filterGallery(q, kind)), [q, kind]);
  const sets = useMemo(() => STARTER_TEMPLATES.filter((t) => (kind === 'all' || kind === 'sets') && (!q.trim() || `${t.name} ${t.words}`.toLowerCase().includes(q.trim().toLowerCase()))), [q, kind]);
  const readFolders = () =>
    window.nv.waveB.packFolders().then(
      (f) => { const list = Array.isArray(f) ? f : []; setFolders(list); setPackFrom((p) => p || list[0]?.folder || ''); },
      () => setFolders([]),
    );
  useEffect(() => void readFolders(), []);

  const use = async (g: GalleryTemplate) => {
    try {
      const path = await window.nv.waveB.galleryAdd(g.id);
      const r = await window.nv.templates.list();
      const t = r.templates.find((x) => x.path === path);
      if (!t) return toast(`“${g.name}” is in your templates now.`);
      await startFromTemplate(t, project ? { project } : {});
    } catch (e) {
      showError(e);
    }
  };
  const exportPack = async () => {
    try {
      const r = await window.nv.waveB.packExport(packFrom);
      if (r) toast(`Saved a pack of ${r.count === 1 ? 'one template' : `${r.count} templates`}.`);
    } catch (e) {
      showError(e);
    }
  };
  const importPack = async () => {
    try {
      const r = await window.nv.waveB.packRead();
      if (!r) return;
      const list = r.files.slice(0, 12).join(', ') + (r.files.length > 12 ? ` and ${r.files.length - 12} more` : '');
      const ok = await confirm(`Bring in “${r.name}”?`, { message: `${r.files.length === 1 ? 'One template' : `${r.files.length} templates`} go into Templates/${r.name}: ${list}.${r.skipped ? ` ${r.skipped} other files are left out.` : ''} Nothing already there is changed.`, ok: 'Bring them in' });
      if (!ok) return;
      const done = await window.nv.waveB.packImport(r.token);
      await loadNotes();
      void readFolders();
      toast(`${done.added === 1 ? 'One template' : `${done.added} templates`} brought in${done.kept ? `, ${done.kept} already there kept` : ''}.`);
    } catch (e) {
      showError(e);
    }
  };

  const counts = useMemo(() => Object.fromEntries(GALLERY_KINDS.map((k) => [k.id, filterGallery(q, k.id).length])), [q]);
  return (
    <div className="gl-wrap">
      <div className="gl-tools">
        <div className="gl-find">
          <Icon name="search" size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a template" aria-label="Find a template in the gallery" />
        </div>
        <span className="seg gl-kinds" role="radiogroup" aria-label="Kind">
          <button role="radio" aria-checked={kind === 'all'} className={kind === 'all' ? 'on' : ''} onClick={() => setKind('all')}>
            All
          </button>
          {GALLERY_KINDS.map((k) => (
            <button key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>
              {k.label}
              {counts[k.id] ? <span className="n"> {counts[k.id]}</span> : null}
            </button>
          ))}
          <button role="radio" aria-checked={kind === 'sets'} className={kind === 'sets' ? 'on' : ''} onClick={() => setKind('sets')}>
            Starter sets <span className="n">{STARTER_TEMPLATES.length}</span>
          </button>
        </span>
      </div>
      {shown.length > 0 && (
        <div className="gl-grid">
          {shown.map((g) => (
            <Card key={g.id} g={g} onUse={(x) => void use(x)} canEdit={canEdit} />
          ))}
        </div>
      )}
      {sets.length > 0 && (
        <>
          <h2 className="gl-head">Starter sets <span>notes, views and examples that work together</span></h2>
          <div className="gl-grid is-sets">
            {sets.map((t) => (
              <article key={t.id} className="gl-card is-set">
                <div className="gl-card-body">
                  <span className="gl-kind">Starter set</span>
                  <h3 className="gl-name">{t.name}</h3>
                  <p className="gl-about">{t.words}</p>
                </div>
                <div className="gl-card-acts">
                  <button type="button" className="btn small" disabled={!canEdit} onClick={() => openModal({ kind: 'starter-picker', template: t.id })}>
                    Set it up…
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {!shown.length && !sets.length && <p className="gl-none">No template matches “{q}”.</p>}
      <section className="gl-packs" aria-label="Template packs">
        <div className="gl-packs-words">
          <h2 className="gl-head">Template packs</h2>
          <p>A folder of templates as one .zip file, to keep, share or bring into another vault. Nothing is sent anywhere.</p>
        </div>
        <div className="gl-packs-acts">
          <select className="setting-input" aria-label="Folder to save as a pack" value={packFrom} onChange={(e) => setPackFrom(e.target.value)} disabled={!folders.length}>
            {folders.length ? folders.map((f) => <option key={f.folder} value={f.folder}>{`${f.folder.split('/').pop()} (${f.count})`}</option>) : <option value="">No template folders yet</option>}
          </select>
          <button type="button" className="btn small" disabled={!packFrom} onClick={() => void exportPack()}>
            Save as a pack…
          </button>
          <button type="button" className="btn small" disabled={!canEdit} onClick={() => void importPack()}>
            Bring in a pack…
          </button>
        </div>
      </section>
    </div>
  );
}
