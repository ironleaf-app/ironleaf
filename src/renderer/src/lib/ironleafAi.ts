// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI as the window knows it (window.nv.ironleafAi, src/main/ironleaf-ai): one shared view read once and kept
// current by the main side's notices, for Settings › AI and Account and plan, the assistant panel and the voice panel; the
// warnings at 75, 90 and 100 per cent, each shown once; and read aloud (Ironleaf AI's voices with the plan, or this
// PC's own voice, which always works).
import { errorMessage } from './errors';
import { useSyncExternalStore } from 'react';
import { aiCan, warningWords, type IronleafAiView } from '../../../shared/ironleaf-ai';
import { plainText } from '../../../shared/plain-text';
import { openModal } from '../state/modals';
import { toast } from '../state/store';

let view: IronleafAiView | null = null;
let started = false;
const subs = new Set<() => void>();
const set = (v: IronleafAiView | null | undefined): IronleafAiView | null => {
  if (v && typeof v === 'object' && typeof v.status === 'string') {
    view = { ...v, told: Array.isArray(v.told) ? v.told : [] };
    subs.forEach((f) => f());
    warnOnce(view);
  }
  return view;
};

const api = () => (window.nv as { ironleafAi?: typeof window.nv.ironleafAi }).ironleafAi;

/** Reads the view once and follows its changes (any place that shows Ironleaf AI calls this, or the hook). */
export function startIronleafAi(): void {
  if (started || !api()) return;
  started = true;
  void Promise.resolve(api()!.view()).then(set, () => undefined);
  window.nv.on.ironleafAiChanged?.(set);
}

export function useIronleafAi(): IronleafAiView | null {
  startIronleafAi();
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => view,
  );
}

export const ironleafAiView = (): IronleafAiView | null => view;

/** Each warning once: shown, then the main side keeps that it was (and none below it come after). */
let warning = 0;
function warnOnce(v: IronleafAiView): void {
  if (!v.warn || !v.usage || warning >= v.warn) return;
  warning = v.warn;
  toast(warningWords(v.warn, v.usage), v.warn === 100 ? { label: 'Top up', run: () => void topUp() } : { label: 'See usage', run: openUsage }, 12_000);
  void Promise.resolve(api()?.ackWarning(v.warn)).then(set, () => undefined);
}

export const openUsage = (): void => openModal({ kind: 'settings', section: 'account' });

export async function topUp(): Promise<void> {
  try {
    await api()?.topup();
    toast('The top-up opens in your browser. Your meter updates once it’s paid.');
  } catch (err) {
    toast(errorMessage(err));
  }
}

export async function openSite(page: 'pricing' | 'billing'): Promise<void> {
  try {
    await api()?.site(page);
  } catch {
    toast('That page couldn’t be opened. Try again in a moment.');
  }
}

/** A place has said once what the plans add: never again. */
export function markTold(place: string): void {
  if (view?.told.includes(place)) return;
  if (view) set({ ...view, told: [...view.told, place] });
  void Promise.resolve(api()?.told(place)).then(set, () => undefined);
}

export async function setReadAloudMode(mode: 'ironleaf' | 'pc'): Promise<void> {
  set(await api()?.setReadAloud(mode));
}

export async function refreshIronleafAi(): Promise<void> {
  set(await api()?.refresh());
}

// ── Read aloud ──────────────────────────────────────────────────────────────────────────────────────────────────────

let playing: { stop(): void } | null = null;
const readers = new Set<() => void>();
export const isReading = (): boolean => !!playing;
export function onReadingChange(fn: () => void): () => void {
  readers.add(fn);
  return () => readers.delete(fn);
}
const changed = () => readers.forEach((f) => f());

/** The words to read: front matter and Markdown marks gone, line breaks kept as pauses. */
export function readableText(markdown: string): string {
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n?/, '');
  return body
    .split(/\n{2,}/)
    .map((p) => plainText(p))
    .filter(Boolean)
    .join('\n\n');
}

/** Reads words aloud (or stops what is being read). Ironleaf AI's voice with the plan, this PC's voice otherwise. */
export async function readAloud(text: string): Promise<void> {
  if (playing) {
    playing.stop();
    return;
  }
  const words = text.trim();
  if (!words) {
    toast('There’s nothing to read aloud here. Select some words, or open a note.');
    return;
  }
  if (aiCan(view, 'speak') && view?.readAloud !== 'pc') {
    toast('Getting the voice ready…', undefined, 3000);
    const r = await api()!.speak(words);
    if ('error' in r) {
      toast(r.error, r.next === 'topup' ? { label: 'Top up', run: () => void topUp() } : { label: 'Read with this PC’s voice', run: () => void readOnPc(words) }, 9000);
      return;
    }
    const url = URL.createObjectURL(new Blob([r.audio as BlobPart], { type: r.mime || 'audio/wav' }));
    const audio = new Audio(url);
    const end = () => {
      URL.revokeObjectURL(url);
      if (playing?.stop === stop) playing = null;
      changed();
    };
    const stop = () => {
      audio.pause();
      end();
    };
    audio.onended = end;
    audio.onerror = () => {
      end();
      toast('The voice couldn’t be played on this PC.');
    };
    playing = { stop };
    changed();
    await audio.play().catch(() => end());
    return;
  }
  await readOnPc(words);
}

/** How many voices this PC has. The list comes a moment after it is first asked for. */
const voices = (): Promise<number> =>
  new Promise((ok) => {
    const n = () => speechSynthesis.getVoices().length;
    if (n()) return ok(n());
    const late = setTimeout(() => ok(n()), 700);
    speechSynthesis.addEventListener('voiceschanged', () => (clearTimeout(late), ok(n())), { once: true });
  });

/** This PC's own voice, never metered. Some PCs have none. */
async function readOnPc(words: string): Promise<void> {
  if (typeof speechSynthesis === 'undefined' || !(await voices())) {
    toast('This PC has no voice to read with. Add one in its own speech settings.');
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(words.slice(0, 32_000));
  u.lang = 'en-AU';
  const stop = () => {
    speechSynthesis.cancel();
    if (playing?.stop === stop) playing = null;
    changed();
  };
  u.onend = stop;
  u.onerror = stop;
  playing = { stop };
  changed();
  speechSynthesis.speak(u);
}

/** Read aloud where the person is: the words selected (in the editor or the reading view), else the whole note. */
export async function readAloudHere(path: string | undefined, view: { state: { selection: { main: { from: number; to: number } }; sliceDoc(from: number, to: number): string } } | null, noteText: string | undefined): Promise<void> {
  if (isReading()) return readAloud('');
  const sel = view ? view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to) : (window.getSelection()?.toString() ?? '');
  const words = sel.trim() ? readableText(sel) : path && noteText !== undefined ? readableText(noteText) : '';
  await readAloud(words);
}
