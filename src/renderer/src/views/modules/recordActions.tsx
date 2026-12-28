// What Money's and Documents' pages do: the forms for a bill, an account, a budget, a payment and a document; a bill
// marked paid; a file kept with a record; a number moved into Secrets; and each pack's own options.

import { moduleInfo } from '../../../../shared/life-modules';
import { ACCOUNT_KINDS, BILL_CATEGORIES, BILL_CYCLES, DOCUMENT_KINDS, SPEND_CATEGORIES } from '../../../../shared/module-records';
import { moneyWords, spendCategoryKey, type Bill } from '../../../../shared/finance';
import type { IdDocument } from '../../../../shared/id-documents';
import { documentName } from '../../../../shared/id-documents';
import type { FinanceView } from '../../../../shared/record-modules-api';
import { showSecret } from '../../components/SecretLink';
import { did, numberToSecrets, secretsUnlocked } from '../../state/recordModules';
import { moduleChanged, openModule } from '../../state/modules';
import { showError, toast } from '../../state/store';
import { openRecordForm, valueFiles, valueNumber, valueWords } from './RecordForm';
import { askInChat } from '../../state/chat';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ── Finance ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A bill's own page, whether it is a line of the Bills list or a note of its own. */
export function openBill(path: string, _name?: string): void {
  openModule('finance', `bill:${encodeURIComponent(path)}`);
}

export function addBill(f: FinanceView | null, prefill: { name?: string; project?: string; supplier?: string } = {}): void {
  const accounts = f?.accounts.map((a) => a.name) ?? [];
  openRecordForm({
    title: 'New bill or subscription',
    icon: 'receipt',
    line: prefill.supplier ? `When it comes round and what it costs, paid to ${prefill.supplier}. Its due day comes to Today and the bell before it’s due.` : prefill.project ? `When it comes round and what it costs. It belongs to ${prefill.project}, and its due day comes to Today and the bell before it’s due.` : 'When it comes round and what it costs. Its due day comes to Today and the bell before it’s due.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'Who it’s to', kind: 'text', required: true, wide: true, placeholder: 'Harbour Internet', value: prefill.name ?? '' },
      { key: 'kind', label: 'It is a', kind: 'segment', options: ['Bill', 'Subscription'] },
      { key: 'amount', label: 'Amount', kind: 'money', hint: 'Each time it’s paid.' },
      { key: 'cycle', label: 'How often', kind: 'choice', options: [...BILL_CYCLES], value: 'Monthly' },
      { key: 'due', label: 'Next due', kind: 'date', hint: 'Any day it falls: the next ones follow from how often.' },
      { key: 'category', label: 'Category', kind: 'choice', options: [...BILL_CATEGORIES], value: 'Other' },
      { key: 'account', label: 'Paid from', kind: 'choice', options: ['', ...accounts], own: true, hint: accounts.length ? undefined : 'Add your accounts in Accounts to choose one here.' },
      { key: 'autopay', label: 'Paid automatically', kind: 'toggle', hint: 'Autopay bills move on by themselves; others wait to be marked paid.' },
    ],
    submit: async (v) => {
      const rel = await window.nv.recmod.addBill({ name: valueWords(v, 'name'), kind: v.kind === 'Subscription' ? 'Subscription' : 'Bill', amount: valueNumber(v, 'amount'), cycle: valueWords(v, 'cycle'), due: valueWords(v, 'due') || null, category: valueWords(v, 'category'), account: valueWords(v, 'account') || undefined, autopay: v.autopay === true, ...(prefill.project ? { project: prefill.project } : {}), ...(prefill.supplier ? { supplier: prefill.supplier } : {}) });
      moduleChanged();
      toast(`Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openBill(rel) });
    },
  });
}

export async function addAccount(): Promise<void> {
  const unlocked = await secretsUnlocked();
  openRecordForm({
    title: 'New account',
    icon: 'bank',
    line: 'The accounts your bills come out of. Its number goes in Secrets, never in the note.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Everyday account' },
      { key: 'institution', label: 'Bank or provider', kind: 'text', placeholder: 'Harbour Bank' },
      { key: 'kind', label: 'Type', kind: 'choice', options: [...ACCOUNT_KINDS] },
      { key: 'holder', label: 'Whose', kind: 'text' },
      { key: 'balance', label: 'Balance now', kind: 'money' },
      { key: 'number', label: 'Account or card number', kind: 'secret', wide: true, hint: unlocked ? 'Kept in Locked; the note holds only a locked link to it.' : 'Your secrets are locked: open Locked (More › Locked) to keep a number here. You can add it later from the account.' },
    ],
    submit: async (v) => {
      const name = valueWords(v, 'name');
      const number = valueWords(v, 'number') ? await numberToSecrets(`${name} number`, valueWords(v, 'number'), name, 'bank') : null;
      await window.nv.recmod.addAccount({ name, institution: valueWords(v, 'institution'), kind: valueWords(v, 'kind'), holder: valueWords(v, 'holder'), balance: valueNumber(v, 'balance'), ...(number ? { number } : {}) });
      moduleChanged();
      toast(`Added the account ${name}.`);
    },
  });
}

function spendCategories(f: FinanceView | null): string[] {
  const categories = new Map<string, string>(SPEND_CATEGORIES.map((name) => [spendCategoryKey(name), name]));
  for (const payment of f?.spending ?? []) categories.set(spendCategoryKey(payment.category), payment.category);
  for (const budget of f?.budgets ?? []) categories.set(spendCategoryKey(budget.category), budget.category);
  return [...categories.values()].sort((a, b) => a.localeCompare(b));
}

export function addBudget(f: FinanceView | null): void {
  const have = new Set(f?.budgets.map((b) => spendCategoryKey(b.category)) ?? []);
  const free = spendCategories(f).filter((name) => !have.has(spendCategoryKey(name)));
  openRecordForm({
    title: 'New budget',
    icon: 'target',
    line: 'How much you mean to spend on one category. What you spend comes from your payments.',
    ok: 'Add it',
    fields: [
      { key: 'category', label: 'Category', kind: 'choice', options: [...free], own: true, required: true },
      { key: 'amount', label: 'Amount', kind: 'money', required: true },
      { key: 'period', label: 'Each', kind: 'segment', options: ['Monthly', 'Weekly', 'Yearly'] },
    ],
    submit: async (v) => {
      await window.nv.recmod.addBudget(valueWords(v, 'category'), valueNumber(v, 'amount'), valueWords(v, 'period'));
      moduleChanged();
      toast(`Budget for ${valueWords(v, 'category')} added.`);
    },
  });
}

export function addPayment(f: FinanceView | null): void {
  const categories = spendCategories(f);
  openRecordForm({
    title: 'New payment',
    icon: 'wallet',
    line: 'Something you spent, with its receipt if you have it.',
    ok: 'Add it',
    fields: [
      { key: 'what', label: 'What', kind: 'text', required: true, wide: true, placeholder: 'Groceries at the market' },
      { key: 'amount', label: 'Amount', kind: 'money', required: true },
      { key: 'date', label: 'Day', kind: 'date', value: todayIso(), required: true },
      { key: 'category', label: 'Category', kind: 'choice', options: categories, own: true, value: categories.find((name) => spendCategoryKey(name) === 'groceries') },
      { key: 'account', label: 'Paid from', kind: 'choice', options: ['', ...(f?.accounts.map((a) => a.name) ?? [])], own: true },
      { key: 'receipt', label: 'Receipt', kind: 'files', wide: true, hint: 'A photo or PDF, kept with the month’s payments.' },
    ],
    submit: async (v) => {
      await window.nv.recmod.addSpend({ date: valueWords(v, 'date'), what: valueWords(v, 'what'), category: valueWords(v, 'category') || 'Other', amount: valueNumber(v, 'amount') ?? 0, account: valueWords(v, 'account') }, valueFiles(v, 'receipt'));
      moduleChanged();
      toast('Payment added.');
    },
  });
}

export const markPaid = (b: Bill): Promise<boolean> => did(window.nv.recmod.markPaid(b.path)).then((said) => said !== null);

/** A bill paid for something other than its amount, or from an account it doesn't name (9.5 fresh
 *  eyes F2, 2 Nov 2026): the payment's own amount and account, carried by the window's Mark paid
 *  like the chat's. The tick keeps paying the bill's amount in one tap. */
export function markPaidDifferent(b: Bill, accounts: string[], currency = 'AUD'): void {
  openRecordForm({
    title: `Mark ${b.name} paid`,
    icon: 'wallet',
    line: b.amount !== null ? `Its bill says ${moneyWords(b.amount, currency)}. Change it when the payment was different.` : 'Its bill has no amount, so give what was paid.',
    ok: 'Mark paid',
    fields: [
      { key: 'amount', label: 'Amount paid', kind: 'money', required: true, value: b.amount !== null ? String(b.amount) : '' },
      { key: 'account', label: 'Paid from', kind: 'choice', options: ['', ...accounts], own: true, value: b.account ?? '' },
    ],
    submit: async (v) => {
      await did(window.nv.recmod.markPaid(b.path, undefined, { amount: valueNumber(v, 'amount'), account: valueWords(v, 'account') || undefined }));
    },
  });
}

/** A bill row's own menu items: paying a different amount than the bill's. First, so the bill's
 *  own deed comes before open and delete. */
export function billPayMenu(b: Bill, accounts: string[], currency = 'AUD'): import('../../components/Menu').MenuItem[] {
  return [{ label: 'Mark paid with a different amount…', icon: 'wallet', run: () => markPaidDifferent(b, accounts, currency) }, { separator: true }];
}

/** Add from a file (26 Oct 2026: modules that are "just fields we are entering for things that should be smart"): the
 *  chosen statements, bills, scans or bookings are kept in the module's Files folder, ready to be read and linked from
 *  the module's records. */
export async function addFromFiles(module: string, folder: string, ask: string): Promise<void> {
  const never = module === moduleInfo('documents')?.name ? ' Never write a document number anywhere or say one back: numbers go in Secrets in the window, by the person.' : '';
  const files = await window.nv.recmod.pickFiles(`Choose the files to read into ${module}`).catch(() => [] as string[]);
  if (!files.length) return;
  let kept: string[] = [];
  try {
    kept = await window.nv.files.importPaths(files, `${folder}/Files`);
  } catch (err) {
    showError(err);
    return;
  }
  if (!kept.length) return;
  const named = kept.map((p) => `[[${p}]]`).join(', ');
  askInChat(`Read ${named} and ${ask.replace(/\.?$/, '.')}${never} Check what ${module} already has first, so nothing is added twice, and tell me what you added and anything you weren't sure of.`);
}

/** A file kept with a record (its bill, its document), chosen from the PC. */
export async function keepFileWith(path: string, title: string): Promise<void> {
  const files = await window.nv.recmod.pickFiles(`Choose files to keep with ${title}`).catch(() => []);
  if (!files.length) return;
  await did(window.nv.recmod.attach(path, files), (r) => (r.length ? `Kept ${r.length === 1 ? r[0].split('/').pop() : `${r.length} files`} with ${title}.` : 'Nothing was added.'));
}

export function financeOptions(currency: string, remindDays: number, income: { name: string; amount: number; cycle: string; next: string | null }[] = []): void {
  const pay = income[0];
  openRecordForm({
    title: 'Money options',
    icon: 'settings',
    line: 'Kept with the vault, so every PC shows the same.',
    ok: 'Save',
    fields: [
      { key: 'currency', label: 'Currency', kind: 'choice', options: ['AUD', 'NZD', 'USD', 'GBP', 'EUR', 'CAD', 'SGD', 'JPY'], value: currency },
      { key: 'remind', label: 'Say a bill is due this many days before', kind: 'number', value: String(remindDays) },
      { key: 'income_name', label: 'Pay or money in, called', kind: 'text', placeholder: 'Pay', value: pay?.name ?? '', hint: 'For the next 90 days look-ahead. Leave the amount empty for none.' },
      { key: 'income_amount', label: 'Each time', kind: 'money', value: pay ? String(pay.amount) : '' },
      { key: 'income_cycle', label: 'How often it comes', kind: 'choice', options: ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Half-yearly', 'Yearly', 'Once'], value: pay?.cycle ?? 'Monthly' },
      { key: 'income_next', label: 'Next expected on', kind: 'date', value: pay?.next ?? '' },
    ],
    submit: async (v) => {
      await window.nv.recmod.setOptions('finance', { currency: valueWords(v, 'currency'), remindDays: valueNumber(v, 'remind') ?? remindDays, settings: { income_name: valueWords(v, 'income_name'), income_amount: valueNumber(v, 'income_amount') ?? '', income_cycle: valueWords(v, 'income_cycle'), income_next: valueWords(v, 'income_next') } });
      moduleChanged();
      toast('Money options saved.');
    },
  });
}

export function openDocument(path: string): void {
  openModule('documents', `doc:${encodeURIComponent(path)}`);
}

/** A document renewed in one tap (30 Oct 2026, 8.3 wave 1): the new expiry, a new copy made, the old copy kept. */
export function renewDocument(d: IdDocument): void {
  openRecordForm({
    title: `Renewed: ${d.name}`,
    icon: 'idcard',
    line: 'A new copy is made with the new dates. The old copy is kept, with the renewal noted in it.',
    ok: 'Save the renewal',
    fields: [
      { key: 'expires', label: 'New one runs to', kind: 'date', required: true },
      { key: 'issued', label: 'Issued on', kind: 'date', value: todayIso() },
    ],
    submit: async (v) => {
      const rel = await window.nv.recmod.renewDocument(d.path, valueWords(v, 'expires'), valueWords(v, 'issued') || undefined);
      moduleChanged();
      toast(`Renewed ${d.name}. The old copy is kept.`, { label: 'Open the new copy', run: () => openDocument(rel) });
    },
  });
}

// ── Documents and ID ─────────────────────────────────────────────────────────────────────────────────────────────────

export async function addDocument(prefill: { kind?: string } = {}): Promise<void> {
  const unlocked = await secretsUnlocked();
  openRecordForm({
    title: 'New document',
    icon: 'idcard',
    line: 'Its expiry comes to Today and the bell before it’s due. Its number is kept in Secrets.',
    ok: 'Add it',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...DOCUMENT_KINDS], own: true, value: prefill.kind ?? 'Passport' },
      { key: 'holder', label: 'Whose', kind: 'text', placeholder: 'Alex Example' },
      { key: 'issuer', label: 'Issued by', kind: 'text' },
      { key: 'version', label: 'Version', kind: 'text', placeholder: 'v3', show: (v) => v.kind === 'CV' },
      { key: 'issued', label: 'Issued on', kind: 'date' },
      { key: 'expires', label: 'Expires on', kind: 'date', show: (v) => v.kind !== 'CV' },
      { key: 'remind', label: 'Remind this many days before', kind: 'number', placeholder: 'Empty: passport 180, visa 90, licence 30', show: (v) => v.kind !== 'CV' },
      { key: 'number', label: 'Number', kind: 'secret', wide: true, hint: unlocked ? 'Kept in Locked and shown only while it is unlocked; never in the note, never to an agent.' : 'Your secrets are locked, so a number typed here can’t be kept yet: open Locked (More › Locked), or add it later from the document. It never goes in the note.', show: (v) => v.kind !== 'CV' },
      { key: 'files', label: 'Files', kind: 'files', wide: true, hint: 'A scan or photo, kept beside it.' },
    ],
    submit: async (v) => {
      const kind = valueWords(v, 'kind') || 'Other';
      const holder = valueWords(v, 'holder');
      const name = documentName({ kind, holder, version: valueWords(v, 'version') });
      const number = valueWords(v, 'number') ? await numberToSecrets(`${name} number`, valueWords(v, 'number'), name, 'id-number') : null;
      const rel = await window.nv.recmod.addDocument({ kind, holder, issuer: valueWords(v, 'issuer'), issued: valueWords(v, 'issued') || null, expires: valueWords(v, 'expires') || null, remind: valueNumber(v, 'remind'), version: valueWords(v, 'version'), ...(number ? { number } : {}) });
      if (valueFiles(v, 'files').length) await window.nv.recmod.attach(rel, valueFiles(v, 'files'));
      moduleChanged();
      toast(`Added ${name}.`, { label: 'Open', run: () => openDocument(rel) });
    },
  });
}

/** A document's number: shown (Secrets unlocked) or added to Secrets. */
export function documentNumber(d: IdDocument): void {
  if (d.secret) return void showSecret(d.secret);
  openRecordForm({
    title: `Number for ${d.name}`,
    icon: 'key',
    line: d.plainNumber ? 'It is written in the note now. Type it here to keep it in Secrets instead, then take it out of the note.' : 'Kept in your locked Secrets; the document holds only a locked link to it.',
    ok: 'Keep it in Secrets',
    fields: [{ key: 'number', label: 'Number', kind: 'secret', required: true, wide: true }],
    submit: async (v) => {
      const link = await numberToSecrets(`${d.name} number`, valueWords(v, 'number'), d.name, 'id-number');
      if (!link) throw new Error('Your secrets are locked. Open Locked (More › Locked), then add the number.');
      await window.nv.recmod.setNumber(d.path, link);
      moduleChanged();
      toast('The number is kept in Secrets.');
    },
  });
}

export function documentOptions(remindDays: number): void {
  openRecordForm({
    title: 'Papers options',
    icon: 'settings',
    ok: 'Save',
    fields: [{ key: 'remind', label: 'Remind this many days before a document expires', kind: 'number', value: String(remindDays), hint: 'A document can have its own number of days.' }],
    submit: async (v) => {
      await window.nv.recmod.setOptions('documents', { remindDays: valueNumber(v, 'remind') ?? remindDays });
      moduleChanged();
      toast('Options saved.');
    },
  });
}
