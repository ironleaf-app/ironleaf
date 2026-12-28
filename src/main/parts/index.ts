// The parts of version 10, joined to the app once (src/main/app.ts).

import type { PartHandle, PartHost } from './host';
import { registerLean } from './lean';
import { registerSums } from './sums';
import { registerPen } from './pen';
import { registerStory } from './story';
import { registerSend } from './send';
import { registerDays } from './days';
import { registerTrial } from './trial';
import { registerMake } from './make';
import { registerHead } from './head';
import { registerAgain } from './again';
import { registerAnswers } from './answers';
import { registerUsual } from './usual';
import { registerCarry, type CarryPart } from './carry';

/** Gives back what hears of every note written. */
export function registerParts(handle: PartHandle, host: PartHost): CarryPart {
  registerLean(handle, host);
  registerSums(handle, host);
  registerPen(handle, host);
  registerStory(handle, host);
  registerSend(handle, host);
  registerDays(handle, host);
  registerTrial(handle, host);
  registerMake(handle, host);
  registerHead(handle, host);
  registerAgain(handle, host);
  registerAnswers(handle, host);
  registerUsual(handle, host);
  return registerCarry(handle, host);
}
