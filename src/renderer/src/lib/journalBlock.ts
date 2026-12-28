// A ```journal block (3.1 wave B, #20): the day's prompt with one click into today's note, the writing streak and a
// year of day notes as a heatmap (src/shared/journal.ts, main/journal.ts). Local only. Anything written in the block
// is ignored: it always shows the journal.

import { heatLevel } from '../../../shared/journal';
import type { JournalView } from '../../../main/journal';
import { openAtLine, openSettings } from '../state/actions';
import { loadNotes, showError } from '../state/store';
import { plural } from '../../../shared/words';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const stop = (e: Event) => e.stopPropagation();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function button(kind: '' | 'quiet', words: string, run: () => void): HTMLButtonElement {
  const b = el('button', 'd-btn', words);
  b.type = 'button';
  if (kind) b.dataset.kind = kind;
  b.addEventListener('mousedown', stop);
  b.addEventListener('click', (e) => (e.stopPropagation(), run()));
  return b;
}

function stat(n: string, words: string, tone = '', hint = ''): HTMLElement {
  const s = el('div', `jb-stat${tone ? ` is-${tone}` : ''}`);
  const w = el('span', 'jb-stat-words', words);
  if (hint) w.title = hint;
  s.append(el('span', 'jb-stat-n', n), w);
  return s;
}

function heatmap(v: JournalView): HTMLElement {
  const wrap = el('div', 'jb-heat');
  const top = Math.max(v.settings.minWords, ...Object.values(v.words));
  const months = el('div', 'jb-heat-months');
  months.style.setProperty('--jb-weeks', String(v.weeks.length));
  let last = -1;
  v.weeks.forEach((col, i) => {
    const first = col.find(Boolean);
    const m = first ? Number(first.slice(5, 7)) - 1 : -1;
    const label = el('span', 'jb-heat-month', m !== last && m >= 0 && i < v.weeks.length - 2 ? MONTHS[m] : '');
    if (m >= 0) last = m;
    months.append(label);
  });
  const grid = el('div', 'jb-heat-grid');
  grid.style.setProperty('--jb-weeks', String(v.weeks.length));
  grid.setAttribute('role', 'img');
  grid.setAttribute('aria-label', `${plural(v.days, 'day')} written in the last year`);
  for (const col of v.weeks) {
    for (const iso of col) {
      const n = iso ? v.words[iso] ?? 0 : 0;
      const cell = el('span', `jb-day lv-${iso ? heatLevel(n, v.settings.minWords, top) : 'none'}${iso === v.today ? ' is-today' : ''}`);
      if (iso) cell.title = `${new Date(`${iso}T12:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${n ? plural(n, 'word') : 'nothing written'}`;
      grid.append(cell);
    }
  }
  const legend = el('div', 'jb-heat-legend');
  legend.append(el('span', '', 'Less'));
  for (const lv of [0, 1, 2, 3, 4]) legend.append(el('span', `jb-day lv-${lv}`));
  legend.append(el('span', '', 'More'));
  wrap.append(months, grid, legend);
  return wrap;
}

/** Fills a box with the journal. */
export async function fillJournalBlock(box: HTMLElement, _source: string, skip = 0): Promise<void> {
  box.classList.add('jb-block');
  let v: JournalView;
  try {
    v = await window.nv.waveB.journal(skip);
  } catch {
    box.replaceChildren(el('p', 'qb-none', 'The journal couldn’t be read just now.'));
    return;
  }
  const head = el('div', 'jb-head');
  head.append(el('span', 'jb-title', 'Journal'), el('span', 'jb-sub', v.todayWritten ? 'Today is written. Well done.' : 'A few lines a day keeps the streak going.'));
  const prompts = button('quiet', 'Prompts', () => openSettings('home', 'current', 'Journal prompts'));
  prompts.classList.add('jb-settings');
  head.append(prompts);

  const stats = el('div', 'jb-stats');
  // 3.2: one-line labels, so all four tiles line up at narrow widths; the full words stay in the hover text.
  stats.append(
    stat(String(v.streak), 'day streak', v.streak ? 'ok' : '', plural(v.streak, 'day') + ' in a row'),
    stat(String(v.longest), 'best run', '', `longest run: ${plural(v.longest, 'day')}`),
    stat(String(v.days), 'active days', '', plural(v.days, 'day') + ' written in the last year'),
    stat(v.totalWords >= 10000 ? `${Math.round(v.totalWords / 1000)}k` : String(v.totalWords), 'words', '', plural(v.totalWords, 'word') + ' written'),
  );

  const prompt = el('div', 'jb-prompt');
  prompt.append(el('span', 'jb-prompt-label', 'Today’s prompt'), el('p', 'jb-prompt-words', v.prompt));
  const acts = el('div', 'jb-prompt-acts');
  acts.append(
    button('', 'Write in today’s note', () => {
      void window.nv.waveB
        .journalWrite(v.prompt)
        .then(async (r) => {
          await loadNotes();
          openAtLine(r.path, r.line);
        })
        .catch(showError);
    }),
    button('quiet', 'Another prompt', () => void fillJournalBlock(box, _source, skip + 1)),
  );
  prompt.append(acts);

  const top = el('div', 'jb-top');
  top.append(prompt, stats);
  box.replaceChildren(head, top, heatmap(v));
}
