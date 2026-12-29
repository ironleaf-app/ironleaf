// The window's own clock, held to a time of day: it goes on ticking from there. `__clock('14:05')` moves it on.
export const clockAt = (time) => `(() => {
  const Real = window.__RealDate ?? (window.__RealDate = Date);
  let off = 0;
  window.__clock = (hm) => { const [h, m] = hm.split(':').map(Number), d = new Real(); d.setHours(h, m, 0, 0); off = d.getTime() - Real.now(); window.dispatchEvent(new Event('focus')); };
  window.__clock(${JSON.stringify(time)});
  const now = () => Real.now() + off;
  window.Date = new Proxy(Real, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [now()], N), apply: () => new Real(now()).toString(), get: (T, k) => (k === 'now' ? now : Reflect.get(T, k)) });
})()`;
