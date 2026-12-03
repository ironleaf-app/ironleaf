import { createContext, useContext, useState, type Dispatch, type SetStateAction } from 'react';

export type WorkflowFilterValues = ReadonlyMap<string, string>;

/** The open dashboard keeps its filters in sync across cards and between reading and canvas. */
export const WorkflowFilters = createContext<[WorkflowFilterValues, Dispatch<SetStateAction<WorkflowFilterValues>>] | null>(null);

export function useWorkflowFilter(key: string) {
  const shared = useContext(WorkflowFilters);
  const local = useState<WorkflowFilterValues>(() => new Map());
  const [filters, setFilters] = shared ?? local;
  return [filters.get(key) ?? '', (next: string) => {
    setFilters((current) => {
      if ((current.get(key) ?? '') === next) return current;
      const updated = new Map(current);
      if (next) updated.set(key, next);
      else updated.delete(key);
      return updated;
    });
  }] as const;
}
