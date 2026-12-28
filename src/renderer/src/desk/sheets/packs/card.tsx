// A thing of a pack as a card: its figure, its name and how it stands, what is next for it, and its facts at the foot.

import type { MouseEvent, ReactNode } from 'react';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { useNear } from '../../kit/pack';
import { Tool } from '../../kit/parts';

export const Cards = ({ name, wide, children }: { name: string; wide?: boolean; children: ReactNode }) => <div className="g-cards pk-cards" role="group" aria-label={name} data-wide={wide || undefined}>{children}</div>;

export function Card({ figure, name, stand, children, foot, near, menu, onOpen }: { figure?: ReactNode; name: ReactNode; stand?: ReactNode; children?: ReactNode; foot?: ReactNode; near?: string | null; menu?(): MenuItem[]; onOpen?(e: MouseEvent): void }) {
  const show = useNear();
  return (
    <article className="g-card pk-thing" onPointerEnter={() => show(near)} onFocus={() => show(near)} onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu())))}>
      <header>
        {figure && <div className="pk-fig">{figure}</div>}
        <h3>{onOpen ? <button type="button" onClick={onOpen}>{name}</button> : name}</h3>
        {stand && <div className="pk-stand">{stand}</div>}
        {menu && <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu())} />}
      </header>
      {children}
      {foot && <footer>{foot}</footer>}
    </article>
  );
}
