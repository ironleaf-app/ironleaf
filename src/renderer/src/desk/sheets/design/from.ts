// What a design is made from: the note as it is read for handing out, its story, and the shapes of its pictures.

import { useEffect, useState } from 'react';
import { accentOf, brandContent } from '../../../../../shared/brand-document';
import { SAMPLE, storyOf, type DesignInput, type MakeExtra, type Story } from '../../../../../shared/press';
import { designInputFor, noteKit } from '../../../state/share';
import { useApp } from '../../../state/store';

export interface From {
  /** Everything but the choices. */
  input: Omit<DesignInput, 'recipe'>;
  story: Story;
  extra: MakeExtra;
  /** Made-up words, until a note is chosen. */
  sample: boolean;
}

export const today = (): string => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

const shapes = new Map<string, number>();
const shapeOf = async (src: string): Promise<void> => {
  if (shapes.has(src)) return;
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => undefined);
  if (img.naturalWidth && img.naturalHeight) shapes.set(src, img.naturalWidth / img.naturalHeight);
};

export async function readFrom(path: string | undefined): Promise<From> {
  const got = path ? await designInputFor(path).catch(() => null) : null;
  const kit = got ? got.kit : (await noteKit('')).kit;
  const content = got?.content ?? brandContent({ title: SAMPLE.title, text: SAMPLE.text, path: 'Sample.md', kit: null, resolve: (x) => x, url: () => '' });
  const input: From['input'] = { path: got?.path ?? '', title: got?.title ?? SAMPLE.title, content, accent: accentOf(kit), brandName: got?.brandName ?? kit?.name?.trim() ?? '', logos: got?.logos ?? {}, today: today() };
  const pictures = [...new Set(content.blocks.flatMap((b) => [...b.matchAll(/\ssrc="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'))))].slice(0, 60);
  await Promise.all([...pictures, input.logos?.primary].filter((x): x is string => !!x).map(shapeOf));
  const logo = input.logos?.primary;
  return {
    input,
    story: storyOf(content),
    extra: { accent: input.accent, brandName: input.brandName, today: input.today, shapes: new Map(shapes), logo: logo && shapes.has(logo) ? { src: logo, ratio: shapes.get(logo)!, ...(input.logos?.onDark ? { dark: input.logos.onDark } : {}) } : null },
    sample: !got,
  };
}

/** The note at `path`, read again whenever it, or the brand, changes. Null until it is first read. */
export function useFrom(path: string | undefined): From | null {
  const mtime = useApp((s) => (path ? s.byPath.get(path)?.mtime : 0));
  const revision = useApp((s) => s.revision);
  const [from, setFrom] = useState<{ of: string | undefined; is: From } | null>(null);
  useEffect(() => {
    let live = true;
    void readFrom(path).then((is) => live && setFrom({ of: path, is }));
    return () => void (live = false);
  }, [path, mtime, revision]);
  return from && from.of === path ? from.is : null;
}
