// SPDX-License-Identifier: AGPL-3.0-or-later
// Looks (3.1, 10 Dec 2026, plan row #30): whole looks picked from a gallery in Settings › Look. A look is a set of
// choices the app already has (the light colours from palettes.css, an accent, how close rows sit) plus what only a
// look sets: a pair of fonts, how round the corners are, and its own dark ground. Picking one sets those choices at
// once; each stays changeable on its own afterwards. Its fonts, corners and dark ground are tokens in
// styles/premium-31-looks.css and styles/palettes.css (the "3.1 looks tones" block), keyed on html[data-look].

import type { Density, Palette } from './prefs';

export type LookId = 'ironleaf' | 'paper' | 'forest' | 'harbour' | 'studio' | 'dusk' | 'library' | 'lagoon';

export interface Look {
  id: LookId;
  name: string;
  /** One line under the name: what it feels like. */
  words: string;
  palette: Palette;
  accent: string;
  density: Density;
  /** The fonts, in words (the window's, then the notes'). */
  fonts: string;
  /** How round the corners are, in words. */
  corners: 'Sharp' | 'Crisp' | 'Soft' | 'Round';
}

/** The gallery, in the order Settings shows it. Ironleaf first: the look a new install opens with. */
export const LOOKS: Look[] = [
  {
    id: 'ironleaf',
    name: 'Ironleaf',
    words: 'The house look: calm white, leaf green.',
    palette: 'bright',
    accent: '#357553',
    density: 'comfortable',
    fonts: 'Geist',
    corners: 'Crisp',
  },
  {
    id: 'paper',
    name: 'Paper',
    words: 'Warm paper and a serif for long reading.',
    palette: 'paper',
    accent: '#2c4f8f',
    density: 'comfortable',
    fonts: 'Geist and a book serif',
    corners: 'Sharp',
  },
  {
    id: 'forest',
    name: 'Forest',
    words: 'Green and quiet, with soft corners.',
    palette: 'forest',
    accent: '#5f7f3d',
    density: 'comfortable',
    fonts: 'Geist and a humanist sans',
    corners: 'Soft',
  },
  {
    id: 'harbour',
    name: 'Harbour',
    words: 'Cool blue, close rows for busy days.',
    palette: 'ocean',
    accent: '#2f6fed',
    density: 'compact',
    fonts: 'Geist',
    corners: 'Crisp',
  },
  {
    id: 'studio',
    name: 'Studio',
    words: 'Plain white, charcoal and a typewriter.',
    palette: 'honey',
    accent: '#3a4149',
    density: 'compact',
    fonts: 'Geist and Geist Mono',
    corners: 'Sharp',
  },
  {
    id: 'dusk',
    name: 'Dusk',
    words: 'Slate and violet, round and friendly.',
    palette: 'dusk',
    accent: '#8b4ee6',
    density: 'comfortable',
    fonts: 'A rounded sans',
    corners: 'Round',
  },
  {
    id: 'library',
    name: 'Library',
    words: 'Cocoa, clay and an old-style serif.',
    palette: 'cocoa',
    accent: '#b85a37',
    density: 'comfortable',
    fonts: 'Geist and an old-style serif',
    corners: 'Crisp',
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    words: 'Sea green and teal, close and round.',
    palette: 'lagoon',
    accent: '#0f9e94',
    density: 'compact',
    fonts: 'A rounded sans',
    corners: 'Round',
  },
];

export const LOOK_IDS: LookId[] = LOOKS.map((l) => l.id);

/** What picking a look changes in the preferences. */
export function lookPatch(id: LookId): {
  look: LookId;
  palette: Palette;
  accent: string;
  density: Density;
} {
  const l = LOOKS.find((x) => x.id === id) ?? LOOKS[0];
  return {
    look: l.id,
    palette: l.palette,
    accent: l.accent,
    density: l.density,
  };
}

/** Whether the person's colours and density are still the look's own (the card says "Changed" when not). */
export function lookIntact(p: { look: LookId; palette: Palette; accent: string; density: Density }): boolean {
  const l = LOOKS.find((x) => x.id === p.look);
  return !!l && l.palette === p.palette && l.accent.toLowerCase() === p.accent.toLowerCase() && l.density === p.density;
}
