// SPDX-License-Identifier: AGPL-3.0-or-later
// Far-left 48px Look-tinted Studio Activity Rail (Ironleaf 6.1 Unified Studio Shell).
// One cohesive activity bar — zero duplicated sidebar links:
//   - Top brand mark toggles the Contextual Navigator pane (Places | Sections | Files)
//   - Six distinct top-level Workspace modes: Workspace, Sections, Files, Research Notebook, Graph, Stickies
//   - Bottom-pinned utilities: Search (Ctrl+K), Settings (Ctrl+,), plus Bell & Account when Navigator is collapsed.

import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { closeMenu } from '../components/Menu';
import { useTeamName } from '../components/teams/TeamEntry';
import { AccountChip } from '../components/account/AccountMenu';
import { shows } from '../../../shared/prefs';
import { sidebarTodayCount } from '../../../shared/today';
import { todayData } from '../lib/todayData';
import * as A from '../state/actions';
import { toggleSide, useFit } from '../state/fit';
import { useWorkspace } from '../state/layout';
import { closeModal, openModal } from '../state/modals';
import { openStudioPlaces, openStudioSections, openStudioTree, useStudioFilesMode } from '../state/studioNav';
import { getState, useApp, usePrefs } from '../state/store';
import { activeTab } from '../state/workspace';
import { useInboxCount } from './AreasPlaces';
import { NoticeBell } from './NoticeBell';
import { VaultMark } from './Places';

interface RailAction {
  id: string;
  label: string;
  icon: IconName;
  active: boolean;
  dot?: boolean;
  onClick: () => void;
}

export function StudioRail() {
  const ws = useWorkspace();
  const fit = useFit();
  const prefs = usePrefs();
  const tab = activeTab(ws);
  const filesMode = useStudioFilesMode();
  const inboxCount = useInboxCount();
  const revision = useApp((s) => s.revision);
  const notes = useApp((s) => s.notes);
  const teamName = useTeamName();
  const [todayCount, setTodayCount] = useState(0);

  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        void Promise.all([todayData(), window.nv.hub.due().catch(() => null)]).then(
          ([d, hub]) => {
            if (!live) return;
            setTodayCount(sidebarTodayCount(d, hub, new Date()));
          },
          () => undefined,
        ),
      450,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [revision, teamName]);

  const leftOpen = fit.left !== 'hidden';
  const onSections = leftOpen && ws.left.panel === 'files' && filesMode === 'sections';
  const onTree = leftOpen && ws.left.panel === 'files' && filesMode === 'tree';
  const onPlaces = leftOpen && ws.left.panel === 'home';
  const onNotebook = tab.type === 'notebook';
  const onGraph = tab.type === 'graph';
  const onStickies = tab.type === 'stickies';
  const onSettings = tab.type === 'settings';

  const nav = (fn: () => void) => {
    closeMenu();
    closeModal();
    fn();
  };

  const openSectionsWorkspace = () =>
    nav(() => {
      openStudioSections();
      if (tab.type !== 'note') {
        const liveNotes = getState().notes.length ? getState().notes : notes;
        const recentPath = ws.recent.find((p) => /\.md$/i.test(p));
        const regularNote = liveNotes.find((n) => n.path && n.props?.type !== 'project' && !/^Templates\//i.test(n.path));
        const targetPath = recentPath ?? regularNote?.path ?? liveNotes[0]?.path;
        if (targetPath) A.openPath(targetPath, { reuse: true });
        else A.openBinder();
      }
    });

  const attentionCount = todayCount + (inboxCount ?? 0);

  const primaryItems: RailAction[] = [
    {
      id: 'workspace',
      label: attentionCount > 0 ? `Workspace · ${attentionCount} waiting` : 'Workspace (Today, Projects, Tasks)',
      icon: 'sun',
      active: (onPlaces || !leftOpen) && !onSections && !onTree && !onNotebook && !onGraph && !onStickies && !onSettings,
      dot: attentionCount > 0,
      onClick: () =>
        nav(() => {
          if (onPlaces) A.openToday();
          else openStudioPlaces();
        }),
    },
    {
      id: 'sections',
      label: 'Notebooks and sections',
      icon: 'book',
      active: onSections || tab.type === 'binder',
      onClick: openSectionsWorkspace,
    },
    {
      id: 'tree',
      label: 'File tree',
      icon: 'files',
      active: onTree,
      onClick: () => nav(() => openStudioTree()),
    },
    {
      id: 'notebook',
      label: 'Research Notebook',
      icon: 'sparkle',
      active: onNotebook,
      onClick: () => nav(() => void import('../state/notebook').then((n) => n.openNotebook('', 'current'))),
    },
    ...(shows(prefs, 'ribbon:graph')
      ? [
          {
            id: 'graph',
            label: 'Graph (Ctrl+G)',
            icon: 'graph' as const,
            active: onGraph,
            onClick: () => nav(() => A.openGraph()),
          },
        ]
      : []),
    {
      id: 'stickies',
      label: 'Sticky notes',
      icon: 'notes',
      active: onStickies,
      onClick: () => nav(() => A.openStickies()),
    },
  ];

  const utilityItems: RailAction[] = [
    {
      id: 'commands',
      label: 'Ask or find anything (Ctrl+K)',
      icon: 'search',
      active: false,
      onClick: () => {
        closeMenu();
        openModal({ kind: 'palette' });
      },
    },
    {
      id: 'settings',
      label: 'Settings (Ctrl+,)',
      icon: 'settings',
      active: onSettings,
      onClick: () => nav(() => A.openSettings()),
    },
  ];

  return (
    <nav className="studio-rail drag" aria-label="Workspace activity rail">
      <button
        type="button"
        className={`studio-rail-brand${leftOpen ? ' is-open' : ''}`}
        title={leftOpen ? 'Hide navigator (Ctrl+\\)' : 'Show navigator (Ctrl+\\)'}
        aria-label={leftOpen ? 'Hide navigator' : 'Show navigator'}
        aria-pressed={leftOpen}
        onClick={() => nav(() => toggleSide('left'))}
      >
        <VaultMark size={26} />
      </button>

      <div className="studio-rail-group">
        {primaryItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`studio-rail-btn${item.active ? ' is-active' : ''}`}
            aria-label={item.label}
            aria-current={item.active ? 'page' : undefined}
            title={item.label}
            onClick={item.onClick}
          >
            <Icon name={item.icon} size={18} />
            {item.dot && <span className="studio-rail-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className="studio-rail-spacer" />

      <div className="studio-rail-group is-bottom">
        {utilityItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`studio-rail-btn${item.active ? ' is-active' : ''}`}
            aria-label={item.label}
            aria-current={item.active ? 'page' : undefined}
            title={item.label}
            onClick={item.onClick}
          >
            <Icon name={item.icon} size={18} />
          </button>
        ))}
        {!leftOpen && (
          <>
            <NoticeBell />
            <AccountChip variant="rail" />
          </>
        )}
      </div>
    </nav>
  );
}
