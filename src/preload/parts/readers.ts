// One page made for one reader, and what that page is told when the first one changes.

import type { PageChange, Sister } from '../../shared/readers/changed';
import type { PageMoved, ReaderKnown, ReaderMade } from '../../shared/readers/types';
import type { Ask, Hear } from './types';

export const readersApi = (ask: Ask, _hear: Hear) => ({
  /** Whom it could be made for, those named on it first. */
  who: (path: string) => ask<ReaderKnown[]>('readers:who', path),
  /** Makes the page. `ai`: one chooses the lines and says them plainly; without, every line goes over. */
  make: (path: string, who: string, ai: boolean) => ask<ReaderMade>('readers:make', path, who, ai),
  stop: () => ask<void>('readers:stop'),
  /** What changed on the page this one came from. `words` is this one as it stands on the screen. */
  moved: (path: string, words: string) => ask<PageMoved | null>('readers:moved', path, words),
  /** One of those taken or left; gives back what was kept, for `putBack`. */
  settle: (path: string, change: PageChange, did: 'taken' | 'left', words: string) => ask<Sister | null>('readers:settle', path, change, did, words),
  putBack: (was: Sister) => ask<void>('readers:put-back', was),
});
