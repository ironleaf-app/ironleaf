// One line of Today's "Also": what it is, and what opens it.

import type { MouseEvent, ReactNode } from 'react';
import { Row } from '../../kit/parts';

export const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

export function Line({ say, more, late, open, acts, always }: { say: ReactNode; more?: ReactNode; late?: string; open?(e: MouseEvent): void; acts?: ReactNode; always?: boolean }) {
  return <Row name={say} say={more} aside={late} late={!!late} onOpen={open} acts={acts} always={always} />;
}
