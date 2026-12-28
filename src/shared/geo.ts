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

/** Higher-detail offline vector world coastlines ([lat, lng][]) for crisp visual orientation with zero network tiles. */
export const OFFLINE_LAND_POLYGONS: readonly (readonly [number, number][])[] = [
  // Mainland Australia (34 pts: Top End, Gulf, Cape York, East Coast, Bass Strait, Great Australian Bight, WA, Kimberley)
  [
    [-12.4, 130.8], [-11.5, 132.4], [-12.2, 136.8], [-14.8, 135.7], [-16.9, 138.8],
    [-17.6, 141.0], [-14.2, 141.6], [-10.7, 142.5], [-12.7, 143.5], [-15.5, 145.4],
    [-18.8, 146.4], [-20.5, 148.9], [-23.4, 150.9], [-25.3, 153.1], [-28.2, 153.6],
    [-31.4, 152.9], [-33.9, 151.3], [-36.9, 150.0], [-37.8, 149.9], [-38.9, 146.4],
    [-38.2, 144.7], [-38.4, 141.0], [-35.6, 138.6], [-34.7, 135.8], [-32.0, 132.5],
    [-31.8, 128.0], [-33.9, 123.5], [-35.1, 117.9], [-34.4, 115.0], [-31.9, 115.8],
    [-27.7, 114.1], [-25.6, 113.4], [-21.8, 114.1], [-20.2, 118.6], [-18.0, 122.2],
    [-16.4, 123.0], [-14.1, 126.5], [-14.8, 129.4], [-12.4, 130.8],
  ],
  // Tasmania (12 pts)
  [
    [-40.7, 144.7], [-41.0, 146.5], [-40.8, 148.3], [-41.8, 148.3], [-42.9, 147.9],
    [-43.3, 147.3], [-43.6, 146.8], [-43.4, 145.9], [-42.6, 145.2], [-41.5, 144.8],
    [-40.7, 144.7],
  ],
  // New Zealand North Island (13 pts)
  [
    [-34.4, 172.7], [-35.2, 174.3], [-36.8, 175.0], [-37.7, 176.2], [-37.7, 178.5],
    [-39.2, 177.9], [-40.4, 176.6], [-41.6, 175.3], [-41.3, 174.7], [-39.9, 175.0],
    [-39.3, 173.8], [-37.8, 174.8], [-36.3, 174.0], [-34.4, 172.7],
  ],
  // New Zealand South Island (13 pts)
  [
    [-40.5, 172.7], [-41.2, 174.3], [-42.4, 173.7], [-43.8, 173.1], [-45.1, 171.0],
    [-46.5, 169.7], [-46.6, 168.3], [-46.2, 166.7], [-45.1, 167.0], [-43.9, 168.8],
    [-42.5, 171.2], [-41.5, 171.9], [-40.5, 172.7],
  ],
  // New Guinea / PNG (16 pts)
  [
    [-1.2, 131.0], [-1.0, 134.1], [-2.5, 136.2], [-2.6, 140.8], [-4.5, 145.2],
    [-6.6, 147.8], [-9.2, 149.4], [-10.5, 150.7], [-9.6, 147.2], [-8.2, 143.6],
    [-8.9, 141.0], [-6.2, 138.3], [-4.4, 134.8], [-2.9, 132.4], [-1.2, 131.0],
  ],
  // Indonesia: Sumatra (12 pts)
  [
    [5.5, 95.3], [4.1, 98.2], [1.6, 101.6], [-0.5, 103.6], [-3.2, 105.9],
    [-5.9, 105.8], [-5.4, 103.8], [-3.6, 102.0], [-1.0, 100.3], [1.8, 98.6],
    [3.8, 96.4], [5.5, 95.3],
  ],
  // Indonesia: Java (10 pts)
  [
    [-6.1, 105.9], [-6.2, 108.5], [-6.8, 111.5], [-7.8, 114.4], [-8.5, 114.2],
    [-8.2, 111.3], [-7.7, 108.6], [-7.0, 106.4], [-6.1, 105.9],
  ],
  // Indonesia / Malaysia: Borneo (14 pts)
  [
    [6.9, 116.8], [5.4, 119.1], [2.2, 118.0], [0.5, 117.6], [-2.5, 116.4],
    [-4.1, 114.7], [-3.1, 111.8], [-1.2, 109.2], [1.8, 109.7], [3.2, 113.0],
    [5.0, 115.0], [6.9, 116.8],
  ],
  // Indonesia: Sulawesi (10 pts)
  [
    [1.6, 125.1], [0.4, 121.0], [-1.2, 123.5], [-4.5, 122.8], [-5.6, 119.5],
    [-3.6, 118.8], [-1.0, 119.3], [0.9, 120.5], [1.6, 125.1],
  ],
  // Philippines: Luzon & Mindanao (10 pts + 8 pts)
  [
    [18.5, 121.0], [18.3, 122.3], [15.8, 121.6], [13.2, 123.8], [12.7, 123.0],
    [13.8, 121.0], [15.5, 119.9], [17.5, 120.4], [18.5, 121.0],
  ],
  [
    [9.8, 125.5], [8.6, 126.4], [6.1, 125.8], [5.6, 125.2], [6.9, 122.1],
    [8.2, 123.0], [9.2, 124.7], [9.8, 125.5],
  ],
  // Japan: Honshu (15 pts), Hokkaido (9 pts), Kyushu (8 pts)
  [
    [41.4, 140.9], [40.3, 141.9], [38.3, 141.5], [36.0, 140.9], [35.0, 139.9],
    [34.5, 136.8], [33.5, 135.8], [34.4, 133.4], [34.0, 130.9], [35.5, 133.2],
    [36.7, 136.8], [38.0, 139.1], [40.0, 139.9], [41.4, 140.9],
  ],
  [
    [45.4, 141.9], [44.2, 144.3], [43.3, 145.6], [42.0, 143.2], [42.4, 141.0],
    [41.5, 140.1], [43.2, 140.4], [44.5, 141.6], [45.4, 141.9],
  ],
  [
    [33.9, 130.9], [33.1, 131.9], [31.3, 131.1], [31.0, 130.5], [32.3, 130.1],
    [33.2, 129.6], [33.9, 130.9],
  ],
  // Great Britain (17 pts)
  [
    [58.6, -3.1], [57.7, -1.8], [56.1, -2.6], [55.0, -1.4], [53.6, 0.1],
    [52.8, 1.7], [51.3, 1.4], [50.7, -1.0], [50.1, -5.6], [51.2, -4.2],
    [51.7, -5.3], [52.9, -4.7], [53.4, -3.1], [54.7, -3.5], [55.8, -5.6],
    [57.8, -5.8], [58.6, -5.0], [58.6, -3.1],
  ],
  // Ireland (11 pts)
  [
    [55.3, -7.3], [54.6, -5.5], [53.3, -6.1], [52.2, -6.4], [51.5, -9.8],
    [52.6, -9.9], [53.5, -10.2], [54.3, -10.0], [54.9, -8.5], [55.3, -7.3],
  ],
  // Iceland (10 pts)
  [
    [66.2, -23.5], [66.3, -16.0], [65.1, -13.5], [63.5, -18.8], [63.9, -22.7],
    [65.1, -24.0], [66.2, -23.5],
  ],
  // Greenland (20 pts)
  [
    [82.5, -36.0], [81.4, -17.0], [76.5, -18.5], [70.5, -22.0], [65.5, -37.5],
    [60.0, -43.5], [60.8, -46.8], [64.2, -51.8], [68.8, -53.5], [73.0, -56.0],
    [76.8, -70.0], [79.5, -67.0], [81.8, -56.0], [83.2, -39.0], [82.5, -36.0],
  ],
  // Europe + Asia (44 pts: Iberia, France, Denmark, Scandinavia, Arctic Russia, Kamchatka, China/Korea, Indochina, Malay, India, Arabia, Turkey, Greece, Italy, Alps/Med)
  [
    [36.0, -9.0], [38.7, -9.5], [43.4, -9.2], [43.5, -1.8], [48.4, -4.8],
    [50.9, 1.8], [53.4, 5.2], [57.4, 8.6], [54.8, 10.2], [57.7, 11.8],
    [59.0, 5.5], [63.5, 8.0], [69.0, 15.5], [71.1, 25.8], [69.6, 31.5],
    [66.8, 41.0], [69.5, 60.5], [73.0, 72.0], [77.5, 104.0], [73.0, 128.0],
    [70.0, 160.0], [66.0, 179.0], [60.0, 165.0], [51.0, 156.8], [59.5, 143.0],
    [53.5, 141.0], [43.0, 134.0], [38.0, 128.8], [35.0, 129.0], [35.5, 126.4],
    [39.8, 124.2], [37.4, 122.6], [31.2, 121.8], [24.5, 118.4], [22.2, 114.2],
    [20.2, 106.5], [16.0, 108.3], [10.4, 107.1], [8.6, 104.8], [13.5, 100.5],
    [7.0, 100.6], [1.4, 103.8], [5.4, 100.2], [16.4, 97.5], [22.2, 91.5],
    [21.6, 87.5], [16.2, 81.2], [8.1, 77.5], [15.4, 73.8], [22.8, 69.0],
    [25.2, 62.0], [27.0, 56.3], [30.0, 48.5], [25.2, 55.3], [22.5, 59.8],
    [16.8, 54.0], [12.8, 45.0], [12.7, 43.3], [21.5, 39.1], [29.5, 34.9],
    [30.0, 32.5], [36.4, 36.0], [36.6, 27.4], [40.2, 26.2], [41.2, 29.0],
    [45.0, 34.0], [41.2, 28.5], [40.5, 23.0], [37.5, 23.7], [39.6, 20.0],
    [45.5, 13.7], [43.5, 13.6], [40.0, 18.4], [38.0, 15.6], [40.8, 14.0],
    [44.4, 8.9], [43.3, 5.3], [41.3, 2.2], [36.0, -5.5], [36.0, -9.0],
  ],
  // Sri Lanka (8 pts)
  [
    [9.8, 80.1], [8.5, 81.2], [6.1, 81.2], [5.9, 80.4], [7.2, 79.8],
    [8.8, 79.9], [9.8, 80.1],
  ],
  // Africa (32 pts)
  [
    [35.8, -5.8], [36.8, 3.0], [37.2, 10.2], [33.5, 11.2], [32.8, 13.2],
    [31.0, 17.5], [32.9, 22.0], [31.2, 32.3], [28.0, 33.4], [22.0, 36.9],
    [15.6, 39.5], [11.8, 43.3], [11.9, 51.3], [5.0, 48.2], [-1.5, 41.5],
    [-6.8, 39.3], [-15.0, 40.7], [-20.0, 34.9], [-26.0, 33.0], [-30.0, 31.0],
    [-33.9, 25.6], [-34.8, 20.0], [-33.9, 18.4], [-28.6, 16.5], [-22.5, 14.4],
    [-16.0, 11.8], [-6.0, 12.2], [1.0, 9.4], [4.4, 9.2], [6.4, 3.4],
    [4.9, -2.0], [4.5, -7.7], [8.5, -13.3], [14.7, -17.4], [21.0, -17.0],
    [27.8, -13.1], [33.6, -7.6], [35.8, -5.8],
  ],
  // Madagascar (10 pts)
  [
    [-12.0, 49.3], [-15.5, 50.4], [-20.0, 48.9], [-25.0, 47.0], [-25.6, 45.2],
    [-23.3, 43.7], [-19.8, 44.4], [-15.8, 46.3], [-13.4, 48.3], [-12.0, 49.3],
  ],
  // North America (38 pts: Alaska, Arctic Canada, Hudson Bay, Labrador, Maritimes, US East, Florida, Gulf, Yucatan, Central America, Baja, California, PNW)
  [
    [60.0, -165.0], [65.6, -168.0], [71.3, -156.5], [69.6, -138.0], [68.2, -120.0],
    [68.4, -95.0], [63.5, -90.5], [55.0, -82.5], [51.5, -79.0], [58.5, -78.0],
    [62.5, -77.5], [60.2, -64.5], [53.0, -55.7], [47.0, -61.5], [44.6, -63.5],
    [43.6, -70.2], [41.7, -70.0], [40.6, -74.0], [35.2, -75.5], [30.7, -81.4],
    [25.2, -80.2], [25.8, -81.7], [30.0, -84.0], [29.2, -89.4], [29.3, -94.8],
    [26.0, -97.2], [19.2, -96.1], [18.5, -92.5], [21.5, -87.1], [18.5, -88.2],
    [15.8, -83.8], [10.0, -83.1], [8.9, -79.5], [8.3, -82.8], [13.5, -89.8],
    [16.2, -95.2], [20.4, -105.7], [24.0, -107.2], [31.5, -114.5], [23.0, -109.9],
    [28.0, -114.8], [32.5, -117.1], [37.8, -122.5], [43.0, -124.5], [48.4, -124.7],
    [54.5, -130.5], [59.5, -140.0], [60.5, -151.0], [55.0, -162.5], [60.0, -165.0],
  ],
  // Baffin Island (10 pts)
  [
    [73.5, -81.0], [72.0, -74.0], [68.0, -65.0], [62.8, -65.5], [64.0, -76.0],
    [68.5, -77.0], [71.5, -85.0], [73.5, -81.0],
  ],
  // Newfoundland (8 pts)
  [
    [51.6, -55.4], [48.5, -53.0], [46.6, -53.1], [47.6, -59.3], [50.0, -57.8],
    [51.6, -55.4],
  ],
  // Cuba (8 pts)
  [
    [21.9, -84.9], [23.1, -82.3], [22.5, -79.0], [20.2, -74.1], [19.8, -77.7],
    [21.5, -81.5], [21.9, -84.9],
  ],
  // South America (30 pts)
  [
    [10.5, -75.5], [12.2, -71.5], [10.5, -67.0], [10.0, -62.0], [6.5, -57.5],
    [3.8, -51.2], [0.0, -49.5], [-2.5, -44.0], [-5.5, -35.2], [-9.5, -35.5],
    [-13.0, -38.5], [-18.5, -39.7], [-22.9, -43.2], [-25.5, -48.5], [-33.5, -53.4],
    [-35.0, -56.2], [-38.5, -58.5], [-42.5, -63.8], [-46.5, -66.5], [-52.3, -68.4],
    [-55.0, -67.0], [-54.5, -71.5], [-49.0, -75.5], [-41.5, -73.8], [-33.0, -71.7],
    [-23.5, -70.5], [-18.4, -70.4], [-12.0, -77.1], [-4.8, -81.3], [-1.0, -80.8],
    [4.0, -77.4], [8.5, -77.4], [10.5, -75.5],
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
