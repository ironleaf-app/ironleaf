// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI's meter and its quiet words (the AI plans, 10 Dec 2026):
//   - FullMeter: Settings › Account and plan: the bar, "2,140 of 4,000 credits used, resets 3 Jan", what the rest is
//     worth, recent use, Top up and Change plan (both open in the browser).
//   - SlimMeter: one line in the assistant panel and the voice panel, only from 75% (or once the allowance is spent).
//   - PlansNote: without a plan, each place says once, quietly, what Standard, Plus and Pro add. Never again after.
//   - PlanRow: the one quiet row that buys a plan: Monthly or Yearly, Standard, Plus, Pro, and Compare plans (the
//     site's pricing page). Used wherever the app offers a plan (Settings › Account, Sync, the notes above).
// All of it reads the one view (lib/ironleafAi.ts); the words are src/shared/ironleaf-ai.ts.
import { useEffect, useState, type CSSProperties } from 'react';
import { credits, dayWords, equivalentRows, featureWords, meterNote, meterTone, meterWords, PLAN_OFFERS, PLANS_LINE, planPrice, planWords, remainingPlainWords, slimMeterShown, usedPercent, type AiUsage, type IronleafAiView } from '../../../../shared/ironleaf-ai';
import { markTold, openSite, openUsage, refreshIronleafAi, topUp, useIronleafAi } from '../../lib/ironleafAi';
import { toast } from '../../state/store';
import { account } from '../account/accountState';
import { Icon } from '../Icon';

/** Buys a plan: one quiet row. Checkout opens in the browser; the plan here updates once it is paid. */
export function PlanRow({ compact }: { compact?: boolean }) {
  const [interval, setPay] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState(false);
  const buy = async (product: 'standard' | 'plus' | 'pro') => {
    setBusy(true);
    try {
      const v = await account.checkout({ product, interval });
      toast(v?.error || 'Checkout opens in your browser. Your plan here updates once it’s paid.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`ila-plan-row${compact ? ' is-compact' : ''}`} role="group" aria-label="Choose a plan">
      <span className="seg" role="radiogroup" aria-label="Pay">
        {(['month', 'year'] as const).map((i) => (
          <button key={i} type="button" role="radio" aria-checked={interval === i} className={interval === i ? 'on' : ''} onClick={() => setPay(i)}>
            {i === 'month' ? 'Monthly' : 'Yearly'}
          </button>
        ))}
      </span>
      {PLAN_OFFERS.map((p) => (
        <button key={p.id} type="button" className="button small" disabled={busy} title={p.words} onClick={() => void buy(p.id)}>
          {p.name} <span className="ila-plan-price">{planPrice(p, interval)}</span>
        </button>
      ))}
      <button type="button" className="link-button ila-plans-link" onClick={() => void openSite('pricing')}>
        Compare plans <Icon name="external" size={11} />
      </button>
    </div>
  );
}

const atWords = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return same ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

function Bar({ u, slim }: { u: AiUsage; slim?: boolean }) {
  const pct = usedPercent(u);
  return (
    <div className={`ila-bar${slim ? ' is-slim' : ''}`} data-tone={meterTone(u)} role="meter" aria-label="Ironleaf AI allowance used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={meterWords(u)} style={{ '--ila-used': `${pct}%` } as CSSProperties}>
      <span className="ila-fill" />
    </div>
  );
}

/** Settings › Account and plan: the whole meter. */
export function FullMeter({ view }: { view: IronleafAiView }) {
  const u = view.usage;
  const [all, setAll] = useState(false);
  if (!u) {
    return (
      <section className="ila-meter is-waiting" data-setting="AI usage" aria-label="Ironleaf AI usage">
        <h3>Ironleaf AI</h3>
        <p className="acct-quiet">{view.words ?? (view.status === 'checking' ? 'Reading your allowance…' : 'Your allowance shows here once Ironleaf Cloud answers.')}</p>
        <button className="link-button" onClick={() => void refreshIronleafAi()}>
          Check now
        </button>
      </section>
    );
  }
  const note = meterNote(u);
  const recent = all ? u.recent : u.recent.slice(0, 6);
  const pct = usedPercent(u);
  const resets = dayWords(u.period.end);
  const meetHours = u.equivalents.meetingHour ? Math.floor(u.remaining / u.equivalents.meetingHour) : 0;
  const questionsLeft = u.equivalents.question ? Math.floor(u.remaining / u.equivalents.question) : 0;
  return (
    <section className="ila-meter" data-setting="AI usage" aria-label="Ironleaf AI usage">
      <div className="ila-head">
        <span className="ila-title">
          <Icon name="sparkle" size={14} />
          <h3>Ironleaf AI</h3>
        </span>
        <span className="ila-plan-pill">{planWords(u.plan)}</span>
        {(u.state === 'after-hours' || u.state === 'paused') && <span className="ila-lane">{u.state === 'paused' ? 'Paused for now' : 'After-hours lane'}</span>}
        <span className="ila-pct" aria-label={`${pct}% used`}>
          {pct}% used
        </span>
      </div>
      <Bar u={u} />
      <div className="ila-headline">
        <p className="ila-words">{meterWords(u)}</p>
        <p className="ila-plain">{remainingPlainWords(u)}</p>
      </div>
      {note && <p className="ila-note">{note}</p>}
      <div className="ila-summary-grid" role="group" aria-label="Allowance left in plain numbers">
        <div className="ila-stat">
          <strong>{meetHours >= 1 ? `${meetHours.toLocaleString('en-AU')} ${meetHours === 1 ? 'hr' : 'hrs'}` : '0 hrs'}</strong>
          <span>Meetings left</span>
        </div>
        <div className="ila-stat">
          <strong>{questionsLeft.toLocaleString('en-AU')}</strong>
          <span>Questions left</span>
        </div>
        <div className="ila-stat">
          <strong>{credits(u.remaining)}</strong>
          <span>{resets ? `Credits · resets ${resets}` : 'Credits left'}</span>
        </div>
      </div>
      <div className="ila-cols">
        <div className="ila-eq">
          <h4>What the rest is worth</h4>
          <table>
            <thead>
              <tr>
                <th scope="col">Use</th>
                <th scope="col">Costs</th>
                <th scope="col">Left this month</th>
              </tr>
            </thead>
            <tbody>
              {equivalentRows(u).map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.each}</td>
                  <td>{r.left}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ila-recent">
          <h4>Recent use</h4>
          {u.recent.length === 0 ? (
            <p className="acct-quiet">Nothing used yet this month.</p>
          ) : (
            <ul>
              {recent.map((r, i) => (
                <li key={`${r.at}-${i}`}>
                  <span className="ila-r-what">{featureWords(r.feature)}</span>
                  <span className="ila-r-when">{atWords(r.at)}</span>
                  <span className="ila-r-cost">{r.credits < 10 ? r.credits.toLocaleString('en-AU', { maximumFractionDigits: 1 }) : credits(r.credits)}</span>
                </li>
              ))}
            </ul>
          )}
          {u.recent.length > 6 && (
            <button className="link-button" onClick={() => setAll((v) => !v)}>
              {all ? 'Show less' : `Show all ${u.recent.length}`}
            </button>
          )}
        </div>
      </div>
      <div className="ila-actions">
        <button className="button primary" onClick={() => void topUp()}>
          Top up: 2,000 credits for A$5 <Icon name="external" size={12} />
        </button>
        <button className="button" onClick={() => void openSite('billing')}>
          Change plan <Icon name="external" size={12} />
        </button>
        <span className="acct-quiet">Top-ups last 12 months and are used after the monthly allowance. Your own key and local models are never counted.</span>
      </div>
    </section>
  );
}

/** One line in the assistant and the voice panel, from 75%. */
export function SlimMeter({ view, where }: { view: IronleafAiView | null; where: string }) {
  const u = view?.usage;
  if (!view || view.status !== 'ready' || !u || !slimMeterShown(u)) return null;
  const lane = u.state === 'after-hours' || usedPercent(u) >= 100;
  return (
    <div className="ila-slim" data-where={where} role="status">
      <Bar u={u} slim />
      <button type="button" className="ila-slim-words" title="See your Ironleaf AI usage" onClick={openUsage}>
        {lane ? `Running on the after-hours lane until ${dayWords(u.period.end) || 'the reset'}` : meterWords(u)}
      </button>
      {lane && (
        <button type="button" className="link-button" onClick={() => void topUp()}>
          Top up
        </button>
      )}
    </div>
  );
}

/** Without a plan: once per place, quietly, what the plans add. Gone for good after that showing. */
export function PlansNote({ place, compact }: { place: 'assistant' | 'voice' | 'settings' | 'account'; compact?: boolean }) {
  const view = useIronleafAi();
  const [shown, setShown] = useState<boolean | null>(null);
  useEffect(() => {
    if (shown !== null || !view) return;
    const show = view.status === 'no-plan' && !view.told.includes(place);
    setShown(show);
    if (show) markTold(place);
  }, [view, shown, place]);
  if (!shown) return null;
  return (
    <aside className={`ila-plans${compact ? ' is-compact' : ''}`} aria-label="What the plans add" data-place={place}>
      <Icon name="sparkle" size={14} />
      <div className="ila-plans-body">
        <p>{PLANS_LINE[place]}</p>
        <PlanRow compact={compact} />
      </div>
      <button type="button" className="icon-button small" aria-label="Close" title="Close" onClick={() => setShown(false)}>
        <Icon name="close" size={11} />
      </button>
    </aside>
  );
}
