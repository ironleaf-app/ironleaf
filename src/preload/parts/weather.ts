// The forecast for outside jobs: what the window may ask for.

import type { Place } from '../../shared/weather';
import type { Ask, Hear } from './types';

export interface WeatherView {
  on: boolean;
  place: string | null;
  /** When the forecast was last read. */
  at: number | null;
  /** Why there is no newer one, in words. */
  trouble: string | null;
  /** Whether a town can be looked up by name. */
  places: boolean;
}
export const weatherApi = (ask: Ask, hear: Hear) => ({
  view: () => ask<WeatherView>('weather:view'),
  /** Nothing is ever asked for until this is on. */
  on: (on: boolean) => ask<WeatherView>('weather:on', on),
  /** The places a town's name could be: the only time the name is sent. */
  find: (town: string) => ask<Place[]>('weather:find', town),
  here: (place: Place) => ask<WeatherView>('weather:here', place),
  onChanged: (fn: () => void) => hear<void>('weather:changed', fn),
});
