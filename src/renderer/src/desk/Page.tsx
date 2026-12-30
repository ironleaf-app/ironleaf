// What is drawn on each kind of sheet: one file each in sheets/, loaded when first laid down.

import { lazy, Suspense, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { PageGuard } from './Guard';
import { landFocus, OWN_FOCUS } from '../lib/pageLanding';
import { editorFor } from '../state/layout';
import { typeOfTab } from '../state/noteTypes';
import { forgetScroll, noteScroll, placeKey, readScroll, takeRestore } from '../state/pageScroll';
import type { TabState, ViewType } from '../state/workspace';
import type { SheetProps } from './sheet';
import * as A from '../state/actions';
import { useAi } from '../state/ai';
import { PickedUp } from '../parts/trial/Strip';
import { Btn, SheetPage, Wait } from './kit/parts';

type Sheet = ComponentType<SheetProps>;
/** A page loaded when its sheet is first laid down, not when the window opens. */
const late = <M,>(load: () => Promise<M>, pick: (m: M) => Sheet): Sheet => lazy(() => load().then((m) => ({ default: pick(m) }))) as unknown as Sheet;

const Library = late(() => import('./sheets/Library'), (m) => m.LibrarySheet);
const Today = late(() => import('./sheets/Today'), (m) => m.TodaySheet);
const Note = late(() => import('./sheets/Note'), (m) => m.NoteSheet);
const Kind = late(() => import('./sheets/Kind'), (m) => m.KindSheet);
const Inbox = late(() => import('./sheets/Inbox'), (m) => m.InboxSheet);
const Tasks = late(() => import('./sheets/Tasks'), (m) => m.TasksSheet);
const Projects = late(() => import('./sheets/Projects'), (m) => m.ProjectsSheet);
const People = late(() => import('./sheets/People'), (m) => m.PeopleSheet);
const Meetings = late(() => import('./sheets/Meetings'), (m) => m.MeetingsSheet);
const Map = late(() => import('./sheets/Map'), (m) => m.MapSheet);
const Ask = late(() => import('./sheets/Ask'), (m) => m.AskSheet);
const Find = late(() => import('./sheets/Find'), (m) => m.FindSheet);
const Index = late(() => import('./sheets/Index'), (m) => m.IndexSheet);
const Look = late(() => import('./sheets/Look'), (m) => m.LookSheet);
const Arrange = late(() => import('./sheets/Arrange'), (m) => m.ArrangeSheet);
const Design = late(() => import('./sheets/Design'), (m) => m.DesignSheet);
const Settings = late(() => import('./sheets/Settings'), (m) => m.SettingsSheet);
const Canvas = late(() => import('./sheets/Canvas'), (m) => m.CanvasSheet);
const Drawing = late(() => import('./sheets/Drawing'), (m) => m.DrawingSheet);
const Stickies = late(() => import('./sheets/Stickies'), (m) => m.StickiesSheet);
const Notebook = late(() => import('./sheets/Notebook'), (m) => m.NotebookSheet);
const View = late(() => import('./sheets/View'), (m) => m.ViewSheet);
const Records = late(() => import('./sheets/Records'), (m) => m.RecordsSheet);
const Dashboards = late(() => import('./sheets/Dashboards'), (m) => m.DashboardsSheet);
const Pack = late(() => import('./sheets/Pack'), (m) => m.PackSheet);
const Area = late(() => import('./sheets/Area'), (m) => m.AreaSheet);
const Tag = late(() => import('./sheets/Tag'), (m) => m.TagSheet);
const Bookmarks = late(() => import('./sheets/Bookmarks'), (m) => m.BookmarksSheet);
const Highlights = late(() => import('./sheets/Highlights'), (m) => m.HighlightsSheet);
const Reading = late(() => import('./sheets/Reading'), (m) => m.ReadingSheet);
const Section = late(() => import('./sheets/Section'), (m) => m.SectionSheet);
const Templates = late(() => import('./sheets/Templates'), (m) => m.TemplatesSheet);
const Rules = late(() => import('./sheets/Rules'), (m) => m.RulesSheet);
const Timeline = late(() => import('./sheets/Timeline'), (m) => m.TimelineSheet);
const Review = late(() => import('./sheets/Review'), (m) => m.ReviewSheet);
const Changes = late(() => import('./sheets/Changes'), (m) => m.ChangesSheet);
const Tidy = late(() => import('./sheets/Tidy'), (m) => m.TidySheet);
const Versions = late(() => import('./sheets/Versions'), (m) => m.VersionsSheet);
const Assets = late(() => import('./sheets/Assets'), (m) => m.AssetsSheet);
const Media = late(() => import('./sheets/Media'), (m) => m.MediaSheet);
const FolderFile = late(() => import('./sheets/FolderFile'), (m) => m.FolderFileSheet);
const Loose = late(() => import('./sheets/Loose'), (m) => m.LooseSheet);
const Scan = late(() => import('./sheets/Scan'), (m) => m.ScanSheet);
const Import = late(() => import('./sheets/Import'), (m) => m.ImportSheet);
const Bin = late(() => import('./sheets/Bin'), (m) => m.BinSheet);
const Locked = late(() => import('./sheets/Locked'), (m) => m.LockedSheet);
const Team = late(() => import('./sheets/Team'), (m) => m.TeamSheet);
const Clear = late(() => import('./sheets/Clear'), (m) => m.ClearSheet);

const Rewind = late(() => import('./sheets/Rewind'), (m) => m.RewindSheet);
const GoneBy = late(() => import('./sheets/GoneBy'), (m) => m.GoneBySheet);
const Trial = late(() => import('./sheets/Trial'), (m) => m.TrialSheet);
const PutDown = late(() => import('./sheets/PutDown'), (m) => m.PutDownSheet);
const Blocks = late(() => import('./sheets/Blocks'), (m) => m.BlocksSheet);
const New = late(() => import('./sheets/New'), (m) => m.NewSheet);
const Ahead = late(() => import('./sheets/Ahead'), (m) => m.AheadSheet);
const Head = late(() => import('./sheets/Head'), (m) => m.HeadSheet);
const Beside = late(() => import('./sheets/Beside'), (m) => m.BesideSheet);
const Away = late(() => import('./sheets/Away'), (m) => m.AwaySheet);
const Seen = late(() => import('./sheets/Seen'), (m) => m.SeenSheet);
const Will = late(() => import('./sheets/Will'), (m) => m.WillSheet);
const Margins = late(() => import('./sheets/Margins'), (m) => m.MarginsSheet);

const SHEETS: Record<ViewType, Sheet> = {
  today: Today,
  home: Today,
  note: Note,
  type: Kind,
  inbox: Inbox,
  tasks: Tasks,
  projects: Projects,
  people: People,
  meetings: Meetings,
  graph: Map,
  ask: Ask,
  find: Find,
  index: Index,
  abilities: Index,
  look: Look,
  design: Design,
  arrange: Arrange,
  settings: Settings,
  canvas: Canvas,
  drawing: Drawing,
  stickies: Stickies,
  notebook: Notebook,
  view: View,
  records: Records,
  dashboards: Dashboards,
  module: Pack,
  area: Area,
  tag: Tag,
  bookmarks: Bookmarks,
  highlights: Highlights,
  reading: Reading,
  binder: Section,
  templates: Templates,
  rules: Rules,
  timeline: Timeline,
  review: Review,
  changes: Changes,
  tidy: Tidy,
  versions: Versions,
  assets: Assets,
  media: Media,
  'project-file': FolderFile,
  loose: Loose,
  scan: Scan,
  import: Import,
  bin: Bin,
  private: Locked,
  secrets: Locked,
  locked: Locked,
  team: Team,
  'shared-spaces': Team,
  'shared-space': Team,
  empty: Clear,
  rewind: Rewind,
  'gone-by': GoneBy,
  trial: Trial,
  'put-down': PutDown,
  blocks: Blocks,
  new: New,
  ahead: Ahead,
  head: Head,
  beside: Beside,
  away: Away,
  seen: Seen,
  will: Will,
  margins: Margins,
};

/** Pages the AI makes: said to be off, with the way back, when one was left open or is asked for by a link. */
const BY_AI = new Set<ViewType>(['ask', 'notebook']);
const AiOff: Sheet = ({ tab }) => (
  <SheetPage tab={tab} room="narrow" title="AI is switched off" lede="This page needs it. Nothing here was lost: switch it on again and the page is as you left it.">
    <p><Btn onClick={() => A.openSettings('models', 'current', 'Use AI')}>Open the switch</Btn></p>
  </SheetPage>
);

/** Notes, docs and days are the notes list; any other kind has its own page. */
const sheetFor = (tab: TabState): Sheet => (tab.type === 'type' && ['note', 'doc', 'daily'].includes(typeOfTab(tab) ?? 'note') ? Library : SHEETS[tab.type]) ?? Clear;

/** What scrolls on a sheet: a part marked for it, else the first thing taller than its frame. */
function scroller(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  const own = root.querySelector<HTMLElement>('[data-page-scroll], .nv-panes-root > .nv-split-main, .mt-regions.nv-panes-root > .mt-minutes, .cm-scroller, .vscroll');
  if (own) return own;
  for (const el of root.querySelectorAll<HTMLElement>('div, main, section')) if (el.scrollHeight - el.clientHeight > 32) return el;
  return null;
}

/** Where a sheet was scrolled to, kept while it is off the desk: Back returns to the very line, a fresh page opens at
 *  its top. */
function useKeptPlace(tab: TabState, root: React.RefObject<HTMLElement | null>): void {
  const key = placeKey(tab.id, tab.type, tab.path, tab.section);
  const now = useRef({ key, held: false });
  now.current.key = key;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onScroll = () => {
      if (now.current.held) return;
      const s = scroller(el);
      if (s) noteScroll(now.current.key, s.scrollTop);
    };
    const letGo = () => void (now.current.held = false);
    el.addEventListener('scroll', onScroll, { capture: true, passive: true });
    for (const t of ['wheel', 'pointerdown', 'keydown']) el.addEventListener(t, letGo, { capture: true, passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll, { capture: true });
      for (const t of ['wheel', 'pointerdown', 'keydown']) el.removeEventListener(t, letGo, { capture: true });
    };
  }, [root]);
  const was = useRef<string | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = key;
    const back = takeRestore(tab.id);
    const top = readScroll(key) ?? 0;
    if (!back && before === null) return forgetScroll(key);
    if (before === key && !back) return;
    if (!back) {
      scroller(root.current)?.scrollTo({ top: 0 });
      return forgetScroll(key);
    }
    if (top <= 0) return;
    // The page may still be growing: hold the place until it settles or the person scrolls.
    now.current.held = true;
    let tries = 0;
    let steady = 0;
    const go = () => {
      const s = scroller(root.current);
      if (s && Math.abs(s.scrollTop - top) > 3) {
        steady = 0;
        s.scrollTo({ top });
      } else if (s) steady++;
      if (!now.current.held || steady > 3 || tries++ > 24) {
        now.current.held = false;
        window.clearInterval(timer);
      }
    };
    const timer = window.setInterval(go, 80);
    go();
    return () => window.clearInterval(timer);
  }, [key, tab.id, root]);
}

export function Page({ tab, focused }: { tab: TabState; focused: boolean }): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  const ai = useAi();
  const Draw = !ai && BY_AI.has(tab.type) ? AiOff : sheetFor(tab);
  useKeptPlace(tab, root);
  // The page takes the keys when it comes to the front: its heading, or its first control.
  const place = `${tab.id}\n${tab.type}\n${tab.path ?? ''}`;
  const inFront = useRef<boolean | null>(null);
  useEffect(() => {
    const before = inFront.current;
    inFront.current = focused;
    if (!focused || !root.current) return;
    if (!OWN_FOCUS.has(tab.type)) return landFocus(root.current);
    // A note that comes back to the front has its caret back, when nothing else holds the keys.
    if (before === false && (document.activeElement ?? document.body).matches('body, .d-ahead')) editorFor(tab.id)?.focus();
  }, [place, focused, tab.type, tab.id]);
  return (
    <div ref={root} className="d-sheet-body">
      <PickedUp tab={tab.id} />
      <PageGuard name={tab.type} place={`${tab.type}\n${tab.path ?? ''}`}>
        <Suspense fallback={<Wait />}>
          <Draw tab={tab} focused={focused} />
        </Suspense>
      </PageGuard>
    </div>
  );
}
