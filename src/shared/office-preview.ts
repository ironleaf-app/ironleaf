// A Word, Excel or PowerPoint file as it is laid out: what the reader (desk/sheets/doc) draws, and nothing that could run
// or be fetched. Lengths are in points. The file itself is never changed.

/** How some words look. Colours are "#rrggbb". */
export interface Look { font?: string; size?: number; bold?: boolean; italic?: boolean; under?: boolean; strike?: boolean; colour?: string; mark?: string; raise?: 'up' | 'down'; caps?: 'all' | 'small'; apart?: number }
export interface Edge { w: number; colour: string; style: 'solid' | 'dashed' | 'dotted' | 'double' }
export type Edges = Partial<Record<'top' | 'right' | 'bottom' | 'left', Edge>>;
export type Place = { x: number; y: number; from: 'page' | 'margin' | 'here'; fromY: 'page' | 'margin' | 'here'; to?: 'left' | 'center' | 'right'; behind?: boolean };
export type Bit =
  | { text: string; look?: Look; link?: boolean }
  | { pic: string; w: number; h: number; alt?: string; crop?: Crop; at?: Place }
  | { box: Block[]; w: number; h: number; fill?: string; edge?: Edge; at?: Place }
  | { count: 'page' | 'pages'; look?: Look }
  | { tab: true }
  | { br: true };
/** What is cut off each side of a picture, as parts of it. */
export type Crop = [left: number, top: number, right: number, bottom: number];
export interface Para {
  kind: 'p';
  bits: Bit[];
  align?: 'left' | 'center' | 'right' | 'justify';
  before?: number; after?: number;
  /** Times the height of a line of its font, or points when `exact`; `least` is in points. */
  line?: number; exact?: boolean; least?: number;
  left?: number; right?: number; first?: number;
  marker?: { text: string; look?: Look };
  /** Its size and font where it has no words of its own. */
  look?: Look;
  level?: number;
  fill?: string; edges?: Edges;
  tabs?: { at: number; to: 'left' | 'center' | 'right'; dots?: boolean }[];
  fresh?: boolean; keep?: boolean;
}
export interface Cell { blocks: Block[]; across?: number; down?: number; fill?: string; edges?: Edges; pad?: [number, number, number, number]; at?: 'top' | 'middle' | 'bottom'; turned?: boolean }
export interface Table { kind: 't'; cols: number[]; rows: { cells: Cell[]; h?: number; exact?: boolean; head?: boolean }[]; left?: number; align?: 'center' | 'right' }
export type Block = Para | Table;

export interface Paper { w: number; h: number; top: number; right: number; bottom: number; left: number; head: number; foot: number }
export interface Section { paper: Paper; blocks: Block[]; head: Block[]; foot: Block[]; firstHead?: Block[]; firstFoot?: Block[] }

export type Shape =
  | { kind: 'rect' | 'ellipse' | 'line' }
  | { kind: 'round'; r: number; only?: 'top' }
  /** Drawn in a box `w` by `h`. */
  | { kind: 'path'; d: string; w: number; h: number };
export interface Item {
  x: number; y: number; w: number; h: number;
  turn?: number; flipX?: boolean; flipY?: boolean;
  shape?: Shape; fill?: string; edge?: Edge; arrows?: [boolean, boolean];
  pic?: string; crop?: Crop; alt?: string;
  words?: { paras: Para[]; pad: [number, number, number, number]; at: 'top' | 'middle' | 'bottom'; wrap: boolean; turned?: 'up' | 'down'; grows?: boolean };
  table?: Table;
  /** Something the reader can't draw, said in its place. */
  said?: string;
}
export interface Slide { name: string; fill?: string; pic?: string; items: Item[]; notes: string }

/** One look of a sheet's cells, shared by the cells that have it. */
export interface CellLook extends Look { fill?: string; edges?: Edges; align?: 'left' | 'center' | 'right'; at?: 'top' | 'middle' | 'bottom'; wrap?: boolean; indent?: number }
export interface GridCell { c: number; text: string; s: number; figure?: boolean; across?: number; down?: number; colour?: string }
export interface Grid { name: string; cols: number[]; rows: { r: number; h?: number; cells: GridCell[] }[]; frozen: number; lines: boolean; more: boolean; pics: { pic: string; c: number; r: number; x: number; y: number; w: number; h: number; alt?: string }[] }

export type Pictures = Record<string, { type: string; bytes: Uint8Array }>;
export type OfficePreview =
  | { kind: 'word'; sections: Section[]; cut: boolean; pics: Pictures }
  | { kind: 'slides'; w: number; h: number; slides: Slide[]; pics: Pictures }
  | { kind: 'sheets'; sheets: Grid[]; looks: CellLook[]; pics: Pictures }
  /** A compressed folder: what is in it. */
  | { kind: 'zip'; files: { name: string; size: number }[]; more: number };

export function canPreviewOffice(path: string): boolean {
  return /\.(zip|docx|docm|dotx|xlsx|xlsm|xltx|pptx|pptm|potx|ppsx)$/i.test(path);
}
