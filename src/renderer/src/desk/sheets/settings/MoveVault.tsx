// Moving the notes: where to, what it will do, then every file copied and checked before the old folder is let go. With
// `home`, into this PC's own Ironleaf folder; without, to a place the person picks.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { countWords, isRefusal, sizeWords, type FoundVault, type MoveProgress, type MoveRefusal, type PlaceStatus } from '../../../../../shared/vault-place';
import type { HomeStatus } from '../../../../../shared/vault-home';
import { errorMessage } from '../../../lib/errors';
import { loadSettings, toast } from '../../../state/store';
import { Btn, Meter, Row, Rows, Slip, Wait } from '../../kit/parts';
import { folderTail, settle, vaultChanged } from './vault';

type Plan = { from: string; to: string; files: number; bytes: number };
type Step = { at: 'choose' } | { at: 'looking' } | { at: 'plan'; plan: Plan } | { at: 'refused'; refusal: MoveRefusal } | { at: 'moving'; progress: MoveProgress | null } | { at: 'said'; title: string; words: string };

const PHASE: Record<MoveProgress['phase'], string> = { copying: 'Copying', checking: 'Checking every file', switching: 'Opening it at its new place', tidying: 'Putting the old folder in Recently deleted' };

export function MoveVault({ home, onClose }: { home?: HomeStatus; onClose(): void }) {
  const [step, setStep] = useState<Step>({ at: home ? 'looking' : 'choose' });
  const [place, setPlace] = useState<PlaceStatus | null>(null);
  const it = place && !place.isLibrary ? 'this folder' : 'your vault';
  const failed = (err: unknown) => setStep({ at: 'said', title: 'It didn’t move', words: errorMessage(err) });
  const look = async (target: string | null) => {
    setStep({ at: 'looking' });
    try {
      const plan = home ? await window.nv.home.planMove() : await window.nv.place.plan(target);
      setStep(!plan ? { at: 'choose' } : isRefusal(plan) ? { at: 'refused', refusal: plan } : { at: 'plan', plan });
    } catch (err) {
      failed(err);
    }
  };
  useEffect(() => {
    if (home) void look(null);
    else void window.nv.place.status(true).then(setPlace, failed);
    return window.nv.place.onProgress((progress) => setStep((s) => (s.at === 'moving' ? { ...s, progress } : s)));
  }, []);
  const move = async () => {
    setStep({ at: 'moving', progress: null });
    try {
      await settle();
      const done = await (home ? window.nv.home : window.nv.place).move();
      await loadSettings();
      setStep({ at: 'said', title: 'It has moved', words: done.words });
    } catch (err) {
      failed(err);
    }
    vaultChanged();
  };
  const openInstead = async (found: FoundVault) => {
    try {
      const done = await window.nv.place.openFound(found.path);
      if (!done) return;
      await loadSettings();
      vaultChanged();
      toast(done.words);
      onClose();
    } catch (err) {
      failed(err);
    }
  };
  const p = step.at === 'moving' ? step.progress : null;
  return createPortal(
    <Slip name="Move your notes" onClose={() => step.at !== 'moving' && onClose()}>
      <div className="d-slip-in">
        <h2>{step.at === 'said' ? step.title : step.at === 'moving' ? 'Moving your notes' : home ? `Move it to ${folderTail(home.home)}` : `Move ${it}`}</h2>
        {step.at === 'looking' && <Wait lines={3} name="Working out what to copy" />}
        {step.at === 'choose' && (
          <>
            <p className="d-slip-say">Choose where it goes. Every file is copied and checked first, then {it} opens there and the old folder goes to Recently deleted.</p>
            <Rows name="Places it can go">
              {place?.targets.map((t) => <Row key={t.id} name={t.label} facts={<span className="set-path">{t.path}</span>} onOpen={() => void look(t.path)} />)}
              <Row name="Another folder…" facts="Another drive, a network drive or a NAS" onOpen={() => void look(null)} />
            </Rows>
          </>
        )}
        {step.at === 'plan' && (
          <>
            <p className="d-slip-say">{countWords(step.plan.files, 'file')}, {sizeWords(step.plan.bytes)}. {home ? 'The old folder stays where it is until you say it can go.' : 'The old folder goes to Recently deleted only once every file is copied and checked.'} If anything goes wrong, nothing moves.</p>
            <dl className="set-pairs"><dt>From</dt><dd>{step.plan.from}</dd><dt>To</dt><dd>{step.plan.to}</dd></dl>
          </>
        )}
        {step.at === 'refused' && <p className="d-slip-say">{step.refusal.words}</p>}
        {step.at === 'said' && <p className="d-slip-say">{step.words}</p>}
        {step.at === 'moving' && (
          <div aria-live="polite">
            <p className="d-slip-say">Keep Ironleaf open until it’s done.</p>
            <Meter done={p?.done ?? 0} of={p?.total ?? 0} say={`${PHASE[p?.phase ?? 'copying']}${p?.totalFiles ? `, ${p.files.toLocaleString('en-AU')} of ${countWords(p.totalFiles, 'file')}` : ''}`} />
          </div>
        )}
        {step.at !== 'moving' && step.at !== 'looking' && (
          <div className="d-slip-acts">
            {step.at !== 'said' && <Btn kind="quiet" onClick={onClose}>Cancel</Btn>}
            {step.at === 'said' && <Btn kind="main" onClick={onClose}>Done</Btn>}
            {(step.at === 'plan' || step.at === 'refused') && !home && <Btn onClick={() => setStep({ at: 'choose' })}>Choose another place</Btn>}
            {step.at === 'plan' && <Btn kind="main" onClick={() => void move()}>Move it</Btn>}
            {step.at === 'refused' && step.refusal.vault && <Btn kind="main" onClick={() => void openInstead(step.refusal.vault!)}>Open that vault instead</Btn>}
          </div>
        )}
      </div>
    </Slip>,
    document.getElementById('root')!,
  );
}
