// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline geographic coordinate resolution, distance calculation, equirectangular projection,
// bounds fitting, graticules, clustering, and minimal offline land outlines. Zero network requests.

export interface GeoPoint {
  lat: number;
  lng: number;
  label?: string;
  source?: 'explicit' | 'lookup';
}

export interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface GraticuleLines {
  lats: number[];
  lngs: number[];
}

export interface MapCluster<T> {
  id: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  items: T[];
}

const EARTH_RADIUS_KM = 6371.0088;

interface KnownPlace {
  name: string;
  lat: number;
  lng: number;
  aliases?: string[];
}

/** Built-in offline lookup of major Australian cities/regions and major global capitals & hubs. */
const KNOWN_PLACES: readonly KnownPlace[] = [
  // Major Australian cities and regions
  { name: 'Sydney', lat: -33.8688, lng: 151.2093, aliases: ['sydney harbour', 'parramatta', 'bondi'] },
  { name: 'Melbourne', lat: -37.8136, lng: 144.9631, aliases: ['melbourne city', 'fitzroy', 'st kilda'] },
  { name: 'Brisbane', lat: -27.4698, lng: 153.0251 },
  { name: 'Perth', lat: -31.9505, lng: 115.8605, aliases: ['fremantle'] },
  { name: 'Adelaide', lat: -34.9285, lng: 138.6007 },
  { name: 'Canberra', lat: -35.2809, lng: 149.13 },
  { name: 'Hobart', lat: -42.8821, lng: 147.3272 },
  { name: 'Darwin', lat: -12.4634, lng: 130.8456 },
  { name: 'Gold Coast', lat: -28.0167, lng: 153.4, aliases: ['surfers paradise'] },
  { name: 'Newcastle', lat: -32.9283, lng: 151.7817 },
  { name: 'Geelong', lat: -38.1499, lng: 144.3617 },
  { name: 'Cairns', lat: -16.9186, lng: 145.7781 },
  { name: 'Townsville', lat: -19.259, lng: 146.8169 },
  { name: 'Wollongong', lat: -34.4278, lng: 150.8931 },
  { name: 'Alice Springs', lat: -23.698, lng: 133.8807 },
  { name: 'Byron Bay', lat: -28.6474, lng: 153.602 },
  { name: 'Sunshine Coast', lat: -26.65, lng: 153.0667 },
  { name: 'Launceston', lat: -41.4332, lng: 147.1441 },
  { name: 'Ballarat', lat: -37.5622, lng: 143.8503 },
  { name: 'Bendigo', lat: -36.757, lng: 144.2794 },
  { name: 'Broome', lat: -17.9614, lng: 122.2359 },

  // New Zealand & Pacific
  { name: 'Auckland', lat: -36.8485, lng: 174.7633 },
  { name: 'Wellington', lat: -41.2865, lng: 174.7762 },
  { name: 'Christchurch', lat: -43.5321, lng: 172.6362 },
  { name: 'Queenstown', lat: -45.0312, lng: 168.6626 },
  { name: 'Suva', lat: -18.1416, lng: 178.4419 },
  { name: 'Honolulu', lat: 21.3069, lng: -157.8583 },

  // Asia
  { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
  { name: 'Kyoto', lat: 35.0116, lng: 135.7681 },
  { name: 'Osaka', lat: 34.6937, lng: 135.5023 },
  { name: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { name: 'Hong Kong', lat: 22.3193, lng: 114.1694 },
  { name: 'Seoul', lat: 37.5665, lng: 126.978 },
  { name: 'Taipei', lat: 25.033, lng: 121.5654 },
  { name: 'Beijing', lat: 39.9042, lng: 116.4074 },
  { name: 'Shanghai', lat: 31.2304, lng: 121.4737 },
  { name: 'Bangkok', lat: 13.7563, lng: 100.5018 },
  { name: 'Kuala Lumpur', lat: 3.139, lng: 101.6869 },
  { name: 'Jakarta', lat: -6.2088, lng: 106.8456 },
  { name: 'Bali', lat: -8.3405, lng: 115.092, aliases: ['denpasar', 'ubud'] },
  { name: 'Manila', lat: 14.5995, lng: 120.9842 },
  { name: 'Hanoi', lat: 21.0278, lng: 105.8342 },
  { name: 'New Delhi', lat: 28.6139, lng: 77.209, aliases: ['delhi'] },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, aliases: ['bangalore'] },
  { name: 'Dubai', lat: 25.2048, lng: 55.2708 },
  { name: 'Abu Dhabi', lat: 24.4539, lng: 54.3773 },
  { name: 'Doha', lat: 25.2854, lng: 51.531 },

  // Europe
  { name: 'London', lat: 51.5072, lng: -0.1276 },
  { name: 'Edinburgh', lat: 55.9533, lng: -3.1883 },
  { name: 'Dublin', lat: 53.3498, lng: -6.2603 },
  { name: 'Paris', lat: 48.8566, lng: 2.3522 },
  { name: 'Berlin', lat: 52.52, lng: 13.405 },
  { name: 'Munich', lat: 48.1351, lng: 11.582 },
  { name: 'Amsterdam', lat: 52.3676, lng: 4.9041 },
  { name: 'Brussels', lat: 50.8503, lng: 4.3517 },
  { name: 'Zurich', lat: 47.3769, lng: 8.5417 },
  { name: 'Geneva', lat: 46.2044, lng: 6.1432 },
  { name: 'Bern', lat: 46.948, lng: 7.4474 },
  { name: 'Vienna', lat: 48.2082, lng: 16.3738 },
  { name: 'Prague', lat: 50.0755, lng: 14.4378 },
  { name: 'Warsaw', lat: 52.2297, lng: 21.0122 },
  { name: 'Rome', lat: 41.9028, lng: 12.4964 },
  { name: 'Milan', lat: 45.4642, lng: 9.19 },
  { name: 'Madrid', lat: 40.4168, lng: -3.7038 },
  { name: 'Barcelona', lat: 41.3874, lng: 2.1686 },
  { name: 'Lisbon', lat: 38.7223, lng: -9.1393 },
  { name: 'Athens', lat: 37.9838, lng: 23.7275 },
  { name: 'Stockholm', lat: 59.3293, lng: 18.0686 },
  { name: 'Oslo', lat: 59.9139, lng: 10.7522 },
  { name: 'Copenhagen', lat: 55.6761, lng: 12.5683 },
  { name: 'Helsinki', lat: 60.1699, lng: 24.9384 },
  { name: 'Reykjavik', lat: 64.1466, lng: -21.9426 },
  { name: 'Istanbul', lat: 41.0082, lng: 28.9784 },

  // Americas
  { name: 'New York', lat: 40.7128, lng: -74.006, aliases: ['new york city', 'manhattan', 'brooklyn'] },
  { name: 'Washington', lat: 38.9072, lng: -77.0369, aliases: ['washington dc'] },
  { name: 'San Francisco', lat: 37.7749, lng: -122.4194 },
  { name: 'Los Angeles', lat: 34.0522, lng: -118.2437 },
  { name: 'Seattle', lat: 47.6062, lng: -122.3321 },
  { name: 'Chicago', lat: 41.8781, lng: -87.6298 },
  { name: 'Boston', lat: 42.3601, lng: -71.0589 },
  { name: 'Austin', lat: 30.2672, lng: -97.7431 },
  { name: 'Denver', lat: 39.7392, lng: -104.9903 },
  { name: 'Ottawa', lat: 45.4215, lng: -75.6972 },
  { name: 'Toronto', lat: 43.6532, lng: -79.3832 },
  { name: 'Vancouver', lat: 49.2827, lng: -123.1207 },
  { name: 'Montreal', lat: 45.5017, lng: -73.5673 },
  { name: 'Mexico City', lat: 19.4326, lng: -99.1332 },
  { name: 'Brasilia', lat: -15.7975, lng: -47.8919 },
  { name: 'Sao Paulo', lat: -23.5505, lng: -46.6333 },
  { name: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729 },
  { name: 'Buenos Aires', lat: -34.6037, lng: -58.3816 },
  { name: 'Santiago', lat: -33.4489, lng: -70.6693 },
  { name: 'Lima', lat: -12.0464, lng: -77.0428 },
  { name: 'Bogota', lat: 4.711, lng: -74.0721 },

  // Africa
  { name: 'Cairo', lat: 30.0444, lng: 31.2357 },
  { name: 'Nairobi', lat: -1.2921, lng: 36.8219 },
  { name: 'Cape Town', lat: -33.9249, lng: 18.4241 },
  { name: 'Johannesburg', lat: -26.2041, lng: 28.0473 },
  { name: 'Pretoria', lat: -25.7479, lng: 28.2293 },
  { name: 'Lagos', lat: 6.5244, lng: 3.3792 },
  { name: 'Casablanca', lat: 33.5731, lng: -7.5898 },
];

const PLACE_INDEX = new Map<string, GeoPoint>();
const PLACE_KEYS_BY_LENGTH: string[] = [];

for (const p of KNOWN_PLACES) {
  const pt: GeoPoint = { lat: p.lat, lng: p.lng, label: p.name, source: 'lookup' };
  const keys = [p.name.toLowerCase(), ...(p.aliases ?? []).map((a) => a.toLowerCase())];
  for (const k of keys) {
    if (!PLACE_INDEX.has(k)) {
      PLACE_INDEX.set(k, pt);
      PLACE_KEYS_BY_LENGTH.push(k);
    }
  }
}
PLACE_KEYS_BY_LENGTH.sort((a, b) => b.length - a.length);

/** Coarse offline landmass outlines ([lat, lng][]) for visual orientation with zero network tiles. */
export const OFFLINE_LAND_POLYGONS: readonly (readonly [number, number][])[] = [
  // Mainland Australia
  [
    [-12.2, 130.8], [-12.3, 136.8], [-15.8, 136.5], [-17.6, 141.0], [-10.8, 142.5],
    [-15.5, 145.4], [-20.0, 148.9], [-24.5, 152.3], [-28.2, 153.6], [-33.9, 151.3],
    [-37.5, 150.0], [-38.8, 146.4], [-38.3, 141.0], [-35.6, 138.6], [-32.0, 132.5],
    [-33.8, 123.5], [-35.0, 117.9], [-34.3, 115.0], [-31.9, 115.8], [-26.0, 113.5],
    [-21.8, 114.1], [-19.8, 119.8], [-17.9, 122.2], [-14.0, 126.5], [-12.2, 130.8],
  ],
  // Tasmania
  [[-40.7, 144.7], [-40.8, 148.3], [-43.6, 146.9], [-42.8, 145.3], [-40.7, 144.7]],
  // New Zealand (North + South simplified)
  [[-34.5, 173.0], [-37.8, 178.4], [-41.4, 175.3], [-39.3, 173.8], [-34.5, 173.0]],
  [[-41.0, 172.7], [-43.7, 172.9], [-46.6, 168.4], [-45.5, 166.7], [-41.0, 172.7]],
  // North America
  [
    [60.0, -165.0], [70.0, -156.0], [69.0, -135.0], [63.0, -90.0], [53.0, -56.0],
    [44.0, -66.0], [35.0, -75.5], [25.2, -80.2], [29.5, -89.5], [26.0, -97.2],
    [19.0, -96.0], [14.5, -92.0], [22.8, -106.0], [32.5, -117.1], [48.4, -124.7],
    [58.0, -137.0], [60.0, -165.0],
  ],
  // South America
  [
    [10.5, -75.5], [10.0, -62.0], [0.0, -50.0], [-5.8, -35.2], [-22.9, -43.2],
    [-34.8, -56.0], [-54.8, -68.3], [-46.0, -75.0], [-18.5, -70.5], [-4.5, -81.3],
    [7.5, -78.0], [10.5, -75.5],
  ],
  // Europe + Asia (simplified continental loop)
  [
    [36.0, -9.0], [43.5, -9.2], [48.5, -4.5], [51.0, 2.0], [58.0, 5.5],
    [70.0, 25.0], [68.0, 60.0], [72.0, 110.0], [66.0, 170.0], [52.0, 141.0],
    [40.0, 129.0], [31.2, 121.8], [22.3, 114.2], [10.5, 107.0], [1.4, 103.8],
    [16.0, 96.5], [22.0, 88.5], [8.1, 77.5], [24.8, 67.0], [26.0, 56.0],
    [12.8, 43.3], [30.0, 32.5], [36.5, 36.0], [40.5, 26.5], [37.5, 23.5],
    [45.5, 13.5], [43.3, 5.3], [36.0, -5.5], [36.0, -9.0],
  ],
  // Great Britain
  [[50.2, -5.4], [51.4, 1.4], [57.7, -1.8], [58.5, -5.0], [53.4, -3.1], [50.2, -5.4]],
  // Japan
  [[31.5, 130.5], [35.7, 140.8], [41.5, 141.4], [38.0, 138.8], [34.0, 131.0], [31.5, 130.5]],
  // Africa
  [
    [35.8, -5.8], [37.2, 10.2], [31.2, 32.3], [11.8, 51.3], [-1.5, 41.5],
    [-15.0, 40.7], [-26.0, 33.0], [-34.4, 18.5], [-22.5, 14.4], [-6.0, 12.2],
    [4.5, 9.2], [5.2, -4.0], [14.7, -17.4], [27.5, -13.2], [35.8, -5.8],
  ],
];

function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(t)) {
      const n = Number(t);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

/** Strips wikilink markup like "[[Melbourne|Melb]]" -> "Melbourne". */
function cleanPlaceText(raw: string): string {
  return raw
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => alias || target)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parses a coordinate pair string like "-37.8136, 144.9631" or "37.8136° S, 144.9631° E". */
export function parseCoordString(raw: string): GeoPoint | null {
  const s = raw.trim().replace(/^[(\[]\s*|\s*[)\]]$/g, '');
  if (!s) return null;

  // Cardinal form: "37.8136° S, 144.9631° E"
  const cardinal = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([ns])\s*[,;\s]\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([ew])$/i.exec(s);
  if (cardinal) {
    let lat = Number(cardinal[1]);
    let lng = Number(cardinal[3]);
    if (cardinal[2].toLowerCase() === 's') lat = -Math.abs(lat);
    if (cardinal[4].toLowerCase() === 'w') lng = -Math.abs(lng);
    return isValidLatLng(lat, lng) ? { lat, lng, source: 'explicit' } : null;
  }

  // Plain numeric pair: "-33.8688, 151.2093" or "-33.8688; 151.2093"
  const plain = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*[,;]\s*([+-]?(?:\d+\.?\d*|\.\d+))$/.exec(s);
  if (plain) {
    const lat = Number(plain[1]);
    const lng = Number(plain[2]);
    return isValidLatLng(lat, lng) ? { lat, lng, source: 'explicit' } : null;
  }
  return null;
}

/** Resolves a major Australian city/region or global capital name to offline coordinates. */
export function lookupPlaceCoords(raw: string): GeoPoint | null {
  const cleaned = cleanPlaceText(raw);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  const exact = PLACE_INDEX.get(lower);
  if (exact) return { ...exact };

  // Split comma/dash/slash parts (e.g., "Collins St, Melbourne, Victoria")
  const parts = lower.split(/[,/|·–-]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const hit = PLACE_INDEX.get(part);
    if (hit) return { ...hit };
  }

  // Word-boundary substring match (longest place name first)
  for (const key of PLACE_KEYS_BY_LENGTH) {
    const idx = lower.indexOf(key);
    if (idx < 0) continue;
    const before = idx === 0 ? ' ' : lower[idx - 1];
    const after = idx + key.length >= lower.length ? ' ' : lower[idx + key.length];
    if (!/[a-z0-9]/i.test(before) && !/[a-z0-9]/i.test(after)) {
      return { ...PLACE_INDEX.get(key)! };
    }
  }
  return null;
}

/** Reads a coordinate pair from an arbitrary structured value (array, object, or string). */
function parseCoordValue(v: unknown, allowLookup: boolean): GeoPoint | null {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v) && v.length === 2) {
    const lat = toFiniteNumber(v[0]);
    const lng = toFiniteNumber(v[1]);
    if (lat !== null && lng !== null && isValidLatLng(lat, lng)) {
      return { lat, lng, source: 'explicit' };
    }
    return null;
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const lat = toFiniteNumber(o.lat ?? o.latitude);
    const lng = toFiniteNumber(o.lng ?? o.lon ?? o.long ?? o.longitude);
    if (lat !== null && lng !== null && isValidLatLng(lat, lng)) {
      return { lat, lng, source: 'explicit' };
    }
    return null;
  }
  if (typeof v === 'string') {
    const fromPair = parseCoordString(v);
    if (fromPair) return fromPair;
    if (allowLookup) return lookupPlaceCoords(v);
  }
  return null;
}

/**
 * Extracts coordinates from note frontmatter properties:
 * 1. Explicit numeric `lat`/`lng` (or `latitude`/`longitude`, `lon`)
 * 2. Coordinate strings/arrays/objects in `placeProp`, `coords`, `coordinates`, `geo`, `location`, `place`
 * 3. Built-in offline city/region lookup on `placeProp`, `place`, `location`, `city`, `suburb`, `region`, `venue`, `address`
 */
export function parseCoords(props: Record<string, unknown> | null | undefined, placeProp?: string): GeoPoint | null {
  if (!props || typeof props !== 'object') return null;

  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(props)) {
    lowerMap.set(k.toLowerCase(), v);
  }

  // 1. Explicit numeric lat/lng or latitude/longitude
  const latRaw = lowerMap.get('lat') ?? lowerMap.get('latitude');
  const lngRaw = lowerMap.get('lng') ?? lowerMap.get('lon') ?? lowerMap.get('long') ?? lowerMap.get('longitude');
  const latNum = toFiniteNumber(latRaw);
  const lngNum = toFiniteNumber(lngRaw);
  if (latNum !== null && lngNum !== null && isValidLatLng(latNum, lngNum)) {
    const placeVal = (placeProp ? lowerMap.get(placeProp.toLowerCase()) : undefined) ?? lowerMap.get('place') ?? lowerMap.get('location') ?? lowerMap.get('city');
    const label = typeof placeVal === 'string' && placeVal.trim() ? cleanPlaceText(placeVal) : undefined;
    return { lat: latNum, lng: lngNum, ...(label ? { label } : {}), source: 'explicit' };
  }

  // 2. Explicit coordinate strings / arrays / objects first
  const coordKeys = [placeProp?.toLowerCase(), 'coords', 'coordinates', 'geo', 'location', 'place'].filter((k): k is string => Boolean(k));
  for (const k of coordKeys) {
    const hit = parseCoordValue(lowerMap.get(k), false);
    if (hit) {
      const labelSource = lowerMap.get('place') ?? lowerMap.get('city') ?? lowerMap.get('venue');
      const label = typeof labelSource === 'string' && labelSource.trim() && !parseCoordString(labelSource) ? cleanPlaceText(labelSource) : undefined;
      return { ...hit, ...(label ? { label } : {}) };
    }
  }

  // 3. Offline city / region lookup
  const placeKeys = [placeProp?.toLowerCase(), 'place', 'location', 'city', 'suburb', 'region', 'venue', 'address'].filter((k): k is string => Boolean(k));
  for (const k of placeKeys) {
    const val = lowerMap.get(k);
    if (Array.isArray(val)) {
      for (const item of val) {
        const hit = parseCoordValue(item, true);
        if (hit) return hit;
      }
    } else {
      const hit = parseCoordValue(val, true);
      if (hit) return hit;
    }
  }

  return null;
}

/** Great-circle distance in kilometres between two points (Haversine formula). */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sLat = Math.sin(dLat / 2);
  const sLng = Math.sin(dLng / 2);
  const h = sLat * sLat + Math.cos(lat1) * Math.cos(lat2) * sLng * sLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Computes padded geographic bounds enclosing a set of points. */
export function fitGeoBounds(points: readonly { lat: number; lng: number }[], padFraction = 0.16): GeoBounds {
  if (!points.length) {
    return { minLat: -45, maxLat: -10, minLng: 112, maxLng: 156 };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    if (!isValidLatLng(p.lat, p.lng)) continue;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  if (!Number.isFinite(minLat)) {
    return { minLat: -45, maxLat: -10, minLng: 112, maxLng: 156 };
  }
  const latSpan = maxLat - minLat;
  const lngSpan = maxLng - minLng;
  const latPad = latSpan < 0.05 ? 0.6 : Math.max(0.15, latSpan * padFraction);
  const lngPad = lngSpan < 0.05 ? 0.9 : Math.max(0.2, lngSpan * padFraction);
  return {
    minLat: Math.max(-85, minLat - latPad),
    maxLat: Math.min(85, maxLat + latPad),
    minLng: Math.max(-180, minLng - lngPad),
    maxLng: Math.min(180, maxLng + lngPad),
  };
}

/** Aspect-corrected equirectangular projection from (lat, lng) into viewport pixel coordinates. */
export function projectEquirectangular(
  lat: number,
  lng: number,
  bounds: GeoBounds,
  width: number,
  height: number,
  padding = 28,
): ProjectedPoint {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const pad = Math.min(padding, Math.min(safeW, safeH) * 0.25);
  const midLat = (bounds.minLat + bounds.maxLat) / 2;
  const cosLat = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const geoW = Math.max(1e-6, (bounds.maxLng - bounds.minLng) * cosLat);
  const geoH = Math.max(1e-6, bounds.maxLat - bounds.minLat);
  const availW = Math.max(1, safeW - pad * 2);
  const availH = Math.max(1, safeH - pad * 2);
  const scale = Math.min(availW / geoW, availH / geoH);
  const drawW = geoW * scale;
  const drawH = geoH * scale;
  const offsetX = pad + (availW - drawW) / 2;
  const offsetY = pad + (availH - drawH) / 2;
  return {
    x: offsetX + (lng - bounds.minLng) * cosLat * scale,
    y: offsetY + (bounds.maxLat - lat) * scale,
  };
}

/** Computes crisp graticule latitude and longitude ticks for the current map bounds. */
export function geoGraticule(bounds: GeoBounds): GraticuleLines {
  const pickStep = (span: number) => {
    const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 45, 60];
    const target = Math.max(0.01, span / 5);
    return steps.find((s) => s >= target) ?? 60;
  };
  const series = (min: number, max: number, step: number) => {
    const out: number[] = [];
    const start = Math.ceil(min / step) * step;
    for (let v = start; v <= max + step * 1e-6 && out.length < 16; v += step) {
      out.push(Math.round(v * 1000) / 1000);
    }
    return out;
  };
  const latStep = pickStep(bounds.maxLat - bounds.minLat);
  const lngStep = pickStep(bounds.maxLng - bounds.minLng);
  return {
    lats: series(bounds.minLat, bounds.maxLat, latStep),
    lngs: series(bounds.minLng, bounds.maxLng, lngStep),
  };
}

/** Formats a latitude or longitude tick nicely (e.g., "37.8° S", "145.0° E"). */
export function formatCoordTick(value: number, axis: 'lat' | 'lng'): string {
  const abs = Math.abs(value);
  const decimals = abs < 1 || Math.abs(value - Math.round(value)) > 0.01 ? 1 : 0;
  const dir = axis === 'lat' ? (value < 0 ? 'S' : value > 0 ? 'N' : '') : value < 0 ? 'W' : value > 0 ? 'E' : '';
  return dir ? `${abs.toFixed(decimals)}° ${dir}` : '0°';
}

/** Filters items within `radiusKm` of `center`, sorted nearest first with `distanceKm` attached. */
export function filterNearPoint<T extends { lat?: number; lng?: number; coords?: GeoPoint | null; point?: GeoPoint | null }>(
  items: readonly T[],
  center: { lat: number; lng: number },
  radiusKm: number,
  getPoint?: (item: T) => { lat: number; lng: number } | null | undefined,
): Array<T & { distanceKm: number }> {
  if (!isValidLatLng(center.lat, center.lng) || !Number.isFinite(radiusKm) || radiusKm < 0) return [];
  const out: Array<T & { distanceKm: number }> = [];
  for (const item of items) {
    const pt = getPoint
      ? getPoint(item)
      : typeof item.lat === 'number' && typeof item.lng === 'number'
        ? { lat: item.lat, lng: item.lng }
        : (item.coords ?? item.point ?? null);
    if (!pt || !isValidLatLng(pt.lat, pt.lng)) continue;
    const distanceKm = haversineKm(center, pt);
    if (distanceKm <= radiusKm) {
      out.push({ ...item, distanceKm });
    }
  }
  out.sort((a, b) => a.distanceKm - b.distanceKm);
  return out;
}

/** Clusters nearby projected points within `thresholdPx` for crisp pin rendering. */
export function clusterProjectedPoints<T extends { lat: number; lng: number; x: number; y: number }>(
  points: readonly T[],
  thresholdPx = 28,
): MapCluster<T>[] {
  const clusters: MapCluster<T>[] = [];
  const thrSq = thresholdPx * thresholdPx;
  for (const p of points) {
    let hit: MapCluster<T> | null = null;
    for (const c of clusters) {
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      if (dx * dx + dy * dy <= thrSq) {
        hit = c;
        break;
      }
    }
    if (hit) {
      const n = hit.items.length;
      hit.items.push(p);
      hit.x = (hit.x * n + p.x) / (n + 1);
      hit.y = (hit.y * n + p.y) / (n + 1);
      hit.lat = (hit.lat * n + p.lat) / (n + 1);
      hit.lng = (hit.lng * n + p.lng) / (n + 1);
    } else {
      clusters.push({
        id: `c-${clusters.length}`,
        x: p.x,
        y: p.y,
        lat: p.lat,
        lng: p.lng,
        items: [p],
      });
    }
  }
  return clusters;
}
