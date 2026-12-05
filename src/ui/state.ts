import { DEFAULT_CONFIG, STRATEGY_IDS, type LotConfig, type Mix, type StrategyId } from '../sim';

export interface AppState {
  config: LotConfig;
  lanes: [StrategyId, StrategyId, StrategyId];
  seed: number;
  /** Simulated seconds per real second. */
  speed: number;
  /** Number of the driver being followed, or -1. */
  follow: number;
}

export const SPEEDS = [10, 30, 60, 120, 240, 480] as const;

/** Slider ranges, shared by the settings rail and the URL parser. Speeds are in km/h. */
export const LIMITS = {
  spaces: [20, 120],
  arrivals: [0.1, 6],
  stay: [5, 120],
  open: [30, 240],
  drive: [5, 30],
  walk: [2, 7],
  turn: [0, 60],
  threshold: [1, 60],
  share: [0, 100],
} as const;

export const DEFAULT_STATE: AppState = {
  config: DEFAULT_CONFIG,
  lanes: ['meek', 'optimistic', 'prudent'],
  // The year the paper behind the three default rules came out.
  seed: 2019,
  speed: 60,
  follow: -1,
};

export function cloneState(state: AppState): AppState {
  return {
    ...state,
    config: { ...state.config, mix: [...state.config.mix] as Mix },
    lanes: [...state.lanes],
  };
}

const CODE: Record<StrategyId, string> = {
  meek: 'mk',
  optimistic: 'op',
  prudent: 'pr',
  threshold: 'th',
  mix: 'mx',
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number, digits: number) => Number(value.toFixed(digits));

function readNumber(
  params: URLSearchParams,
  key: string,
  fallback: number,
  [min, max]: readonly [number, number],
) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

export function encodeState(state: AppState): string {
  const c = state.config;
  const params = new URLSearchParams({
    lanes: state.lanes.map((id) => CODE[id]).join('-'),
    spaces: String(c.spaces),
    cars: String(round(c.arrivalsPerMin, 2)),
    stay: String(c.meanStayMin),
    open: String(Math.round(c.duration / 60)),
    drive: String(round(c.driveSpeed * 3.6, 1)),
    walk: String(round(c.walkSpeed * 3.6, 1)),
    turn: String(c.turnPenalty),
    back: c.walkLegs === 2 ? '1' : '0',
    near: String(c.threshold),
    mix: c.mix.join('-'),
    seed: String(state.seed),
    speed: String(state.speed),
  });
  if (state.follow >= 0) params.set('follow', String(state.follow + 1));
  return params.toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const d = DEFAULT_STATE;
  const state = cloneState(d);

  (params.get('lanes') ?? '').split('-').forEach((code, i) => {
    const id = STRATEGY_IDS.find((s) => CODE[s] === code);
    if (id && i < 3) state.lanes[i] = id;
  });

  const speed = readNumber(params, 'speed', d.speed, [1, 480]);
  state.speed = SPEEDS.reduce((best, s) =>
    Math.abs(s - speed) < Math.abs(best - speed) ? s : best,
  );
  state.seed = Math.round(readNumber(params, 'seed', d.seed, [0, 999999]));
  state.follow = Math.round(readNumber(params, 'follow', 0, [0, 99999])) - 1;

  const c = d.config;
  const mix = [...c.mix] as Mix;
  (params.get('mix') ?? '').split('-').forEach((raw, i) => {
    const value = Number(raw);
    if (i < 4 && raw !== '' && Number.isFinite(value)) mix[i] = Math.round(clamp(value, 0, 100));
  });
  const back = params.get('back');
  state.config = {
    ...c,
    spaces: Math.round(readNumber(params, 'spaces', c.spaces, LIMITS.spaces)),
    arrivalsPerMin: readNumber(params, 'cars', c.arrivalsPerMin, LIMITS.arrivals),
    meanStayMin: Math.round(readNumber(params, 'stay', c.meanStayMin, LIMITS.stay)),
    duration: Math.round(readNumber(params, 'open', c.duration / 60, LIMITS.open)) * 60,
    driveSpeed: readNumber(params, 'drive', c.driveSpeed * 3.6, LIMITS.drive) / 3.6,
    walkSpeed: readNumber(params, 'walk', c.walkSpeed * 3.6, LIMITS.walk) / 3.6,
    turnPenalty: Math.round(readNumber(params, 'turn', c.turnPenalty, LIMITS.turn)),
    walkLegs: back === null ? c.walkLegs : back === '0' ? 1 : 2,
    threshold: Math.round(readNumber(params, 'near', c.threshold, LIMITS.threshold)),
    mix,
  };
  return state;
}
