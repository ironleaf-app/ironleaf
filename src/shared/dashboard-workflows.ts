import { addDaysIso, streamKey, type WeeklyUpdate } from './weekly-updates';

export type QuoteRow = {
  path: string;
  name: string;
  vendor: string;
  project: string;
  currency: string;
  amount: number | null;
  terms: string;
  lead: string;
  state: string;
};
export function weekChanges(updates: WeeklyUpdate[], week: string, projects: { path: string; name: string }[]) {
  const current = updates.find((u) => u.week === week);
  const previous = updates.find((u) => u.week === addDaysIso(week, -7));
  const keys = new Set([...(current?.sections ?? []), ...(previous?.sections ?? [])].map((s) => streamKey(s.name)));
  return {
    week,
    ...(current && { current: current.path }),
    ...(previous && { previous: previous.path }),
    streams: [...keys].map((key) => {
      const now = current?.sections.find((s) => streamKey(s.name) === key);
      const before = previous?.sections.find((s) => streamKey(s.name) === key);
      const source = now ?? before!;
      const matches = projects.filter((p) => p.name === source.project || p.path.replace(/\.md$/i, '') === source.project);
      return {
        name: source.name,
        ...(matches.length === 1 && { project: matches[0].path }),
        ...(before && { before: before.flag }),
        ...(now && { now: now.flag }),
        progress: now?.progress.filter((line) => !before?.progress.includes(line)) ?? [],
        next: now?.next ?? [],
        carried: now?.blockers.filter((line) => before?.blockers.includes(line)) ?? [],
        blockers: now?.blockers.filter((line) => !before?.blockers.includes(line)) ?? [],
      };
    }),
  };
}
export type WeekChanges = ReturnType<typeof weekChanges>;
export const productionStages = ['Draft', 'Review', 'Ready'] as const;
export type ProductionStage = (typeof productionStages)[number];
export type Assignment = { stage: ProductionStage; owner: string; deadline: string };
export type ProductionBoard = { path: string; title: string; pieces: ({ id: string; headline: string; section: string } & Assignment)[] }[];
