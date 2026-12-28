export type Ask = <T>(channel: string, ...args: unknown[]) => Promise<T>;
export type Hear = <T>(channel: string, callback: (payload: T) => void) => () => void;
