// Whether the weather is on, and for which town, asked for early so that Settings opens with it already there.

import { useSyncExternalStore } from 'react';
import type { WeatherView } from '../../../../preload/parts/weather';

let now: WeatherView | null = null;
const heard = new Set<() => void>();
export const setWeather = (v: WeatherView): void => { now = v; heard.forEach((h) => h()); };
export const readWeather = (): Promise<void> => window.nv.weather.view().then(setWeather, () => undefined);
export const useWeather = (): WeatherView | null => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);
