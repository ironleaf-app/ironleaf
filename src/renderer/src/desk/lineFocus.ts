// Asking for the line from anywhere (Ctrl+K, a button on an empty sheet), without loading it.

type Ask = (text?: string, find?: boolean) => void;
const asks = new Set<Ask>();

/** The line takes the keys, with these words in it if any are given. `find`: it opens things by name even over a chat. */
export function focusLine(text?: string, find = false): void {
  for (const fn of asks) fn(text, find);
}
export function onLineAsked(fn: Ask): () => void {
  asks.add(fn);
  return () => void asks.delete(fn);
}
