import { PURE_IDS, type Choice, type Mix, type PureId, type StrategyId } from './types';

export interface StrategyInfo {
  name: string;
  /** One line for under the lane title. */
  blurb: string;
  /** The rule as a sentence, for the table in "How it works". */
  rule: string;
}

export const STRATEGIES: Record<StrategyId, StrategyInfo> = {
  meek: {
    name: 'Meek',
    blurb: 'Stops as soon as possible: the first space behind the last parked car.',
    rule: 'Park in the space just behind the outermost parked car, without looking further. If that car stands in the gate space, take the first free space on the way in.',
  },
  optimistic: {
    name: 'Optimistic',
    blurb: 'Drives all the way to the door, then backs out to the nearest free space.',
    rule: 'Drive to the door, passing every free space. Then reverse to the free space closest to the door.',
  },
  prudent: {
    name: 'Prudent',
    blurb: 'Passes the last parked car and takes the first gap it meets.',
    rule: 'Drive past the outermost parked car and into the first gap between parked cars, up to its door-side end. With no gap anywhere, reach the door and back out to the space behind the outermost car.',
  },
  threshold: {
    name: 'Threshold',
    blurb: 'Ignores every space until it is close enough to the door, then takes the first one.',
    rule: 'Ignore free spaces further out than the limit. Inside the limit, take the first free stretch, up to its door-side end. With nothing free inside, reach the door and back out to the nearest free space.',
  },
  mix: {
    name: 'Mixed crowd',
    blurb: 'Each driver is one of the four types, in the shares set under Settings.',
    rule: 'Every driver draws a type once, in the shares set under Settings, and keeps it in every lot.',
  },
};

/**
 * `occupied` is indexed 1..spaces; 0 means free. Space 1 is at the door and cars come in from
 * beyond the last space. A driver sees the space beside the car and the unbroken run of free
 * spaces ahead of it, nothing more.
 */
export function choose(
  strategy: PureId,
  occupied: Int32Array,
  spaces: number,
  threshold: number,
  knownSpan = -1,
): Choice {
  // The simulation keeps track of the outermost car; a bare lot has to be searched for it.
  let span = knownSpan;
  if (span < 0) {
    span = spaces;
    while (span > 0 && occupied[span] === 0) span--;
  }

  if (span === 0) return { space: 1, backtrack: false };

  if (strategy === 'meek') {
    if (span < spaces) return { space: span + 1, backtrack: false };
    for (let k = spaces - 1; k >= 1; k--) {
      if (occupied[k] === 0) return { space: k, backtrack: false };
    }
    return { space: 0, backtrack: false };
  }

  if (strategy === 'prudent') {
    let k = span - 1;
    while (k >= 1 && occupied[k] !== 0) k--;
    if (k >= 1) {
      while (k > 1 && occupied[k - 1] === 0) k--;
      return { space: k, backtrack: false };
    }
    return span < spaces ? { space: span + 1, backtrack: true } : { space: 0, backtrack: false };
  }

  // Optimistic is the threshold rule with nothing inside the limit.
  const limit = strategy === 'optimistic' ? 0 : Math.min(threshold, spaces);
  let k = limit;
  while (k >= 1 && occupied[k] !== 0) k--;
  if (k >= 1) {
    while (k > 1 && occupied[k - 1] === 0) k--;
    return { space: k, backtrack: false };
  }
  // Nothing inside the limit: the driver is at the door. Space 1 can be taken on the way past.
  for (k = 1; k <= spaces; k++) {
    if (occupied[k] === 0) return { space: k, backtrack: k > 1 };
  }
  return { space: 0, backtrack: false };
}

/** Which of the four types a driver is in a mixed lot; `draw` is uniform on [0, 1). */
export function typeFromDraw(mix: Mix, draw: number): PureId {
  const total = mix[0] + mix[1] + mix[2] + mix[3];
  if (total <= 0) return 'prudent';
  let edge = 0;
  for (let i = 0; i < 4; i++) {
    edge += mix[i] / total;
    if (draw < edge) return PURE_IDS[i];
  }
  return PURE_IDS[3];
}
