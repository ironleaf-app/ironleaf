// A small paper in the corner for what an update needs said: a version to get, one that did not go in, one that did.
// One that comes by itself is left to the band ("Update ready"). It is always up, so what the Help menu and the tray
// ask of About is heard here.

import { useState, type ReactNode } from 'react';
import type { UpdateCheckApi } from '../../../preload/update-check';
import { Btn, Meter } from '../desk/kit/parts';
import * as A from '../state/actions';
import { openAboutPage, useAboutDoor, useUpdateState } from './about/aboutState';

declare global {
  interface Window {
    nvUpdate?: UpdateCheckApi;
  }
}

const mb = (n: number) => Math.round(n / 1048576);

export function UpdateBanner() {
  useAboutDoor();
  const state = useUpdateState();
  const [busy, setBusy] = useState(false);
  // Got from here, so its way in is shown here too.
  const [asked, setAsked] = useState(false);
  if (!state) return null;
  const api = window.nvUpdate!;
  const { available: a, stage, progress, updated, failed, error } = state;
  const does = (fn: () => Promise<unknown>) => () => {
    setBusy(true);
    void fn().catch(() => {}).then(() => setBusy(false));
  };
  const get = does(() => (setAsked(true), api.download()));
  const later = <Btn kind="quiet" disabled={busy} onClick={stage === 'idle' ? does(api.dismiss) : () => setAsked(false)}>Later</Btn>;
  const site = <Btn kind="quiet" disabled={busy} onClick={does(api.openPage)}>Get it from the website</Btn>;

  const say = (words: ReactNode, acts: ReactNode, wrong = false) => (
    <aside className="sl-star" data-news="" role={wrong ? 'alert' : 'status'}>
      <div>{words}</div>
      <footer>{acts}</footer>
    </aside>
  );

  if (stage === 'idle' && updated) {
    return say(<p><b>Updated to {updated.version}.</b> Everything is where you left it.</p>, <>
      <Btn kind="quiet" disabled={busy} onClick={() => (A.openSingle('new', 'current'), does(api.dismissNotice)())}>See what’s new</Btn>
      <Btn disabled={busy} onClick={does(api.dismissNotice)}>OK</Btn>
    </>);
  }
  if (stage === 'idle' && failed) {
    return say(<p><b>Ironleaf {failed.version} could not be installed.</b> {failed.words} You are still on {state.current}, which works as before.</p>, <>
      <Btn kind="quiet" disabled={busy} onClick={does(api.dismissNotice)}>Close</Btn>
      {site}
      {a?.canInstall && <Btn disabled={busy} onClick={get}>Try again</Btn>}
    </>, true);
  }
  // Announced but not on the site yet: nothing to do now, and the next check tries again by itself.
  if (!a || state.missing) return null;
  if (stage === 'idle') {
    if (!state.enabled || (a.dismissed && !error)) return null;
    return say(<p><b>Ironleaf {a.version} is out.</b> {error ?? `You have ${state.current}.`}</p>, <>
      {later}
      {error ? site : <Btn kind="quiet" onClick={() => openAboutPage()}>What’s new</Btn>}
      <Btn disabled={busy} onClick={get}>{error ? 'Try again' : a.canInstall ? 'Update' : 'Download it'}</Btn>
    </>, !!error);
  }
  if (!asked) return null;
  if (stage === 'ready') return say(<p><b>Ironleaf {a.version} is ready.</b> Your notes are saved first{state.installsOnQuit ? ', and it goes in by itself when you next quit' : ''}.</p>, <>{later}<Btn disabled={busy} onClick={does(api.install)}>Restart now</Btn></>);
  if (stage === 'installing') return null;
  return say(<>
    <p><b>Getting Ironleaf {a.version}.</b></p>
    {stage === 'verifying' ? <p>Checking it arrived whole.</p> : progress && <Meter done={progress.received} of={progress.total} say={`${mb(progress.received)} of ${mb(progress.total)} MB`} />}
  </>, <Btn kind="quiet" onClick={() => setAsked(false)}>Hide this</Btn>);
}
