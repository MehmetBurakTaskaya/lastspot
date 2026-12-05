import { choose, typeFromDraw } from './strategies';
import { PURE_IDS, type Drivers, type LotConfig, type PureId, type StrategyId } from './types';

export interface Simulation {
  readonly config: LotConfig;
  readonly strategy: StrategyId;
  readonly drivers: Drivers;
  /** Driver number + 1 in each space, 0 when free. Index 0 is unused. */
  readonly occupied: Int32Array;
  /** Per driver: the space taken, 0 if turned away, -1 if not arrived yet. */
  readonly space: Int32Array;
  /** Seconds in the car inside the lot, including any time lost turning. */
  readonly drive: Float32Array;
  /** Seconds on foot. */
  readonly walk: Float32Array;
  readonly backtrack: Uint8Array;
  /** Seconds lost against driving straight to the best space that was free on arrival. */
  readonly regret: Float32Array;
  /** Index into PURE_IDS: the rule this driver followed here. */
  readonly type: Uint8Array;
  /** Drivers who have arrived so far. */
  readonly arrived: number;
  readonly parkedNow: number;
  readonly turnedAway: number;
  readonly time: number;
  /** Outermost occupied space, 0 for an empty lot. */
  readonly span: number;
  /** Integral of the span over time, for its average. */
  readonly spanTime: number;
  /** True once every driver has arrived and left again. */
  readonly finished: boolean;
  /** Processes every arrival and departure up to and including `time`. */
  advance(time: number): void;
}

/** A binary min-heap of departures, keyed by time. */
class Departures {
  private times: number[] = [];
  private who: number[] = [];

  get size() {
    return this.times.length;
  }

  peek() {
    return this.times[0];
  }

  push(time: number, driver: number) {
    const { times, who } = this;
    let i = times.length;
    times.push(time);
    who.push(driver);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (times[parent] <= time) break;
      times[i] = times[parent];
      who[i] = who[parent];
      i = parent;
    }
    times[i] = time;
    who[i] = driver;
  }

  pop(): number {
    const { times, who } = this;
    const top = who[0];
    const time = times.pop()!;
    const driver = who.pop()!;
    const n = times.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && times[child + 1] < times[child]) child++;
        if (times[child] >= time) break;
        times[i] = times[child];
        who[i] = who[child];
        i = child;
      }
      times[i] = time;
      who[i] = driver;
    }
    return top;
  }
}

/**
 * One lot under one strategy. Time jumps from event to event. A driver decides at the moment of
 * arrival and the space is theirs from then on, as in the paper, where every car has parked
 * before the next one enters.
 */
export function createSimulation(
  config: LotConfig,
  strategy: StrategyId,
  drivers: Drivers,
): Simulation {
  const { spaces } = config;
  const n = drivers.count;
  const occupied = new Int32Array(spaces + 1);
  const space = new Int32Array(n).fill(-1);
  const drive = new Float32Array(n);
  const walk = new Float32Array(n);
  const backtrack = new Uint8Array(n);
  const regret = new Float32Array(n);
  const type = new Uint8Array(n);
  const departures = new Departures();

  const perSpaceDrive = config.spacing / config.driveSpeed;
  const perSpaceWalk = (config.walkLegs * config.spacing) / config.walkSpeed;
  const fixedType = strategy === 'mix' ? -1 : PURE_IDS.indexOf(strategy as PureId);

  let next = 0;
  let parkedNow = 0;
  let turnedAway = 0;
  let time = 0;
  let span = 0;
  let spanTime = 0;

  const moveTo = (t: number) => {
    spanTime += span * (t - time);
    time = t;
  };

  const leave = () => {
    moveTo(departures.peek());
    const k = space[departures.pop()];
    occupied[k] = 0;
    parkedNow--;
    if (k === span) while (span > 0 && occupied[span] === 0) span--;
  };

  const arrive = (i: number) => {
    moveTo(drivers.arrival[i]);
    const t =
      fixedType >= 0 ? fixedType : PURE_IDS.indexOf(typeFromDraw(config.mix, drivers.typeDraw[i]));
    type[i] = t;
    const pick = choose(PURE_IDS[t], occupied, spaces, config.threshold, span);
    if (pick.space === 0) {
      space[i] = 0;
      turnedAway++;
      return;
    }

    const origin = config.driveFrom === 'gate' ? spaces + 1 : span + 1;
    const cost = (k: number) => (origin - k) * perSpaceDrive + k * perSpaceWalk;
    let nearest = 1;
    while (occupied[nearest] !== 0) nearest++;
    let farthest = Math.min(origin, spaces);
    while (occupied[farthest] !== 0) farthest--;
    const best = Math.min(cost(nearest), cost(farthest));

    const k = pick.space;
    drive[i] = pick.backtrack
      ? (origin + k) * perSpaceDrive + config.turnPenalty
      : (origin - k) * perSpaceDrive;
    walk[i] = k * perSpaceWalk;
    backtrack[i] = pick.backtrack ? 1 : 0;
    regret[i] = Math.max(0, drive[i] + walk[i] - best);
    space[i] = k;
    occupied[k] = i + 1;
    parkedNow++;
    if (k > span) span = k;
    departures.push(drivers.arrival[i] + drivers.stay[i], i);
  };

  return {
    config,
    strategy,
    drivers,
    occupied,
    space,
    drive,
    walk,
    backtrack,
    regret,
    type,
    get arrived() {
      return next;
    },
    get parkedNow() {
      return parkedNow;
    },
    get turnedAway() {
      return turnedAway;
    },
    get time() {
      return time;
    },
    get span() {
      return span;
    },
    get spanTime() {
      return spanTime;
    },
    get finished() {
      return next >= n && departures.size === 0;
    },
    advance(until: number) {
      for (;;) {
        const nextArrival = next < n ? drivers.arrival[next] : Infinity;
        const nextDeparture = departures.size > 0 ? departures.peek() : Infinity;
        // A space freed at the very moment somebody arrives is free for them.
        if (nextDeparture === Infinity && nextArrival === Infinity) break;
        if (nextDeparture <= nextArrival) {
          if (nextDeparture > until) break;
          leave();
        } else {
          if (nextArrival > until) break;
          arrive(next++);
        }
      }
      if (until > time && until < Infinity) moveTo(until);
    },
  };
}
