// The slips that can be asked for by hand, and what each is called.
export const ASKED = {
  took: 'What the last ones like it took',
  delay: 'What a delay costs',
  thread: 'Pull one thread',
  'hand-over': 'Hand it over',
  cut: 'Cut it down',
  film: 'Watch it built',
} as const;
/** Said when a step has gone, or a project has none to pull. */
export const NO_THREAD = 'It has no open step to pull.';
