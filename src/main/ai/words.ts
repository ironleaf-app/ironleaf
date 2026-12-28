// What a message plainly says, read on this computer: whether it asks for something to be done, is a bare go-ahead, or
// (in a reply) says a thing is done, only plans it, or hands a go-ahead back. Used for how much to look up before asking
// the model, and to send a reply back once when the facts say it isn't true yet. Never to decide what may be done.

/** Whether a message plainly asks for something to be done ("Remind me…", "Can you make…"), rather than asks a question. */
export function asksForJob(words: string): boolean {
  // Something to remember about them ("I like oat milk", "Always sign off as Sam").
  if (/^\W*(?:i (?:really )?(?:like|love|prefer|hate|don['’]t like|always|never)|always|never|from now on)\b/i.test(words)) return true;
  return /(?:^|[.!?\n]\s*|\b(?:and|then|please|now)\s+)(?:(?:ok(?:ay)?|hey|hi|yes|right|so|please|just|now)[,\s]+)*(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|i(?:['’]d like| want| need) you to\s+|let['’]?s\s+|go ahead and\s+)?(?:remind|add|create|make|save|set|change|edit|update|move|rename|delete|bin|tick|untick|mark|schedule|reschedule|put|log|record|archive|remember|forget|turn|export|convert|build|design|organi[sz]e|tidy|sort|lay out|chart|catch|bring|file|link|copy|start|set ?up|search the web|look up|google)\b/i.test(words.trim());
}

/** A bare go-ahead for what was last offered ("go do it", "yes", "make the changes"), not a new question. */
export function saysGo(asked: string): boolean {
  const t = asked.trim().toLowerCase().replace(/[.!…\s]+$/, '');
  if (!t || t.length > 60 || t.includes('?')) return false;
  const lead = '(?:(?:ok(?:ay)?|yes|yep|yeah|yup|sure|great|perfect|cool|right|good|alright|please)[,\\s]+)*';
  const core = '(?:go(?: ahead| for it| on| do it| and do it)?|(?:just )?do (?:it|that|them|all of (?:it|them)|the lot)|make (?:it|them|those|the changes?)|apply (?:it|them|those|the changes?)|proceed|please do|yes please|(?:fix|sort|add|save|send|change|update) (?:it|that|them|those|these)|all of (?:it|them)|ok(?:ay)?|yes|yep|yeah|sure)';
  const tail = '(?:[,\\s]+(?:please|now|then|thanks|mate|all of (?:it|them)))*';
  return new RegExp(`^${lead}${core}${tail}$`).test(t);
}

/** A short message that points at the answer before it ("add those as tasks", "do the first two", "save that as a note"):
 *  what it means is up there, and its own words find nothing in the notes. */
export function leansBack(asked: string): boolean {
  const t = asked.trim().toLowerCase();
  if (!t || t.length > 120) return false;
  if (saysGo(t)) return true;
  // "that" and "it" only as the thing itself, never as a joining word ("the note that…", "is it raining").
  const thing = /\b(?:those|these|them|both|the (?:first|second|third|last|other|rest|top)(?: (?:one|two|three|four|few|\d+))?|all (?:of (?:it|them|those|these)|\d+)|number \d+|(?:the )?lot)\b/;
  const verb = /\b(?:add|save|put|make|turn|do|fix|send|change|update|use|write|move|log|keep|shorten|draft|show|explain|link|set|remove|delete|undo|redo|include)\s+(?:that|it|this)\b/;
  return verb.test(t) || (thing.test(t) && (asksForJob(t) || /^(?:and |ok(?:ay)?,? |yes,? |just )*(?:do|fix|apply|use|go with|take|pick|skip|leave)\b/.test(t) || t.split(/\s+/).length <= 5));
}

/** Whether what is in a project's folder is what they asked to see, or to be caught up on. */
export function asksForFiles(words: string): boolean {
  return /\b(?:files?|(?<!\b(?:in|to|into) (?:its|the|that|this|their|my) )folders?|documents?|drawings?|pictures?|photos?|pdfs?|spreadsheets?|workbooks?|csvs?|chang(?:e[sd]?|ing) (?:since|in|lately)|what(?:['’]s| has| is) (?:in|new|changed)|catch (?:me )?up|up to date|on (?:this|my) (?:pc|computer))\b/i.test(words);
}

/** The projects under way in a few lines, sorted by how they are going, each line with its count. */
export function projectsByHealth(all: readonly { name: string; status: string; health: string }[], most = 24): string {
  const groups = new Map<string, string[]>();
  const order = ['off track', 'at risk', 'on track'];
  for (const p of all) {
    const status = p.status.trim().toLowerCase();
    const health = p.health.trim().toLowerCase();
    const resting = /^(?:on hold|paused|parked|someday|waiting)$/.test(status);
    const key = resting ? status : order.includes(health) ? health : status && status !== 'active' ? (status.length > 24 ? 'other' : status) : 'no health set';
    groups.set(key, [...(groups.get(key) ?? []), p.name]);
  }
  const place = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  let left = most;
  const lines = [...groups].sort((a, b) => place(a[0]) - place(b[0])).map(([key, names]) => {
    const shown = names.slice(0, Math.max(0, left));
    left -= shown.length;
    return `${key.charAt(0).toUpperCase()}${key.slice(1)} (${names.length})${shown.length ? `: ${shown.join('; ')}` : ''}${shown.length && shown.length < names.length ? ` and ${names.length - shown.length} more` : ''}`;
  });
  return `Projects not finished yet (${all.length}):\n${lines.join('\n')}`;
}

/** A reply that only says what it is about to do ("I'll set up each project properly"). A question back, or a summary of
 *  what was done, is an answer. */
export function announcesWork(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 700 || t.includes('?')) return false;
  // A reminder's promise ("I'll remind you on Friday…") is the answer, not work still to do.
  if (/\bi['’]ll\s+remind\s+you\b|\bi\s+will\s+remind\s+you\b/i.test(t)) return false;
  const intent = /(?:^|[.!:]\s+|\n)(?:(?:ok(?:ay)?|sure|great|right|alright|understood|got it)[,.!]?\s+)?(?:i['’]ll|i will|i['’]m going to|i am going to|let me|i['’]m now going to|i['’]ll now|next,? i['’]ll|now i['’]ll|now let me|going to)\s+(?:now\s+|next\s+|then\s+|first\s+|go\s+(?:and\s+|through\s+)?)?[a-z]+/i;
  if (!intent.test(t)) return false;
  // Words of a job already done ("I've set up 11 projects", "Done", "Here's…") make it a summary, not a plan.
  return !/\b(?:i['’]ve|i have|done|finished|here(?:['’]s| is| are)|set up \d+|made \d+)\b/i.test(t);
}

/** Words that say a thing was done ("I've set a reminder"). */
export function claimsWork(text: string): boolean {
  return /\b(?:i['’]ve|i have)\s+(?:now\s+|just\s+|also\s+)?(?:enhanced|improved|expanded|extended|built|pinned|arranged|rearranged|reorganised|tidied|rewritten|added|made|created|set|saved|updated|changed|moved|renamed|ticked|deleted|removed|put|logged|noted|scheduled|recorded|written|filed)\b|\bi(?:['’]ll| will) remind\b|^\W*(?:done|added|saved|created|updated|moved|reminder set)\b[.!,:]?/i.test(text);
}

/** A reply to a question that offers to look something up when it could have looked ("I can read it if you'd like"). */
export function offersToLook(reply: string): boolean {
  return /\b(?:i can|i could|i['’]d need to|want me to|would you like me to|do you want me to|shall i|should i|if you(?:['’]d)? (?:like|want),? i(?:['’]ll| can| could))\b[^.?!\n]{0,30}\b(?:look (?:for|at|in|up|through)|read|open|pull|search|dig|check (?:the|your|that|it|whether|if))\b/i.test(reply.slice(-600));
}

/** A reply that hands a go-ahead back ("say go and I'll…", "want me to…?"). */
export function asksAgain(reply: string): boolean {
  const end = reply.slice(-600).toLowerCase();
  return /\b(say (?:go|yes)|want me to|shall i|should i|would you like me to|do you want me|tell me (?:its|the|which|where)|let me know (?:if|which|where|its)|if you(?:['’]d)? like,? i|confirm (?:and|which|that))\b/.test(end);
}

const MONTH_AT = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** A day an answer calls late or past though it is still to come ("due 13 Dec, which is already past", on the 10th): that
 *  day as it is written, or ''. Only a day the words are said of directly; without a year it is the one nearest today. */
export function calledLateTooSoon(answer: string, now: Date): string {
  const text = answer.replace(/\s*\[{1,2}n?\d+\]{1,2}/g, '').replace(/[*_]/g, '');
  const late = /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:st|nd|rd|th)?\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\.?(?:,?\s+(\d{4}))?)\s*[,;:(–—-]?\s*(?:(?:which|that|and|so|it)\s+)*(?:it['’]s\s+|is\s+|has\s+|was\s+)?(?:already\s+|now\s+)*(?:past|passed|late|overdue|gone\s+by)(?=\s*(?:[.,;:)!]|$|(?:and|so|but|with)\b))/gm;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  for (const m of text.matchAll(late)) {
    const month = m[2] ? Number(m[2]) - 1 : months.indexOf((MONTH_AT.exec(m[5] ?? '')?.[0] ?? '').toLowerCase());
    const day = Number(m[3] ?? m[4]);
    const on = (year: number): number => Date.UTC(year, month, day);
    const year = m[1] ?? m[6];
    const at = year ? on(Number(year)) : [-1, 0, 1].map((n) => on(now.getFullYear() + n)).sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
    if (at > today) return m[1] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[4]} ${m[5]}${m[6] ? ` ${m[6]}` : ''}`;
  }
  return '';
}
