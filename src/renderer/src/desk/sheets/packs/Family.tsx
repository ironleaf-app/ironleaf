// Family: who is where this week, by day, then milestones, rewards, papers, albums and what is being made. Plain notes
// in the vault's Family area.

import type { SheetProps } from '../../sheet';
import { partOn } from '../../../../../shared/life-modules';
import { partOfTab, useModules } from '../../../state/modules';
import { useWork } from '../../../state/workModules';
import { PackSheet } from '../../kit/pack';
import { None, Wait } from '../../kit/parts';
import { AlbumPage, AlbumsPage, PhotosOfPage } from './family/Albums';
import { MilestonesPage, PapersPage, RewardsPage } from './family/Keeps';
import { CreativePage, MakingPage } from './family/Making';
import { MemberPage } from './family/Member';
import { PARTS } from './family/Sheet';
import { useFamily, type Memories } from './family/useFamily';
import { WeekPage } from './family/Week';

const PAGES = { overview: WeekPage, milestones: MilestonesPage, rewards: RewardsPage, documents: PapersPage, albums: AlbumsPage, creative: MakingPage };

export function FamilyPack({ tab }: SheetProps) {
  const { state, failed } = useFamily();
  const { data: mem } = useWork<Memories>('memories');
  const sw = useModules();
  // Parts from before this page answer to the names they had.
  const part = (partOfTab(tab) ?? 'overview').replace(/^classic:?/, '');
  if (!state) return <PackSheet tab={tab} parts={PARTS.slice(0, 1)} here="overview" lede={failed ? 'The family’s notes couldn’t be read.' : undefined}>{failed ? <None title="Family can’t be read">{failed}</None> : <Wait name="Reading your family’s notes" />}</PackSheet>;
  const p = { tab, state, mem };
  const at = part.indexOf(':');
  const key = at < 0 ? '' : decodeURIComponent(part.slice(at + 1));
  switch (at < 0 ? '' : part.slice(0, at)) {
    case 'member': return <MemberPage key={key} {...p} path={key} />;
    case 'album': return <AlbumPage key={key} {...p} path={key} />;
    case 'person': return <PhotosOfPage key={key} {...p} name={key} />;
    case 'creative': return <CreativePage key={key} {...p} path={key} />;
  }
  const named = { people: 'albums', calendar: 'overview', members: 'overview' }[part] ?? part;
  const shown = named in PAGES && (named === 'overview' || partOn(sw, 'family', named)) ? (named as keyof typeof PAGES) : 'overview';
  const Page = PAGES[shown];
  return <Page {...p} />;
}
