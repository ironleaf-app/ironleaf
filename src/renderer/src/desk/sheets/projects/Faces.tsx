// A project's files as what they look like: a picture itself, the first page of a PDF, the first slide of a deck, and for
// the rest a sheet that says what it is.

import { Fragment, useEffect, useState } from 'react';
import { projectWhere } from '../../../../../shared/project-folder';
import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { usePdfFirstPage } from '../../../lib/pdfThumb';
import { fileKind } from '../../../lib/projectLook';
import { fileUrl, isImage, isPdf } from '../../../lib/resolve';
import { folderFileUrl } from '../../../views/project/fileModel';
import type { Held } from './held';
import type { ProjectApi } from './useProject';

const extOf = (f: Held) => /\.([a-z0-9]{1,5})$/i.exec(f.path ?? f.rel)?.[1] ?? '';
const isDeck = (name: string) => /\.(pptx?|odp)$/i.test(name);
/** Whether there is something to see of it before it is opened. */
export const hasFace = (f: Held): boolean => { const name = f.path ?? f.rel; return isImage(name) || isPdf(name) || isDeck(name); };

function Face({ f, api, path }: { f: Held; api: ProjectApi; path: string }) {
  const name = f.path ?? f.rel;
  const away = projectWhere(api.view!.project)?.kind === 'remote' && !f.path;
  const folder = api.files?.folder;
  const pdf = usePdfFirstPage(isPdf(name) && !away ? (f.path ? { rel: f.path } : { project: path, file: f.rel }) : null, f.at);
  const [slide, setSlide] = useState<string | null>(null);
  const deck = isDeck(name) && !f.path && !away;
  useEffect(() => {
    let live = true;
    if (deck) void window.nv.projects.thumb(path, f.rel).then((url) => live && setSlide(url), () => undefined);
    return () => void (live = false);
  }, [deck, path, f.rel, f.at]);
  const src = isPdf(name) ? pdf.url : isImage(name) && !away ? (f.path ? fileUrl(f.path) : folder ? folderFileUrl(folder, f.rel) : null) : slide;
  const [broken, setBroken] = useState(false);
  return (
    <span ref={pdf.ref as React.Ref<HTMLSpanElement>} className="pj-face">
      {src && !broken ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} /> : <b>{fileKind(extOf(f)).label}</b>}
      {f.pinned && <Icon name="pin" size={13} />}
    </span>
  );
}

export function Faces({ of, api, path, onOpen, menu }: { of: readonly Held[]; api: ProjectApi; path: string; onOpen(f: Held, e: React.MouseEvent): void; menu(f: Held): MenuItem[] }) {
  return (
    <ul className="pj-faces" aria-label="Files">
      {of.map((f) => (
        <li key={f.key}>
          <button type="button" title={f.name} onClick={(e) => onOpen(f, e)} onAuxClick={(e) => e.button === 1 && onOpen(f, e)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu(f)))}>
            <Face f={f} api={api} path={path} />
            {/* The whole of it, turning where the name itself has a join: two quotes from one supplier differ only at the end. */}
            <span>{f.name.split(/(?<=[_-])(?=.)/).map((bit, i) => <Fragment key={i}>{i > 0 && <wbr />}{bit}</Fragment>)}</span>
            {f.when && <small>{f.when}</small>}
          </button>
        </li>
      ))}
    </ul>
  );
}
