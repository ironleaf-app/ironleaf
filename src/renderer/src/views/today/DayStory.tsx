// The day's story and On this day (3.1 wave C, 9 Dec 2026; src/shared/day-story.ts). The story sits under a daily
// note's head: one sentence for the day, a chip per kind (each one a filter), and a timeline of what happened, each row
// opening its note. On this day sits beside it, and on Today: a month ago and one, two and three years ago.

import { useEffect, useMemo, useState } from 'react';
import { STORY_KINDS, STORY_WORDS, type DayStory as Story, type PastDay, type StoryItem, type StoryKind } from '../../../../shared/day-story';
import { dailyPageTitle } from '../../../../shared/notes-list';
import { Icon, type IconName } from '../../components/Icon';
import * as A from '../../state/actions';
import { useApp } from '../../state/store';

const KIND_ICON: Record<StoryKind, IconName> = { wrote: 'pencil', met: 'people', made: 'plus', ticked: 'check', changed: 'edit', saved: 'bookmark', named: 'link' };

const where = (e: { ctrlKey?: boolean; metaKey?: boolean }) => (e.ctrlKey || e.metaKey ? 'tab' : 'current');

// 3.2: the same time words as the rest of the app ("10:39 am", never "10:39am").
const timeOf = (item: StoryItem): string => {
  if (item.at !== undefined) {
    const d = new Date(item.at);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  }
  return item.time ?? '';
};

/** Read again when the notes change, a moment after (typing saves often). */
function useReadOnChange<T>(read: () => Promise<T>, key: string): T | null {
  const revision = useApp((s) => s.revision);
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void read().then((v) => live && setValue(v), () => undefined), value === null ? 50 : 900);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision]);
  return value;
}

const SHOWN = 8;

/** The day's story: the sentence, the chips and the timeline. */
export function DayStory({ iso, inNote }: { iso: string; inNote?: boolean }) {
  const story = useReadOnChange<Story>(() => window.nv.dayStory.get(iso), iso);
  const [only, setOnly] = useState<StoryKind | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    setOnly(null);
    setAll(false);
  }, [iso]);
  // The note itself is the page you are on: its own row stays out of its own story.
  const items = useMemo(() => (story ? story.items.filter((i) => !(i.kind === 'wrote' && inNote)) : []), [story, inNote]);
  if (!story) return <section className="ds-story is-loading" aria-label="The day’s story" aria-busy="true" />;
  const shownItems = only ? items.filter((i) => i.kind === only) : items;
  const list = all ? shownItems : shownItems.slice(0, SHOWN);
  const kinds = STORY_KINDS.filter((k) => story.counts[k] > 0 && !(k === 'wrote' && inNote));
  return (
    <section className="ds-story" aria-labelledby={`ds-h-${iso}`}>
      <header className="ds-head">
        <h2 id={`ds-h-${iso}`} className="ds-title">The day’s story</h2>
        <p className="ds-summary">{story.summary || 'Nothing in your notes yet for this day.'}</p>
      </header>
      {kinds.length > 0 && (
        <div className="ds-chips" role="group" aria-label="Show only">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              className="ds-chip"
              data-kind={k}
              aria-pressed={only === k}
              onClick={() => {
                setOnly(only === k ? null : k);
                setAll(false);
              }}
            >
              <Icon name={KIND_ICON[k]} size={12} />
              <span>{STORY_WORDS[k].label}</span>
              <b>{story.counts[k]}</b>
            </button>
          ))}
        </div>
      )}
      {list.length > 0 && (
        <ol className={`ds-line${list.some((i) => timeOf(i)) ? '' : ' is-untimed'}`}>
          {list.map((item) => (
            <li key={`${item.kind}\n${item.path}\n${item.words ?? ''}`} className="ds-row" data-kind={item.kind}>
              <span className="ds-time">{timeOf(item)}</span>
              <span className="ds-dot" aria-hidden="true">
                <Icon name={KIND_ICON[item.kind]} size={11} />
              </span>
              <button
                type="button"
                className="ds-open"
                title={`Open ${item.title}`}
                aria-label={`${STORY_WORDS[item.kind].label}: ${item.kind === 'ticked' && item.words ? `${item.words} in ${item.title}` : item.title}`}
                onClick={(e) => A.openPath(item.path, { where: where(e), ...(item.line !== undefined ? { line: item.line } : {}) })}
              >
                {item.kind === 'ticked' ? (
                  <>
                    <span className="ds-what is-task">{item.words}</span>
                    <span className="ds-in">in {item.title}</span>
                  </>
                ) : (
                  <>
                    <span className="ds-what">{item.title}</span>
                    {item.people && item.people.length > 0 && <span className="ds-in">with {item.people.join(', ')}</span>}
                  </>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}
      {shownItems.length > SHOWN && (
        <button type="button" className="ds-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${shownItems.length}`}
          <Icon name={all ? 'chevronUp' : 'chevronDown'} size={12} />
        </button>
      )}
    </section>
  );
}

const dayWords = (iso: string) => {
  const words = dailyPageTitle(iso);
  const year = iso.slice(0, 4);
  return words ? `${words} ${year}` : iso;
};

/** On this day: a month ago and one, two and three years ago, the days that have something. */
export function OnThisDay({ iso, inToday }: { iso: string; inToday?: boolean }) {
  const days = useReadOnChange<PastDay[]>(() => window.nv.dayStory.past(iso), iso);
  if (!days) return null;
  // On Today the card only shows when there is something to look back on; under a day's note it says so.
  if (!days.length && inToday) return null;
  const body = days.length ? (
    <ol className="otd-list">
      {days.map((d) => (
        <li key={d.key} className="otd-day" data-key={d.key}>
          <div className="otd-when">
            <span className="otd-ago">{d.label}</span>
            <span className="otd-date">{dayWords(d.iso)}</span>
          </div>
          {d.daily ? (
            <button type="button" className="otd-note" title={`Open the note for ${dayWords(d.iso)}`} onClick={(e) => A.openPath(d.daily!.path, { where: where(e) })}>
              <Icon name="pencil" size={12} />
              <span>{d.daily.line || 'The day’s note'}</span>
            </button>
          ) : null}
          {d.items.length > 0 && (
            <ul className="otd-items">
              {d.items.map((i) => (
                <li key={`${i.kind}\n${i.path}\n${i.title}`}>
                  <button type="button" className="otd-item" data-kind={i.kind} title={`Open ${i.title}`} onClick={(e) => A.openPath(i.path, { where: where(e) })}>
                    <Icon name={KIND_ICON[i.kind]} size={11} />
                    <span>{i.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {d.summary && <p className="otd-sum">{d.summary}</p>}
        </li>
      ))}
    </ol>
  ) : (
    <p className="otd-none">Nothing from a month or a year ago yet. This fills in as your days do.</p>
  );
  if (inToday)
    return (
      <section className="td-section otd-card" data-section="onthisday" aria-labelledby="td-h-onthisday">
        <header className="td-section-head">
          <h2 id="td-h-onthisday">On this day</h2>
          <span className="td-section-hint">From your notes</span>
        </header>
        {body}
      </section>
    );
  return (
    <aside className="otd-aside" aria-labelledby={`otd-h-${iso}`}>
      <h2 id={`otd-h-${iso}`} className="ds-title">On this day</h2>
      {body}
    </aside>
  );
}
