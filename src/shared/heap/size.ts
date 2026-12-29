/** A paste worth reading: long enough to hold more than somebody can take in at a glance. */
export const isHeap = (text: string): boolean => text.length < 200_000 && (text.trim().match(/\S+/g)?.length ?? 0) >= 60;
