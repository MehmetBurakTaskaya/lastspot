import { createRng, deriveSeed, exponential } from './rng';
import type { Drivers, LotConfig } from './types';

/**
 * Draws the people before any lot opens. Pass `count` for a fixed number of cars; otherwise the
 * stream stops when the gate closes at `config.duration`.
 */
export function generateDrivers(config: LotConfig, seed: number, count?: number): Drivers {
  const arrivals = createRng(deriveSeed(seed, 0));
  const stays = createRng(deriveSeed(seed, 1));
  const types = createRng(deriveSeed(seed, 2));
  const gap = 60 / config.arrivalsPerMin;
  const meanStay = config.meanStayMin * 60;
  const floor = Math.min(config.stayFloor, meanStay);

  const expected = count ?? Math.ceil((config.duration / gap) * 1.2 + 50);
  let arrival = new Float64Array(expected);
  let stay = new Float64Array(expected);
  let typeDraw = new Float32Array(expected);
  let n = 0;
  let t = 0;
  for (;;) {
    t += exponential(arrivals) * gap;
    if (count === undefined ? t >= config.duration : n >= count) break;
    if (n === arrival.length) {
      const grow = <T extends Float64Array | Float32Array>(a: T, make: (len: number) => T) => {
        const bigger = make(a.length * 2);
        bigger.set(a);
        return bigger;
      };
      arrival = grow(arrival, (len) => new Float64Array(len));
      stay = grow(stay, (len) => new Float64Array(len));
      typeDraw = grow(typeDraw, (len) => new Float32Array(len));
    }
    arrival[n] = t;
    stay[n] = floor + exponential(stays) * (meanStay - floor);
    typeDraw[n] = types();
    n++;
  }
  return {
    count: n,
    arrival: arrival.subarray(0, n),
    stay: stay.subarray(0, n),
    typeDraw: typeDraw.subarray(0, n),
  };
}
