import {
  PURE_IDS,
  loneDrivers,
  sweepPoint,
  type LoneResult,
  type LotConfig,
  type StrategyId,
  type SweepPoint,
} from '../sim';

export interface AnalysisRequest {
  config: LotConfig;
  seed: number;
  strategies: StrategyId[];
  occupancies: number[];
  /** Cars per sweep point and strategy, after the warm-up. */
  cars: number;
  warmup: number;
  /** Cars per crowd for the lone-driver table. */
  loneCars: number;
}

export type AnalysisMessage =
  { kind: 'point'; point: SweepPoint } | { kind: 'lone'; result: LoneResult } | { kind: 'done' };

const post = (message: AnalysisMessage) => self.postMessage(message);

self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  const { config, seed, strategies, occupancies, cars, warmup, loneCars } = event.data;
  for (const occupancy of occupancies) {
    post({
      kind: 'point',
      point: sweepPoint(config, strategies, occupancy, seed, { cars, warmup }),
    });
  }
  for (const crowd of PURE_IDS) {
    post({ kind: 'lone', result: loneDrivers(config, crowd, seed, { cars: loneCars, warmup }) });
  }
  post({ kind: 'done' });
};
