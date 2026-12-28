// SPDX-License-Identifier: AGPL-3.0-or-later
// A note shared by a link. It is locked on this PC before it goes up, and the key travels only in the link, so nobody
// else can open it. A link ends by itself, can have a passcode, and can let its reader leave comments, which come back
// into the note from here.

import { useEffect, useState } from 'react';
import { isPrivatePath } from '../../../shared/private';
import { SHARE_ERROR_CODES, SHARE_EXPIRY_OPTIONS, type ShareExpiryDays, type ShareLinkRecord } from '../../../shared/share-link';
import { plural } from '../../../shared/words';
import { Btn, Field, Part, PickOne, Row, Rows, Tick } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { loadComments } from '../state/comments';
import { showError, toast } from '../state/store';

/** Why a link can't be made, when it is the plan or signing in: said in place of the form. */
function stopped(err: unknown): { title: string; say: string; ok: string } | null {
  const raw = `${(err as { code?: unknown } | null)?.code ?? ''} ${errorMessage(err)}`;
  const is = (code: string) => raw.includes(code);
  if (is(SHARE_ERROR_CODES.commentsRequirePlus)) return { title: 'Comments come with Plus', say: 'Make the link without comments, or have a look at the plans.', ok: 'See the plans' };
  if (is(SHARE_ERROR_CODES.limitReached)) return { title: 'That is as many links as your plan has', say: 'Stop sharing an older one, or have a look at the plans.', ok: 'See the plans' };
  if (is(SHARE_ERROR_CODES.requiresPaidPlan) || /paid.*plan/i.test(raw)) return { title: 'Links come with a paid plan', say: 'Everything else about the note works without one.', ok: 'See the plans' };
  if (is(SHARE_ERROR_CODES.notSignedIn) || /sign in/i.test(raw)) return { title: 'Sign in to share by link', say: 'Links are kept with your Ironleaf account, so you can end them from any PC.', ok: 'Sign in' };
  return null;
}
const until = (iso: string) => (Number.isNaN(Date.parse(iso)) ? 'Until you stop it' : `Until ${new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}`);
const copy = (words: string, what = 'link') => navigator.clipboard.writeText(words).then(() => toast(`The ${what} is copied.`), () => toast(`The ${what} couldn’t be copied. Select it and copy it yourself.`));

export function ShareLinkDialog({ path, title, markdown, onClose }: { path: string; title: string; markdown: string; onClose(): void }) {
  const [comments, setComments] = useState(true);
  const [days, setDays] = useState<ShareExpiryDays>(30);
  const [passcode, setPasscode] = useState('');
  const [made, setMade] = useState('');
  const [links, setLinks] = useState<ShareLinkRecord[]>([]);
  const [stop, setStop] = useState<ReturnType<typeof stopped>>(null);
  const secret = isPrivatePath(path);
  useEffect(() => {
    if (!secret) window.nv.shares.list(path).then((l) => setLinks(l.filter((x) => !x.revokedAt)), (err) => setStop(stopped(err)));
  }, [path, secret]);

  if (secret) return <Ask title="A private note stays on this PC" say="It can’t be shared by link. Copy what you want to share into another note." onClose={onClose} />;
  if (stop) return <Ask title={stop.title} say={stop.say} ok={stop.ok} no="Not now" onGo={() => (onClose(), A.openSettings('account'))} onClose={onClose} />;

  const make = async () => {
    try {
      const r = await window.nv.shares.create({ notePath: path, title, markdown, allowComments: comments, expiryDays: days, ...(passcode.trim() ? { passcode: passcode.trim() } : {}) });
      setMade(r.url);
      setLinks((l) => [r.share, ...l.filter((x) => x.token !== r.share.token)]);
      void copy(r.url);
    } catch (err) {
      const why = stopped(err);
      if (!why) throw err;
      setStop(why);
    }
  };
  const end = (l: ShareLinkRecord) => void window.nv.shares.revoke(l.id || l.token).then(() => {
    setLinks((all) => all.filter((x) => x !== l));
    if (made.includes(`/s/${encodeURIComponent(l.token)}#`)) setMade('');
    toast('That link no longer opens.');
  }, showError);
  const bring = (l: ShareLinkRecord) => void window.nv.shares.syncComments({ id: l.id, token: l.token, notePath: path }).then(async (r) => {
    await loadComments(path);
    toast(r.added ? `${plural(r.added, 'comment')} brought into the note.` : 'No new comments.');
  }, showError);
  return (
    <Ask title={made ? 'The link is copied' : `Share “${title}” by link?`} say={made ? 'Paste it to whoever should read it. Only the link opens it.' : 'Whoever has the link can read the note as it is now. It is locked before it leaves this PC, and only the link opens it.'} ok={made ? undefined : 'Make the link'} onGo={make} more={made && <Btn kind="quiet" onClick={() => (setMade(''), setPasscode(''))}>Make another</Btn>} onClose={onClose}>
      {made ? (
        <>
          <p className="sl-chosen"><input className="d-box" readOnly value={made} aria-label="The link" onFocus={(e) => e.currentTarget.select()} /><Btn onClick={() => void copy(made)}>Copy it again</Btn></p>
          {passcode.trim() && (
            <Field name="It asks for this passcode. Send it another way, such as a text.">
              <span className="sl-chosen"><input className="d-box" readOnly value={passcode.trim()} aria-label="The passcode" onFocus={(e) => e.currentTarget.select()} /><Btn onClick={() => void copy(passcode.trim(), 'passcode')}>Copy the passcode</Btn></span>
            </Field>
          )}
        </>
      ) : (
        <>
          <div className="d-bar"><span className="d-said">It ends after</span><PickOne name="It ends after" value={String(days)} onChange={(d) => setDays(Number(d) as ShareExpiryDays)} of={SHARE_EXPIRY_OPTIONS.map((d) => ({ id: String(d), label: `${d} days` }))} /></div>
          <label className="sl-tick"><Tick on={comments} name="Let them leave comments" onChange={setComments} /><span>Let them leave comments</span></label>
          <Field name="A passcode as well, if you like"><input className="d-box" value={passcode} maxLength={128} autoComplete="off" spellCheck={false} onChange={(e) => setPasscode(e.target.value)} /></Field>
        </>
      )}
      {links.length > 0 && (
        <Part name="Links to this note" count={links.length}>
          <Rows name="Links to this note">
            {links.map((l) => (
              <Row
                key={l.token}
                name={until(l.expiresAt)}
                facts={[l.allowComments && 'Comments', l.hasPasscode && 'Passcode', l.viewCount && `Opened ${l.viewCount === 1 ? 'once' : `${l.viewCount} times`}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
                acts={<Btn kind="danger" onClick={() => end(l)}>Stop sharing</Btn>}
                menu={() => [
                  { label: 'Copy the link', icon: 'copy', disabled: !l.url, run: () => void copy(l.url!) },
                  { label: 'Bring in new comments', icon: 'download', disabled: !l.allowComments, run: () => bring(l) },
                  { separator: true },
                  { label: 'Stop sharing', icon: 'close', danger: true, run: () => end(l) },
                ]}
              />
            ))}
          </Rows>
        </Part>
      )}
    </Ask>
  );
}
