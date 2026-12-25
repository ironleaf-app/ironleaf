/** "just now", "12 min ago", "3 h ago", else "19 Oct, 9:40 am". */
export function noticeWhen(at: number, now = Date.now()): string {
  const ago = now - at;
  if (ago < 60_000) return 'just now';
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (ago < 6 * 3_600_000) return `${Math.floor(ago / 3_600_000)} h ago`;
  const d = new Date(at);
  return `${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?m\.?$/i, ' $1m').toLowerCase()}`;
}
