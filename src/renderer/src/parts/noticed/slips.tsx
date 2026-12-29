// Each finder's own slip, by the name its act gives: a new one is a file in slips/ and a line here.

import type { ComponentType } from 'react';
import type { NoticedBy } from '../../../../shared/noticed';
import { Letter } from '../../desk/work/Letter';
import { showError } from '../../state/store';
import { answered } from './noticed';
import { closeSlip, useOpenSlip } from './open';
import { CreptSlip } from './slips/Crept';
import { DelaySlip } from './slips/Delay';
import { EnoughSlip } from './slips/Enough';
import { LeaveSlip } from './slips/Leave';
import { NobodySlip } from './slips/Nobody';
import { StillSlip } from './slips/Still';
import { TomorrowSlip } from './slips/Tomorrow';
import { TookSlip } from './slips/Took';
import { DoneWhenSlip } from './slips/DoneWhen';
import { MovingSlip } from './slips/Moving';
import { ServesSlip } from './slips/Serves';
import { TwiceSlip } from './slips/Twice';
import { NeedlessSlip } from './slips/Needless';
import { StoodSlip } from './slips/Stood';
import { TurnedSlip } from './slips/Turned';
import { WentWellSlip } from './slips/WentWell';
import { CutSlip } from '../ways/Cut';
import { FilmSlip } from '../ways/Film';
import { HandOverSlip } from '../ways/HandOver';
import { ThreadSlip } from '../ways/Thread';
import { ApartSlip } from '../heap/Slip';
import { NoPageSlip } from '../find/NoPage';
import { PhotoSlip } from '../photo/Slip';
import { FormSlip } from '../forms/Slip';
import { SpokenSlip } from '../spoken/Slip';

export interface SlipOf { of: NoticedBy; with: never; onClose(): void }
const SLIPS: Record<string, ComponentType<SlipOf>> = {
  nobody: NobodySlip,
  took: TookSlip,
  crept: CreptSlip,
  delay: DelaySlip,
  still: StillSlip,
  moving: MovingSlip,
  'two-of-one': TwiceSlip,
  'done-when': DoneWhenSlip,
  serves: ServesSlip,
  needless: NeedlessSlip,
  stood: StoodSlip,
  turned: TurnedSlip,
  enough: EnoughSlip,
  tomorrow: TomorrowSlip,
  'went-well': WentWellSlip,
  leave: LeaveSlip,
  thread: ThreadSlip,
  'hand-over': HandOverSlip,
  cut: CutSlip,
  film: FilmSlip,
  apart: ApartSlip,
  'no-page': NoPageSlip,
  photo: PhotoSlip,
  form: FormSlip,
  spoken: SpokenSlip,
};

/** Drawn once, by the desk. */
export function NoticedSlip() {
  const open = useOpenSlip();
  if (!open) return null;
  if (open.act.is === 'letter') return <Letter key={open.of.key} of={open.act.of} onClose={closeSlip} onDone={open.act.once && (() => void answered(open.of).catch(showError))} />;
  const Is = SLIPS[open.act.slip];
  return Is ? <Is key={open.of.key} of={open.of} with={open.act.with as never} onClose={closeSlip} /> : null;
}
