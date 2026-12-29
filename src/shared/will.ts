// A will for your notes: who gets which part of them if you can't open them yourself. Each person gets one file, sealed
// with plain words only they are given (src/shared/will-page.ts opens it). Nothing is sent or watched. Pure.

import { areaOf, projectDirs, type Area, type AreaPlaces } from './areas';
import { isPrivatePath } from './private';

export interface WillPart {
  is: 'all' | 'area' | 'project' | 'folder';
  /** An area's id, a project's note, a folder's path; nothing for all of it. */
  at: string;
  name: string;
}
export interface WillSealed {
  at: string;
  notes: number;
  files: number;
  /** The name of the file it was written to, and what was too big to go in it. */
  file: string;
  left: number;
}
export interface WillPerson {
  id: string;
  name: string;
  gets: WillPart[];
  /** What they read first. */
  letter: string;
  sealed?: WillSealed;
}
export interface Will {
  /** Whose notes they are, as the file says it. */
  from: string;
  people: WillPerson[];
}
/** One of them as they stand now. */
export interface WillNow extends WillPerson {
  now: { notes: number; files: number; changed: number };
  /** Whether this PC still has the words that open their file. */
  words: boolean;
}
export interface WillStands {
  from: string;
  people: WillNow[];
  /** Whether this PC can keep the words safely; where it can't, they are shown once. */
  keeps: boolean;
}

export const MOST_PEOPLE = 30;
export const MOST_PARTS = 60;
export const MOST_LETTER = 20_000;
/** One file past this stays out, and so does any that would take the whole past what a browser can open. */
export const MOST_FILE = 40 * 1024 * 1024;
export const MOST_ALL = 200 * 1024 * 1024;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, most) : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

function cleanPart(v: unknown): WillPart | null {
  const r = record(v);
  if (r.is === 'all') return { is: 'all', at: '', name: 'Everything' };
  const at = line(r.at, 1000).replace(/\/+$/, '');
  if ((r.is !== 'area' && r.is !== 'project' && r.is !== 'folder') || !at || isPrivatePath(at)) return null;
  return { is: r.is, at, name: line(r.name, 200) || at };
}
export function cleanPerson(v: unknown): WillPerson | null {
  const r = record(v);
  const [id, name] = [line(r.id, 40), line(r.name, 120)];
  if (!/^[\w-]+$/.test(id) || !name) return null;
  const seen = new Set<string>();
  const gets = (Array.isArray(r.gets) ? r.gets : []).map(cleanPart).filter((p): p is WillPart => !!p && !seen.has(`${p.is}\n${p.at}`) && !!seen.add(`${p.is}\n${p.at}`)).slice(0, MOST_PARTS);
  const s = record(r.sealed);
  const at = line(s.at, 40);
  return {
    id, name, gets: gets.some((p) => p.is === 'all') ? gets.filter((p) => p.is === 'all') : gets,
    letter: typeof r.letter === 'string' ? r.letter.replace(/\u0000/g, '').slice(0, MOST_LETTER) : '',
    ...(Number.isFinite(Date.parse(at)) ? { sealed: { at, notes: count(s.notes), files: count(s.files), file: line(s.file, 300), left: count(s.left) } } : {}),
  };
}
export function cleanWill(v: unknown): Will {
  const r = record(v);
  const ids = new Set<string>();
  return { from: line(r.from, 120), people: (Array.isArray(r.people) ? r.people : []).map(cleanPerson).filter((p): p is WillPerson => !!p && !ids.has(p.id) && !!ids.add(p.id)).slice(0, MOST_PEOPLE) };
}

export interface WillItem { path: string; props?: Record<string, unknown> }
/** Whether a note or file is in what somebody gets. Private notes never are, whatever was chosen. */
export function getsBy(notes: readonly WillItem[], areas: readonly Area[], places: AreaPlaces = {}): (gets: readonly WillPart[], item: WillItem) => boolean {
  const dirs = projectDirs(notes);
  return (gets, item) => {
    if (isPrivatePath(item.path)) return false;
    return gets.some((p) => {
      if (p.is === 'all') return true;
      if (p.is === 'area') return areaOf(item, areas, places)?.id === p.at;
      if (p.is === 'folder') return item.path.startsWith(`${p.at}/`);
      const dir = dirs.get(p.at);
      return item.path === p.at || (!!dir && item.path.startsWith(`${dir}/`));
    });
  };
}

/** A path moved with its note or folder: what somebody gets follows it. */
export const movedWill = (w: Will, from: string, to: string): Will => ({
  ...w,
  people: w.people.map((p) => ({ ...p, gets: p.gets.map((g) => (g.is !== 'project' && g.is !== 'folder' ? g : g.at === from ? { ...g, at: to } : g.at.startsWith(`${from}/`) ? { ...g, at: to + g.at.slice(from.length) } : g)) })),
});

/** "Home, Family and 2 more". */
export function partsWords(gets: readonly WillPart[], most = 4): string {
  const names = gets.map((g) => g.name);
  if (names.length <= 1) return names[0] ?? 'Nothing yet';
  if (names.length <= most) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
  return `${names.slice(0, most - 1).join(', ')} and ${names.length - most + 1} more`;
}

export const HOW_MANY_WORDS = 8;
/** 512 plain words: eight of them are 72 bits, and each guess has to be stretched a million times over. */
export const WILL_WORDS: readonly string[] = `
acorn actor album alley amber angle ankle apple apron arch arrow atlas attic autumn axle badge baker bamboo banana
banjo barge barley barn basil basin basket beach beacon beam bear beaver bell belt bench berry bicycle birch biscuit
blanket blossom board boat bonnet book boot bottle boulder bowl bracket braid branch brass bread breeze brick bridge
broom brook brush bucket buckle bugle bulb bundle butter button cabin cable cactus camel camera canal candle canoe
canvas canyon cape carbon cargo carpet carrot castle cedar celery cello cement chain chair chalk cheese cherry chess
chimney chisel cider cinema circle circus citrus clay cliff clock cloth cloud clover coach coast cobalt coconut coffee
collar comet compass copper coral cork corner cotton cousin cradle crane crater crayon cream creek cricket crown crumb
crystal cupboard curry curtain cushion daisy dancer dawn deer denim desert desk diamond dinner dolphin donkey door
dough dragon drawer dress drift drum duck dune dust eagle easel echo elbow elder elm ember engine envelope fabric
falcon farm feather fence fern ferry fiddle field finch fire flag flame flannel flask flint flood flour flute forest
fork fossil fountain fox frame frost fruit funnel garden garlic gate gazelle geyser ginger giraffe glacier glass globe
glove goat gold goose grain granite grape grass gravel guitar gull gully hammer hammock harbour harp harvest hawk
hazel heather hedge helmet heron hill hinge honey hook horn horse hotel igloo ink iris iron island ivory jacket jelly
jewel jigsaw jockey jungle juniper kayak kernel kettle key kiosk kitchen kite kitten koala ladder lagoon lake lamb
lamp lantern larch lasso lawn leaf lemon lentil letter lettuce lichen lighthouse lily lime linen lion lizard llama
lobster locket loom lotus lunch magnet magpie mango mantle maple marble market marsh mask meadow medal melon mill mint
mirror mitten moon moth motor mountain mouse mule muffin mushroom music mustard napkin nectar needle nest nettle
nickel noodle north nutmeg oak oasis oats ocean octopus olive onion orange orbit orchard orchid organ otter oven owl
oyster paddle page paint palace palm panda panel paper parade parcel parrot parsley pasta pastry path peach peanut
pear pearl pebble pelican pencil penguin pepper piano picnic pie pigeon pillow pilot pine pipe pirate plank planet
plate plum pocket poem pond pony poppy porch possum potato pottery prairie prism puddle pulley pumpkin puppet quail
quarry quartz quill quilt rabbit radio radish raft rain raisin raven reef ribbon rice ridge river robin rocket roof
root rope rose rowboat ruby rudder saddle sage sail salad salmon salt sand sandal sapling satin saucer scarf school
sesame shed shell shelter ship shirt shoe shore shovel silk silver skate sketch sled slipper snail snow soap sock sofa
soup spade spark sparrow spice spider spinach spiral spoon spring spruce squid stable stamp star steam stone stork
storm stove straw stream sugar summer sunset swallow swan table tailor tambourine teapot temple tennis tent thimble
thistle thread thunder tiger timber toast tomato torch tower tractor train tram trellis trout trumpet tulip tunnel
turnip turtle umbrella valley vanilla velvet village vine violet violin volcano waffle wagon walnut walrus water
wattle wave
`.trim().split(/\s+/);

/** The words as they are told apart: small letters, whatever stood between them. */
export const plainWords = (said: string): string => said.toLowerCase().normalize('NFKC').split(/[^a-z]+/).filter(Boolean).join(' ');

/** From random bytes, two to a word. */
export const wordsFrom = (random: Uint8Array): string =>
  Array.from({ length: HOW_MANY_WORDS }, (_, i) => WILL_WORDS[((random[i * 2] << 8) | random[i * 2 + 1]) % WILL_WORDS.length]).join(' ');
