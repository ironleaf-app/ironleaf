// The window: the band, the contents, the desk and the line, with everything that can open over them.

import type { FigureKind } from '../../../shared/figure';
import type { ButtonSpec } from '../../../shared/buttons';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isStickyPopout } from '../../../shared/popout';
import { CommunityStarToast } from '../components/CommunityStarToast';
import { DialogHost } from '../components/Dialogs';
import { DictationBar, PushToTalkListener } from '../components/DictationBar';
import { RecordingPill } from '../components/RecordingPill';
import { EditMenuHost } from '../components/EditMenu';
import { bringFrom } from '../components/FirstRun';
import { closeHover, HoverHost } from '../components/HoverPreview';
import { ImportsStrip } from '../components/ImportsStrip';
import { LifeHost } from '../components/LifeHost';
import { MenuHost } from '../components/Menu';
import { cancelPick, PickerHost } from '../components/Pickers';
import { FocusTimer } from '../components/tasks/FocusTimer';
import { DayFoot } from '../parts/day/Foot';
import { TaskDialogs } from '../components/tasks/TaskDialogs';
import { vimModeWords, useVimMode } from '../editor/vimMode';
import { errorMessage } from '../lib/errors';
import { POPOUT } from '../lib/popout';
import { Leaving, useLeaving } from '../lib/useLeaving';
import * as A from '../state/actions';
import { useSaveState } from '../state/docs';
import { hideSide, useContents } from '../state/fit';
import { useWorkspace } from '../state/layout';
import { closeModal, modalChangeCancelsPick, openModal, useModal, type Modal } from '../state/modals';
import { useSavedFlash } from '../state/saveNotice';
import { closeToast, holdToast, showError, toast, useApp } from '../state/store';
import * as W from '../state/workspace';
import { AssetPickerHost } from '../views/assets/AssetPicker';
import { WhiteboardDialogHost } from '../views/canvas/whiteboard/newWhiteboard';
import { LockNotice } from '../views/LockNotice';
import { FormDialogHost } from '../views/saved/FormDialog';
import { Band } from './Band';
import { useBoot, useKeys, useLook, useOutside } from './boot';
import { Contents } from './Contents';
import { EachGuard } from './Guard';
import { Leaf, useSlipOnTop } from './kit/parts';
import { Line } from './Line';
import { focusLine } from './lineFocus';
import { sheetName } from './names';
import { Welcome } from './sheets/first/Welcome';
import { Alone } from './sheets/stickies/Sticky';
import { useStands } from './stand';
import { bootCarry } from '../parts/carry/carry';
import { CarrySlip } from '../parts/carry/CarrySlip';
import { onNoteMoved } from '../state/noteEvents';
import { watchDesks } from '../parts/desks/desks';
import { Papers } from '../parts/life-paper/Papers';
import { NoticedSlip } from '../parts/noticed/slips';
import { BeforeSlip } from '../parts/before/Door';
import { OneForSlip } from '../parts/readers/Door';
import { Sheets } from './Sheets';

const late = <P extends object>(load: () => Promise<Record<string, unknown>>, name: string) => lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType<P> })));
const Slides = late<{ path: string; onClose(): void }>(() => import('../components/Slides'), 'Slides');
const PackTour = late<{ id: string; onClose(): void }>(() => import('./sheets/packs/Tour'), 'PackTour');
const NewProjectDialog = late<{ template?: string; onClose(): void }>(() => import('../components/NewProjectDialog'), 'NewProjectDialog');
const ReviewCards = late<{ path: string; onClose(): void }>(() => import('../components/ReviewCards'), 'ReviewCards');
const DashboardActionDialog = late<{ request: Extract<Modal, { kind: 'dashboard-action' }>['request']; onClose(): void }>(() => import('../components/DashboardActionDialog'), 'DashboardActionDialog');
const StarterPicker = late<{ template?: string; onClose(): void }>(() => import('../components/StarterPicker'), 'StarterPicker');
const BizSetupPicker = late<{ setup?: string; onClose(): void }>(() => import('../components/BizSetupPicker'), 'BizSetupPicker');
const PublishDialog = late<Omit<Extract<Modal, { kind: 'publish' }>, 'kind'> & { onClose(): void }>(() => import('../components/PublishDialog'), 'PublishDialog');
const MoveVaultDialog = late<{ onClose(): void }>(() => import('../components/VaultPlace'), 'MoveVaultDialog');
const NamesDialog = late<{ onClose(): void }>(() => import('../components/NamesDialog'), 'NamesDialog');
const FigureGallery = late<{ done(kind: FigureKind): void; onClose(): void }>(() => import('../parts/figure/Gallery'), 'FigureGallery');
const FindReplacePanel = late<{ onClose(): void }>(() => import('../components/FindReplacePanel'), 'FindReplacePanel');
const Links = late<{ path: string; onClose(): void }>(() => import('./sheets/note/Links'), 'Links');
const ButtonDialog = late<{ path: string; button?: ButtonSpec; done(button: ButtonSpec | null): void; onClose(): void }>(() => import('../components/ButtonDialog'), 'ButtonDialog');
const SendSlips = late<{ slip: Extract<Modal, { kind: 'send' }>['slip']; onClose(): void }>(() => import('../parts/send/Slips'), 'SendSlips');
const PaperDialog = late<{ path: string; onClose(): void }>(() => import('../components/PaperDialog'), 'PaperDialog');
const PictureDialog = late<{ file: string; note: string; how: 'crop' | 'draw'; done(link: string | null): void; onClose(): void }>(() => import('../components/PictureDialog'), 'PictureDialog');
const AssistantWork = late<{ onClose(): void }>(() => import('../components/AssistantWork'), 'AssistantWork');
const MailToFileDialog = late<{ folder?: string; onClose(): void }>(() => import('../components/MailToFileDialog'), 'MailToFileDialog');

function Over({ m }: { m: NonNullable<Modal> }): ReactNode {
  switch (m.kind) {
    case 'slides': return <Slides path={m.path} onClose={closeModal} />;
    case 'pack-tour': return <PackTour id={m.id} onClose={closeModal} />;
    case 'new-project': return <NewProjectDialog template={m.template} onClose={closeModal} />;
    case 'review-cards': return <ReviewCards path={m.path} onClose={closeModal} />;
    case 'dashboard-action': return <DashboardActionDialog request={m.request} onClose={closeModal} />;
    case 'starter-picker': return <StarterPicker template={m.template} onClose={closeModal} />;
    case 'biz-setup': return <BizSetupPicker setup={m.setup} onClose={closeModal} />;
    case 'publish': return <PublishDialog siteId={m.siteId} source={m.source} onClose={closeModal} />;
    case 'move-vault': return <MoveVaultDialog onClose={() => (m.from === 'settings' ? openModal({ kind: 'settings', section: 'files' }) : closeModal())} />;
    case 'names': return <NamesDialog onClose={closeModal} />;
    case 'figures': return <FigureGallery done={m.done} onClose={closeModal} />;
    case 'replace': return <FindReplacePanel onClose={closeModal} />;
    case 'links': return <Links path={m.path} onClose={closeModal} />;
    case 'button': return <ButtonDialog path={m.path} button={m.button} done={m.done} onClose={closeModal} />;
    case 'send': return <SendSlips slip={m.slip} onClose={closeModal} />;
    case 'paper': return <PaperDialog path={m.path} onClose={closeModal} />;
    case 'picture': return <PictureDialog file={m.file} note={m.note} how={m.how} done={m.done} onClose={closeModal} />;
    case 'assistant-work': return <AssistantWork onClose={closeModal} />;
    case 'mail-to-file': return <MailToFileDialog folder={m.folder} onClose={closeModal} />;
    default: return null;
  }
}

/** Pages asked for as windows, from before the desk: each has a sheet of its own now. */
const AS_SHEETS = new Set(['settings', 'recovery', 'palette', 'switcher']);

function Overs() {
  const asked = useModal();
  useEffect(() => {
    if (!asked || !AS_SHEETS.has(asked.kind)) return;
    closeModal();
    if (asked.kind === 'settings') A.openSettingsTab(asked.section, 'current', asked.row);
    else if (asked.kind === 'recovery') A.openVersions(asked.path);
    else focusLine();
  }, [asked]);
  const was = useRef<string | null>(null);
  useEffect(() => {
    const kind = asked?.kind ?? null;
    if (modalChangeCancelsPick(was.current, kind)) cancelPick();
    was.current = kind;
  }, [asked?.kind]);
  const { value, leaving } = useLeaving(asked && !AS_SHEETS.has(asked.kind) ? asked : null);
  if (!value) return null;
  return <Leaving value={leaving}><Suspense><Over m={value} /></Suspense></Leaving>;
}

function Toast() {
  const t = useApp((s) => s.toast);
  const slip = useSlipOnTop();
  if (!t) return null;
  const said = (
    <div className="d-toast" role="status" data-leaving={t.leaving || undefined} onPointerEnter={() => holdToast(true)} onPointerLeave={() => holdToast(false)}>
      <span>{t.words}</span>
      {t.also && <button type="button" onClick={() => { closeToast(); t.also!.run(); }}>{t.also.label}</button>}
      {t.action && <button type="button" onClick={() => { closeToast(); t.action!.run(); }}>{t.action.label}</button>}
      <button type="button" aria-label="Put this away" onClick={closeToast}>✕</button>
    </div>
  );
  return slip ? createPortal(said, slip) : said;
}

/** Nothing shows while all is well: only a save that failed, two copies, "Saved" after Ctrl+S, or Vim's mode. */
function Corner() {
  const tab = W.activeTab(useWorkspace());
  const save = useSaveState(['note', 'canvas', 'view'].includes(tab.type) ? tab.path : undefined);
  const flashed = useSavedFlash();
  const vim = useVimMode();
  const words = save === 'error' ? 'Not saved' : save === 'conflict' ? 'Two copies of this note' : flashed ? 'Saved' : vim ? vimModeWords(vim) : null;
  return words ? <div className="d-corner" role={save === 'error' ? 'alert' : 'status'} data-tone={save === 'error' || save === 'conflict' ? 'late' : undefined}>{words}</div> : null;
}

export function Desk() {
  const boot = useBoot();
  useLook();
  useKeys();
  useOutside(boot.deferNav);
  const vault = useApp((s) => s.vault);
  const recent = useApp((s) => s.settings?.recentVaults) ?? [];
  const contents = useContents();
  const front = W.activeTab(useWorkspace());
  const stands = useStands();
  useEffect(() => (vault ? bootCarry() : undefined), [vault?.path]);
  useEffect(watchDesks, []);
  // What the AI has read and what somebody gets by your will are written down by place: they follow what moves.
  useEffect(() => onNoteMoved((from, to) => void Promise.all([window.nv.seen.moved(from, to), window.nv.will.moved(from, to)]).catch(() => undefined)), []);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    const show = () => setAsked(true);
    window.addEventListener('nv-notices', show);
    return () => window.removeEventListener('nv-notices', show);
  }, []);

  // The window is named for the sheet in front; what belonged to the last one (a preview, an open list) goes with it.
  const place = `${front.id}\n${front.type}\n${front.path ?? ''}`;
  const name = vault ? sheetName(stands(front)) : '';
  useEffect(() => {
    document.title = name ? `${name} · Ironleaf` : 'Ironleaf';
    if (POPOUT && !isStickyPopout(POPOUT) && front.type !== 'empty') void window.nv.popout.report({ type: front.type, ...(front.path ? { path: front.path } : {}) }, name).catch(() => undefined);
  }, [place, name]);
  useEffect(() => {
    cancelPick();
    closeHover();
  }, [place]);

  if (boot.booting)
    return (
      <div className="d-opening" role="status">
        <Leaf size={44} />
        <p>Opening your notes</p>
      </div>
    );

  if (!vault) {
    const open = (get: () => Promise<Parameters<typeof boot.openLibrary>[0]>, then?: () => void) => void get().then((info) => info && boot.openLibrary(info).then(then)).catch((err) => boot.setFailed(errorMessage(err)));
    const lost = recent[0];
    return (
      <>
        <Welcome
          recent={recent}
          onPick={() => open(() => window.nv.vault.pick())}
          onOpenRecent={(p) => open(() => window.nv.vault.open(p))}
          onTeams={() => open(() => window.nv.vault.library(), () => boot.deferNav(() => A.openTeam()))}
          onDemo={() => open(() => window.nv.vault.demo())}
          onBring={(app) => (app.id === 'vault' ? open(() => window.nv.vault.pick()) : open(() => window.nv.vault.library(), () => boot.deferNav(() => bringFrom(app.id))))}
          error={boot.failed ?? (lost ? `Your notes folder can’t be reached: ${lost}. Plug in the drive or pick another folder.` : null)}
        />
        <DialogHost />
      </>
    );
  }
  if (isStickyPopout(POPOUT)) return <Alone id={POPOUT.id} top={POPOUT.alwaysOnTop} />;

  const shut = contents !== 'docked';
  const { lock } = boot;
  return (
    <div className="d-app" data-contents={shut ? 'shut' : undefined} data-popout={POPOUT ? '' : undefined}>
      <EachGuard name="frame" say={toast}>
        <Band onNotices={() => setAsked(true)} />
        {!POPOUT && (contents === 'over' ? null : <Contents />)}
        <Sheets />
        {!POPOUT && <Line />}
      </EachGuard>
      {!POPOUT && contents === 'over' && (
        <EachGuard name="contents" say={toast} onFail={() => hideSide('left')}>
          <div className="d-behind" onPointerDown={() => hideSide('left')} />
          <Contents over />
        </EachGuard>
      )}
      <EachGuard name="foot" say={toast}>
        <Corner />
        <Toast />
        <CarrySlip />
        <NoticedSlip />
        <Papers />
        <BeforeSlip />
        <OneForSlip />
        <RecordingPill />
        <DictationBar />
        <FocusTimer />
        <DayFoot />
      </EachGuard>
      <EachGuard name="notices" say={toast} onFail={() => setAsked(false)}>{asked && <NoticesLate onClose={() => setAsked(false)} />}</EachGuard>
      <EachGuard name="slip" say={toast} onFail={closeModal}><Overs /></EachGuard>
      <EachGuard name="over" say={toast}>
        {lock.mode === 'read-only' && !boot.lockQuiet && lock.words && <LockNotice words={lock.words} otherApp={lock.otherApp} onOpenOther={() => void window.nv.vaultLock.openOther().catch(showError)} onReadOnly={boot.readOnly} />}
        <PushToTalkListener />
        <CommunityStarToast popout={!!POPOUT} />
        <TaskDialogs />
        <LifeHost />
        <AssetPickerHost />
        <EditMenuHost />
        <WhiteboardDialogHost />
        <FormDialogHost />
        <PickerHost />
        <ImportsStrip />
      </EachGuard>
      <EachGuard name="menu" say={toast}>
        <HoverHost onOpen={(target, from, beside) => void A.openLink(target, from, beside ? 'tab' : 'current')} />
        <MenuHost />
        <DialogHost />
      </EachGuard>
    </div>
  );
}

const NoticesLate = late<{ onClose(): void }>(() => import('./Notices'), 'Notices');
