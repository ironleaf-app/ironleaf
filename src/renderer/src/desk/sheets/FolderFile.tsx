// A file in a project's own folder, on this PC or another one, read where it is: the file filling its page, its standing
// and its versions in a column beside it.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isoDay, readDay } from '../../../../shared/days';
import { DOC_STATUSES, docChain, docFactsToMore, readDocFactsMore, STATUS_WORDS, type DocFacts, type DocNode, type DocStatus } from '../../../../shared/doc-versions';
import type { FileTextState } from '../../../../shared/file-index';
import { canPreviewOffice } from '../../../../shared/office-preview';
import { isRemoteHandle } from '../../../../shared/project-folder';
import type { ProjectFile, ProjectFiles, ProjectFileText, ProjectView } from '../../../../shared/types';
import { form } from '../../components/Dialogs';
import { fileChainNodes, noteChainNodes } from '../../lib/docNodes';
import { errorMessage } from '../../lib/errors';
import { useFileUrl } from '../../lib/fileUrl';
import { readDate, shortDate, sizeWords, whenAgo } from '../../lib/projectLook';
import * as A from '../../state/actions';
import { takeFoundBy, type FoundBy } from '../../state/fileSearch';
import { getState, showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { folderFileUrl, kindWords, relKey, viewerFor } from '../../views/project/fileModel';
import { Crumbs } from '../../views/ViewHeader';
import { Btn, None, Pick, Wait } from '../kit/parts';
import { saidName } from './assets/Art';
import { FileFrame, useSpare } from './doc/Frame';
import { Film, fontFile, Office, Picture, PlainFile, Sound, Specimen, Unshown } from './doc/Kinds';
import { Fact, Facts } from './places/parts';
import { FoundWords, PdfPages, Written } from './places/Shown';

/** The tab's path is the project's note, a new line, and the file's place in its folder. */
function split(path = ''): { project: string; rel: string } {
  const at = path.indexOf('\n');
  return { project: path.slice(0, Math.max(0, at)), rel: path.slice(at + 1).replaceAll('\\', '/') };
}

const NO_WORDS: Partial<Record<FileTextState, string>> = {
  empty: 'There are no words in it that Ironleaf can read. It may be a scan.',
  big: 'It is too big to read here.',
  failed: 'It may have a password, or be open somewhere else.',
};

/** Its words as search reads them: for a kind of file that isn't drawn here, or one found by words inside it. */
function Words({ project, file, query, plain }: { project: string; file: ProjectFile; query: string; plain: boolean }) {
  const [got, setGot] = useState<{ state: FileTextState; text: string; cut: boolean }>();
  const [wrong, setWrong] = useState('');
  useEffect(() => {
    let live = true;
    window.nv.fileIndex.read(project, file.rel).then((r) => live && (r ? setGot(r) : setWrong('It couldn’t be read just now.')), (e) => live && setWrong(errorMessage(e)));
    return () => void (live = false);
  }, [project, file.rel, file.modified]);
  if (wrong || (got && got.state !== 'text')) return <Said title="It can’t be shown here.">{wrong || NO_WORDS[got!.state] || 'Ironleaf finds this kind of file by its name.'}</Said>;
  if (!got) return <Wait name="Reading it" />;
  return plain || query ? <Article><FoundWords text={got.text} query={query} cut={got.cut} /></Article> : <Article><Written text={got.text.replace(/^\[Text extracted from [^\]\n]*\]\s*/, '').replace(/^\f(.+)$/gm, '### $1')} cut={got.cut} /></Article>;
}

const Said = ({ title, children }: { title: string; children: ReactNode }) => <div className="d-fill d-page"><None title={title}>{children}</None></div>;
/** Words written as a page of their own, on the ground. */
function Article({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useSpare((wide) => wide > 1300);
  return <div ref={box} className="rd-pdf rd-sheet-of-words" tabIndex={0} role="region" aria-label="What it says">{children}</div>;
}

function Contents({ project, folder, far, file, found }: { project: string; folder: string; far?: string; file: ProjectFile; found: FoundBy }) {
  const kind = viewerFor(file.ext);
  const remote = isRemoteHandle(folder);
  const itself = kind === 'image' || kind === 'video' || kind === 'audio';
  const written = kind === 'markdown' || kind === 'text' || kind === 'csv';
  const url = useFileUrl(project, folder, file, itself);
  // Its time comes with its folder's list, after it is shown: it is read again only for a later one.
  const first = useRef(0);
  first.current ||= file.modified;
  const stamp = file.modified === first.current ? 0 : file.modified;
  const [text, setText] = useState<ProjectFileText>();
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let live = true;
    setBroken(false);
    if (written) window.nv.projects.readFile(project, file.rel).then((t) => live && setText(t), () => live && setBroken(true));
    return () => void (live = false);
  }, [project, file.rel, stamp, written]);
  const fail = () => setBroken(true);
  const id = `${project}\n${file.rel}`;
  const bytes = () => (remote ? window.nv.projects.fileBytes(project, file.rel) : fetch(folderFileUrl(folder, file.rel)).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)));
  if (broken || url === null) return <Said title="It can’t be shown here.">{remote ? `It couldn’t be fetched from ${far ?? 'the other computer'} just now.` : 'It may be open somewhere else, or not be the kind of file its name says.'}</Said>;
  if ((itself && !url) || (written && !text)) return <Wait name="Reading it" />;
  switch (kind) {
    case 'image': return <Picture src={url!} alt={file.name} onFail={fail} />;
    case 'pdf': return <PdfPages key={stamp} id={`${id}
${stamp}`} find={found.words} at={Number(found.page) || 1} onFail={fail} load={bytes} />;
    case 'video': return <Film src={url!} onFail={fail} />;
    case 'audio': return <Sound src={url!} name={saidName(file.name)} onFail={fail} />;
    case 'markdown': return <Article><Written text={text!.text} cut={text!.truncated} /></Article>;
    case 'csv':
    case 'text': return <PlainFile id={id} name={file.name} text={text!.text} cut={text!.truncated} find={found.words} />;
    case 'office': return canPreviewOffice(file.name) && !remote ? <Office file={file.rel} project={project} stamp={stamp} find={found.words} /> : <Words project={project} file={file} query={found.words} plain={!remote} />;
    default:
      if (!remote && canPreviewOffice(file.name)) return <Office file={file.rel} project={project} stamp={stamp} />;
      if (!remote && fontFile.test(file.name)) return <Specimen id={`${id} ${stamp}`} name={saidName(file.name)} load={() => bytes().then((b) => b.buffer as ArrayBuffer)} />;
      return <Unshown name={saidName(file.name)} kind={kindWords(file.ext)}>{remote ? 'Ironleaf keeps track of it by its name.' : 'It opens in its own program. Ironleaf keeps track of it here.'}</Unshown>;
  }
}

/** What the project's own note says of it (draft, sent or signed, and by whom) and the versions before and after. */
function Standing({ project, file, view, nodes, canEdit, onView }: { project: string; file: ProjectFile; view: ProjectView; nodes: DocNode[]; canEdit: boolean; onView(v: ProjectView): void }) {
  const at = view.project.documents.findIndex((d) => relKey(d.path) === relKey(file.rel));
  const more = view.project.documents[at]?.more;
  const chain = useMemo(() => docChain([...noteChainNodes(), ...nodes, { path: file.rel, title: file.name, facts: readDocFactsMore(more), project }], file.rel), [project, file, more, nodes]);
  const { facts } = chain;
  const write = async (rel: string, change: (m?: string) => string | undefined) => {
    try {
      const v = await window.nv.projects.view(project);
      const i = v.project.documents.findIndex((d) => relKey(d.path) === relKey(rel));
      const next = change(v.project.documents[i]?.more);
      await window.nv.projects.edit(project, i >= 0 ? { kind: 'change', list: 'documents', index: i, item: { more: next ?? '' } } : { kind: 'add', list: 'documents', item: { path: rel, ...(next ? { more: next } : {}) } }, v.version);
      onView(await window.nv.projects.view(project));
    } catch (err) {
      showError(err);
    }
  };
  const set = (patch: Partial<DocFacts>) => write(file.rel, (m) => docFactsToMore({ ...facts, ...patch }, m));
  const sign = async () => {
    const today = isoDay(new Date());
    const said = await form('Who signed it?', { ok: 'Save', fields: [{ id: 'who', label: 'Their name', value: facts.signer }, { id: 'when', label: 'When', value: facts.signedOn ? shortDate(readDate(facts.signedOn) ?? Date.now()) : 'today' }] });
    const who = said?.values.who?.replace(/\s+/g, ' ').trim();
    if (!said) return;
    const day = readDay(said.values.when?.trim() ?? '', new Date());
    const signedOn = day ? isoDay(day) : facts.signedOn || today;
    if (!who) return showError(new Error('Say who signed it.'));
    if (signedOn > today) return showError(new Error('That day is still to come. Give the day it was signed.'));
    void set({ status: 'signed', signer: who, signedOn });
  };
  const to = (status: DocStatus | null) => (status === 'signed' ? void sign() : void set({ status }));
  const newer = () => {
    const pick = document.createElement('input');
    pick.type = 'file';
    pick.onchange = async () => {
      const from = pick.files?.[0] && window.nv.files.pathOf(pick.files[0]);
      if (!from) return pick.files?.[0] && toast('That file has no place on this PC to copy from. Save it first, then try again.');
      try {
        const [added] = await window.nv.projects.addFiles(project, [from]);
        await write(added, (m) => docFactsToMore({ status: 'draft', signer: '', signedOn: '', replaces: `[[${file.rel}]]` }, m));
        A.openFolderFile(project, added);
        toast(`${added} is the version now. This one is kept.`);
      } catch (err) {
        showError(err);
      }
    };
    pick.click();
  };
  const go = (d: DocNode) => (getState().byPath.has(d.path) ? A.openPath(d.path) : A.openFolderFile(d.project ?? project, d.path));
  const signed = facts.signedOn && readDate(facts.signedOn);
  return (
    <>
      <Fact name="Where it is up to">
        {canEdit ? (
          <Pick name="Where it is up to" menu={() => [...DOC_STATUSES.map((s) => ({ label: STATUS_WORDS[s], checked: facts.status === s, run: () => to(s) })), { separator: true }, { label: 'Not said', checked: !facts.status, run: () => to(null) }]}>{facts.status ? STATUS_WORDS[facts.status] : 'Not said'}</Pick>
        ) : facts.status ? STATUS_WORDS[facts.status] : 'Not said'}
        {facts.status === 'signed' && <small>{facts.signer ? `By ${facts.signer}${signed ? `, ${shortDate(signed)}` : ''}.` : 'Nobody is named.'}{canEdit && <> <button type="button" className="d-link" onClick={() => void sign()}>{facts.signer ? 'Change' : 'Say who'}</button></>}</small>}
      </Fact>
      <Fact name="Version">
        {chain.version}{chain.latest ? '' : ', and there is a newer one'}
        {(chain.newer || chain.earlier.length > 0 || canEdit) && (
          <span className="pl-labels">
            {chain.newer && <button type="button" className="d-link" onClick={() => go(chain.newer!)}>Open the newer one</button>}
            {chain.earlier.map((d, i) => <button key={d.path} type="button" className="d-link" title={d.title} onClick={() => go(d)}>Version {chain.version - i - 1}{d.facts.status ? `, ${STATUS_WORDS[d.facts.status].toLowerCase()}` : ''}</button>)}
            {canEdit && <button type="button" className="pl-add" onClick={newer}>Add a newer one</button>}
          </span>
        )}
      </Fact>
    </>
  );
}

export function FolderFileSheet({ tab }: { tab: TabState; focused: boolean }) {
  const { project, rel } = split(tab.path);
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [files, setFiles] = useState<ProjectFiles>();
  const [view, setView] = useState<ProjectView | null>(null);
  const [nodes, setNodes] = useState<DocNode[]>([]);
  const [wrong, setWrong] = useState('');
  const [turn, setTurn] = useState(0);
  // The words it was found by, when search led here: marked where its words are shown, once.
  const [found] = useState(() => takeFoundBy(project, rel));
  useEffect(() => {
    let live = true;
    setWrong('');
    window.nv.projects.files(project).then((f) => live && (!f ? setWrong('Its project has no folder on this PC.') : f.exists ? setFiles(f) : setWrong(f.problem?.words ?? `The project’s folder isn’t there now: ${f.folder}. Its drive may be out, or it may have moved.`)), (e) => live && setWrong(errorMessage(e)));
    void window.nv.projects.view(project).then((v) => live && setView(v), () => undefined);
    void fileChainNodes().then((n) => live && setNodes(n));
    return () => void (live = false);
  }, [project, revision, turn]);
  const name = rel.split('/').pop()!;
  const folder = files?.folder ?? view?.project.folder ?? '';
  const file = useMemo((): ProjectFile | undefined => {
    const listed = files?.groups.flatMap((g) => g.files).find((f) => relKey(f.rel) === relKey(rel));
    // Listing a big folder takes a while, and goes only so far: the file is shown before that is done, and past its end.
    return listed ?? ((files ? files.more || files.partial : folder) ? { rel, name, ext: /\.([^.]+)$/.exec(name)?.[1] ?? '', size: 0, modified: 0 } : undefined);
  }, [files, folder, rel, name]);
  const remote = isRemoteHandle(folder);
  const open = () => void window.nv.projects.openFile(project, rel).catch(showError);
  const parent = view?.project.name ?? A.titleOf(project);
  const again = <Btn onClick={() => setTurn(turn + 1)}>Look again</Btn>;
  return (
    <FileFrame
      tab={tab}
      name={name}
      crumb={<Crumbs trail={[{ key: project, label: parent, onClick: () => A.openPath(project) }]} here={<h1>{saidName(name)}</h1>} />}
      acts={file && !remote && <Btn onClick={open}>Open in its program</Btn>}
      menu={() => [
        ...(remote ? [] : [{ label: 'Open in its program', icon: 'external' as const, run: open }, { label: 'Show in its folder', icon: 'reveal' as const, run: () => void window.nv.projects.showFile(project, rel).catch(showError) }]),
        { label: 'Copy where it is', icon: 'copy', run: () => void navigator.clipboard.writeText(rel).then(() => toast('Copied.'), showError) },
      ]}
      look={file && (
        <>
          <p className="d-facts"><span>{kindWords(file.ext)}</span>{!!file.size && <span>{sizeWords(file.size)}</span>}{!!file.modified && <span>Changed {whenAgo(file.modified)}</span>}</p>
          <Facts>
            {view && <Standing project={project} file={file} view={view} nodes={nodes} canEdit={canEdit && !remote} onView={setView} />}
            <Fact name="Part of"><button type="button" className="d-link" onClick={(e) => A.openPath(project, { where: A.whereOf(e) })}>{parent}</button></Fact>
            <Fact name="Kept in">{rel.split('/').slice(0, -1).join(' / ') || 'The top of the project’s folder'}{remote && <small>On {files?.remote?.name ?? 'another computer'}. Ironleaf reads it there and never changes it.</small>}</Fact>
          </Facts>
        </>
      )}
    >
      {wrong && !files ? (
        <div className="d-fill d-page"><None title="It couldn’t be opened." act={again}>{wrong}</None></div>
      ) : !files && !file ? (
        <Wait name="Opening it" />
      ) : !file ? (
        <div className="d-fill d-page"><None title={`${saidName(name)} isn’t in the folder now.`} act={again}>It may have moved or been renamed.{view?.project.documents.some((d) => relKey(d.path) === relKey(rel)) && ` ${parent} still names it.`}</None></div>
      ) : (
        <Contents project={project} folder={folder} far={files?.remote?.name} file={file} found={found} />
      )}
    </FileFrame>
  );
}
