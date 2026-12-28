// How much longer a speed test may take. The limits are for a computer that is only doing this; GitHub's shared ones can
// be several times slower from one run to the next. What these tests are there to catch is a hundred times slower.
export const ROOM = process.env.CI ? 4 : 1;
