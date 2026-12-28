// Going over flashcards (the format and when each comes back: shared/flashcards.ts): the question, its answer on Space,
// then how well it was known, kept in the card's own note at once. A card answered Again comes back once before the end.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { GRADES, schedule, type Card, type Grade, type ReviewState } from '../../../shared/flashcards';
import { isoOf } from '../../../shared/hub';
import { Btn, Slip, Wait } from '../desk/kit/parts';
import { LeftOut } from '../desk/sheets/notebook/LeftOut';
import { inWords, OnDesk } from '../desk/sheets/places/parts';
import { some } from '../desk/sheets/today/say';
import { errorMessage } from '../lib/errors';
import { renderMarkdown, wikilinkFromClick } from '../lib/markdownRender';
import * as A from '../state/actions';
import { showError } from '../state/store';

/** Today's handful come from many notes, and each says which. */
type Asked = Card & { from?: string };

export function ReviewCards({ path, onClose }: { path: string; onClose(): void }) {
  const [deck, setDeck] = useState<{ title: string; cards: Asked[]; review: Record<string, ReviewState> } | null>(null);
  const [left, setLeft] = useState<Asked[]>([]);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [wrong, setWrong] = useState('');
  const again = useRef(new Set<string>());
  const keeping = useRef(false);
  const slip = useRef<HTMLDivElement>(null);
  const today = isoOf(new Date());
  const card = left[0];
  const from = card?.from ?? path;

  const start = (every?: boolean) =>
    window.nv.notebook.deck(path).then(
      (d) => {
        again.current.clear();
        setDeck(d);
        setLeft(every ? d.cards : d.cards.filter((c) => d.due.includes(c.id)));
        setShown(false);
        setDone(0);
      },
      (err) => setWrong(errorMessage(err)),
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a slip is about one note
  useEffect(() => void start(), []);
  // The keys are always on what comes next.
  useEffect(() => slip.current?.querySelector<HTMLElement>('[data-first] button')?.focus(), [card, shown, deck, wrong]);

  const grade = async (how: Grade) => {
    if (keeping.current) return;
    keeping.current = true;
    try {
      const next = await window.nv.notebook.grade(from, card.from ? card.id.slice(card.from.length + 1) : card.id, how);
      const back = how === 'again' && !again.current.has(card.id);
      if (back) again.current.add(card.id);
      setDeck((d) => d && { ...d, review: { ...d.review, [card.id]: next } });
      setLeft((l) => [...l.slice(1), ...(back ? [card] : [])]);
      setDone((n) => n + 1);
      setShown(false);
    } catch (err) {
      showError(err);
    }
    keeping.current = false;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const how = shown && card && !e.repeat && GRADES.find((g) => g.key === e.key);
    if (how) void grade(how.grade);
  };
  const follow = (e: MouseEvent) => {
    const to = wikilinkFromClick(e);
    if (to === null) return;
    e.preventDefault();
    onClose();
    void A.openLink(to, from, 'tab');
  };
  const back = (how: Grade) => {
    const next = schedule(deck!.review[card.id], how, today);
    return next.due <= today ? 'today' : next.days === 1 ? 'tomorrow' : `in ${next.days} days`;
  };
  const words = (text: string) => <div className="markdown" onClick={follow} dangerouslySetInnerHTML={{ __html: renderMarkdown(text, { from }) }} />;
  const nextDue = Object.values(deck?.review ?? {}).map((r) => r.due).filter((d) => d > today).sort()[0];

  return (
    <OnDesk>
      <Slip onClose={onClose} name={deck?.title ?? 'Flashcards'}>
        <div ref={slip} className="d-slip-in rd-card" onKeyDown={onKeyDown}>
          {!deck ? (
            <>
              <h2>Flashcards</h2>
              {wrong ? <p className="sl-wrong" role="alert">{wrong}</p> : <Wait lines={3} name="Reading the cards" />}
              {wrong && <div className="d-slip-acts" data-first><Btn kind="main" onClick={onClose}>Close</Btn></div>}
            </>
          ) : card ? (
            <>
              <header>
                <span>{deck.title}</span>
                <span>{done + 1} of {done + left.length}</span>
              </header>
              {words(card.q)}
              {shown ? (
                <>
                  <div className="rd-answer" role="status">
                    {words(card.a)}
                    {card.from && <button type="button" className="d-link" onClick={() => (onClose(), A.openPath(card.from!, { where: 'tab' }))}>{A.titleOf(card.from)}</button>}
                  </div>
                  <p className="d-said" id="rd-how">How well did you know it? Press 1 to 4.</p>
                  <div className="rd-grades" role="group" aria-labelledby="rd-how">
                    {GRADES.map((g) => (
                      <span key={g.grade} data-first={g.grade === 'good' || undefined}><Btn aria-keyshortcuts={g.key} onClick={() => void grade(g.grade)}>{g.label}<small>{back(g.grade)}</small></Btn></span>
                    ))}
                  </div>
                </>
              ) : (
                <div className="d-slip-acts" data-first><Btn kind="main" onClick={() => setShown(true)}>Show the answer</Btn></div>
              )}
            </>
          ) : (
            <>
              <h2>{done ? 'That is all of them for today' : deck.cards.length || path === '*today' ? 'No card is due today' : 'There are no cards in this note yet'}</h2>
              {(done > 0 || nextDue) && <p className="d-slip-say">{done > 0 && `You went over ${some(done, 'card', 'cards')}.`} {nextDue && `The next come back on ${inWords(nextDue)}.`}</p>}
              <div className="d-slip-acts">
                {deck.cards.length > 0 && path !== '*today' && <Btn kind="quiet" onClick={() => void start(true)}>Go over them all anyway</Btn>}
                <span data-first><Btn kind="main" onClick={onClose}>Done</Btn></span>
              </div>
            </>
          )}
          <LeftOut path={path} />
        </div>
      </Slip>
    </OnDesk>
  );
}
