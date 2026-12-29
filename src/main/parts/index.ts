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
import { registerSaid } from './said';
import { registerNoticed } from './noticed';
import { registerWeather } from './weather';
import { registerServes } from './serves';
import { registerSeen } from './seen';
import { registerDesks } from './desks';
import { registerWill } from './will';
import { registerBefore } from './before';
import { registerTheirs } from './theirs';
import { registerVoice } from './voice';
import { registerReaders } from './readers';
import { registerMeets } from './meets';
import { registerWays } from './ways';
import { registerCarry, type CarryPart } from './carry';
import { registerDoor, type DoorPart } from './door';
import { registerPhoto } from './photo';
import { registerSpoken } from './spoken';
import { registerForms } from './forms';

/** Gives back what hears of every note written, and what says whether a notice waits. */
export function registerParts(handle: PartHandle, host: PartHost): CarryPart & DoorPart {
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
  registerSaid(handle, host);
  registerNoticed(handle, host, registerWeather(handle, host));
  registerServes(handle, host);
  registerSeen(handle, host);
  registerDesks(handle, host);
  registerWill(handle, host);
  registerBefore(handle, host);
  registerTheirs(handle, host);
  registerVoice(handle, host);
  registerReaders(handle, host);
  registerMeets(handle, host);
  registerWays(handle, host);
  registerPhoto(handle, host);
  registerSpoken(handle, host);
  registerForms(handle, host);
  const carry = registerCarry(handle, host);
  return {
    ...registerDoor(handle, host),
    wrote: carry.wrote,
  };
}
