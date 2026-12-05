import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  PURE_IDS,
  STRATEGY_IDS,
  createSimulation,
  findCrossovers,
  generateDrivers,
  loneDrivers,
  paperConfig,
  runSteady,
  summarise,
  sweepPoint,
  type LotConfig,
  type StrategyId,
  type SweepPoint,
} from '../src/sim';

const busy: LotConfig = { ...DEFAULT_CONFIG, arrivalsPerMin: 2.2, mix: [1, 1, 1, 1] };

function run(config: LotConfig, strategy: StrategyId, seed: number) {
  const drivers = generateDrivers(config, seed);
  const sim = createSimulation(config, strategy, drivers);
  sim.advance(Infinity);
  return sim;
}

describe('determinism', () => {
  it('gives the same lot for the same seed', () => {
    for (const strategy of STRATEGY_IDS) {
      const a = run(busy, strategy, 7);
      const b = run(busy, strategy, 7);
      expect(Array.from(a.space)).toEqual(Array.from(b.space));
      expect(Array.from(a.drive)).toEqual(Array.from(b.drive));
    }
  });

  it('gives different drivers for a different seed', () => {
    const a = generateDrivers(busy, 7);
    const b = generateDrivers(busy, 8);
    expect(Array.from(a.arrival.slice(0, 20))).not.toEqual(Array.from(b.arrival.slice(0, 20)));
  });

  it('does not depend on how time is stepped', () => {
    const drivers = generateDrivers(busy, 3);
    const whole = createSimulation(busy, 'mix', drivers);
    whole.advance(Infinity);
    const stepped = createSimulation(busy, 'mix', drivers);
    for (let t = 0; !stepped.finished; t += 0.7) stepped.advance(t);
    expect(Array.from(stepped.space)).toEqual(Array.from(whole.space));
  });

  it('keeps the arrival times when only the stay changes', () => {
    const a = generateDrivers(busy, 5);
    const b = generateDrivers({ ...busy, meanStayMin: 50 }, 5);
    expect(Array.from(b.arrival)).toEqual(Array.from(a.arrival));
  });
});

describe('bookkeeping', () => {
  it('never puts two cars in one space', () => {
    for (const strategy of STRATEGY_IDS) {
      const sim = run(busy, strategy, 11);
      const bySpace = new Map<number, Array<[number, number]>>();
      for (let i = 0; i < sim.drivers.count; i++) {
        const k = sim.space[i];
        if (k === 0) continue;
        expect(k).toBeGreaterThanOrEqual(1);
        expect(k).toBeLessThanOrEqual(busy.spaces);
        const list = bySpace.get(k) ?? [];
        list.push([sim.drivers.arrival[i], sim.drivers.arrival[i] + sim.drivers.stay[i]]);
        bySpace.set(k, list);
      }
      for (const list of bySpace.values()) {
        list.sort((p, q) => p[0] - q[0]);
        for (let j = 1; j < list.length; j++) {
          expect(list[j][0]).toBeGreaterThanOrEqual(list[j - 1][1]);
        }
      }
    }
  });

  it('conserves cars: everyone who arrives parks or is turned away, and everyone leaves', () => {
    for (const strategy of STRATEGY_IDS) {
      const drivers = generateDrivers(busy, 13);
      const sim = createSimulation(busy, strategy, drivers);
      for (let t = 600; t <= busy.duration; t += 600) {
        sim.advance(t);
        let standing = 0;
        let inside = 0;
        for (let k = 1; k <= busy.spaces; k++) if (sim.occupied[k] !== 0) standing++;
        for (let i = 0; i < sim.arrived; i++) {
          if (sim.space[i] > 0 && drivers.arrival[i] + drivers.stay[i] > t) inside++;
        }
        expect(sim.parkedNow).toBe(standing);
        expect(standing).toBe(inside);
      }
      sim.advance(Infinity);
      const s = summarise(sim);
      expect(s.arrived).toBe(drivers.count);
      expect(s.parked + s.turnedAway).toBe(drivers.count);
      expect(sim.parkedNow).toBe(0);
      expect(sim.finished).toBe(true);
    }
  });

  it('turns away the same drivers in every lot, since the number of cars inside is the same', () => {
    const turned = STRATEGY_IDS.map((strategy) => {
      const sim = run(busy, strategy, 17);
      return Array.from(sim.space).map((k) => k === 0);
    });
    expect(turned[0].some(Boolean)).toBe(true);
    for (const other of turned.slice(1)) expect(other).toEqual(turned[0]);
  });

  it('never reports a negative loss, and none for a driver who went straight to the best space', () => {
    const sim = run(busy, 'mix', 19);
    for (let i = 0; i < sim.drivers.count; i++) {
      expect(sim.regret[i]).toBeGreaterThanOrEqual(0);
    }
    const quiet = run({ ...DEFAULT_CONFIG, arrivalsPerMin: 0.001, duration: 3e6 }, 'prudent', 19);
    expect(Math.max(...quiet.regret)).toBe(0);
  });
});

describe('limits', () => {
  it('parks everyone by the door when the lot is nearly always empty', () => {
    const quiet: LotConfig = {
      ...DEFAULT_CONFIG,
      arrivalsPerMin: 0.02,
      meanStayMin: 1,
      stayFloor: 0,
      duration: 4e6,
    };
    for (const strategy of STRATEGY_IDS) {
      const s = summarise(run({ ...quiet, mix: [1, 1, 1, 1] }, strategy, 23));
      expect(s.parked).toBeGreaterThan(1000);
      expect(s.meanSpace).toBeLessThan(1.05);
      expect(s.backtrackShare).toBeLessThan(0.03);
    }
  });

  it('holds arrival rate × mean stay cars on average, whatever the rule', () => {
    for (const strategy of PURE_IDS) {
      const r = runSteady(DEFAULT_CONFIG, strategy, 29, { cars: 60_000, warmup: 2_000 });
      // 42 offered; the 60 spaces cut off a sliver of the Poisson tail.
      expect(r.meanParked).toBeGreaterThan(41);
      expect(r.meanParked).toBeLessThan(42.5);
    }
  });
});

describe('against Krapivsky and Redner (2019)', () => {
  const steady = (lambda: number, strategy: StrategyId, cars = lambda * 600) =>
    runSteady(paperConfig(lambda, lambda * 4), strategy, 31, { cars, warmup: lambda * 30 });

  it('fills the door space λ/(1+λ) of the time under the optimistic rule', () => {
    for (const lambda of [1, 3, 10]) {
      const r = runSteady(paperConfig(lambda, 200), 'optimistic', 37, {
        cars: 200_000,
        warmup: 1_000,
      });
      expect(r.profile[0]).toBeCloseTo(lambda / (1 + lambda), 2);
    }
  });

  it('fills the first two spaces together λ²/(λ²+2λ+2) of the time', () => {
    const lambda = 3;
    const config = paperConfig(lambda, 200);
    const drivers = generateDrivers(config, 41, 300_000);
    const sim = createSimulation(config, 'optimistic', drivers);
    let both = 0;
    let last = 0;
    for (let i = 0; i < drivers.count; i++) {
      // Sampled just before each arrival, which for Poisson arrivals is a fair sample of time.
      sim.advance(drivers.arrival[i] - 1e-9);
      if (sim.occupied[1] !== 0 && sim.occupied[2] !== 0) both++;
      last = i + 1;
    }
    expect(both / last).toBeCloseTo((lambda * lambda) / (lambda * lambda + 2 * lambda + 2), 2);
  });

  it('makes the prudent rule cheaper than the optimistic one, both growing in step with λ', () => {
    const per: Record<string, number[]> = { optimistic: [], prudent: [] };
    for (const lambda of [50, 100, 200]) {
      const o = steady(lambda, 'optimistic');
      const p = steady(lambda, 'prudent');
      expect(p.summary.total).toBeLessThan(o.summary.total);
      per.optimistic.push(o.summary.total / lambda);
      per.prudent.push(p.summary.total / lambda);
    }
    // Linear in λ with different prefactors: cost/λ stays put while λ quadruples.
    for (const value of per.optimistic) {
      expect(value).toBeGreaterThan(1.9);
      expect(value).toBeLessThan(2.5);
    }
    for (const value of per.prudent) {
      expect(value).toBeGreaterThan(1.05);
      expect(value).toBeLessThan(1.45);
    }
  });

  it('keeps the span at λ plus a few √λ, wider for prudent than for optimistic', () => {
    for (const lambda of [100, 200]) {
      const o = (steady(lambda, 'optimistic').meanSpan - lambda) / Math.sqrt(lambda);
      const p = (steady(lambda, 'prudent').meanSpan - lambda) / Math.sqrt(lambda);
      expect(o).toBeGreaterThan(0.5);
      expect(p).toBeGreaterThan(o);
      expect(p).toBeLessThan(4);
    }
  });

  it('leaves the door space mostly empty under the prudent rule, more so as λ grows', () => {
    const at100 = steady(100, 'prudent').profile[0];
    const at300 = steady(300, 'prudent').profile[0];
    expect(at100).toBeLessThan(0.5);
    expect(at300).toBeLessThan(at100);
  });

  it('lets the meek lot run away to a span of order e^λ', () => {
    const lambda = 4;
    const r = runSteady(paperConfig(lambda, 20_000), 'meek', 43, { cars: 300_000, warmup: 1_000 });
    expect(r.summary.turnedAway).toBe(0);
    expect(r.meanSpan).toBeGreaterThan(0.6 * Math.exp(lambda));
    expect(r.meanSpan).toBeLessThan(1.6 * Math.exp(lambda));
    expect(r.meanSpan).toBeGreaterThan(5 * lambda);
  });
});

describe('the lot with a far end and real speeds', () => {
  const options = { cars: 60_000, warmup: 3_000 };

  it('ranks prudent ahead of optimistic at the default settings, as in the paper', () => {
    const p = sweepPoint(DEFAULT_CONFIG, ['meek', 'optimistic', 'prudent'], 0.7, 47, options);
    expect(p.total[2]).toBeLessThan(p.total[1]);
    expect(p.total[2]).toBeLessThan(p.total[0]);
  });

  it('makes meek the worst choice in a quiet lot and a contender in a full one', () => {
    const order: StrategyId[] = ['meek', 'optimistic', 'prudent'];
    const quiet = sweepPoint(DEFAULT_CONFIG, order, 0.3, 47, options);
    const full = sweepPoint(DEFAULT_CONFIG, order, 0.95, 47, options);
    expect(quiet.total[0]).toBeGreaterThan(quiet.total[1]);
    expect(full.total[0]).toBeLessThan(full.total[1]);
  });

  it('rewards the one optimist among prudent drivers', () => {
    const lone = loneDrivers(DEFAULT_CONFIG, 'prudent', 53, { cars: 150_000, warmup: 3_000 });
    const [, optimistic, prudent] = lone.cost;
    expect(lone.samples[1]).toBeGreaterThan(1_000);
    expect(lone.samples[2]).toBeGreaterThan(140_000);
    expect(optimistic).toBeLessThan(0.75 * prudent);
  });
});

describe('crossovers', () => {
  it('are found where two cost curves swap order', () => {
    const point = (occupancy: number, total: number[]): SweepPoint => ({
      occupancy,
      total,
      drive: [],
      walk: [],
      turnedAway: 0,
    });
    const found = findCrossovers([
      point(0.2, [10, 20]),
      point(0.4, [20, 22]),
      point(0.6, [30, 24]),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0].occupancy).toBeCloseTo(0.45, 6);
    expect(found[0].cost).toBeCloseTo(22.5, 6);
  });

  it('ignore curves that only wobble around each other', () => {
    const point = (occupancy: number, total: number[]): SweepPoint => ({
      occupancy,
      total,
      drive: [],
      walk: [],
      turnedAway: 0,
    });
    const points = [
      point(0.2, [10, 11]),
      point(0.4, [12, 11.5]),
      point(0.6, [13, 14]),
      point(0.8, [20, 14]),
    ];
    expect(findCrossovers(points)).toHaveLength(3);
    const steady = findCrossovers(points, 2);
    expect(steady).toHaveLength(0);
    const clear = findCrossovers([point(0.1, [10, 15]), ...points], 2);
    expect(clear).toHaveLength(1);
    expect(clear[0].occupancy).toBeGreaterThan(0.6);
  });
});
