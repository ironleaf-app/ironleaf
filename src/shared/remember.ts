// Words worked out once and kept: the same names, titles and lines are read again after every change to any note, so what
// they come to is remembered rather than worked out again. It holds the last few thousand and lets the rest go.

/** `fn` for words, remembering its last `most` answers or so (twice that at the fullest). Never for one that changes with the day. */
export function remember<T>(fn: (words: string) => T, most = 12_000, longest = 400): (words: string) => T {
  let now = new Map<string, T>();
  let before = new Map<string, T>();
  return (words) => {
    if (words.length > longest) return fn(words);
    let had = now.get(words);
    if (had !== undefined) return had;
    had = before.get(words) ?? fn(words);
    if (now.size >= most) {
      before = now;
      now = new Map();
    }
    now.set(words, had);
    return had;
  };
}
