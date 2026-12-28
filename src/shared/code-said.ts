// What stands between code marks, as somebody reading the page would take it. Assistants and scripts put them round
// anything exact: a time, a sum of money, a person's name, an order number. Each then stands in a box of its own, and a
// sentence with five of them can't be read as one. Only what is code is shown as code; the marks stay in the note.
//
//   words   a day, a time, an amount, a name, a few plain words: set as the words round it
//   mark    an order number, a serial, a machine's name in capitals, an email address: the figures' face, so every letter is told apart, and no box
//   code    a command, a path, a setting, a name in a program: as it has always been

import { SHORT_CODE } from './markdown';

export type CodeSaid = 'words' | 'mark' | 'code';

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?';
/** One part of a day or a time, and what joins them: "Fri 20 Nov 10:00–11:30 AM", "14 & 15 Nov 2026", "05:52 AEDT". */
const WHEN = new RegExp(`^[~≈]?(?:(?:${WEEKDAY}|${MONTH}|\\d{1,2}(?:st|nd|rd|th)?|(?:19|20)\\d\\d|(?:19|20)\\d\\d-\\d\\d-\\d\\d|\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}|\\d{1,2}[:.]\\d\\d(?::\\d\\d)?|am|pm|noon|midnight|utc|gmt|a[ew]?[sd]t|nz[sd]t|e[sd]t|p[sd]t|bst|cet|local|today|tomorrow|yesterday|to|and|from|until|by|at)(?:\\b|(?=[ap]m\\b))[\\s,&~–—-]*)+$`, 'i');
const HAS_WHEN = new RegExp(`\\d[:.]\\d\\d|\\b(?:${WEEKDAY}|${MONTH})\\b|\\d\\s*[ap]m\\b|\\d{4}-\\d\\d-\\d\\d|\\d/\\d`, 'i');
/** "$218.60", "US$31.5k", "~1,204", "20%", "2700 × 1160 mm", "24/7". Never a version or an address (1.2.3). */
const NUMBER = '(?:[~≈<>≤≥+±-]?\\s?(?:(?:[A-Z]{1,3})?[$£€¥])?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|[~≈<>≤≥+±-]?\\s?(?:(?:[A-Z]{1,3})?[$£€¥])?\\d+(?:\\.\\d+)?)';
const AMOUNT = new RegExp(`^${NUMBER}\\s?(?:%|×|x|°[CF]?|["”'’]|[a-zA-Z]{1,7}|[KMGT]i?B)?(?:\\s?(?:×|x|–|-|/|to|of|\\+|=|:)\\s?${NUMBER}\\s?(?:%|["”]|[a-zA-Z]{1,7})?)*(?:\\s(?:ex|inc|incl|plus|a|per|each)\\b[\\w\\s.]{0,20})?$`);
/** "QH-508213", "QHTM000518", "#3816-2047-9051", "TD-KX4RM7PQ", "519-204-736". */
const REFERENCE = /^#?(?=[A-Z0-9-]*\d|[A-Z]{2,}$)[A-Z0-9]+(?:[–-][A-Z0-9]+)*$/;
const PHONE = /^\+?\(?\d[\d\s()-]{6,}\d$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** A document by the name somebody gave it: "Tide Roster 27.xlsx". One with no space in it is as likely part of a program. */
const PAPER = /^[^\\/<>|*?"]*\s[^\\/<>|*?"]*\.(?:docx?|xlsx?|pptx?|pdf|csv|txt|png|jpe?g|heic|mp[34]|wav|zip|eml|msg)$/i;
/** Anything only a program would write. */
const PROGRAM = /[\\/{}[\]<>|=$^*_@#]|;$|^\w+:(?:\s|$)|--|::|=>|\(\)|\w\.\w|^\W|(?:^|\s)-\w|\b(?:npm|npx|git|sudo|cd|ls|curl|pip|node|python3?|ssh|docker|apt|brew|SELECT|FROM|WHERE)\s/;

export function codeSaid(text: string): CodeSaid {
  const s = text.trim();
  if (!s || s.length > 600) return 'code';
  if (HAS_WHEN.test(s) && WHEN.test(s)) return 'words';
  if (AMOUNT.test(s) && !/^\d{5,}$/.test(s) && !/^\d+x$/.test(s)) return 'words';
  if (PHONE.test(s) || REFERENCE.test(s) || EMAIL.test(s)) return 'mark';
  if (PAPER.test(s)) return 'words';
  if (PROGRAM.test(s)) return 'code';
  // Several words, or one with a capital and small letters after it: a name, a title, a button. One small word alone is
  // as likely a command ("main", "select") and stays one.
  if (/\s/.test(s)) return /^[\p{Lu}\d]/u.test(s) || s.split(/\s+/).length > 3 ? 'words' : 'code';
  return /^\p{Lu}\p{Ll}+$/u.test(s) ? 'words' : 'code';
}

/** The classes it is drawn with, on a page being read and one being written alike. A short one keeps to one line. */
export function codeClass(text: string): string {
  const said = codeSaid(text);
  return [said !== 'words' && text.length <= SHORT_CODE && /[\s/-]/.test(text) ? 'is-short' : '', said === 'code' ? '' : `says-${said}`].filter(Boolean).join(' ');
}
