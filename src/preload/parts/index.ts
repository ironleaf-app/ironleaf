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
import { saidApi } from './said';
import { noticedApi } from './noticed';
import { weatherApi } from './weather';
import { servesApi } from './serves';
import { seenApi } from './seen';
import { desksApi } from './desks';
import { willApi } from './will';
import { beforeApi } from './before';
import { theirsApi } from './theirs';
import { voiceApi } from './voice';
import { readersApi } from './readers';
import { meetsApi } from './meets';
import { doorApi } from './door';
import { waysApi } from './ways';
import { photoApi } from './photo';
import { spokenApi } from './spoken';
import { formsApi } from './forms';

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
  said: saidApi(ask, hear),
  noticed: noticedApi(ask, hear),
  weather: weatherApi(ask, hear),
  serves: servesApi(ask, hear),
  seen: seenApi(ask, hear),
  desks: desksApi(ask),
  will: willApi(ask, hear),
  before: beforeApi(ask, hear),
  theirs: theirsApi(ask, hear),
  voice: voiceApi(ask, hear),
  readers: readersApi(ask, hear),
  meets: meetsApi(ask, hear),
  door: doorApi(ask, hear),
  ways: waysApi(ask, hear),
  photo: photoApi(ask, hear),
  spoken: spokenApi(ask, hear),
  forms: formsApi(ask, hear),
});
