// Where a message is written: @ offers people, [[ offers notes, files are dropped, pasted or picked. Enter sends.

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { TeamsMemberView } from '../../../../../main/teams/view';
import { formatFileSize, isImageMime, MAX_CHANNEL_ATTACHMENT_BYTES } from '../../../../../shared/team-huddles';
import { pastedPictureName } from '../../../lib/attach';
import { isEnterKey } from '../../../lib/enterKey';
import { errorMessage } from '../../../lib/errors';
import { showError, toast, useApp } from '../../../state/store';
import { Btn, Tool } from '../../kit/parts';
import { applyComposerAutocomplete, detectComposerAutocomplete, type ComposerTrigger } from './talk';

export interface Waiting {
  file: File;
  name: string;
  mime: string;
}

/** Files on their way into a message. Empty and very big ones are said, not sent. */
export function takeFiles(files: Iterable<File>): Waiting[] {
  const out: Waiting[] = [];
  for (const file of files) {
    if (!file.size) toast(`${file.name || 'That file'} is empty.`);
    else if (file.size > MAX_CHANNEL_ATTACHMENT_BYTES) toast(`${file.name || 'That file'} is bigger than 25 MB.`);
    else {
      const mime = file.type || 'application/octet-stream';
      const pasted = mime.startsWith('image/') && (!file.name || file.name === 'image.png' || file.name === 'blob');
      out.push({ file, mime, name: pasted ? pastedPictureName(mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png') : file.name || 'attachment' });
    }
  }
  return out;
}

function Picture({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" /> : null;
}

interface Offer {
  id: string;
  label: string;
  value: string;
  say: string;
}

export function Composer({ to, members, files, onFiles, onSend, autoFocus, begun = '', onWords }: { to: string; members: readonly TeamsMemberView[]; files?: Waiting[]; onFiles?(next: Waiting[]): void; onSend(body: string): Promise<void>; autoFocus?: boolean; /** What was half written here before. */ begun?: string; onWords?(words: string): void }) {
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const own = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(begun);
  const [trigger, setTrigger] = useState<ComposerTrigger | null>(null);
  const [at, setAt] = useState(0);
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState('');

  const q = trigger?.query.trim().toLowerCase() ?? '';
  const nameOf = (m: { name?: string | null; email?: string }) => (m.name || m.email || '').trim();
  const offers: Offer[] = !trigger ? []
    : trigger.kind === 'mention'
      ? [
          ...members.map((m) => ({ id: m.accountId, label: nameOf(m), value: nameOf(m), say: m.email })),
          ...notes.filter((n) => String(n.props?.type ?? '').toLowerCase() === 'person').map((n) => ({ id: n.path, label: n.label || n.title, value: n.label || n.title, say: 'In your people' })),
        ].filter((o, i, all) => o.label && o.label.toLowerCase().includes(q) && all.findIndex((x) => x.label.toLowerCase() === o.label.toLowerCase()) === i).slice(0, 8)
      : notes.filter((n) => !q || n.path.toLowerCase().includes(q) || (n.label || n.title).toLowerCase().includes(q)).slice(0, 8)
          .map((n) => ({ id: n.path, label: n.label || n.title, value: n.path.replace(/\.md$/i, ''), say: n.path.split('/').slice(0, -1).join(' / ') }));

  const write = (words: string) => {
    setDraft(words);
    onWords?.(words);
  };
  const type = (el: HTMLTextAreaElement) => {
    write(el.value);
    setTrigger(detectComposerAutocomplete(el.value, el.selectionStart));
    setAt(0);
  };
  const take = (o: Offer) => {
    const next = applyComposerAutocomplete(draft, trigger!, o.value);
    write(next.text);
    setTrigger(null);
    requestAnimationFrame(() => {
      own.current?.focus();
      own.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  const send = async () => {
    const body = draft.trim();
    if (sending || (!body && !files?.length)) return;
    setSending(true);
    setWrong('');
    write('');
    try {
      await onSend(body);
    } catch (err) {
      // It comes back, in front of anything written since. Why is said here, or wherever they have gone to.
      write([body, own.current?.value].filter(Boolean).join('\n'));
      if (own.current) setWrong(errorMessage(err));
      else showError(err);
    }
    setSending(false);
  };
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (offers.length) {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step) {
        e.preventDefault();
        return setAt((at + step + offers.length) % offers.length);
      }
      if (e.key === 'Tab' || (isEnterKey(e) && !e.shiftKey)) {
        e.preventDefault();
        return take(offers[at]!);
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        return setTrigger(null);
      }
    }
    if (isEnterKey(e) && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };
  const paste = (e: ClipboardEvent) => {
    if (!onFiles || !e.clipboardData.files.length) return;
    e.preventDefault();
    onFiles([...(files ?? []), ...takeFiles(e.clipboardData.files)]);
  };

  return (
    <div className="tm-write">
      {offers.length > 0 && (
        <ul className="tm-offers" role="listbox" aria-label={trigger!.kind === 'mention' ? 'People' : 'Notes'}>
          {offers.map((o, i) => (
            <li key={o.id} id={`tm-offer-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => take(o)} onPointerMove={() => setAt(i)}>
              <b>{o.label}</b>
              <small>{o.say}</small>
            </li>
          ))}
        </ul>
      )}
      {!!files?.length && (
        <ul className="tm-taken" aria-label="Files to send">
          {files.map((f, i) => (
            <li key={i}>
              {isImageMime(f.mime, f.name) && <Picture file={f.file} />}
              <span>{f.name}<small>{formatFileSize(f.file.size)}</small></span>
              <Tool icon="close" size={13} name={`Leave out ${f.name}`} onClick={() => onFiles!(files.filter((x) => x !== f))} />
            </li>
          ))}
        </ul>
      )}
      {wrong && (draft || !!files?.length) && <p className="tm-wrong" role="alert">{wrong}</p>}
      <div className="tm-write-in">
        {onFiles && (
          <>
            <input ref={pick} type="file" multiple hidden onChange={(e) => {
              onFiles([...(files ?? []), ...takeFiles(e.target.files ?? [])]);
              e.target.value = '';
            }} />
            <Tool icon="paperclip" name="Add a file" disabled={!canEdit} onClick={() => pick.current?.click()} />
          </>
        )}
        <textarea
          ref={own}
          className="d-box"
          rows={1}
          autoFocus={autoFocus}
          value={draft}
          placeholder={to}
          aria-label={to}
          aria-autocomplete="list"
          aria-activedescendant={offers.length ? `tm-offer-${at}` : undefined}
          disabled={!canEdit}
          onChange={(e) => type(e.target)}
          onSelect={(e) => draft && setTrigger(detectComposerAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart))}
          onBlur={() => setTrigger(null)}
          onKeyDown={keys}
          onPaste={paste}
        />
        <Btn kind="main" disabled={!canEdit || sending || (!draft.trim() && !files?.length)} onClick={() => void send()}>{sending ? 'Sending' : 'Send'}</Btn>
      </div>
    </div>
  );
}
