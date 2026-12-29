// Empty your head: one line of anything, and what it is. A task, something to buy, something to ask somebody, a day with a
// time, a question, an idea, a fact about a person, or just a note; with the day, the project and the person it says.
// Everything is told from its own words and what the notes hold, on this PC. Pure; tests/head.test.mjs.

import { STOP_WORDS } from '../capture';
import { isoDay } from '../days';
import { suggestFiling, type SuggestContext } from '../inbox';
import { repeatFromWords } from '../task-plan';
import { whenIn } from './when';

export type HeadKind = 'task' | 'waiting' | 'ask' | 'event' | 'buy' | 'question' | 'idea' | 'about' | 'note';

export interface HeadPlace {
  path: string;
  name: string;
}

export interface HeadContext extends Omit<SuggestContext, 'areas' | 'notes'> {
  today: Date;
}

export interface HeadItem {
  /** Which line it is, from 0. */
  line: number;
  /** As it was typed. */
  text: string;
  kind: HeadKind;
  /** As it will be written: without "remember to", its day or its time. */
  words: string;
  /** Things to buy, one each. */
  things?: string[];
  due?: string;
  time?: string;
  /** "every week", as a task repeats. */
  repeat?: string;
  project?: HeadPlace;
  person?: HeadPlace;
  /** Its project came from the heading above it. */
  under?: boolean;
  /** Nothing in it says what it is: kept as a note until somebody says. */
  sure: boolean;
  /** Whose it is, where that is somebody else. */
  owner?: string;
  /** Somebody no page is about yet, to be given one. */
  card?: { name: string; email?: string; phone?: string };
  /** Where it was read, and the sentence it came from: written under it. */
  from?: { title: string; quote?: string };
}

/** What a person said it is, over what was told from its words. null: none. */
export interface HeadSaid {
  kind?: HeadKind;
  project?: HeadPlace | null;
  person?: HeadPlace | null;
  due?: string | null;
  time?: string | null;
}

/** A line that only names what the lines after it are for. */
export interface HeadHeading {
  line: number;
  name: string;
  project?: HeadPlace;
  person?: HeadPlace;
}

const VERBS = new Set(
  ('accept add agree align apply approve arrange assemble assign attach audit back backup bake bank block book borrow bring build buy call cancel cash change charge chase check choose clean clear close collect come compare complete confirm connect contact cook copy count cover create cut decide decline defrost delete deliver deploy design develop discuss do document donate download draft draw drive drop edit email empty enrol enter escalate estimate exercise export extend fetch figure file fill finalise finalize find finish fix flash fold follow format forward freeze gather get give go grab grade hand hang hire hoover install interview invite invoice iron issue join keep learn leave lend list load lock lodge log look mail maintain make map mark measure meet mend merge migrate monitor mount move mow negotiate note notify nudge offer open order organise organize outline pack paint park patch pay phone photograph pick plan plant plug polish post practice practise prepare present press price print process procure program publish pull purchase push put quote raise read rebook record recycle redo refill refund register remove rename renew rent repair repaint replace reply report request research reserve reset resolve respond restart restock restore return review revise rewrite ring roll run sand save scan schedule scope seal search see sell send separate serve service set settle sew share ship shop shortlist show sign simplify sort speak spend split stain start stop store submit subscribe swap sweep swing switch take talk tell test text thank tidy top track train transcribe transfer translate trim try turn unblock unpack unsubscribe update upgrade upload use vacuum validate verify visit walk wash watch water wipe withdraw work wrap write').split(' '),
);
/** Words that are a verb and a thing alike: only a verb with what it is done to after them. */
const THINGS_TOO = new Set('back bank block book change charge clean copy cover design draft draw drive email exercise file fix flash format grade hand hire invoice iron issue list load lock log look mail map mark measure note offer open order pack paint park patch phone plan plant plug polish post practice present press price print process program quote record refund rent repair replace reply report request research reserve return review run sand scan schedule scope seal search service set share ship shop show sign sort start stop store support swap switch talk test text top track train transfer trim turn update upgrade use visit walk wash watch water wipe work wrap'.split(' '));
const LEAD = /^(?:(?:and|also|oh|plus|then|so|ok|okay|right|um|well|ps|p\.s\.)[,\s]+)*(?:(?:i|we)\s+)?(?:(?:really|still|just|probably)\s+)?(?:(?:need|have|got|want|ought|meant|supposed|remember|don['’]?t\s+forget|dont\s+forget|do\s+not\s+forget|make\s+sure|be\s+sure|try|reminder|remind\s+me)\s+(?:to|2)|(?:need|have)\s+gotta|gotta|must|should|(?:to[\s-]?do|task|action)\s*:|(?:can|could)\s+(?:you|we|i)\s+please|please|pls|let['’]?s|reminder\s*:)\s+(?:also\s+)?/i;
const REMEMBER = /^(?:remember|don['’]?t\s+forget|dont\s+forget)\s+/i;
const SAID: readonly [RegExp, HeadKind][] = [
  [/^(?:to[\s-]?do|task|action)\s*:\s*/i, 'task'],
  [/^(?:ideas?|thought)\s*[:–—-]\s*/i, 'idea'],
  [/^(?:question|q)\s*[:–—-]\s*/i, 'question'],
  [/^(?:buy|shopping|shop|groceries|shopping\s+list)\s*[:–—-]\s*/i, 'buy'],
  [/^(?:note|fyi|nb)\s*[:–—-]\s*/i, 'note'],
  [/^(?:event|appointment)\s*:\s*/i, 'event'],
];
const WAITING = /^(?:(?:i['’]?m|we['’]?re|im)\s+)?(?:still\s+)?(?:waiting\s+(?:on|for|to\s+hear)|(?:haven['’]?t|havent|hasn['’]?t|not)\s+(?:heard|got|received)|no\s+(?:word|reply|answer|response|news)\b)/i;
/** Not here yet, whoever it is with. */
const NOT_YET = /\b(?:(?:still\s+)?(?:hasn['’]?t|hasnt|haven['’]?t|havent)\s+(?:come|arrived|replied|sent|got|called|rung|texted|emailed|answered|paid|confirmed|turned|shown|been\s+(?:paid|sent|delivered))|still\s+(?:not|no|waiting|hasn['’]?t|haven['’]?t|to\s+come|owes?|outstanding)|not\s+(?:back|here|in|arrived|heard)\s+yet|yet\s+to\s+(?:hear|come|reply|arrive|send|confirm)|owes\s+(?:me|us)|on\s+(?:back)?order|waiting\s+(?:on|for)|(?:get|getting|come|coming|hear)\s+back\s+to\s+(?:me|us)|supposed\s+to\s+(?:send|come|arrive|call|ring|reply|get))\b/i;
const ASK = /^(?:ask|tell|remind|mention\s+to|check\s+with|talk\s+to|speak\s+(?:to|with)|chat\s+(?:to|with)|catch\s+up\s+with|let|thank|show|warn|see\s+if|find\s+out\s+from|nudge|bug|hassle)\s+/i;
/** "Ring Bill about", "text Omar if": the reaching is only how it is asked. */
const REACH = /^(?:call|ring|text|txt|msg|message|phone|email|chase|dm|ping|contact|check)\s+/i;
const TO_SAY = /\b(?:re|about|if|whether|to\s+(?:ask|say|see|tell|confirm|check)|that|when|what|why|how)\b:?/i;
const IDEA = /^(?:what\s+if|(?:how|what)\s+about|imagine|maybe|perhaps|wonder(?:ing)?\s+if|thinking\s+(?:about|of|we|i)|(?:we|i|you)\s+(?:could|might)\b|could\s+(?!you\b)|ideally\b|sooner\s+or\s+later\b|long\s+term\b|would\s+(?:love|be)\b|(?:it|that)(?:\s+|['’])(?:would|might|could|d)\s+be\b|wouldn['’]?t\s+it|one\s+day\b|someday\b|some\s+day\b)/i;
const IDEA_IN = /\b(?:someday|some\s+day|one\s+day|eventually|sooner\s+or\s+later|ideally|down\s+the\s+track|when\s+(?:i|we)\s+(?:have|get)\s+(?:the\s+)?(?:time|money)|would\s+be\s+(?:good|nice|cool|great|fun|lovely|amazing|awesome|handy)|could\s+(?:do|be|have|start|try|run|use|make|sell|turn|double|become|work\s+as)|might\s+(?:be\s+(?:good|nice|worth|fun)|try))\b/i;
const QUESTION = /^(?:(?:so|and|also|but|wait|hang\s+on)[,\s]+)?(?:(?:who|what|when|where|why|which|whose|how)(?:['’]?s)?\b(?!\s+(?:i|we)\s+(?:get|have|am|are)\b)|(?:is|are|was|were|does|did|has|am)\s+(?:i|we|you|it|he|she|they|the|there|this|that|these|those|anyone|anybody|someone|my|our|his|her|\p{L}+)\b|could\s+you\b|(?:do|can|should|will|would|have)\s+(?:i|we|you|it|he|she|they|people|kids|anyone|there|the\s+\w+\s+(?:be|get|have|need)|my|our)\b)/iu;
const QUESTION_END = /(?:,?\s+(?:or\s+not|or\s+what|or\s+nah|yeah|eh|hey|isn['’]?t\s+it|don['’]?t\s+they)|\bright)\s*$/i;
const EVENT = /\b(?:appointment|appt|dentist|doctor|doctors|gp|physio|optometrist|orthodontist|specialist|check[\s-]?up|haircut|hair\s+cut|barber|vet|meeting|mtg|meet|catch[\s-]?up|stand[\s-]?up|interview|lunch|dinner|breakfast|brunch|coffee|drinks|party|birthday|bday|\d+(?:st|nd|rd|th)|anniversary|wedding|funeral|christening|engagement|flight|flies|train|ferry|bus|concert|gig|show|movie|game|match|training|practice|rehearsal|recital|assembly|orientation|open\s+(?:day|home|house)|class|lesson|lecture|tutorial|tute|excursion|camp|carnival|swimming|soccer|footy|netball|cricket|ballet|parent[\s-]teacher|viewing|inspection|delivery|exam|test|quiz|placement|shift|webinar|workshop|conference|kick[\s-]?off|demo|presentation|walk[\s-]?through|site\s+visit|handover|settlement|auction|call\s+with|zoom|teams|agm|review|session|shoot|market|markets|bbq|barbecue|barbie|sleepover|picnic|pickup|pick[\s-]up|scan|ultrasound|blood\s+test|x-?ray|surgery|op|term|school|holidays?|closed|opens?|opening|starts?|begins|finishes|ends|coming|comes|arrives?|arriving|lands|leaves|visiting|visits?|staying|rsvp|roster)\b/i;
const OFF = /\b(?:cancelled|canceled|called\s+off|postponed|moved\s+to|rescheduled)\b/i;
const BUY = /^(?:buy|purchase|pick\s+up|grab|get(?:\s+(?:some|more))?|order\s+(?:more|some)|(?:we\s+|i\s+)?need(?:\s+(?:some|more))?|(?:we['’]?re\s+|were\s+|i['’]?m\s+)?(?:out\s+of|run(?:ning)?\s+(?:out\s+of|low\s+on)|low\s+on|almost\s+out\s+of|nearly\s+out\s+of)|we\s+have\s+no|no\s+more|more)\s+/i;
/** Never from a shop's shelf. */
const NOT_SHOP = /\b(?:tickets?|flights?|house|car|ute|domain|licen[cs]e|insurance|quote|appointment|help|approval|permission|sign[\s-]?off|answer)\b/i;
/** Bought every week in most houses, or off the shelf of a chemist, a hardware shop or a stationer. */
const GROCERY = new Set('milk egg bread butter cheese yoghurt yogurt cream coffee tea sugar flour rice pasta oats cereal weetbix muesli salt pepper oil olive vinegar honey jam vegemite peanut sauce tomato onion garlic potato carrot lettuce spinach broccoli cucumber capsicum mushroom pumpkin corn bean lentil chickpea hummus dip banana apple orange lemon lime berry strawberry blueberry grape mango avocado avo pear melon watermelon chicken beef mince lamb pork steak snag bacon ham sausage fish salmon tuna prawn tofu nut almond chocolate choc biscuit bikkie chip cracker lolly snack juice water soda beer wine ice nappy wipe formula dummy tissue toilet paper towel soap shampoo conditioner toothpaste toothbrush deodorant deodorizer moisturiser sunscreen razor detergent dishwashing dishwasher tablet powder bleach sponge glove bin bag foil cling battery bulb candle tape glue screw nail bolt plug silicone sandpaper sealant grout drill bit brush roller pen pencil texta highlighter notebook folder envelope stamp ink toner filter cup lid napkin straw serviette plate dog cat food litter pet vitamin panadol nurofen ibuprofen antihistamine bandaid bandage plaster basil parsley coriander ginger chilli tortilla wrap bagel roll noodle stock soup cake pizza fruit veg veggie veggies vegetable vegies meat seed potting mulch fertiliser hose sock undies hat repellent spray charger cable sd aa aaa'.split(' '));
/** Said about somebody: what comes straight after their name. */
const OF_THEM = /^(?:\s+(?:is|was|has|had|likes?|loves?|hates?|can['’]?t|cant|can|won['’]?t|wont|wants?|said|says|prefers?|does|doesn['’]?t|doesnt|did|didn['’]?t|will|works?|working|lives?|got|gets|started|starts|moved|moves|moving|always|never|only|usually|still|knows?|used|goes|went|drives?|plays?|just|also|really|reckons|thinks|mentioned|told|asked|takes|drinks|eats|studied|grew|speaks|has['’]?nt)\b|['’]?s\b)/i;
/** Names that are words as well: in small letters, only where a name must be. */
const WORDS_TOO = new Set('bill grace mark will may rose art dawn faith hope joy june april august jack rob sue pat drew chase grant frank nick max guy dale glen cliff heath ray rich gene jean dean earl duke chance ash ivy lily daisy poppy olive ruby amber jade pearl penny summer autumn violet hazel iris basil angel robin wren jay victor miles pierce ward wade reed clay forest hunter mason cooper baker cook miller sky star storm crystal destiny melody harmony honor merit bliss sunny misty sandy brook brooke'.split(' '));
/** Told of something that happened. */
const PAST = /^(?:(?:i|we|it|he|she|they)\s+)?(?:felt|was|were|had|went|saw|did|got|made|came|spent|met|left|said|told|found|lost|won|slept|ate|drank|ran|[\p{Ll}]{3,}ed)\b/iu;
/** Says how something is. */
const STATES = /\b(?:is|are|was|were|has|have|had|isn['’]?t|aren['’]?t|wasn['’]?t|takes|costs|closes|needs|means|goes|lives|works|sits|comes)\b/i;
/** Something still to be done to it, however it is said. */
const TO_DO = /\b(?:needs?\s+(?:to|a|an|new|more|\p{L}+ing|\p{L}+ed|doing|sorting|fixing|cleaning|washing|signing|redoing|replacing)|need\s+to|have\s+to|has\s+to|gotta|must|due|overdue|asap|before\s+(?:i|we|it|they)|wants?\s+(?:it|the|them|this)\b.*\bby)\b/iu;

const cap = (s: string): string => s.replace(/^(\p{Ll})/u, (c) => c.toLocaleUpperCase('en-AU'));
const single = (w: string): string => (/(?:ss|us|is)$/.test(w) ? w : w.replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/s$/, ''));
const tidyEnd = (s: string): string => s.replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim();

/** "milk, eggs and coffee filters": each thing on its own. */
export function thingsIn(words: string): string[] {
  return words
    .split(/\s*(?:,|;|\+|&|\band\b)\s*/i)
    .map((s) => tidyEnd(s.replace(/^(?:some|more|a|an|the|another)\s+/i, '').replace(/[.!]+$/, '')))
    .filter(Boolean)
    .map(cap);
}

/** A list of things, or one thing with a remark after it ("a tape measure, the 8m one has gone missing"). */
const shelf = (words: string): string[] => {
  const things = thingsIn(words);
  return things.length > 1 && !isThings(things) ? [cap(tidyEnd(words.replace(/^(?:some|more|a|an)\s+/i, '')))] : things;
};
/** Only names of things, each short: nothing done, nobody named, no day. */
const isThings = (things: readonly string[]): boolean => things.length > 0 && things.every((t) => t.split(' ').length <= 6 && !/[?:]/.test(t) && !/\b(?:to|from|for|with|about|at|by|is|are|was|has|needs?|who|that|quote|back)\b/i.test(t));
const isGrocery = (thing: string): boolean => thing.toLowerCase().split(/[\s-]+/).some((w) => GROCERY.has(single(w)));

/** The first word does something, to something. */
function isDone(words: string): boolean {
  const w = words.toLowerCase().match(/^[\p{L}'’-]+/u)?.[0].replace(/^re-?(?=\p{L}{4})/u, '') ?? '';
  const first = words.toLowerCase().match(/^[\p{L}'’-]+/u)?.[0] ?? '';
  const rest = words.slice(first.length).trim();
  if (!VERBS.has(w) && !VERBS.has(first)) return false;
  if (!THINGS_TOO.has(w) && !THINGS_TOO.has(first)) return true;
  // "Plan the opening", "Email Tom", "Book flights": something follows that can be done to. "Plan B is better": not.
  return /^(?:the|a|an|my|our|his|her|their|this|that|these|those|some|all|up|out|off|in|on|to|for|with|through|over|back|into|\p{Lu}|\d|[\p{Ll}]+(?:\s|$))/u.test(rest) && !/^\S+\s+(?:is|are|was|were|has|had|looks|seems)\b/i.test(rest) && !/^(?:is|are|was|were|has|had|looks|seems|will|needs)\b/i.test(rest);
}

/** Who a line names, in whatever letters it is typed: "ask priya", "tom's shoes". Not "gas bill", nor "mark the papers". */
function personIn(words: string, people: HeadContext['people']): (HeadPlace & { at: number; to: number }) | null {
  let best: (HeadPlace & { at: number; to: number; size: number }) | null = null;
  const shared = new Map<string, Set<string>>();
  for (const p of people) for (const n of p.names ?? []) shared.set(n.toLowerCase(), (shared.get(n.toLowerCase()) ?? new Set()).add(p.path ?? p.name));
  for (const p of people) {
    if (!p.path) continue;
    for (const name of new Set([p.name, ...(p.names ?? [])])) {
      // A first name two people have says neither.
      if (name.length < 3 || (shared.get(name.toLowerCase())?.size ?? 1) > 1) continue;
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu');
      for (const m of words.matchAll(re)) {
        const said = m[0];
        const before = words.slice(0, m.index);
        const after = words.slice(m.index + said.length);
        if (WORDS_TOO.has(said.toLowerCase()) && said[0] === said[0].toLocaleLowerCase('en-AU')) {
          const named = /\b(?:ask|tell|remind|text|txt|ring|call|email|msg|message|phone|chase|thank|let|see|meet|pay|give|show|warn|with|from|for|and|to|at|but|that|when|if|because|on)\s+$/i.test(before) || (!before.trim() && (OF_THEM.test(after) || /^\s+(?:to|and)\s/i.test(after)));
          if (!named || (/\bpay\s+$/i.test(before) && !/^\s+(?:back|for)\b/i.test(after))) continue;
        }
        const size = said.length * 100 - m.index;
        if (!best || size > best.size) best = { path: p.path, name: p.name, at: m.index, to: m.index + said.length, size };
      }
    }
  }
  return best && { path: best.path, name: best.name, at: best.at, to: best.to };
}

/** Said without a day, a time still to come is today's. */
const later = (time: string, now: Date): boolean => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) > now.getHours() * 60 + now.getMinutes();
/** A list with no word of buying in it: "cups lids napkins", "nappies size 5 not 4", "sunscreen, hats, bug spray". */
function isShop(things: readonly string[], words: string): boolean {
  if (/\b(?:needs?|is|are|was|were|has|have|had|in|on|at|from|to|about|because|too|not\s+(?:here|back|working)|broken|machine|leak\w*|smell\w*|order(?:ed)?)\b/i.test(words)) return false;
  const known = things.filter(isGrocery).length;
  if (things.length > 1) return known * 2 >= things.length && things.every((t) => t.split(' ').length <= 7);
  const said = words.split(/\s+/);
  return said.length <= 7 && (isGrocery(said[0]) || isGrocery(said.at(-1)!) || (said.length > 1 && isGrocery(said[1]) && said.length < 5));
}

/** What one line is. `under`: what the heading above it is for. `said`: what a person chose for it. */
export function sortLine(text: string, line: number, ctx: HeadContext, under?: HeadHeading, said: HeadSaid = {}): HeadItem {
  const typed = tidyEnd(text.replace(/^\s*(?:[-*+•]|\d{1,2}[.)])\s+/, '').replace(/^\[.?\]\s*/, ''));
  let words = typed;
  let kind: HeadKind | undefined;
  for (const [re, k] of SAID) if (re.test(words)) ((kind = k), (words = words.replace(re, '')));

  const homes = suggestFiling({ words, text: words, links: [...words.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1]), task: false }, { ...ctx, areas: [] });
  const foundProject = homes.find((h) => h.target.kind === 'project')?.target;
  const whom = personIn(words, ctx.people);
  const place = (t?: { path?: string; name: string } | null): HeadPlace | undefined => (t?.path ? { path: t.path, name: t.name } : undefined);
  const project = said.project === null ? undefined : said.project ?? place(foundProject) ?? under?.project;
  const person = said.person === null ? undefined : said.person ?? place(whom) ?? place(homes.find((h) => h.target.kind === 'person')?.target) ?? under?.person;

  const must = LEAD.test(words);
  // "Remember the dog bites" is told, "remember milk" and "remember call mum" are to do.
  const lead = words.replace(LEAD, '').replace(REMEMBER, '');
  const rep = repeatFromWords(lead);
  const repeat = rep.repeat ? /🔁\s*(.+)$/u.exec(rep.text)?.[1].trim() : undefined;
  const plain = repeat ? rep.text.replace(/\s*🔁\s*.*$/u, '') : lead;
  const eventful = EVENT.test(plain);
  const at = whenIn(plain, ctx.today, eventful);
  const time = said.time === null ? undefined : said.time ?? at.time;
  const bare = at.rest || plain;

  const buying = BUY.exec(words) ?? BUY.exec(plain);
  const explicit = /^(?:buy|purchase|(?:we['’]?re\s+|were\s+|i['’]?m\s+)?(?:out\s+of|(?:run(?:ning)?\s+)?low\s+on|run(?:ning)?\s+out))\b/i.test(buying?.[0] ?? '');
  const goods = buying ? whenIn((BUY.exec(words) ? words : plain).replace(BUY, ''), ctx.today).rest : bare;
  // "Pick up the kids", "get my coat": somebody's, not a shop's.
  const theirs = /^(?:the|my|our|his|her|their|your)\s/i.test(goods) || !!time || NOT_SHOP.test(goods);
  const things = shelf(goods);
  const first = whom && whom.at === 0 ? words.slice(whom.to) : null;
  const toWhom = !!person || /^\S+(?:\s+\S+)?\s+\p{Lu}/u.test(bare) || /^\S+\s+(?:\S+\s+)?(?:mum|dad|the\s+\p{L}+(?:er|or|ian|ist|lord|ord|ent))\b/iu.test(bare);
  // A clause of its own that says what to do: "too small, check sizes", "accounts - send the invoice".
  const clause = bare.split(/\s*(?:,|;|\s[-–—]\s)\s*/).slice(1).some((c) => isDone(c.replace(/^(?:so|then|and|just|pls|please)\s+/i, '')));
  let sure = true;
  if (!kind) {
    const doing = isDone(bare);
    if (WAITING.test(words)) kind = 'waiting';
    else if (/\?\s*$/.test(words)) kind = /^(?:what\s+if|(?:how|what)\s+about|maybe|imagine)\b/i.test(words) ? 'idea' : 'question';
    else if (IDEA.test(words) && !must) kind = 'idea';
    else if (first && /^\s+(?:says?|said|reckons?|promised|thinks)\s+(?:he|she|they|it)(?:['’]?ll|['’]?d|\s+will|\s+would)\b/i.test(first)) kind = 'waiting';
    else if ((ASK.test(bare) && toWhom) || /^(?:ask|tell|remind|check\s+with)\s/i.test(bare)) kind = 'ask';
    else if (REACH.test(bare) && person && (TO_SAY.test(bare) || /^(?:chase|check\s+with)\b/i.test(bare))) kind = 'ask';
    else if (first && /^\s+to\s+\p{L}/iu.test(first)) kind = 'ask';
    else if (NOT_YET.test(words) && !doing) kind = 'waiting';
    else if (QUESTION.test(words) || (QUESTION_END.test(words) && words.split(' ').length > 4)) kind = 'question';
    else if (explicit && !project && !at.due && !NOT_SHOP.test(goods)) kind = 'buy';
    else if (buying && !theirs && isThings(things) && !person && !project && !(at.due && !things.some(isGrocery))) kind = 'buy';
    else if (!must && !doing && !at.due && !time && !project && isShop(things, bare)) kind = 'buy';
    else if (OFF.test(words) && eventful) kind = 'note';
    else if (IDEA_IN.test(words) && !must && !at.due) kind = 'idea';
    // A long line that only mentions an hour ("the baker wants to start at 4 in the morning so the light has to") is not one.
    else if (time && (at.due || bare.split(' ').length < (eventful ? 11 : 6)) && !must && !(doing && !EVENT.test(bare.split(' ')[0]))) kind = 'event';
    // "Grace is off on the 4th", "Priya's on leave from the 7th": what is known of them.
    else if (first && /^(?:\s+is|\s+will\s+be|['’]?s)\s+(?:off|away|back|on\s+(?:annual\s+|sick\s+|long\s+service\s+)?(?:leave|holidays?)|out|overseas|interstate|not\s+in)\b/i.test(first)) kind = 'about';
    else if (at.due && eventful && !must && !doing && !at.by) kind = 'event';
    else if (first && OF_THEM.test(first) && !(at.due && eventful) && !/['’]s\s+(?:\p{L}+\s+){0,3}(?:due|needs?)\b/iu.test(words)) kind = 'about';
    else if (must || doing || repeat) kind = 'task';
    // "Bin night is Wednesday": told, not to do.
    else if (at.due) kind = PAST.test(bare) || (!at.by && !clause && /\b(?:is|was|are|were)\b/i.test(words) && !TO_DO.test(words)) ? 'note' : 'task';
    else if (clause || TO_DO.test(words)) ((kind = 'task'), (sure = clause || !STATES.test(bare)));
    else ((kind = 'note'), (sure = !!project || STATES.test(bare)));
  }
  if (said.kind) ((kind = said.kind), (sure = true));

  // What it says once its day and "remember to" are written another way; a note, a question and an idea keep every word.
  const due = said.due === null ? undefined : said.due ?? at.due ?? (time && (kind === 'event' || kind === 'task') && later(time, ctx.today) ? isoDay(ctx.today) : undefined);
  const kept = kind === 'ask' && !said.due && at.due && !at.by ? plain : kind === 'note' || kind === 'about' || kind === 'waiting' || kind === 'question' || kind === 'idea' ? words : bare;
  const own = kind === 'buy' ? things : undefined;
  return {
    line,
    text: typed,
    kind,
    words: cap(tidyEnd(kept)) || typed,
    ...(own ? { things: own } : {}),
    ...(due && kind !== 'note' && kind !== 'about' && kind !== 'question' && kind !== 'idea' && kind !== 'buy' ? { due } : {}),
    ...(time && (kind === 'event' || kind === 'task' || kind === 'ask') ? { time } : {}),
    ...(repeat && kind === 'task' ? { repeat } : {}),
    ...(project ? { project } : {}),
    ...(person ? { person } : {}),
    ...(!said.project && !foundProject && under?.project && project ? { under: true } : {}),
    sure,
  };
}

/** A line that is only the name of a project or a person, said as a heading: "Harbour cafe:", "# Harbour cafe". */
export function headingOf(text: string, line: number, ctx: HeadContext): HeadHeading | null {
  const m = /^\s*(?:#{1,6}\s+(.+?)|(.+?)\s*:)\s*$/.exec(text);
  const name = (m?.[1] ?? m?.[2] ?? '').replace(/:$/, '').trim();
  if (!name || name.split(' ').length > 8) return null;
  const [home] = suggestFiling({ words: name, text: name, links: [], task: false }, { ...ctx, areas: [] });
  const t = home?.target;
  if (!t?.path) return m?.[1] ? { line, name } : null;
  return { line, name: t.name, ...(t.kind === 'project' ? { project: { path: t.path, name: t.name } } : t.kind === 'person' ? { person: { path: t.path, name: t.name } } : {}) };
}

/** Everything typed, line by line. An empty line ends what a heading is for. */
export function sortHead(text: string, ctx: HeadContext, said: ReadonlyMap<number, HeadSaid> = new Map()): { items: HeadItem[]; headings: HeadHeading[] } {
  const items: HeadItem[] = [];
  const headings: HeadHeading[] = [];
  let under: HeadHeading | undefined;
  text.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return void (under = undefined);
    const h = said.has(i) ? null : headingOf(l, i, ctx);
    if (h) return void (headings.push(h), (under = h));
    if (tidyEnd(l)) items.push(sortLine(l, i, ctx, under, said.get(i)));
  });
  return { items, headings };
}

/** Words nobody would look for it by. */
export const isSmallWord = (w: string): boolean => STOP_WORDS.has(w.toLowerCase());
