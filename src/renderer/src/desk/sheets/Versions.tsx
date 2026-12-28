// Earlier versions, across every note: which ones have older copies, the deleted ones too. One chosen opens on how it
// used to read (note/Past.tsx), and can be put back from there.

import { useEffect, useMemo, useState } from 'react';
import type { SnapshotFile } from '../../../../shared/types';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { setWorkspace } from '../../state/layout';
import { loadFiles, loadNotes, showError, useApp, usePrefs } from '../../state/store';
import * as W from '../../state/workspace';
import { Crumbs, ViewHeader } from '../../views/ViewHeader';
import { Btn, Find, None, Part, Row, Rows, SheetPage, useMore, Wait, Word } from '../kit/parts';
import { Past } from './note/Past';
import { called } from './places/parts';

function OnePast({ tab, path, onBack }: { tab: W.TabState; path: string; onBack(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [there, setThere] = useState(() => docs.text(path) !== undefined);
  const [now, setNow] = useState<string | null>(docs.text(path) ?? null);
  useEffect(() => {
    let live = true;
    docs.readThrough(path).then((text) => live && (setThere(true), setNow(text)), () => live && (setThere(false), setNow('')));
    return () => void (live = false);
  }, [path]);
  const put = async (text: string) => {
    try {
      if (!there) await window.nv.notes.create(path, text);
      else if (!text) await A.trashPaths([path]);
      else {
        await docs.settle();
        await window.nv.notes.write(path, text, 'restored');
        await docs.changedOnDisk([path]);
      }
      await Promise.all([loadNotes(), loadFiles()]);
    } catch (err) {
      showError(err);
    }
  };
  return (
    <>
      <ViewHeader tab={tab} crumb={<Crumbs trail={[{ key: 'all', label: 'Earlier versions', onClick: onBack }]} here={<b>{called(A.titleOf(path))}</b>} />} hideName />
      <div className="n-body"><div className="n-page">{now === null ? <Wait /> : <Past path={path} title={called(A.titleOf(path))} now={now} canEdit={canEdit} onPut={(text) => void put(text)} onClose={() => (there ? A.openPath(path) : onBack())} />}</div></div>
    </>
  );
}

export function VersionsSheet({ tab }: { tab: W.TabState; focused: boolean }) {
  const byPath = useApp((s) => s.byPath);
  const { recoveryMinutes, recoveryDays } = usePrefs();
  const [all, setAll] = useState<SnapshotFile[] | null>(null);
  const [query, setQuery] = useState('');
  const one = tab.path;
  const show = (path?: string) => setWorkspace((ws) => W.updateTab(ws, tab.id, { path }));
  useEffect(() => {
    if (!one) window.nv.recovery.list().then(setAll, () => setAll([]));
  }, [one]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (all ?? []).filter((f) => !words || `${A.titleOf(f.path)} ${called(A.titleOf(f.path))}`.toLowerCase().includes(words)).sort((a, b) => (byPath.get(b.path)?.mtime ?? 0) - (byPath.get(a.path)?.mtime ?? 0));
  }, [all, query, byPath]);
  const [most, foot] = useMore(shown.length, query);
  if (one) return <OnePast key={one} tab={tab} path={one} onBack={() => show()} />;

  const settings = () => A.openSettings('backups');
  const parts: [string, SnapshotFile[]][] = [
    ['No longer in your notes', shown.filter((f) => !byPath.has(f.path))],
    ['Notes', shown.slice(0, most).filter((f) => byPath.has(f.path))],
  ];
  return (
    <SheetPage
      tab={tab}
      title="Earlier versions"
      acts={<Btn onClick={() => A.openSingle('rewind', 'current')}>Rewind to a day</Btn>}
      lede={<>A copy is kept {recoveryMinutes ? `every ${plural(recoveryMinutes, 'minute')} as you write` : 'as you write'}, for {plural(recoveryDays, 'day')}, on this PC. <Word onClick={settings}>Change that</Word></>}
    >
      {!all ? (
        <Wait name="Looking for copies" />
      ) : !all.length ? (
        <None title="No copies yet." act={<Btn onClick={settings}>Backup and sync</Btn>}>The first is kept the next time a note changes.</None>
      ) : (
        <>
          {all.length > 8 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder="Find a note" /></div>}
          {parts.map(([name, of]) => of.length > 0 && (
            <Part key={name} name={name} count={name === 'Notes' ? shown.length - parts[0][1].length : of.length}>
              <Rows name={name}>
                {of.map((f) => <Row key={f.path} name={called(A.titleOf(f.path))} facts={f.path.includes('/') && <span>{f.path.split('/').slice(0, -1).join(' / ')}</span>} aside={plural(f.count, 'copy', 'copies')} title="See how it used to read" onOpen={() => show(f.path)} />)}
              </Rows>
            </Part>
          ))}
          {foot}
          {!shown.length && <None title={`No note called “${query.trim()}” has copies.`} />}
        </>
      )}
    </SheetPage>
  );
}
