// SPDX-License-Identifier: AGPL-3.0-or-later
// The 2026-27 year of ATO and super due dates (4.0 client practice kit, 14 Dec 2026), as data. Every date below was
// checked on ato.gov.au on 14 Dec 2026; the page each group came from sits in the comment beside it. A date that could
// not be confirmed there is left out, never guessed (src/shared/client-practice.ts says which obligations are missing).
//
// The year here is every due date from 1 July 2026 to 31 August 2027: the 2025-26 returns and statements lodged during
// 2026-27, and the 2026-27 periods whose dates fall after 30 June 2027 (the June quarter, STP finalisation, TPAR).
//
// Weekends and public holidays (ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/reports-and-returns/
// due-dates-for-lodging-and-paying): "If a due date falls on a Saturday, Sunday or public holiday, you can lodge or pay
// on the first business day after", and a public holiday counts when it is a holiday for the whole of a state or
// territory, so everyone in every state gets the later day. `listed` is the date the ATO lists; dueDay() moves it.
//
// Pure: no files, no Node, no DOM.

/** Whole-of-state or territory public holidays that a listed date could move onto in this year (dates from
 *  fairwork.gov.au/employment-conditions/public-holidays/2027-public-holidays and
 *  wa.gov.au/service/employment/workplace-arrangements/public-holidays-western-australia, checked 14 Dec 2026).
 *  Holidays kept in only part of a state (Tasmania's Recreation Day on 2 Nov 2026, Melbourne Cup) don't count. */
export const WHOLE_STATE_HOLIDAYS: Readonly<Record<string, string>> = {
  '2027-01-01': 'New Year’s Day',
  '2027-01-26': 'Australia Day',
  '2027-03-01': 'Labour Day in Western Australia',
  '2027-03-08': 'Canberra Day, Eight Hours Day, Adelaide Cup and Labour Day in the Australian Capital Territory, Tasmania, South Australia and Victoria',
  '2027-03-26': 'Good Friday',
  '2027-03-29': 'Easter Monday',
  '2027-04-26': 'Anzac Day holiday in Western Australia',
  '2027-05-03': 'Labour Day in Queensland and May Day in the Northern Territory',
  '2027-06-07': 'Western Australia Day',
  '2027-08-02': 'Picnic Day in the Northern Territory',
};

// Calendar days only: a day is built and read in the PC's own time, never through world time.
const dayOf = (iso: string, plus = 0) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + plus);
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A calendar day `n` days on (or back). */
export const daysOn = (iso: string, n: number): string => isoOf(dayOf(iso, n));

/** Saturday or Sunday. */
export function isWeekend(iso: string): boolean {
  const w = dayOf(iso).getDay();
  return w === 0 || w === 6;
}

/** The day a listed due date can be met by: itself, or the first business day after a weekend or whole-state public
 *  holiday (the ATO's rule above). */
export function dueDay(listed: string): string {
  let d = listed;
  while (isWeekend(d) || WHOLE_STATE_HOLIDAYS[d]) d = daysOn(d, 1);
  return d;
}

export type AtoKind =
  | 'bas-quarterly'
  | 'bas-monthly'
  | 'ias'
  | 'payg-notice'
  | 'fbt'
  | 'return-company'
  | 'return-individual'
  | 'tpar'
  | 'stp'
  | 'super';

/** Who a date is for: lodged electronically through a registered tax or BAS agent, lodged by the business itself, or
 *  everyone. */
export type AtoVia = 'agent' | 'self' | 'all';

/** The lodgment program's groups for a tax return (the ATO's own words, shortened). */
export type ReturnGroup =
  | 'outstanding'
  | 'large-taxable'
  | 'large-non-taxable'
  | 'over-2m'
  | 'liability-20k'
  | 'remaining'
  | 'self';

export interface AtoDate {
  id: string;
  kind: AtoKind;
  /** What is due, in plain words ("Quarterly BAS for July to September 2026"). */
  what: string;
  /** The date the ATO lists (YYYY-MM-DD). The day it can be met by is dueDay(listed). */
  listed: string;
  via: AtoVia;
  /** Tax returns: which lodgment program group. */
  group?: ReturnGroup;
  /** Monthly dates: the month the statement covers (YYYY-MM). */
  month?: string;
  /** The ato.gov.au page it was checked on. */
  source: string;
}

const AGENT_AS = 'https://www.ato.gov.au/tax-and-super-professionals/for-tax-professionals/prepare-and-lodge/registered-agent-lodgment-program/due-dates-by-obligation-type/activity-statements';
const BAS_AGENT = 'https://www.ato.gov.au/tax-and-super-professionals/for-tax-professionals/prepare-and-lodge/bas-agent-lodgment-program-2026-27';
const BAS_DATES = 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/business-activity-statements-bas/due-dates-for-lodging-and-paying-your-bas';
const COMPANIES = 'https://www.ato.gov.au/tax-and-super-professionals/for-tax-professionals/prepare-and-lodge/registered-agent-lodgment-program/due-dates-for-tax-returns-by-client-type/companies-and-super-funds';
const INDIVIDUALS = 'https://www.ato.gov.au/tax-and-super-professionals/for-tax-professionals/prepare-and-lodge/registered-agent-lodgment-program/due-dates-for-tax-returns-by-client-type/individuals-and-trusts';
const SELF_RETURN = 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/reports-and-returns/due-dates-for-lodging-and-paying';
const FBT = 'https://www.ato.gov.au/tax-and-super-professionals/for-tax-professionals/prepare-and-lodge/registered-agent-lodgment-program/due-dates-by-obligation-type/fbt-return';
const TPAR = 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/reports-and-returns/taxable-payments-annual-report';
const STP = 'https://www.ato.gov.au/businesses-and-organisations/hiring-and-paying-your-workers/single-touch-payroll/finalising-your-stp-data';
const SUPER_QUARTERLY = 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/reports-and-returns/due-dates-for-lodging-and-paying/due-dates-by-topic/super-guarantee';
export const PAYDAY_SUPER_SOURCE = 'https://www.ato.gov.au/businesses-and-organisations/super-for-employers/paying-super-on-payday/payment-deadlines-for-payday-super';

const QUARTER_WORDS = ['July to September', 'October to December', 'January to March', 'April to June'];

// Quarterly activity statements (BAS, and PAYG instalments reported on them). Original dates and the registered agent
// lodgment program dates, which need electronic lodgment through the agent (AGENT_AS; BAS_AGENT for 2026-27, where
// quarter 2 has no later date and the 2026-27 quarter 4 date is "to be confirmed when the 2027-28 program is
// developed"; the 2025-26 quarter 4 dates from the same AGENT_AS page).
const QUARTERS: { q: string; words: string; listed: string; agent: string }[] = [
  { q: '2025-26-q4', words: `${QUARTER_WORDS[3]} 2026`, listed: '2026-07-28', agent: '2026-08-25' },
  { q: '2026-27-q1', words: `${QUARTER_WORDS[0]} 2026`, listed: '2026-10-28', agent: '2026-11-25' },
  { q: '2026-27-q2', words: `${QUARTER_WORDS[1]} 2026`, listed: '2027-02-28', agent: '2027-02-28' },
  { q: '2026-27-q3', words: `${QUARTER_WORDS[2]} 2027`, listed: '2027-04-28', agent: '2027-05-26' },
  { q: '2026-27-q4', words: `${QUARTER_WORDS[3]} 2027`, listed: '2027-07-28', agent: '2027-08-25' },
];

const quarterly: AtoDate[] = QUARTERS.flatMap(({ q, words, listed, agent }) => [
  { id: `bas-q-${q}-self`, kind: 'bas-quarterly' as const, what: `Quarterly BAS for ${words}`, listed, via: 'self' as const, source: BAS_DATES },
  { id: `bas-q-${q}-agent`, kind: 'bas-quarterly' as const, what: `Quarterly BAS for ${words}`, listed: agent, via: 'agent' as const, source: q === '2026-27-q4' || q === '2026-27-q2' ? BAS_AGENT : AGENT_AS },
  // PAYG instalment notices (forms R, S and T) are paid by the original date: they are "not eligible for the lodgment
  // program due dates" (AGENT_AS).
  { id: `payg-${q}`, kind: 'payg-notice' as const, what: `PAYG instalment notice for ${words}`, listed, via: 'all' as const, source: AGENT_AS },
]);

// Monthly activity statements and instalment activity statements: "the 21st day of the month following the end of the
// reporting period", with no electronic lodgment concession for standard monthly statements (BAS_DATES, AGENT_AS). The
// one exception: the December monthly BAS is due 21 February for business clients with up to $10 million turnover who
// report GST monthly and lodge electronically, not for those on deferred GST (AGENT_AS, the registered agent program;
// it is applied to agent-lodged clients only, as that is where it was confirmed).
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function months(): { month: string; due: string; words: string }[] {
  const out: { month: string; due: string; words: string }[] = [];
  // June 2026 (due 21 July 2026) to July 2027 (due 21 August 2027).
  for (let i = 0; i < 14; i++) {
    const y = 2026 + Math.floor((5 + i) / 12);
    const m = (5 + i) % 12;
    const ny = m === 11 ? y + 1 : y;
    const nm = (m + 1) % 12;
    out.push({ month: `${y}-${String(m + 1).padStart(2, '0')}`, due: `${ny}-${String(nm + 1).padStart(2, '0')}-21`, words: `${MONTH_NAMES[m]} ${y}` });
  }
  return out;
}
const monthly: AtoDate[] = months().flatMap(({ month, due, words }) => [
  { id: `bas-m-${month}-self`, kind: 'bas-monthly' as const, what: `Monthly BAS for ${words}`, listed: due, via: 'self' as const, month, source: BAS_DATES },
  { id: `bas-m-${month}-agent`, kind: 'bas-monthly' as const, what: `Monthly BAS for ${words}`, listed: month === '2026-12' ? '2027-02-21' : due, via: 'agent' as const, month, source: month === '2026-12' ? AGENT_AS : BAS_DATES },
  { id: `ias-${month}`, kind: 'ias' as const, what: `IAS for ${words}`, listed: due, via: 'all' as const, month, source: BAS_DATES },
]);

// Tax returns for 2025-26 through the registered agent lodgment program 2026-27 (COMPANIES, INDIVIDUALS), and the
// 31 October date for those who lodge themselves (SELF_RETURN: "if 31 October falls on a weekend, the due date to
// lodge your tax return is the next business day"). The 5 June 2027 date is a penalty concession, not a due date, so
// it is not here.
const returns: AtoDate[] = [
  // Companies: "prior year returns outstanding as at 30 June 2026" (the 30 June balancers table).
  { id: 'ret-co-outstanding', kind: 'return-company', what: 'Company tax return (earlier returns outstanding)', listed: '2026-10-31', via: 'agent', group: 'outstanding', source: COMPANIES },
  // "Large and medium taxpayers whose latest return was taxable."
  { id: 'ret-co-large-taxable', kind: 'return-company', what: 'Company tax return (large or medium, taxable)', listed: '2027-01-31', via: 'agent', group: 'large-taxable', source: COMPANIES },
  // "Large and medium taxpayers whose latest return was non-taxable", and new registrant large and medium taxpayers.
  { id: 'ret-co-large-non-taxable', kind: 'return-company', what: 'Company tax return (large or medium, non-taxable or new)', listed: '2027-02-28', via: 'agent', group: 'large-non-taxable', source: COMPANIES },
  // "Entities with total income above $2 million in 2024-25, unless required earlier."
  { id: 'ret-co-over-2m', kind: 'return-company', what: 'Company tax return (total income over $2 million)', listed: '2027-03-31', via: 'agent', group: 'over-2m', source: COMPANIES },
  // "All remaining entities that are tax agent clients."
  { id: 'ret-co-remaining', kind: 'return-company', what: 'Company tax return', listed: '2027-05-15', via: 'agent', group: 'remaining', source: COMPANIES },
  // Individuals and trusts with one or more prior year returns outstanding as at 30 June 2026.
  { id: 'ret-ind-outstanding', kind: 'return-individual', what: 'Tax return (earlier returns outstanding)', listed: '2026-10-31', via: 'agent', group: 'outstanding', source: INDIVIDUALS },
  // Large and medium trusts (total income over $10 million): taxable 31 January, non-taxable or new 28 February.
  { id: 'ret-trust-large-taxable', kind: 'return-individual', what: 'Trust tax return (large or medium, taxable)', listed: '2027-01-31', via: 'agent', group: 'large-taxable', source: INDIVIDUALS },
  { id: 'ret-trust-large-non-taxable', kind: 'return-individual', what: 'Trust tax return (large or medium, non-taxable or new)', listed: '2027-02-28', via: 'agent', group: 'large-non-taxable', source: INDIVIDUALS },
  // "Individuals and trusts whose latest return showed a tax liability of $20,000 or more", large and medium trusts excluded.
  { id: 'ret-ind-liability-20k', kind: 'return-individual', what: 'Tax return (tax liability of $20,000 or more)', listed: '2027-03-31', via: 'agent', group: 'liability-20k', source: INDIVIDUALS },
  // "All remaining individuals and trusts not due earlier, including new registrations."
  { id: 'ret-ind-remaining', kind: 'return-individual', what: 'Tax return', listed: '2027-05-15', via: 'agent', group: 'remaining', source: INDIVIDUALS },
  { id: 'ret-ind-self', kind: 'return-individual', what: 'Tax return (lodged without an agent)', listed: '2026-10-31', via: 'self', group: 'self', source: SELF_RETURN },
];

// FBT 2027 (the year 1 April 2026 to 31 March 2027): "25 June if you lodge their return electronically through the
// Practitioner lodgment service; 21 May if you lodge their return by paper", and 21 May for those who lodge themselves (FBT).
const fbt: AtoDate[] = [
  { id: 'fbt-2027-agent', kind: 'fbt', what: 'FBT return and payment for 2027', listed: '2027-06-25', via: 'agent', source: FBT },
  { id: 'fbt-2027-self', kind: 'fbt', what: 'FBT return and payment for 2027', listed: '2027-05-21', via: 'self', source: FBT },
];

// TPAR: "lodged by 28 August each year" (TPAR).
const tpar: AtoDate[] = [
  { id: 'tpar-2026', kind: 'tpar', what: 'Taxable payments annual report for 2025-26', listed: '2026-08-28', via: 'all', source: TPAR },
  { id: 'tpar-2027', kind: 'tpar', what: 'Taxable payments annual report for 2026-27', listed: '2027-08-28', via: 'all', source: TPAR },
];

// STP finalisation: "a finalisation declaration by 14 July each year" (STP).
const stp: AtoDate[] = [
  { id: 'stp-2026', kind: 'stp', what: 'STP finalisation for 2025-26', listed: '2026-07-14', via: 'all', source: STP },
  { id: 'stp-2027', kind: 'stp', what: 'STP finalisation for 2026-27', listed: '2027-07-14', via: 'all', source: STP },
];

// Super guarantee: the last quarterly due date, "Quarter 4 (1 April to 30 June 2026) is due 28 July 2026" (SUPER_QUARTERLY).
// From 1 July 2026 super is paid on payday instead: see PAYDAY_SUPER below.
const superDates: AtoDate[] = [{ id: 'sg-2025-26-q4', kind: 'super', what: 'Super guarantee for April to June 2026 (the last quarterly payment)', listed: '2026-07-28', via: 'all', source: SUPER_QUARTERLY }];

/** Every confirmed date in the year, soonest first. */
export const ATO_DATES_2026_27: readonly AtoDate[] = [...quarterly, ...monthly, ...returns, ...fbt, ...tpar, ...stp, ...superDates].sort((a, b) => a.listed.localeCompare(b.listed) || a.id.localeCompare(b.id));

/** Payday Super (PAYDAY_SUPER_SOURCE): from 1 July 2026 each payday's super guarantee "must be received by your
 *  employees' super funds within 7 business days after paying your employees", and within 20 business days for a new
 *  employee's first contribution or a new fund. The ATO's examples don't count a territory-only holiday (NT Picnic Day)
 *  as a business day, so a day for every payday can't be worked out here without the employer's state: the rule is
 *  said in words beside each employer client instead. */
export const PAYDAY_SUPER = {
  starts: '2026-07-01',
  businessDays: 7,
  newEmployeeBusinessDays: 20,
  words: 'Payday Super: since 1 July 2026, each payday’s super must reach the employee’s fund within 7 business days (20 business days for a new employee’s first payment).',
  source: PAYDAY_SUPER_SOURCE,
} as const;

/** Obligations the kit doesn't give a date for, because the date couldn't be confirmed on ato.gov.au. */
export const NOT_COVERED = [
  'Annual GST returns and annual activity statements',
  'Annual PAYG instalments',
  'Partnership and super fund (SMSF) tax returns',
  'Company returns lodged without an agent',
  'A day for each payday under Payday Super (the business day count depends on the state)',
] as const;
