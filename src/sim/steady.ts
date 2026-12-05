import { generateDrivers } from './drivers';
import { createSimulation } from './simulation';
import { summarise } from './stats';
import {
  PURE_IDS,
  type LotConfig,
  type Mix,
  type PureId,
  type StrategyId,
  type Summary,
} from './types';

export interface SteadyResult {
  summary: Summary;
  /** Summary per driver type, in the order of PURE_IDS. Only differs from `summary` in a mixed lot. */
  byType: Summary[];
  /** Share of the time each space is taken; index 0 is space 1. */
  profile: Float64Array;
  /** Time-average of the outermost occupied space. */
  meanSpan: number;
  /** Time-average number of parked cars. */
  meanParked: number;
}

export interface SteadyOptions {
  cars: number;
  /** Cars at the start that are simulated but not counted, so the empty lot at opening is forgotten. */
  warmup: number;
}

/** A lot that never closes: `cars` drivers after a warm-up, at the settings in `config`. */
export function runSteady(
  config: LotConfig,
  strategy: StrategyId,
  seed: number,
  { cars, warmup }: SteadyOptions,
): SteadyResult {
  const drivers = generateDrivers(config, seed, warmup + cars);
  const sim = createSimulation(config, strategy, drivers);

  const start = warmup > 0 ? drivers.arrival[warmup - 1] : 0;
  sim.advance(start);
  const spanBefore = sim.spanTime;
  const end = drivers.arrival[drivers.count - 1];
  sim.advance(end);
  const window = end - start;

  // Time parked inside the window, per space. Cars from the warm-up still count while they stand.
  const profile = new Float64Array(config.spaces);
  let parkedTime = 0;
  for (let i = 0; i < drivers.count; i++) {
    const k = sim.space[i];
    if (k <= 0) continue;
    const from = Math.max(start, drivers.arrival[i]);
    const to = Math.min(end, drivers.arrival[i] + drivers.stay[i]);
    if (to > from) {
      profile[k - 1] += to - from;
      parkedTime += to - from;
    }
  }
  for (let k = 0; k < profile.length; k++) profile[k] /= window;

  return {
    summary: summarise(sim, warmup),
    byType: PURE_IDS.map((_, t) => summarise(sim, warmup, t)),
    profile,
    meanSpan: (sim.spanTime - spanBefore) / window,
    meanParked: parkedTime / window,
  };
}

export interface SweepPoint {
  /** Offered load as a share of the lot: arrival rate × mean stay ÷ spaces. */
  occupancy: number;
  /** Mean total cost in seconds per strategy, in the order asked for. */
  total: number[];
  drive: number[];
  walk: number[];
  turnedAway: number;
}

/** The same lot at one arrival rate, once per strategy, on the same drivers. */
export function sweepPoint(
  config: LotConfig,
  strategies: StrategyId[],
  occupancy: number,
  seed: number,
  options: SteadyOptions,
): SweepPoint {
  const at: LotConfig = {
    ...config,
    arrivalsPerMin: (occupancy * config.spaces) / config.meanStayMin,
  };
  const point: SweepPoint = { occupancy, total: [], drive: [], walk: [], turnedAway: 0 };
  for (const strategy of strategies) {
    const { summary } = runSteady(at, strategy, seed, options);
    point.total.push(summary.total);
    point.drive.push(summary.drive);
    point.walk.push(summary.walk);
    point.turnedAway = summary.arrived > 0 ? summary.turnedAway / summary.arrived : 0;
  }
  return point;
}

export interface Crossover {
  a: number;
  b: number;
  occupancy: number;
  cost: number;
}

/**
 * Where two cost curves change order, by straight-line interpolation between sweep points.
 * Differences smaller than `minGap` seconds count as undecided, so two curves that run on top
 * of each other do not produce a crossover at every wiggle.
 */
export function findCrossovers(points: SweepPoint[], minGap = 0): Crossover[] {
  const found: Crossover[] = [];
  if (points.length < 2) return found;
  const lines = points[0].total.length;
  for (let a = 0; a < lines; a++) {
    for (let b = a + 1; b < lines; b++) {
      const diff = (i: number) => points[i].total[a] - points[i].total[b];
      let decided = -1;
      for (let j = 0; j < points.length; j++) {
        if (Math.abs(diff(j)) <= minGap) continue;
        if (decided >= 0 && diff(decided) * diff(j) < 0) {
          // The last place between the two clear points where the sign actually flips.
          let i = j;
          while (i - 1 > decided && diff(i - 1) * diff(j) > 0) i--;
          const before = diff(i - 1);
          const f = before === diff(i) ? 0 : before / (before - diff(i));
          found.push({
            a,
            b,
            occupancy:
              points[i - 1].occupancy + f * (points[i].occupancy - points[i - 1].occupancy),
            cost: points[i - 1].total[a] + f * (points[i].total[a] - points[i - 1].total[a]),
          });
        }
        decided = j;
      }
    }
  }
  return found;
}

export interface LoneResult {
  crowd: PureId;
  /** Mean total cost of a driver of each type in this crowd, in the order of PURE_IDS. */
  cost: number[];
  /** How many drivers each figure rests on. */
  samples: number[];
}

/**
 * A lot where nearly everyone follows `crowd` and a few drivers of each other type are slipped
 * in: few enough to leave the lot as the crowd shapes it, enough to average over.
 */
export function loneDrivers(
  config: LotConfig,
  crowd: PureId,
  seed: number,
  options: SteadyOptions,
  share = 0.01,
): LoneResult {
  const mix = PURE_IDS.map((id) => (id === crowd ? 1 - 3 * share : share)) as Mix;
  const { byType } = runSteady({ ...config, mix }, 'mix', seed, options);
  return {
    crowd,
    cost: byType.map((s) => s.total),
    samples: byType.map((s) => s.parked),
  };
}
