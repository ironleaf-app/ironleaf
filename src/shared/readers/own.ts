// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages that say nothing of their own: one made for a reader says again what another page says, and a message kept for
// later hasn't been said to anybody. What is read out of the notes leaves both alone. Pure.

import { messageOf } from '../theirs/message';

export const saysAgain = (props: Record<string, unknown> | undefined): boolean => typeof props?.from_page === 'string' && !!props.from_page;
export const nothingOfItsOwn = (props: Record<string, unknown> | undefined, text: string | undefined): boolean =>
  saysAgain(props) || (typeof props?.message_to === 'string' && messageOf(text ?? '')?.done === false);
