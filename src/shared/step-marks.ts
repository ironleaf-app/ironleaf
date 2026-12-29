// The marks a tick box's line can carry beside its words (when it was done, that it repeats, how pressing it is, what it
// waits on): found here for everything that says them in words, and taken out wherever a line is shown by its words alone.
// Pure, and it reads nothing else, so anything may use it.

/** Each mark with what belongs to it. A sign alone in running words ("the ✅ sheet") is not one. */
export const MARK = /\s*(?:(✅|❌|➕|⏳|🛫)\uFE0F?\s*(\d{4}-\d{2}-\d{2})|🆔\uFE0F?\s*[A-Za-z0-9][\w-]*|⛔\uFE0F?\s*[A-Za-z0-9][\w-]*(?:\s*,\s*[A-Za-z0-9][\w-]*)*|(🔺|⏫|🔼|🔽|⏬)\uFE0F?|🔁\uFE0F?\s*(?:(?!📅|🗓|⏳|🛫|✅|❌|➕|🔺|⏫|🔼|🔽|⏬|🆔|⛔|⏱|\[|\s[#^]|\s[—–]\s).)+|⏱\uFE0F?\s*(\d{1,3}\s*(?:h(?:\s*\d{1,2}\s*m)?|m))(?![\p{L}\d])|\[spent::\s*([^\]]*)\])/gu;
const DAY = /\s*(?:📅|🗓|⏰)\uFE0F?\s*\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?/gu;
export const ANY_MARK = /[✅❌➕⏳🛫🆔⛔🔺⏫🔼🔽⏬🔁📅🗓⏰⏱]|\[spent::/u;

/** A line by its words alone: every mark, and the day it is for, left out. */
export const unmarked = (text: string): string => (ANY_MARK.test(text) ? text.replace(DAY, '').replace(MARK, '').replace(/ {2,}/g, ' ').trim() : text);

/** The day a line's own mark gives it ("📅 2026-12-14"), if it has one. */
export const markedDay = (text: string): string | undefined => /(?:📅|🗓)\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1];
