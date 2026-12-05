export const PURE_IDS = ['meek', 'optimistic', 'prudent', 'threshold'] as const;
export type PureId = (typeof PURE_IDS)[number];
export const STRATEGY_IDS = [...PURE_IDS, 'mix'] as const;
export type StrategyId = (typeof STRATEGY_IDS)[number];

/** Relative weights of the four driver types in a mixed lot, in the order of PURE_IDS. */
export type Mix = [meek: number, optimistic: number, prudent: number, threshold: number];

export interface LotConfig {
  /** Number of spaces in the row. Space 1 is next to the door, the last one is at the gate. */
  spaces: number;
  arrivalsPerMin: number;
  meanStayMin: number;
  /** Shortest possible stay, seconds. The rest of the mean is exponential. */
  stayFloor: number;
  /** Width of one space, metres. */
  spacing: number;
  /** Metres per second. */
  driveSpeed: number;
  walkSpeed: number;
  /** Seconds lost stopping and reversing when a driver has to back out from the door. */
  turnPenalty: number;
  /** 2 counts the walk to the door and back to the car, 1 only the way in. */
  walkLegs: 1 | 2;
  /** Threshold drivers take the first free space this close to the door or closer. */
  threshold: number;
  mix: Mix;
  /**
   * Where the car's distance starts counting: at the gate, or at the outer edge of the parked
   * cars, which is the only origin that makes sense in a lot without a far end.
   */
  driveFrom: 'gate' | 'edge';
  /** Seconds the gate lets cars in for. */
  duration: number;
}

/** The same people for every lane: when they arrive, how long they stay, and a draw for their type. */
export interface Drivers {
  count: number;
  arrival: Float64Array;
  stay: Float64Array;
  typeDraw: Float32Array;
}

export interface Choice {
  /** Space taken, or 0 when the lot is full. */
  space: number;
  /** True when the driver went all the way to the door and backed out. */
  backtrack: boolean;
}

export interface Summary {
  arrived: number;
  parked: number;
  turnedAway: number;
  /** Seconds, averaged over drivers who parked. */
  drive: number;
  walk: number;
  total: number;
  sd: number;
  median: number;
  p90: number;
  worst: number;
  /** Mean space number taken; 1 is the door. */
  meanSpace: number;
  backtrackShare: number;
  /** Mean time lost against driving straight to the best space that was free. */
  regret: number;
}

export const DEFAULT_CONFIG: LotConfig = {
  spaces: 60,
  arrivalsPerMin: 1.4,
  meanStayMin: 30,
  stayFloor: 120,
  spacing: 2.5,
  driveSpeed: 10 / 3.6,
  walkSpeed: 5 / 3.6,
  turnPenalty: 15,
  walkLegs: 2,
  threshold: 15,
  mix: [1, 1, 1, 0],
  driveFrom: 'gate',
  duration: 2 * 3600,
};

/**
 * The lot of Krapivsky and Redner: no far end to speak of, walking as fast as driving, a one-way
 * walk, no time lost turning, memoryless stays. Time is in units of one mean stay, so
 * `arrivalsPerMin` times `meanStayMin` is their λ; distances come out in spaces.
 */
export function paperConfig(lambda: number, spaces: number): LotConfig {
  return {
    spaces,
    arrivalsPerMin: lambda,
    meanStayMin: 1,
    stayFloor: 0,
    spacing: 1,
    driveSpeed: 1,
    walkSpeed: 1,
    turnPenalty: 0,
    walkLegs: 1,
    threshold: 0,
    mix: [1, 1, 1, 0],
    driveFrom: 'edge',
    duration: 0,
  };
}

/** Cars that would be parked on average if the lot had no end: arrival rate times mean stay. */
export function offeredLoad(config: LotConfig): number {
  return config.arrivalsPerMin * config.meanStayMin;
}
