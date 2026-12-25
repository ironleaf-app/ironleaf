// SPDX-License-Identifier: AGPL-3.0-or-later
// How much of the built-in AI is used, said in the assistant once it matters, and what a plan would add, said once.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { dayWords, meterWords, PLAN_OFFERS, PLANS_LINE, planPrice, slimMeterShown, usedPercent, type IronleafAiView } from '../../../../shared/ironleaf-ai';
import { markTold, openSite, openUsage, topUp, useIronleafAi } from '../../lib/ironleafAi';
import { toast } from '../../state/store';
import { account } from '../account/accountState';
import { Btn, PickOne, Tool } from '../../desk/kit/parts';

/** Buys a plan: one quiet row. Checkout opens in the browser; the plan here updates once it is paid. */
function PlanRow() {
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
    <div className="d-bar" role="group" aria-label="Choose a plan">
      <PickOne name="Pay" value={interval} onChange={setPay} of={[{ id: 'month', label: 'Monthly' }, { id: 'year', label: 'Yearly' }]} />
      {PLAN_OFFERS.map((p) => (
        <Btn key={p.id} disabled={busy} title={p.words} onClick={() => void buy(p.id)}>{p.name} {planPrice(p, interval)}</Btn>
      ))}
      <button type="button" className="d-link" onClick={() => void openSite('pricing')}>Compare the plans</button>
    </div>
  );
}

/** One line over a conversation, written or out loud, once most of the allowance is used. */
export function SlimMeter({ view }: { view: IronleafAiView | null }) {
  const u = view?.usage;
  if (!view || view.status !== 'ready' || !u || !slimMeterShown(u)) return null;
  const pct = usedPercent(u);
  const lane = u.state === 'after-hours' || pct >= 100;
  return (
    <div className="ila-slim" role="status">
      <span className="d-meter" data-tone={pct >= 100 ? 'bad' : 'warn'} role="meter" aria-label="Ironleaf AI allowance used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={meterWords(u)}>
        <i style={{ '--part': Math.min(1, pct / 100) } as CSSProperties} aria-hidden="true" />
      </span>
      <button type="button" className="d-link" title="See what it was used for" onClick={openUsage}>
        {lane ? `Running on the after-hours lane until ${dayWords(u.period.end) || 'the reset'}` : meterWords(u)}
      </button>
      {lane && <button type="button" className="d-link" onClick={() => void topUp()}>Top up</button>}
    </div>
  );
}

/** Without a plan: once, quietly, what one adds. Never again after that showing. */
export function PlansNote() {
  const view = useIronleafAi();
  const [shown, setShown] = useState<boolean | null>(null);
  useEffect(() => {
    if (shown !== null || !view) return;
    setShown(view.status === 'no-plan' && !view.told.includes('assistant'));
  }, [view, shown]);
  // Told once it has been on the screen, not when it was drawn on a sheet folded out of sight.
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!shown) return;
    const seen = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      seen.disconnect();
      markTold('assistant');
    });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [shown]);
  if (!shown) return null;
  return (
    <aside ref={box} className="ila-plans" aria-label="What a plan adds">
      <p>{PLANS_LINE.assistant}</p>
      <PlanRow />
      <Tool icon="close" size={13} name="Don’t show this again" onClick={() => setShown(false)} />
    </aside>
  );
}
