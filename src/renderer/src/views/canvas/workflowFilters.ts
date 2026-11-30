import { createContext, useContext, useState } from 'react';

/** The open dashboard owns its filters while the reader and canvas exchange places. */
export const WorkflowFilters = createContext<Map<string, string> | undefined>(undefined);

export function useWorkflowFilter(key: string) {
  const filters = useContext(WorkflowFilters);
  const [value, setValue] = useState(() => filters?.get(key) ?? '');
  return [value, (next: string) => {
    filters?.set(key, next);
    setValue(next);
  }] as const;
}
