// Resting on a link shows the note it leads to (or that heading, picture or page of a PDF) on a small sheet, which stays
// while the pointer is on it and can be opened from there. Escape puts it away. Of a private note only the name shows,
// never a word of it. With previews switched off in Settings, holding Ctrl over a link still shows one.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { bytesWords } from '../../../shared/agent-files';
import { stripRepeatHeading } from '../../../shared/notes-list';
import { parsePdfAnchor } from '../../../shared/pdf-highlights';
import { isPrivatePath } from '../../../shared/private';
import { Tool, Word } from '../desk/kit/parts';
import { saidTitle } from '../desk/work/notes';
import type { Meaning } from '../../../shared/noticed/find/short';
import { watchShortForms } from '../parts/find/short';
import { openAtLine } from '../state/actions';
import { called } from '../desk/sheets/places/parts';
import { some } from '../desk/sheets/today/say';
import { saidName } from '../lib/fileNames';
import { hydrate } from '../lib/hydrate';
import { renderMarkdown, sectionOf, wikilinkFromClick } from '../lib/markdownRender';
import { fileUrl, isImage, isPdf, resolveAny, resolveNote } from '../lib/resolve';
import { minPopupTop } from '../lib/windowButtons';
import { docs } from '../state/docs';
import { getState, prefs } from '../state/store';
import { pagePicture } from '../views/pdf/pdfDoc';
import { kindWords } from '../views/project/fileModel';

interface HoverState {
  target: string;
  from?: string;
  rect: DOMRect;
  /** The target is a short form in the words, and this is what the notes say it means. */
  means?: readonly Meaning[];
}

let current: HoverState | null = null;
let showTimer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

const close = () => {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  current = null;
  emit();
};

/** Put away when the page changes: a sheet about the old page's link never covers what is read now. */
export const closeHover = close;

/** Shows what a link under the pointer leads to, after a short wait, so passing over links shows nothing. `held`: Ctrl is
 *  down, which asks for one even with previews switched off. */
export function hoverLink(target: string, anchor: HTMLElement, from?: string, delay = 350, held = false): void {
  if (!prefs().hoverPreview && !held) return;
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  const leave = () => {
    clearTimeout(showTimer);
    hideTimer = setTimeout(close, 300);
    anchor.removeEventListener('mouseleave', leave);
  };
  anchor.addEventListener('mouseleave', leave);
  showTimer = setTimeout(() => {
    current = { target, from, rect: anchor.getBoundingClientRect() };
    emit();
  }, delay);
}

/** What a short form stands for, on the same sheet. */
const showMeaning = (target: string, means: readonly Meaning[], rect: DOMRect): void => { clearTimeout(showTimer); clearTimeout(hideTimer); current = { target, means, rect }; emit(); };
const leaveMeaning = (): void => { hideTimer = setTimeout(close, 300); };

/** What is known of where a link leads: drawn (`html`, `picture`) or said in a line. */
interface Look {
  name: string;
  html?: string;
  picture?: string;
  say?: string;
  /** Nothing is there to open yet. */
  missing?: boolean;
  means?: readonly Meaning[];
}

const nameOf = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');

async function lookAt({ target, from, means }: HoverState, show: (look: Look) => void): Promise<void> {
  if (means) return show({ name: target, means, missing: true });
  const cut = target.indexOf('#');
  const name = cut < 0 ? target : target.slice(0, cut);
  const part = cut < 0 ? '' : target.slice(cut + 1);
  // As pressing it does: a note of that name is meant even when the link isn't exact, and of several one is chosen.
  const near = getState().notes.filter((n) => n.title.toLowerCase() === name.trim().toLowerCase());
  const path = name ? resolveAny(name, from) ?? (near.length === 1 ? near[0].path : null) : from;
  // Private notes aren't listed, so the link itself says where it leads.
  if (isPrivatePath(name) || isPrivatePath(path)) return show({ name: nameOf(name || path || ''), say: 'A private note. Open it to read it.' });
  if (!path) return show({ name, say: near.length ? `${some(near.length, 'note has', 'notes have', true)} this name. Press the link to choose one.` : /\.(?!md$)[a-z0-9]{2,5}$/i.test(name) ? 'It isn’t among your notes.' : 'Not written yet. Press the link to start it.', missing: true });
  if (isImage(path)) return show({ name: nameOf(path), picture: fileUrl(path) });
  if (isPdf(path)) {
    const page = parsePdfAnchor(part).page ?? 1;
    show({ name: saidName(path.split('/').pop()!), say: `Page ${page}` });
    const drawn = await pagePicture(path, page, 420);
    return show({ name: saidName(path.split('/').pop()!), say: drawn ? `Page ${page}` : `Page ${page} can’t be shown.`, picture: drawn?.url });
  }
  const note = resolveNote(name, from) ?? path;
  // Any other file is said by what it is and how large, never as a note with nothing in it.
  if (!/\.md$/i.test(note)) {
    const file = getState().files.find((f) => f.rel === note);
    return show({ name: saidName(note.split('/').pop()!), say: `${kindWords(note.split('.').pop() ?? '')}${file ? `, ${bytesWords(file.size)}` : ''}. Press the link to open it here.` });
  }
  const text = docs.text(note) ?? (await window.nv.notes.read(note).catch(() => ''));
  // The sheet says the note's name already, so a first heading that only repeats it is left out; a heading that was
  // asked for is where its own part starts.
  const words = (part && sectionOf(text, part)) || stripRepeatHeading(text, nameOf(note));
  show({ name: called(nameOf(note)), html: renderMarkdown(words.slice(0, 20_000), { from: note }), say: words.trim() ? undefined : 'Nothing is written in it yet.' });
}

export function HoverHost({ onOpen }: { onOpen(target: string, from: string | undefined, newTab: boolean): void }) {
  const state = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
  const body = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<Look | null>(null);
  useEffect(() => watchShortForms(showMeaning, leaveMeaning), []);

  useEffect(() => {
    if (!state) return;
    // Escape puts the sheet away and does nothing else, wherever the keys are.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    let live = true;
    void lookAt(state, (next) => live && setLook(next));
    window.addEventListener('keydown', onKey, true);
    return () => {
      live = false;
      setLook(null);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [state]);
  useEffect(() => {
    if (look?.html && body.current) void hydrate(body.current, 1);
  }, [look?.html]);

  if (!state || !look) return null;
  const { rect, target, from } = state;
  const open = (to: string, e: { ctrlKey: boolean; metaKey: boolean }, tab = e.ctrlKey || e.metaKey) => (onOpen(to, from, tab), close());
  const wide = look.means ? 340 : 440;
  const under = rect.bottom + 8 + 320 < window.innerHeight;
  return (
    <aside
      className="rd-look"
      role="dialog"
      aria-label={look.means ? `What “${look.name}” stands for` : `What “${look.name}” says`}
      style={{ width: wide, left: Math.max(8, Math.min(rect.left, window.innerWidth - wide - 8)), ...(under ? { top: Math.max(minPopupTop(), rect.bottom + 6) } : { bottom: window.innerHeight - rect.top + 6 }) }}
      // Every move, not only the first: a quick one jumps from the link to the sheet, and is told of leaving last.
      onMouseMove={() => clearTimeout(hideTimer)}
      onMouseLeave={() => void (hideTimer = setTimeout(close, 200))}
    >
      <header>
        {look.missing ? <b>{look.name}</b> : <button type="button" title="Open it" onClick={(e) => open(target, e)}>{look.name}</button>}
        {!look.missing && <Tool icon="newTab" name="Open in a new tab" onClick={(e) => open(target, e, true)} />}
      </header>
      {(look.html || look.picture) && (
        <div className="d-scroll">
          {look.picture && <img src={look.picture} alt={look.say ?? ''} />}
          {look.html && (
            <div
              ref={body}
              className="markdown"
              onClick={(e) => {
                const to = wikilinkFromClick(e);
                if (to === null) return;
                e.preventDefault();
                open(to, e);
              }}
              // Raw HTML in a note is never read as HTML (lib/markdownRender.ts).
              dangerouslySetInnerHTML={{ __html: look.html }}
            />
          )}
        </div>
      )}
      {look.say && <p className="d-said">{look.say}</p>}
      {look.means?.map((m) => <p key={m.from.path + m.means}>{m.means.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'))}<small>Written in <Word onClick={() => (close(), void openAtLine(m.from.path, m.from.line ?? 0, 'current'))}>{saidTitle(m.from.title)}</Word></small></p>)}
    </aside>
  );
}
