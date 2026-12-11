// SPDX-License-Identifier: AGPL-3.0-or-later
// Designed After-Meeting result & Minutes:
// - When a meeting only has a raw transcript (no summary/decisions/actions yet): shows the clean "Make the minutes" card.
// - Once notes or minutes are made: immediately presents the designed result AT THE TOP of the meeting:
//   speaker talk-time breakdown with avatars, summary, figures & dates mentioned (each linked to its exact moment),
//   one-press Follow-up email draft, Print/PDF minutes, Next meeting, plus word check & thin stretches.

import { aiReadyOrSay } from '../components/AiSetup';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { MeetingContext } from '../../../main/reviews';
import { readTranscript, type TranscriptPartRead } from '../../../shared/meeting-notes';
import {
  marksFromLines,
  readAllSpeakerNames,
  readSpeakerNames,
  speakerDisplay,
  speakerPartKey,
  staleSpeakerLabels,
  summaryParagraphs,
} from '../../../shared/meeting-speakers';
import { applyMeetingMinutes, hasMinutesExisting, minutesFallbackWords, minutesWords, readMinutesExisting, tidiedWords } from '../../../shared/meeting-minutes';
import { extractKeyFigures, speakerTalkShares } from '../../../shared/meeting-result';
import { CHECK_LIMIT, applyCorrection, findThinStretches, findUncertain, isPersonName, lengthMs, replaceTranscriptStretch, type ThinStretch, type UncertainWord } from '../../../shared/meeting-words';
import { clockWords, downsample, encodeWav, isBusy, stamp, transcriptText, type TranscriptLine } from '../../../shared/recorder';
import { isMeetingNote, notePeople } from '../../../shared/meetings';
import { isPrivatePath } from '../../../shared/private';
import { followUpDraft, readMeeting } from '../../../shared/work-meetings';
import { displayTitle } from '../../../shared/markdown';
import { Icon } from '../components/Icon';
import { useContextPane } from '../components/ListDetail';
import { speakerAvatarText, speakerHue } from '../components/SpeakerNames';
import { createPortal } from 'react-dom';
import { errorMessage } from '../lib/errors';
import { fileUrl, resolveFile } from '../lib/resolve';
import { vaultSpeechNames } from '../lib/speechNames';
import { writeLink } from '../lib/links';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { moduleChanged, openModule } from '../state/modules';
import { getPerson, usePerson } from '../state/person';
import { playAt } from '../state/playback';
import { useRecorder } from '../state/recorder';
import { emailShare, saveSharePdf } from '../state/share';
import { getState, showError, toast, useApp } from '../state/store';
import { workCall, workDid } from '../state/workModules';
import { fixesFor, forgetFix, gapsOffered, loadWordFixes, markGapsOffered, minutesCheckSkipped, rememberFix, skipMinutesCheck, transcriptFingerprint, unskipMinutesCheck } from '../state/wordFixes';

const MINUTES_MADE = /(^|\n)##\s+(open|discussion)\b/i;

interface MinutesRun {
  phase: 'working' | 'error';
  startedAt: number;
  requestId: string;
  error?: string;
}
const minuteRuns = new Map<string, MinutesRun>();
const minuteListeners = new Set<() => void>();
const emitMinutes = () => {
  for (const fn of minuteListeners) fn();
};
function useMinutesRun(note: string): MinutesRun | null {
  return useSyncExternalStore(
    (fn) => {
      minuteListeners.add(fn);
      return () => minuteListeners.delete(fn);
    },
    () => minuteRuns.get(note) ?? null,
  );
}

interface Found extends UncertainWord {
  part: number;
}

export function MeetingMinutes(props: { path: string; text: string; canEdit: boolean; onChangeText(next: string): void }) {
  const stored = useApp((s) => s.byPath.get(props.path)?.props);
  if (isPrivatePath(props.path) || !isMeetingNote(props.path, stored ?? {})) return null;
  return <MeetingMinutesInner {...props} />;
}

function MeetingMinutesInner({ path, text, canEdit, onChangeText }: { path: string; text: string; canEdit: boolean; onChangeText(next: string): void }) {
  const revision = useApp((s) => s.revision);
  const props = useApp((s) => s.byPath.get(path)?.props);
  const me = usePerson();
  const [ctx, setCtx] = useState<MeetingContext | null>(null);
  const run = useMinutesRun(path);
  const busy = run?.phase === 'working';
  const [, setTick] = useState(0);
  const [hearing, setHearing] = useState(false);
  const [fixesTick, setFixesTick] = useState(0);
  const [emailOpen, setEmailOpen] = useState(false);
  const [nextBusy, setNextBusy] = useState(false);
  const box = useRef<HTMLElement>(null);
  const isMeeting = !isPrivatePath(path) && isMeetingNote(path, props ?? {});
  const wordsSlot = useContextPane();

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, run?.startedAt]);

  useEffect(() => {
    if (!isMeeting) {
      setCtx(null);
      return;
    }
    let alive = true;
    window.nv.meetings.context(path).then((c) => alive && setCtx(c), () => alive && setCtx(null));
    void loadWordFixes().then(() => alive && setFixesTick((t) => t + 1), () => undefined);
    return () => {
      alive = false;
    };
  }, [path, revision, isMeeting]);

  useEffect(() => {
    const onCheck = (e: Event) => {
      if ((e as CustomEvent).detail !== path) return;
      unskipMinutesCheck(path);
      setFixesTick((t) => t + 1);
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    };
    window.addEventListener('nv-minutes-check', onCheck);
    return () => window.removeEventListener('nv-minutes-check', onCheck);
  }, [path]);

  const parts: TranscriptPartRead[] = useMemo(() => (text.includes('Transcript') ? readTranscript(text) : []), [text]);
  const lines = useMemo(() => parts.flatMap((p) => p.lines), [parts]);
  const fullMinutesMade = MINUTES_MADE.test(text);
  const existing = useMemo(() => readMinutesExisting(text), [text]);
  const hasNotes = fullMinutesMade || !!existing.summary || (existing.decisions?.length ?? 0) > 0 || (existing.actions?.length ?? 0) > 0;
  const rec = useRecorder();
  const stale = useMemo(() => (hasNotes ? staleSpeakerLabels(text) : []), [hasNotes, text]);
  const fingerprint = useMemo(() => transcriptFingerprint(parts), [parts]);
  const skipped = useMemo(() => minutesCheckSkipped(path, fingerprint), [path, fingerprint, fixesTick]);
  const projectKey = ctx?.projects[0]?.path ?? null;

  const allSpeakerNamesMap = useMemo(() => {
    const all = readAllSpeakerNames(text);
    const merged: Record<string, string> = {};
    for (const m of Object.values(all)) Object.assign(merged, m);
    return merged;
  }, [text]);

  const shares = useMemo(() => speakerTalkShares(lines, allSpeakerNamesMap, me ?? undefined), [lines, allSpeakerNamesMap, me]);
  const figures = useMemo(() => extractKeyFigures(lines, 8), [lines]);
  const primaryRec = useMemo(() => (parts[0]?.recording ? resolveFile(parts[0].recording, path) : null), [parts, path]);

  const known = useMemo(() => {
    const base = ctx?.known?.length ? ctx.known : (ctx?.people ?? []);
    const voiced = Object.values(readAllSpeakerNames(text)).flatMap((m) => Object.values(m));
    return [...base, ...voiced, ...Object.values(fixesFor(projectKey))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, projectKey, fixesTick, text]);

  const uncertain: Found[] = useMemo(() => {
    if (!hasNotes || skipped || !lines.length) return [];
    return parts.flatMap((p, i) => findUncertain(p.lines, known).map((u) => ({ ...u, part: i }))).slice(0, CHECK_LIMIT);
  }, [hasNotes, skipped, parts, lines.length, known]);

  const gaps = useMemo(() => {
    if (!hasNotes || !lines.length) return [];
    const offered = new Set(gapsOffered(path));
    const out: { part: number; rel: string; stretches: ThinStretch[] }[] = [];
    parts.forEach((p, i) => {
      const rel = p.recording ? resolveFile(p.recording, path) : null;
      const ms = lengthMs(p.length);
      if (!rel || ms === null) return;
      const fresh = findThinStretches(p.lines, ms).filter((s) => !offered.has(`${i}:${s.cover}`));
      if (fresh.length) out.push({ part: i, rel, stretches: fresh });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasNotes, parts, lines.length, path, fixesTick]);

  const meetingRec = useMemo(
    () => (isMeeting && text ? readMeeting({ path, title: displayTitle(path, props), props: props ?? {}, content: text }) : null),
    [isMeeting, text, path, props],
  );

  if (!isMeeting || !ctx?.meeting) return null;
  if (rec.live.note === path && isBusy(rec.live)) return null;
  if (!lines.length && !hasNotes) return null;

  const playMoment = (seconds: number) => {
    if (!primaryRec) return;
    if (!playAt(primaryRec, seconds)) A.openPath(primaryRec, { where: 'tab' });
  };

  const make = async () => {
    if (busy || minuteRuns.get(path)?.phase === 'working' || !canEdit) return;
    if (!aiReadyOrSay()) return;
    const requestId = crypto.randomUUID();
    minuteRuns.set(path, { phase: 'working', startedAt: Date.now(), requestId });
    emitMinutes();
    const finish = (next: MinutesRun | null) => {
      if (minuteRuns.get(path)?.requestId === requestId) {
        if (next) minuteRuns.set(path, next);
        else minuteRuns.delete(path);
        emitMinutes();
      }
    };
    try {
      const before = docs.text(path) ?? text;
      const perPart = parts.map((p, i) => ({ heading: p.heading, marks: marksFromLines(p.lines, 'mix'), names: readSpeakerNames(before, speakerPartKey(i, p.heading)) }));
      const all = parts.length > 1 ? parts.map((p, i) => `— Part ${i + 1} —\n${transcriptText(p.lines)}`).join('\n\n') : transcriptText(parts[0]?.lines ?? []);
      const speakerParts = perPart.filter((p) => p.marks.length);
      const attendees = notePeople(before, props ?? {});
      const mine = ctx.me ?? getPerson() ?? undefined;
      const held = readMinutesExisting(before);
      const r = await window.nv.recorder.minutes(
        path,
        {
          title: A.titleOf(path),
          date: ctx.date,
          transcript: all,
          people: ctx.people,
          ...(attendees.length ? { attendees } : {}),
          ...(mine ? { me: mine } : {}),
          ...(speakerParts.length ? { speakers: { parts: speakerParts } } : {}),
          ...(hasMinutesExisting(held) ? { existing: held } : {}),
        },
        requestId,
      );
      if (!r.minutes) {
        finish({ phase: 'error', startedAt: Date.now(), requestId, error: r.error ?? 'The minutes could not be made.' });
        return;
      }
      const current = docs.text(path) ?? text;
      const rel = parts[0]?.recording ? resolveFile(parts[0].recording, path) : null;
      const knownDocs = getState()
        .notes.filter((n) => n.path !== path && !isPrivatePath(n.path))
        .map((n) => (n.label || n.title).trim())
        .filter(Boolean);
      const applied = applyMeetingMinutes(current, r.minutes, {
        people: ctx.people,
        date: ctx.date,
        ...(attendees.length ? { attendees } : {}),
        ...(mine ? { me: mine } : {}),
        ...(knownDocs.length ? { docs: knownDocs } : {}),
        ...(hasMinutesExisting(held) ? { merged: true } : {}),
        ...(rel ? { timeLink: (t: number) => writeLink(rel, path, { heading: stamp(t), alias: stamp(t) }) } : {}),
      });
      const changed = applied.text !== current;
      if (changed) onChangeText(applied.text);
      finish(null);
      if (changed) {
        try {
          await docs.flush(path).catch(() => null);
          moduleChanged();
        } catch {}
      }
      const words = applied.tidied ? `${minutesWords(r.minutes, applied.added)} ${tidiedWords(applied.tidied)}` : minutesWords(r.minutes, applied.added);
      const said = r.partial ? minutesFallbackWords() : words;
      if (applied.text !== current) {
        toast(said, hasMinutesExisting(held) ? { label: 'Undo', run: () => ((docs.text(path) ?? text) !== applied.text ? toast('The note changed since, so nothing was undone.') : (onChangeText(current), toast('Undone.'))) } : undefined);
      } else {
        toast(said);
      }
    } catch (err) {
      finish({ phase: 'error', startedAt: Date.now(), requestId, error: errorMessage(err) });
    }
  };

  const stop = () => {
    const id = minuteRuns.get(path)?.requestId;
    if (id) void window.nv.recorder.cancel(id);
  };

  const createNextMeeting = async () => {
    if (nextBusy || !canEdit) return;
    setNextBusy(true);
    try {
      const base = A.titleOf(path).replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim() || 'Follow-up';
      const nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + 7);
      const iso = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
      const openAgenda = (meetingRec?.actions ?? []).filter((a) => !a.done).slice(0, 5).map((a) => `Review: ${a.what}`);
      const rel = await workCall<string>('meetings', 'add-meeting', {
        title: `${base} follow-up`,
        date: iso,
        time: meetingRec?.time ?? '',
        where: meetingRec?.where ?? '',
        attendees: meetingRec?.people ?? [],
        project: ctx.projects[0]?.path ?? '',
        agenda: openAgenda,
      });
      await workDid(Promise.resolve(rel), 'Created next meeting.');
      if (rel) A.openPath(rel, { where: 'current' });
      else openModule('meetings', 'overview');
    } catch (err) {
      showError(err);
    } finally {
      setNextBusy(false);
    }
  };

  const elapsed = run?.phase === 'working' ? Date.now() - run.startedAt : 0;
  const workingLine = busy && elapsed >= 15_000 ? `${clockWords(elapsed)} so far.` : null;

  return (
    <section ref={box} className={`mm${hasNotes ? ' is-result' : ''}`} aria-label={hasNotes ? 'Meeting summary and actions' : 'Minutes ready to send'} id="mm-check">
      {!hasNotes ? (
        <div className="mm-make">
          <button type="button" className="button primary" disabled={!canEdit || busy} onClick={() => void make()}>
            {busy ? 'Making the minutes…' : 'Make the minutes'}
          </button>
          {busy && (
            <button type="button" className="button" onClick={stop}>
              Stop
            </button>
          )}
          {workingLine ? (
            <p className="mm-words" role="status">
              {workingLine}
            </p>
          ) : (
            <p className="mm-words">From the transcript: who was there, a short summary, decisions, every action with its owner and due day, questions asked, and key figures.</p>
          )}
        </div>
      ) : (
        <div className="mm-done">
          <div className="mm-minutes">
          <div className="mm-head">
            <span className="mm-title">
              <Icon name="sparkle" size={14} />
              <strong>Meeting summary</strong>
            </span>
            <span className="mm-quick-acts">
              <button type="button" className="button small" onClick={() => setEmailOpen((v) => !v)} aria-expanded={emailOpen}>
                <Icon name="mail" size={12} /> Follow-up email
              </button>
              <button type="button" className="button small" onClick={() => void saveSharePdf(path)}>
                <Icon name="doc" size={12} /> Minutes PDF
              </button>
              {canEdit && (
                <button type="button" className="button small" disabled={nextBusy} onClick={() => void createNextMeeting()}>
                  <Icon name="calendar" size={12} /> {nextBusy ? 'Creating…' : 'Next meeting'}
                </button>
              )}
              {canEdit && lines.length > 0 && (
                <button type="button" className="button small" disabled={busy} onClick={() => void make()} title={fullMinutesMade ? 'Refresh minutes from the transcript' : 'Build detailed minutes by topic'}>
                  {busy ? 'Updating…' : fullMinutesMade ? 'Refresh' : 'Full minutes'}
                </button>
              )}
              {busy && (
                <button type="button" className="button small" onClick={stop}>
                  Stop
                </button>
              )}
            </span>
          </div>

          {workingLine && (
            <p className="mm-words" role="status">
              {workingLine}
            </p>
          )}

          {stale.length > 0 && (
            <p className="mm-stale">
              <span>
                The notes still say {stale.map(speakerDisplay).join(' and ')} from before you named them.
              </span>
              {canEdit && (
                <button type="button" className="button small" disabled={busy} onClick={() => void make()}>
                  Update names in notes
                </button>
              )}
            </p>
          )}

          {shares.length > 0 && (
            <div className="mm-shares" aria-label="Who spoke and how much">
              <div className="mm-shares-bar" aria-hidden="true">
                {shares.map((s) => (
                  <span
                    key={s.name}
                    className="mm-shares-seg"
                    style={{ width: `${s.percent}%`, '--spk-hue': String(speakerHue(s.name, s.id)) } as React.CSSProperties}
                    title={`${s.name}: ${s.percent}%`}
                  />
                ))}
              </div>
              <ul className="mm-shares-legend">
                {shares.map((s) => (
                  <li key={s.name} className="mm-share-chip" style={{ '--spk-hue': String(speakerHue(s.name, s.id)) } as React.CSSProperties}>
                    <span className="mm-share-ava" aria-hidden="true">{speakerAvatarText(s.name)}</span>
                    <span className="mm-share-name">{s.name}</span>
                    <span className="mm-share-pct">{s.percent}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {existing.summary && (
            <div className="mm-summary-body">
              {summaryParagraphs(stripLinks(existing.summary)).map((para, i) => (
                <p key={i} className="mm-summary-p">
                  {para}
                </p>
              ))}
            </div>
          )}

          {figures.length > 0 && (
            <div className="mm-figures" aria-label="Figures and dates mentioned">
              <span className="mm-block-head">Figures and dates mentioned</span>
              <ul className="mm-figure-list">
                {figures.map((f, i) => (
                  <li key={`${f.value}-${i}`}>
                    <button
                      type="button"
                      className="mm-figure-pill"
                      disabled={!primaryRec}
                      title={primaryRec ? `Play ${clockWords(f.at * 1000)}: ${f.context}` : f.context}
                      onClick={() => playMoment(f.at)}
                    >
                      <strong className="mm-figure-val">{f.value}</strong>
                      <span className="mm-figure-ctx">{f.context}</span>
                      {primaryRec && <span className="mm-moment">{clockWords(f.at * 1000)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          </div>

          {emailOpen && meetingRec && (
            <InlineEmailDraft path={path} meeting={meetingRec} onClose={() => setEmailOpen(false)} />
          )}

          {uncertain.length > 0 &&
            (() => {
              const list = (
                <CheckList
                  path={path}
                  found={uncertain}
                  parts={parts}
                  canEdit={canEdit}
                  text={text}
                  onChangeText={onChangeText}
                  projectKey={projectKey}
                  projectName={ctx.projects[0]?.name}
                  onSkip={() => (skipMinutesCheck(path, fingerprint), setFixesTick((t) => t + 1))}
                />
              );
              return wordsSlot ? createPortal(<section className="mm mm-aside" aria-label="Words to check">{list}</section>, wordsSlot) : list;
            })()}
          {skipped && (
            <p className="mm-words">
              Words check skipped.{' '}
              <button type="button" className="text-button" onClick={() => (unskipMinutesCheck(path), setFixesTick((t) => t + 1))}>
                Show again
              </button>
            </p>
          )}
          {gaps.length > 0 && canEdit && (
            <Gaps
              path={path}
              gaps={gaps}
              title={A.titleOf(path)}
              text={text}
              onChangeText={onChangeText}
              hearing={hearing}
              setHearing={setHearing}
              onDone={() => setFixesTick((t) => t + 1)}
            />
          )}
        </div>
      )}
      {run?.phase === 'error' && run.error && (
        <div className="mm-error">
          <p className="mm-said" role="alert">
            {run.error} What is already in the note stays as it is.
          </p>
          {canEdit && (
            <button type="button" className="button small" onClick={() => void make()}>
              Try again
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** One-press follow-up email draft drawer right inside the finished meeting card. */
function InlineEmailDraft({ path, meeting, onClose }: { path: string; meeting: ReturnType<typeof readMeeting>; onClose(): void }) {
  const initial = useMemo(() => followUpDraft(meeting), [meeting]);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.text);

  const copyAll = () => {
    void navigator.clipboard?.writeText(`Subject: ${subject}\n\n${body}`).then(
      () => toast('Follow-up email copied.'),
      () => toast('Couldn’t copy to clipboard.'),
    );
  };

  return (
    <div className="mm-email-drawer" role="region" aria-label="Follow-up email draft">
      <div className="mm-email-head">
        <strong>Follow-up email draft</strong>
        <button type="button" className="icon-button" aria-label="Close email draft" onClick={onClose}>
          <Icon name="close" size={12} />
        </button>
      </div>
      <label className="mm-email-field">
        <span>Subject</span>
        <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="mm-email-field">
        <span>Message</span>
        <textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="mm-email-acts">
        <button type="button" className="button small primary" onClick={copyAll}>
          <Icon name="copy" size={12} /> Copy email
        </button>
        <button type="button" className="button small" onClick={() => void emailShare(path)}>
          <Icon name="mail" size={12} /> Open in mail app
        </button>
      </div>
    </div>
  );
}

export function MeetingMinutesHere({ path, canEdit }: { path: string; canEdit: boolean }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void docs.acquire(path).then((t) => live && setText(t), () => undefined);
    const off = docs.onText((p, t) => {
      if (p === path) setText(t);
    });
    return () => {
      live = false;
      off();
      docs.release(path);
    };
  }, [path]);
  const change = useCallback((next: string) => docs.update(path, next, 'minutes'), [path]);
  if (text === null) return null;
  return <MeetingMinutes path={path} text={text} canEdit={canEdit} onChangeText={change} />;
}

const stripLinks = (s: string): string => s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');

function reasonWords(u: UncertainWord): string {
  if (u.reason === 'spelt-two-ways') return 'Spelt two ways';
  if (u.reason === 'close-to-known' && u.known) return `Close to ${u.known}`;
  return u.count <= 1 ? 'Said once' : u.count === 2 ? 'Said twice' : `Said ${u.count} times`;
}

function CheckList({
  path,
  found,
  parts,
  canEdit,
  text,
  onChangeText,
  projectKey,
  projectName,
  onSkip,
}: {
  path: string;
  found: Found[];
  parts: TranscriptPartRead[];
  canEdit: boolean;
  text: string;
  onChangeText(next: string): void;
  projectKey: string | null;
  projectName?: string;
  onSkip(): void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const play = (f: Found) => {
    const rec = parts[f.part]?.recording ? resolveFile(parts[f.part].recording!, path) : null;
    if (!rec) return;
    if (!playAt(rec, f.spots[0].at)) A.openPath(rec, { where: 'tab' });
  };
  const fix = async (f: Found) => {
    const key = `${f.part}:${f.display}`;
    const value = (values[key] ?? f.known ?? '').replace(/\s+/g, ' ').trim();
    if (!value || !canEdit) return;
    const current = docs.text(path) ?? text;
    const r = applyCorrection(current, f.spellings, value);
    if (!r.count) {
      toast('Nothing to fix.');
      return;
    }
    onChangeText(r.text);
    const person = isPersonName(value);
    await rememberFix(projectKey, f.spellings, value, person).catch(() => undefined);
    setValues((v) => ({ ...v, [key]: '' }));
    toast(
      `Fixed ${r.count} ${r.count === 1 ? 'copy' : 'copies'}${projectName ? ` and remembered for ${projectName}` : ''}${person ? ' and your people' : ''}.`,
      {
        label: 'Undo',
        run: () => {
          if ((docs.text(path) ?? text) !== r.text) {
            toast('The note changed since, so nothing was undone.');
            return;
          }
          onChangeText(current);
          void forgetFix(projectKey, f.spellings, value, person).catch(() => undefined);
          toast('Undone.');
        },
      },
    );
  };
  return (
    <div className="mm-check">
      <p className="mm-words mm-check-head">
        <strong>{found.length === 1 ? '1 word to check' : `${found.length} words to check`} before it goes out.</strong>
        <button type="button" className="text-button" onClick={onSkip}>
          Skip for now
        </button>
      </p>
      <ul className="mm-list">
        {found.map((f) => {
          const key = `${f.part}:${f.display}`;
          const rec = parts[f.part]?.recording ? resolveFile(parts[f.part].recording!, path) : null;
          return (
            <li key={key} className="mm-row">
              <span className="mm-word">
                <strong>{f.display}</strong>
                <span className="mm-faint">{reasonWords(f)}</span>
              </span>
              <span className="mm-seen">Seen as: {f.spellings.join(', ')}</span>
              <span className="mm-context">
                <span className="mm-quote">{f.spots[0].context}</span>
                {rec ? (
                  <button type="button" className="button small mm-play" onClick={() => play(f)} title={`Play that moment (${stamp(f.spots[0].at)})`}>
                    <Icon name="play" size={11} /> Play
                  </button>
                ) : (
                  <span className="mm-faint" title="The recording was not kept">
                    No recording
                  </span>
                )}
              </span>
              {canEdit && (
                <span className="mm-fix">
                  <input
                    type="text"
                    value={values[key] ?? f.known ?? ''}
                    size={Math.min(48, Math.max(24, (values[key] ?? f.known ?? '').length + 2))}
                    placeholder="Correct spelling"
                    aria-label={`Correct spelling of ${f.display}`}
                    onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void fix(f)}
                  />
                  <button type="button" className="button small" onClick={() => void fix(f)}>
                    Fix every copy
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Gaps({
  path,
  gaps,
  title,
  text,
  onChangeText,
  hearing,
  setHearing,
  onDone,
}: {
  path: string;
  gaps: { part: number; rel: string; stretches: ThinStretch[] }[];
  title: string;
  people?: string[];
  project?: string;
  projectKey?: string | null;
  text: string;
  onChangeText(next: string): void;
  hearing: boolean;
  setHearing(v: boolean): void;
  onDone(): void;
}) {
  const leave = () => {
    markGapsOffered(path, gaps.flatMap((g) => g.stretches.map((s) => `${g.part}:${s.cover}`)));
    onDone();
  };
  const hear = async () => {
    if (hearing) return;
    setHearing(true);
    try {
      const hints = vaultSpeechNames({ note: path, title });
      let heard = 0;
      for (const g of gaps) {
        for (const s of g.stretches) {
          const lines = await hearStretch(g.rel, s.start, s.end, hints);
          if (!lines.length) continue;
          const current = docs.text(path) ?? text;
          const r = replaceTranscriptStretch(current, s.start, s.end, lines, g.part);
          if (r.text !== current) onChangeText(r.text);
          heard++;
        }
        markGapsOffered(path, g.stretches.map((s) => `${g.part}:${s.cover}`));
      }
      toast(heard ? `Heard ${heard} ${heard === 1 ? 'stretch' : 'stretches'} again from the recording.` : 'Nothing new came back from the recording.');
      onDone();
    } catch (err) {
      showError(err);
    } finally {
      setHearing(false);
    }
  };
  const covers = gaps.flatMap((g) => g.stretches.map((s) => s.cover)).join('; ');
  return (
    <div className="mm-gaps">
      <p className="mm-words">Some stretches came back very short ({covers}). Hear them again from the recording? It may cost a little.</p>
      <span className="mm-acts">
        <button type="button" className="button" disabled={hearing} onClick={() => void hear()}>
          {hearing ? 'Hearing them again…' : 'Hear again'}
        </button>
        <button type="button" className="text-button" disabled={hearing} onClick={leave}>
          Leave it
        </button>
      </span>
    </div>
  );
}

async function hearStretch(rel: string, start: number, end: number, hints: string[] = []): Promise<TranscriptLine[]> {
  const res = await fetch(fileUrl(rel));
  if (!res.ok) throw new Error('The recording could not be read.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  const Ctx: typeof AudioContext | undefined =
    typeof AudioContext !== 'undefined' ? AudioContext : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error('The recording could not be read on this PC.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(bytes.buffer as ArrayBuffer);
    const rate = buf.sampleRate;
    const data = buf.getChannelData(0);
    const out: TranscriptLine[] = [];
    for (let at = start; at < end; at += 90) {
      const to = Math.min(end, at + 90);
      const slice = data.subarray(Math.max(0, Math.floor(at * rate)), Math.min(data.length, Math.floor(to * rate)));
      if (!slice.length) continue;
      const wav = encodeWav(downsample(slice, rate, 16_000), 16_000);
      const r = await window.nv.recorder.transcribe(wav, 'audio/wav', hints);
      if ('error' in r) throw new Error(r.error);
      if (r.segments?.length) for (const s of r.segments) out.push({ at: Math.round((at + Math.max(0, s.start)) * 10) / 10, text: s.text });
      else if (r.text.trim()) out.push({ at: Math.round(at * 10) / 10, text: r.text.trim() });
    }
    return out.sort((a, b) => a.at - b.at);
  } finally {
    void ctx.close().catch(() => undefined);
  }
}
