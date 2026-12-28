// SPDX-License-Identifier: AGPL-3.0-or-later
// The blocks that come with Ironleaf: what each is called, what it is for and the lines it starts with. Their code is
// beside this, a file each, and read only where one is drawn.

export interface ReadyName {
  name: string;
  about: string;
  /** Other words somebody might type for it. */
  keywords: string;
  /** {today} and {today+14} become a day when it is put in a note. */
  starts: string;
  /** Lines with something in them, to be looked at on the page of blocks. */
  show?: string;
}

export const READY_NAMES: readonly ReadyName[] = [
  { name: 'Countdown', about: 'How many days there are until something.', keywords: 'days until to go date event launch holiday birthday', starts: 'What:\nDay: {today+14}\nFrom: {today}', show: 'What: Long weekend\nDay: {today+14}\nFrom: {today-13}' },
  { name: 'Habits', about: 'The things you mean to do each day, ticked off a week at a time.', keywords: 'habit tracker week streak daily routine tick', starts: 'Habits: Walk, Read, Early night', show: 'Habits: Walk, Read, Early night\nWeek of {week-7}: Walk Mon Wed Fri Sat Sun; Read Tue Sat; Early night Sun\nWeek of {week}: Walk Mon Tue; Read Mon' },
  { name: 'Decision', about: 'Scores each choice on what matters to you, and says which comes out ahead.', keywords: 'decide matrix weights compare options pros cons choose criteria', starts: 'Question:\nWhat matters: Cost 3, Time 2, Quality 3\nFirst choice: Cost 4, Time 3, Quality 3\nSecond choice: Cost 2, Time 4, Quality 5', show: 'Question: Which couch?\nWhat matters: Comfort 5, Price 3, Fits the room 4\nThe green one: Comfort 4, Price 2, Fits the room 5\nThe long one: Comfort 5, Price 3, Fits the room 2\nThe one from the op shop: Comfort 2, Price 5, Fits the room 4' },
  { name: 'Score', about: 'Keeps the score between people or teams.', keywords: 'points game scoreboard tally counter players teams trivia', starts: 'Us: 0\nThem: 0', show: 'Nadia: 12\nRavi: 9\nKirra: 14\nPlay to: 21' },
  { name: 'Timer', about: 'A timer that counts down, or a stopwatch with laps. It keeps going when the note is closed.', keywords: 'stopwatch laps clock pomodoro minutes alarm time', starts: 'Length: 25:00' },
  { name: 'Loan or savings', about: 'What a loan costs each month, or what your savings grow to.', keywords: 'mortgage interest repayment calculator compound rate money', starts: 'Kind: Loan\nAmount: 420000\nRate: 6.1\nYears: 25\nExtra each month: 0' },
  { name: 'Colours', about: 'A set of colours with their names, their codes and what can be read on them.', keywords: 'color palette swatch hex brand contrast', starts: 'Harbour: #1F4E5F\nSand: #E4D5B7\nCoral: #D9614C\nMoss: #6B7F4F' },
  { name: 'Mood', about: 'How your days have been, on a line you draw by pressing.', keywords: 'energy sleep line days tracker feeling chart journal', starts: 'About: Energy', show: 'About: Energy\n{day-12}: 2\n{day-11}: 3\n{day-10}: 4\n{day-9}: 3\n{day-7}: 4\n{day-6}: 5, slept in\n{day-5}: 4\n{day-4}: 3\n{day-3}: 3\n{day-2}: 4\n{day-1}: 4' },
  { name: 'Who brings what', about: 'Who is bringing or doing what, and what still needs somebody.', keywords: 'list potluck bring plate roster camping party share sign up', starts: 'Salads:\nDrinks:\nIce:', show: 'Salads: Nadia, done\nSnags and buns: Ravi\nIce:\nCricket set: Tāne' },
  { name: 'Wheel', about: 'Spin it to choose one of a few.', keywords: 'dice random pick choose spinner decide raffle draw names', starts: 'Question:\nChoices: Fish and chips, Thai, Pizza, Leftovers, Toasties', show: 'Question: What’s for dinner?\nChoices: Fish and chips, Thai, Pizza, Leftovers, Toasties, Snags' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The lines a new one starts with, with its days filled in: {today+14} as 2026-12-24, {day+14} as Thu 24 Dec 2026, and
 *  {week} as the Monday this week began on, 7 Dec 2026. */
export function startsNow(starts: string, now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return starts.replace(/\{(today|day|week)([+-]\d{1,4})?\}/g, (_all, kind: string, by?: string) => {
    const back = kind === 'week' ? (now.getDay() + 6) % 7 : 0;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back + Number(by ?? 0));
    if (kind === 'today') return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    return `${kind === 'day' ? `${WEEK[d.getDay()]} ` : ''}${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  });
}
