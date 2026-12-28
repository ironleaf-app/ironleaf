// The version of Ironleaf here, updates, and what each version brought. The words for every stage of an update are
// lib/aboutStatus.ts.

import { useEffect, useState } from 'react';
import { compareReleases, entryFor, noteLines, type ReleaseEntry } from '../../../../../shared/version-history';
import { isSupporter } from '../../../../../shared/account';
import { KEEP_IN_TRAY_WORDS, START_AT_LOGIN_WORDS } from '../../../../../shared/tray-model';
import { takeAboutRequest, takeState, useAboutRequestTick, useUpdateState, useVersionHistory } from '../../../components/about/aboutState';
import { useAccount } from '../../../components/account/accountState';
import { ago, longDate, updateCard, updateDownloadHint, type CardAction } from '../../../lib/aboutStatus';
import * as A from '../../../state/actions';
import { showError } from '../../../state/store';
import { Btn, Meter, Part, Switch } from '../../kit/parts';
import { goOut, Setting, useRead } from './parts';

const SITE = 'https://ironleaf.kaitiaki-it.com';

function Brought({ notes }: { notes: string }) {
  return <ul className="set-lines">{noteLines(notes).map((l, i) => <li key={i}>{l.heading ? <b>{l.text}</b> : l.text}</li>)}</ul>;
}

function Updates() {
  const api = window.nvUpdate;
  const state = useUpdateState();
  const tick = useAboutRequestTick();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const check = async () => {
    if (!api || checking) return;
    setChecking(true);
    setFailed(false);
    // An answer that comes at once still reads as a check.
    const [s] = await Promise.all([api.check().catch(() => null), new Promise((r) => setTimeout(r, 600))]);
    if (s) takeState(s);
    setFailed(!s?.checkedAt || s.checkedAt === state?.checkedAt);
    setChecking(false);
  };
  useEffect(() => {
    if (takeAboutRequest()?.check) void check();
  }, [tick]);
  const run = (act: CardAction) => {
    if (act === 'check') return void check();
    if (act === 'none') return;
    if (act === 'website' || !api) return void (api?.openPage().catch(showError) ?? goOut(`${SITE}/download/`));
    void (act === 'download' ? api.download() : api.install()).then(takeState, showError);
  };
  const card = updateCard(state, { checking, checkFailed: failed, now: Date.now() });
  return (
    <>
      <Setting name={card.title} find="Updates" say={<span aria-live="polite">{card.detail}</span>} below={card.progress !== null ? <Meter done={card.progress} of={100} say={`${card.progress}%`} /> : card.notes && card.notesVersion !== state?.current && <Brought notes={card.notes} />}>
        {card.secondary && <Btn kind="quiet" onClick={() => run(card.secondary!.action)}>{card.secondary.label}</Btn>}
        {card.primary && <Btn kind={card.primary.action === 'check' ? undefined : 'main'} disabled={card.primary.disabled} onClick={() => run(card.primary!.action)}>{card.primary.label}</Btn>}
      </Setting>
      {state && (
        <>
          <Setting name="Check for updates automatically" say={state.enabled ? state.checkedAt ? `Once a day, last ${ago(state.checkedAt, Date.now())}. Nothing about you or your notes is sent.` : 'Once a day.' : 'Only when you ask.'}>
            <Switch on={state.enabled} name="Check for updates automatically" onChange={(on) => void api!.setEnabled(on).then(takeState, showError)} />
          </Setting>
          <Setting name="Download updates automatically" say={updateDownloadHint(state)}>
            <Switch on={state.autoDownload} name="Download updates automatically" onChange={(on) => void api!.setAutoDownload(on).then(takeState, showError)} />
          </Setting>
        </>
      )}
    </>
  );
}

/** Whether closing the window leaves Ironleaf running, and whether it starts with the PC (src/main/tray.ts). */
function Starting() {
  const [view, setView] = useRead(() => window.nv.tray.state());
  if (!view) return null;
  const keep = (patch: { keepInTray?: boolean; startAtLogin?: boolean }) => void window.nv.tray.set(patch).then(setView, showError);
  return (
    <Part name="Starting and closing">
      <Setting name={KEEP_IN_TRAY_WORDS} say={view.trayAvailable ? 'Reminders, sync and backup keep going. Right-click its icon to quit.' : 'This PC has no tray, so closing the window quits Ironleaf.'}>
        <Switch on={view.trayAvailable && view.keepInTray} name={KEEP_IN_TRAY_WORDS} disabled={!view.trayAvailable} onChange={(keepInTray) => keep({ keepInTray })} />
      </Setting>
      <Setting name={START_AT_LOGIN_WORDS} say="It starts in the tray, out of the way.">
        <Switch on={view.startAtLogin} name={START_AT_LOGIN_WORDS} onChange={(startAtLogin) => keep({ startAtLogin })} />
      </Setting>
    </Part>
  );
}

export function About() {
  const [info] = useRead(() => window.nvUpdate?.about() ?? Promise.reject(new Error('No updates here')));
  const state = useUpdateState();
  const supporter = isSupporter(useAccount());
  const { list } = useVersionHistory();
  const [all, setAll] = useState(false);
  const version = info?.version ?? state?.current ?? '';
  const mine = entryFor(list, version);
  // The newest version known to be out: anything above it in the history is still to come.
  const out = [state?.current, state?.available?.version].filter((v): v is string => !!v).sort(compareReleases).at(-1);
  const facts = (e: ReleaseEntry) => (e.version === version ? 'The one you have' : out && compareReleases(e.version, out) > 0 ? 'Still to come' : longDate(e.date));
  return (
    <>
      <Setting name={`Ironleaf ${version}`} find="About and updates" say={`Plain Markdown notes on your PC. Formerly NeuralVault.${mine?.date ? ` This version came out on ${longDate(mine.date)}.` : ''}${supporter ? ' Thank you for supporting it.' : ''}`}>
        <Btn kind="quiet" onClick={() => goOut(SITE)}>Website</Btn>
      </Setting>
      <Updates />
      <Setting name="What Ironleaf can do" say="Everything in it, A to Z.">
        <Btn onClick={() => A.openAbilities()}>Open the index</Btn>
      </Setting>
      <Starting />
      <Part name="What’s new in this version">{mine?.notes ? <Brought notes={mine.notes} /> : <p className="d-said">Nothing was written about this version.</p>}</Part>
      <Part name="Version history" acts={<Btn kind="quiet" onClick={() => goOut(info?.historyPage ?? `${SITE}/download/#history`)}>All of it on the website</Btn>}>
        {(all ? list : list.slice(0, 8)).map((e) => (
          <details key={e.version} className="set-past">
            <summary><b>{e.version}</b> <span>{facts(e)}</span></summary>
            <Brought notes={e.notes} />
          </details>
        ))}
        {!all && list.length > 8 && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {list.length} versions</Btn>}
      </Part>
    </>
  );
}
