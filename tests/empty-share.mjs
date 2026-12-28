// The biggest empty rectangle on the page in front: how much of the page it is, and where. Words, pictures and controls
// count as something; plain paper and rules do not.
const measure = () => {
  const s = document.querySelector('.d-sheet[data-front]'); if (!s) return null;
  const b = s.getBoundingClientRect(), G = 16, cols = Math.floor(b.width / G), rows = Math.floor((Math.min(innerHeight, b.bottom) - b.top) / G);
  const on = new Uint8Array(cols * rows);
  const mark = (r, pad = 6) => { if (r.width < 2 || r.height < 2) return; const x0 = Math.max(0, Math.floor((r.left - pad - b.left) / G)), x1 = Math.min(cols - 1, Math.floor((r.right + pad - b.left) / G)), y0 = Math.max(0, Math.floor((r.top - pad - b.top) / G)), y1 = Math.min(rows - 1, Math.floor((r.bottom + pad - b.top) / G)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) on[y * cols + x] = 1; };
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.data.trim() || !seen(n.parentElement)) continue; const r = document.createRange(); r.selectNodeContents(n); for (const c of r.getClientRects()) mark(c); }
  for (const e of s.querySelectorAll('img, svg, canvas, video, audio, input, textarea, button, select, .rd-page, .dc-page')) if (seen(e)) { const r = e.getBoundingClientRect(); if (r.width * r.height < b.width * b.height * .9 || e.matches('canvas, img, .rd-page, .dc-page')) mark(r); }
  for (const e of s.querySelectorAll('*')) { const c = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width * r.height > b.width * b.height * .4 || r.width < 4) continue; if (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && r.height < 80 && seen(e)) mark(r, 2); }
  // Its own margins are not emptiness.
  let best = { a: 0 }; const h = new Int32Array(cols);
  for (let y = 0; y < rows; y++) { for (let x = 0; x < cols; x++) h[x] = on[y * cols + x] ? 0 : h[x] + 1; const st = []; for (let x = 0; x <= cols; x++) { const v = x < cols ? h[x] : 0; let from = x; while (st.length && st[st.length - 1][1] >= v) { const [f, k] = st.pop(); from = f; const a = k * (x - f); if (a > best.a && (x - f) * G > 160 && k * G > 160) best = { a, x: f, y: y - k + 1, w: x - f, h: k }; } st.push([from, v]); } }
  return { page: Math.round(b.width) + 'x' + Math.round(b.height), empty: Math.round(best.a / (cols * rows) * 100), at: best.a ? `${best.w * G}x${best.h * G} at ${best.x * G},${best.y * G}` : '' };
};
/** `await w.ev(EMPTY)` gives { page, empty (per cent), at }. */
export const EMPTY = `(${measure})()`;
