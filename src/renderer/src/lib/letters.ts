// The letters pages to hand over are set in (resources/design-fonts), at the addresses this window reads them from.

import sans from '../../../../resources/design-fonts/geist-latin.woff2?url';
import serif from '../../../../resources/design-fonts/source-serif-4-latin.woff2?url';
import type { DesignFonts } from '../../../shared/brand-document';

export const pageLetters = (): DesignFonts => ({ sans: new URL(sans, location.href).href, serif: new URL(serif, location.href).href });
