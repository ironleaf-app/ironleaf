// Weather for outside jobs: off to begin with, the town chosen from a list or its position typed, and exactly what is sent
// to whom.

import { useEffect, useState, type FormEvent } from 'react';
import { PLACES_FROM, readSpot, WEATHER_FROM, type Place } from '../../../../../shared/weather';
import type { WeatherView } from '../../../../../preload/parts/weather';
import { errorMessage } from '../../../lib/errors';
import { readWeather, setWeather, useWeather } from '../../../parts/money/weather';
import { readNoticed } from '../../../parts/noticed/noticed';
import { Btn, Field, Switch, Word } from '../../kit/parts';
import { goOut, Setting, when } from './parts';

export function Weather() {
  const now = useWeather();
  const [town, setTown] = useState('');
  const [found, setFound] = useState<Place[] | null>(null);
  const [byHand, setByHand] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  useEffect(() => void readWeather(), []);
  const doing = <T,>(job: Promise<T>, then: (v: T) => void, fell?: () => void) => { setBusy(true); setWrong(''); void job.then(then, (e: unknown) => { setWrong(errorMessage(e)); fell?.(); void readWeather(); }).finally(() => setBusy(false)); };
  const run = (job: Promise<WeatherView>) => doing(job, (v) => { setWeather(v); setFound(null); setTown(''); setByHand(false); void readNoticed(); });
  // A town that can't be looked up can still be given by where it is.
  const find = () => { setFound(null); doing(window.nv.weather.find(town), setFound, () => setByHand(true)); };
  const from = <Word className="mo-from" onClick={() => goOut(WEATHER_FROM)}>MET Norway</Word>;
  const spot = !!now && (byHand || !now.places);
  return (
    <>
      <Setting name="Weather for outside jobs" say="When a step done outside falls on a wet, windy or very hot day, Today says so, with the nearest day that suits. It reads steps that begin with paint, pour, dig or plant, work on a roof, and any marked #outside.">
        {now && <Switch on={now.on} name="Weather for outside jobs" disabled={busy} onChange={(on) => run(window.nv.weather.on(on))} />}
      </Setting>
      {now?.on && (
        <Setting name="Your town" say={!now.place ? 'No forecast is asked for until you choose one.' : <>
          {now.place}. {now.at ? <>Forecast from {from}, read {when(now.at)}. </> : !now.trouble && 'The forecast is asked for once an outside job is coming up. '}{now.trouble}
        </>} below={<div className="mo-find">
          {wrong && <p className="set-wrong" role="alert">{wrong}</p>}
          {found && !spot && (found.length ? <ul className="mo-towns" aria-label="Which one">{found.map((p) => <li key={p.name}><Btn disabled={busy} onClick={() => run(window.nv.weather.here(p))}>{p.name}</Btn></li>)}</ul>
            : <p className="d-said">No town by that name was found. Try the nearest bigger one.</p>)}
          {found && !spot && <p className="d-said">Places from <Word onClick={() => goOut(PLACES_FROM)}>OpenStreetMap contributors</Word></p>}
          {spot ? <Spot busy={busy} onGive={(p) => run(window.nv.weather.here(p))} say={now.places || wrong ? '' : 'Towns can’t be looked up by name just now, but a position does as well. '} />
            : <Word className="mo-other" onClick={() => { setByHand(true); setFound(null); setWrong(''); }}>Type its latitude and longitude instead</Word>}
          {spot && now.places && <Word className="mo-other" onClick={() => { setByHand(false); setWrong(''); }}>Find it by name instead</Word>}
        </div>}>
          {!spot && <form className="mo-town" onSubmit={(e) => { e.preventDefault(); if (town.trim().length > 1) find(); }}>
            <input className="d-box set-box" aria-label="Your town" value={town} placeholder={now.place ? 'Another town' : 'Its name'} spellCheck={false} onChange={(e) => setTown(e.target.value)} />
            <Btn type="submit" disabled={busy || town.trim().length < 2}>Find it</Btn>
          </form>}
        </Setting>
      )}
      <p className="d-said">{now?.on === false && 'Off, nothing is sent anywhere. '}The forecast is from {from}. While this is on and an outside job is coming up, it is sent your town’s position every few hours, to about a kilometre. Your town’s name goes to OpenStreetMap, only when you press Find it. Both see your internet address, as any website does. Nothing from your notes is ever sent.</p>
    </>
  );
}

/** A position typed by hand: it needs nobody to look it up. */
function Spot({ busy, say, onGive }: { busy: boolean; say: string; onGive(p: Place): void }) {
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [wrong, setWrong] = useState(false);
  const give = (e: FormEvent) => {
    e.preventDefault();
    const p = readSpot(lat, lon);
    setWrong(!p);
    if (p) onGive(p);
  };
  const box = (name: string, value: string, change: (v: string) => void) => <Field name={name}><input className="d-box" value={value} spellCheck={false} aria-invalid={wrong || undefined} onChange={(e) => { change(e.target.value); setWrong(false); }} /></Field>;
  return (
    <form className="mo-spot" onSubmit={give}>
      {box('Latitude', lat, setLat)}
      {box('Longitude', lon, setLon)}
      <Btn type="submit" disabled={busy || !lat.trim()}>Use it</Btn>
      {wrong ? <p className="set-wrong" role="alert">Latitude is a number from 0 to 90 and longitude from 0 to 180, with a minus in front for south and for west.</p>
        : <p className="d-said">{say}Any map gives both as numbers. South and west have a minus in front.</p>}
    </form>
  );
}
