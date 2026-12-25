// Modules with a purpose (8.0 SPEC section D, 29 Oct 2026): every module page leads with what needs the person,
// in one order everywhere, and its numbers' words say where the figure comes from. Pure: no files, no Node, no DOM.

/** One thing that may need the person, as every module page orders it: its words and the day it falls. */
export interface AttentionItem {
  title: string;
  /** YYYY-MM-DD, or null when it has no day. */
  due: string | null;
  done?: boolean;
}

/** What needs the person first (8.0 section D): overdue first, most overdue first, then today, then what is
 *  coming up soonest first, then the rest by day, and things with no day last. Done things are left out.
 *  The order is stable, so two things due the same day keep the order they were given in. */
export function attentionOrder<T extends AttentionItem>(items: readonly T[], today: string): T[] {
  const rank = (due: string | null) => (due === null ? 3 : due < today ? 0 : due === today ? 1 : 2);
  return items
    .filter((i) => !i.done)
    .map((item, at) => ({ item, at }))
    .sort((a, b) => rank(a.item.due) - rank(b.item.due) || (a.item.due ?? '9999').localeCompare(b.item.due ?? '9999') || a.at - b.at)
    .map((x) => x.item);
}



// ── One builder per module kind (8.0 round 2): each module's own records in, its Needs-you cards out. ──────────────

