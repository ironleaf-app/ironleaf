// SPDX-License-Identifier: AGPL-3.0-or-later
// Far-left 46px Look-tinted Studio Activity Rail (Ironleaf 6.0 Studio Workbench).
// Anchored to the left edge of the window with vertical icon triggers for core spaces,
// live Sections & File tree modes, Research Notebook, Graph, Stickies, Search, and Settings.

import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { useTeamName, useTeams } from '../components/teams/TeamEntry';
import { AccountChip } from '../components/account/AccountMenu';
import { moduleOn } from '../../../shared/life-modules';
import { shows } from '../../../shared/prefs';
import { sidebarTodayCount } from '../../../shared/today';
import { todayData } from '../lib/todayData';
import * as A from '../state/actions';
import { toggleSide, useFit } from '../state/fit';
import { useWorkspace } from '../state/layout';
import { openInbox, openMeetings, openPeople } from '../state/life';
import { openModal } from '../state/modals';
import { useModules } from '../state/modules';
import { typeOfTab } from '../state/noteTypes';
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
  const teamsView = useTeams();
  const switches = useModules();
  const meetingsOn = moduleOn(switches, 'meetings');
  const showTeam = !!(teamsView?.team || teamsView?.joinPending || tab.type === 'team');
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
  const onToday = tab.type === 'today' || tab.type === 'home' || (tab.type === 'empty' && prefs.home);

  const openSectionsWorkspace = () => {
    openStudioSections();
    // If not currently viewing a note, open the most recent regular Markdown note so you land straight in writing beside Sections.
    if (tab.type !== 'note') {
      const liveNotes = getState().notes.length ? getState().notes : notes;
      const recentPath = ws.recent.find((p) => /\.md$/i.test(p));
      const regularNote = liveNotes.find((n) => n.path && n.props?.type !== 'project' && !/^Templates\//i.test(n.path));
      const targetPath = recentPath ?? regularNote?.path ?? liveNotes[0]?.path;
      if (targetPath) A.openPath(targetPath, { reuse: true });
      else A.openBinder();
    }
  };

  const primaryItems: RailAction[] = [
    ...(shows(prefs, 'ribbon:today')
      ? [
          {
            id: 'today',
            label: todayCount > 0 ? `Today · ${todayCount}` : 'Today',
            icon: 'sun' as const,
            active: onToday && !onSections && !onTree,
            dot: todayCount > 0,
            onClick: () => {
              A.openToday();
              if (leftOpen && ws.left.panel !== 'home') openStudioPlaces();
            },
          },
        ]
      : []),
    {
      id: 'sections',
      label: 'Notebooks and sections',
      icon: 'book',
      active: onSections || tab.type === 'binder' || (tab.type === 'note' && !onTree),
      onClick: openSectionsWorkspace,
    },
    {
      id: 'tree',
      label: 'File tree',
      icon: 'files',
      active: onTree || typeOfTab(tab) === 'note',
      onClick: () => openStudioTree(),
    },
    {
      id: 'inbox',
      label: (inboxCount ?? 0) > 0 ? `Inbox · ${inboxCount} waiting` : 'Inbox',
      icon: 'inbox',
      active: tab.type === 'inbox',
      dot: (inboxCount ?? 0) > 0,
      onClick: () => openInbox(),
    },
    ...(shows(prefs, 'ribbon:projects')
      ? [
          {
            id: 'projects',
            label: 'Projects',
            icon: 'layers' as const,
            active: tab.type === 'projects',
            onClick: () => A.openProjects(),
          },
        ]
      : []),
    ...(shows(prefs, 'ribbon:tasks')
      ? [
          {
            id: 'tasks',
            label: 'Tasks',
            icon: 'task' as const,
            active: tab.type === 'tasks',
            onClick: () => A.openTasks(),
          },
        ]
      : []),
    ...(meetingsOn
      ? [
          {
            id: 'meetings',
            label: 'Meetings',
            icon: 'calendar' as const,
            active: tab.type === 'meetings',
            onClick: () => openMeetings(),
          },
        ]
      : []),
    {
      id: 'people',
      label: 'People',
      icon: 'people',
      active: tab.type === 'people',
      onClick: () => openPeople(),
    },
    ...(showTeam
      ? [
          {
            id: 'team',
            label: 'Team spaces and channels',
            icon: 'chat' as const,
            active: tab.type === 'team',
            onClick: () => A.openTeam(),
          },
        ]
      : []),
    {
      id: 'notebook',
      label: 'Research Notebook',
      icon: 'sparkle',
      active: tab.type === 'notebook',
      onClick: () => void import('../state/notebook').then((n) => n.openNotebook('', 'current')),
    },
  ];

  const utilityItems: RailAction[] = [
    ...(shows(prefs, 'ribbon:graph')
      ? [
          {
            id: 'graph',
            label: 'Graph (Ctrl+G)',
            icon: 'graph' as const,
            active: tab.type === 'graph',
            onClick: () => A.openGraph(),
          },
        ]
      : []),
    {
      id: 'stickies',
      label: 'Sticky notes',
      icon: 'notes',
      active: tab.type === 'stickies',
      onClick: () => A.openStickies(),
    },
    {
      id: 'commands',
      label: 'Ask or find anything (Ctrl+K)',
      icon: 'search',
      active: false,
      onClick: () => openModal({ kind: 'palette' }),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: 'settings',
      active: tab.type === 'settings',
      onClick: () => A.openSettings(),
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
        onClick={() => toggleSide('left')}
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
            <Icon name={item.icon} size={17} />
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
