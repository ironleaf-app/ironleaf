// A report on paper: the page copied out alone, in ink whatever the desk is, its charts drawn again as wide as they
// stand there.

import { pictureOf } from '../view/Plot';

const INKS = ['--rule', '--rule-2', '--ink', '--ink-2', '--ink-3', '--ink-4', '--leaf', '--leaf-2', '--wash', '--wash-2', '--red', '--amber'];
const drawn = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/** Saved as a PDF where the person says; null when they change their mind. */
export async function printPage(page: HTMLElement, title: string, say: string): Promise<string | null> {
  const root = document.documentElement;
  const theme = root.dataset.theme;
  const paper = document.createElement('div');
  paper.className = 'print-root rc rc-paper';
  try {
    const [name, words, copy] = [document.createElement('h1'), document.createElement('p'), page.cloneNode(true) as HTMLElement];
    name.textContent = title;
    words.textContent = say;
    paper.append(name, words, copy);
    document.body.append(paper);
    // A table or a timeline wider than its place is set smaller as a whole; a narrower table is spread to fill it.
    copy.querySelectorAll<HTMLElement>('.rc-grid, .rc-time-in').forEach((el) => {
      const box = el.parentElement!;
      delete box.dataset.over;
      const [room, wide] = [box.clientWidth, el.offsetWidth];
      if (wide > room) return void (el.style.zoom = String(room / wide));
      el.querySelectorAll('col').forEach((c) => (c.style.width = `${(100 * parseFloat(c.style.width)) / wide}%`));
      el.style.width = '100%';
    });
    // The desk turns light for as long as it takes to read its inks and draw the charts in them.
    root.dataset.theme = 'light';
    await drawn();
    for (const ink of INKS) paper.style.setProperty(ink, getComputedStyle(root).getPropertyValue(ink));
    const boxes = copy.querySelectorAll<HTMLElement>('.rc-plot-ink');
    page.querySelectorAll<HTMLElement>('.rc-plot-ink').forEach((el, i) => {
      const picture = new Image();
      picture.src = pictureOf(el, boxes[i].clientWidth);
      boxes[i].replaceChildren(picture);
      for (const held of [boxes[i], boxes[i].closest<HTMLElement>('.rc-plot')!.parentElement!]) held.style.height = 'auto';
    });
    root.dataset.theme = theme;
    await Promise.all([...copy.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    document.body.classList.add('is-printing');
    return await window.nv.exports.pdf(title);
  } finally {
    document.body.classList.remove('is-printing');
    paper.remove();
    root.dataset.theme = theme;
  }
}
