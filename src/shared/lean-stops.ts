// The five stops of leaning back, by name. On their own, so the window can list them without the thinking behind them.

export const LEAN_STOPS = [
  { name: 'Every word', say: 'The whole note' },
  { name: 'Key lines', say: 'Each part’s best lines, and what is still to do' },
  { name: 'Short', say: 'Only what matters most, and what is still to do' },
  { name: 'Headings and jobs', say: 'Its headings, the line that says most, and what is still to do' },
  { name: 'One line', say: 'The line that says most' },
] as const;
export const LAST_STOP = LEAN_STOPS.length - 1;
