import type { Simulation } from './simulation';
import type { Summary } from './types';

const EMPTY: Summary = {
  arrived: 0,
  parked: 0,
  turnedAway: 0,
  drive: 0,
  walk: 0,
  total: 0,
  sd: 0,
  median: 0,
  p90: 0,
  worst: 0,
  meanSpace: 0,
  backtrackShare: 0,
  regret: 0,
};

export function quantile(sorted: ArrayLike<number>, q: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

/**
 * What the drivers numbered `from` up to the latest arrival paid. `type` limits it to one kind
 * of driver in a mixed lot (an index into PURE_IDS).
 */
export function summarise(sim: Simulation, from = 0, type = -1): Summary {
  const totals: number[] = [];
  let arrived = 0;
  let turnedAway = 0;
  let drive = 0;
  let walk = 0;
  let spaceSum = 0;
  let backtracks = 0;
  let regret = 0;
  for (let i = from; i < sim.arrived; i++) {
    if (type >= 0 && sim.type[i] !== type) continue;
    arrived++;
    if (sim.space[i] === 0) {
      turnedAway++;
      continue;
    }
    drive += sim.drive[i];
    walk += sim.walk[i];
    spaceSum += sim.space[i];
    backtracks += sim.backtrack[i];
    regret += sim.regret[i];
    totals.push(sim.drive[i] + sim.walk[i]);
  }
  const parked = totals.length;
  if (parked === 0) return { ...EMPTY, arrived, turnedAway };

  const mean = (drive + walk) / parked;
  let squares = 0;
  for (const value of totals) squares += (value - mean) ** 2;
  const sorted = Float64Array.from(totals).sort();
  return {
    arrived,
    parked,
    turnedAway,
    drive: drive / parked,
    walk: walk / parked,
    total: mean,
    sd: Math.sqrt(squares / parked),
    median: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    worst: sorted[parked - 1],
    meanSpace: spaceSum / parked,
    backtrackShare: backtracks / parked,
    regret: regret / parked,
  };
}
