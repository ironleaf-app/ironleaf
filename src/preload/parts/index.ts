// The parts of version 10, as the window sees them: window.nv.lean, window.nv.sums and so on.

import type { Ask, Hear } from './types';
import { leanApi } from './lean';
import { sumsApi } from './sums';
import { penApi } from './pen';
import { storyApi } from './story';
import { sendApi } from './send';
import { daysApi } from './days';
import { trialApi } from './trial';
import { makeApi } from './make';
import { carryApi } from './carry';
import { headApi } from './head';
import { againApi } from './again';
import { answersApi } from './answers';
import { usualApi } from './usual';

export const partsApi = (ask: Ask, hear: Hear) => ({
  lean: leanApi(ask, hear),
  sums: sumsApi(ask, hear),
  pen: penApi(ask, hear),
  story: storyApi(ask, hear),
  send: sendApi(ask, hear),
  days: daysApi(ask, hear),
  trial: trialApi(ask, hear),
  make: makeApi(ask, hear),
  carry: carryApi(ask, hear),
  head: headApi(ask, hear),
  again: againApi(ask, hear),
  answers: answersApi(ask, hear),
  usual: usualApi(ask, hear),
});
