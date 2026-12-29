// What runs a project's film, in the window and in the web page saved from it, so it holds nothing from outside itself: it
// is written into that page as it stands. It marks which scene is on and which steps are done by now; the styles do the rest.

export interface Playing { stop(): void; pause(): void }

export function play(root: HTMLElement, still: boolean): Playing {
  const all = <T extends HTMLElement>(s: string): T[] => Array.from(root.querySelectorAll<T>(s));
  const scenes = all('[data-at]');
  const ats = scenes.map((s) => Number(s.dataset.at));
  const end = Number(root.dataset.secs);
  const boxes = all('[data-day]');
  const range = root.querySelector<HTMLInputElement>('input[type=range]')!;
  const button = root.querySelector<HTMLButtonElement>('[data-play]')!;
  const said = root.querySelector<HTMLElement>('[data-said]')!;
  let t = 0;
  let on = !still;
  let was = 0;
  let raf = 0;
  let shown = -1;
  const time = (n: number): string => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  const now = (): number => { let i = 0; while (i + 1 < ats.length && ats[i + 1] <= t + 0.001) i += 1; return i; };
  const show = (): void => {
    const i = now();
    if (i !== shown) {
      shown = i;
      scenes.forEach((s, n) => { s.toggleAttribute('data-on', n === i); s.toggleAttribute('data-gone', n < i); });
      const day = scenes[i].dataset.till ?? '';
      root.style.setProperty('--x', scenes[i].dataset.x ?? '0');
      let late = 0;
      boxes.forEach((b) => {
        const past = (b.dataset.day ?? '') <= day;
        if (past && !b.hasAttribute('data-past')) b.style.transitionDelay = `${Math.min(900, (late += 1) * 120)}ms`;
        if (!past) b.style.transitionDelay = '0ms';
        b.toggleAttribute('data-past', past);
      });
    }
    range.value = String(t);
    range.setAttribute('aria-valuetext', `${time(t)} of ${time(end)}`);
    said.textContent = still ? `${i + 1} of ${scenes.length}` : `${time(t)} of ${time(end)}`;
  };
  const face = (): void => {
    root.toggleAttribute('data-playing', on);
    button.setAttribute('aria-label', on ? 'Pause' : t >= end ? 'Play it again' : 'Play');
    button.title = `${button.getAttribute('aria-label')} (Space)`;
  };
  const tick = (at: number): void => {
    raf = 0;
    if (!on) return;
    // A window put behind others stops the clock; it goes on from there, not from where it would have been.
    t = Math.min(end, t + Math.min(0.25, (at - was) / 1000));
    was = at;
    if (t >= end) on = false;
    show();
    if (on) raf = requestAnimationFrame(tick); else face();
  };
  const go = (next: boolean): void => {
    if (still) return;
    if (next && t >= end) t = 0;
    on = next;
    was = performance.now();
    face();
    show();
    if (on && !raf) raf = requestAnimationFrame(tick);
  };
  const to = (x: number): void => { t = Math.max(0, Math.min(end, x)); show(); face(); };
  const turn = (by: number): void => to(ats[Math.max(0, Math.min(ats.length - 1, now() + by))]);
  const key = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const pressed = (e.target as HTMLElement).closest('button, a');
    if (e.key === ' ' || (e.key === 'k' && !still)) { if (pressed && pressed !== button) return; if (still) turn(1); else go(!on); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1);
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(ats[ats.length - 1]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const slid = (): void => to(Number(range.value));
  const press = (): void => (still ? turn(1) : go(!on));
  const back = (): void => turn(-1);
  const on1 = root.querySelector<HTMLElement>('[data-back]');
  const next = root.querySelector<HTMLElement>('[data-next]');
  const fore = (): void => turn(1);
  root.addEventListener('keydown', key);
  range.addEventListener('input', slid);
  button.addEventListener('click', press);
  on1?.addEventListener('click', back);
  next?.addEventListener('click', fore);
  root.toggleAttribute('data-live', true);
  root.toggleAttribute('data-still', still);
  button.hidden = still;
  show();
  if (still) face(); else go(true);
  return {
    pause: () => go(false),
    stop: () => {
      if (raf) cancelAnimationFrame(raf);
      on = false;
      root.removeEventListener('keydown', key);
      range.removeEventListener('input', slid);
      button.removeEventListener('click', press);
      on1?.removeEventListener('click', back);
      next?.removeEventListener('click', fore);
    },
  };
}
