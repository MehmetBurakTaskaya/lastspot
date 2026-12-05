/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure -- [seeds for the long runs] [seeds for the single afternoons]
 */
import {
  DEFAULT_CONFIG,
  PURE_IDS,
  createSimulation,
  findCrossovers,
  generateDrivers,
  loneDrivers,
  paperConfig,
  runSteady,
  summarise,
  type LotConfig,
  type PureId,
  type SweepPoint,
} from '../src/sim';

const longSeeds = Number(process.argv[2] ?? 10);
const afternoonSeeds = Number(process.argv[3] ?? 1000);
const CARS = 100_000;
const WARMUP = 5_000;

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const sd = (values: number[]) => {
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
};
const error = (values: number[]) => sd(values) / Math.sqrt(values.length);
const num = (value: number, digits = 1, width = 8) => value.toFixed(digits).padStart(width);
const name = (id: string) => id.padEnd(11);
const seeds = Array.from({ length: longSeeds }, (_, i) => i + 1);

const atOccupancy = (config: LotConfig, share: number): LotConfig => ({
  ...config,
  arrivalsPerMin: (share * config.spaces) / config.meanStayMin,
});

console.log(`Long runs: ${longSeeds} seeds x ${CARS} cars after a warm-up of ${WARMUP}.\n`);

// ---------------------------------------------------------------------------------------
console.log('1. The paper’s lot (no far end, equal speeds, one-way walk, distances in spaces)');
console.log(
  '   lambda  rule         cost    cost/lambda   (span-lambda)/sqrt(lambda)   door space taken',
);
for (const lambda of [50, 100, 200, 400]) {
  for (const rule of ['optimistic', 'prudent'] as const) {
    const r = runSteady(paperConfig(lambda, lambda * 4), rule, 1, {
      cars: lambda * 2000,
      warmup: lambda * 30,
    });
    console.log(
      `   ${String(lambda).padStart(6)}  ${name(rule)}${num(r.summary.total)}${num(r.summary.total / lambda, 2, 12)}` +
        `${num((r.meanSpan - lambda) / Math.sqrt(lambda), 2, 18)}${num(r.profile[0], 3, 22)}`,
    );
  }
}
console.log('   optimistic door space, simulated against lambda/(1+lambda):');
for (const lambda of [1, 3, 10]) {
  const r = runSteady(paperConfig(lambda, 400), 'optimistic', 1, { cars: 400_000, warmup: 1_000 });
  console.log(
    `   lambda ${String(lambda).padStart(2)}: ${num(r.profile[0], 4)} vs ${num(lambda / (1 + lambda), 4)}`,
  );
}
console.log('   meek span against e^lambda:');
for (const lambda of [2, 4, 6]) {
  const spans = [1, 2, 3].map(
    (seed) =>
      runSteady(paperConfig(lambda, 30_000), 'meek', seed, { cars: 400_000, warmup: 1_000 })
        .meanSpan,
  );
  console.log(`   lambda ${lambda}: ${num(mean(spans))} vs ${num(Math.exp(lambda))}`);
}

// ---------------------------------------------------------------------------------------
console.log('\n2. Default lot at different levels of crowding (seconds per driver)');
const shares: number[] = [];
for (let s = 0.1; s <= 1.1001; s += 0.05) shares.push(Math.round(s * 100) / 100);
const points: SweepPoint[] = [];
const detail = new Map<
  string,
  { drive: number; walk: number; p90: number; worst: number; err: number; back: number }
>();
for (const share of shares) {
  const point: SweepPoint = { occupancy: share, total: [], drive: [], walk: [], turnedAway: 0 };
  for (const rule of PURE_IDS) {
    const runs = seeds.map((seed) =>
      runSteady(atOccupancy(DEFAULT_CONFIG, share), rule, seed, { cars: CARS, warmup: WARMUP }),
    );
    const pick = (f: (r: (typeof runs)[number]) => number) => mean(runs.map(f));
    point.total.push(pick((r) => r.summary.total));
    point.drive.push(pick((r) => r.summary.drive));
    point.walk.push(pick((r) => r.summary.walk));
    point.turnedAway = pick((r) => r.summary.turnedAway / r.summary.arrived);
    detail.set(`${share}/${rule}`, {
      drive: pick((r) => r.summary.drive),
      walk: pick((r) => r.summary.walk),
      p90: pick((r) => r.summary.p90),
      worst: Math.max(...runs.map((r) => r.summary.worst)),
      err: error(runs.map((r) => r.summary.total)),
      back: pick((r) => r.summary.backtrackShare),
    });
  }
  points.push(point);
}
console.log('   full   ' + PURE_IDS.map((id) => id.padStart(11)).join('') + '   turned away');
for (const p of points) {
  console.log(
    `   ${String(Math.round(p.occupancy * 100)).padStart(3)}%  ` +
      p.total.map((v) => num(v, 1, 11)).join('') +
      num(p.turnedAway * 100, 2, 11) +
      '%',
  );
}
for (const share of [0.3, 0.7, 0.95]) {
  console.log(
    `   at ${share * 100}%:  rule         total  +-     drive    walk     p90    worst  backed out`,
  );
  PURE_IDS.forEach((rule, i) => {
    const d = detail.get(`${share}/${rule}`)!;
    const total = points.find((p) => p.occupancy === share)!.total[i];
    console.log(
      `            ${name(rule)}${num(total)}${num(d.err, 2, 6)}${num(d.drive)}${num(d.walk)}${num(d.p90)}${num(d.worst)}${num(d.back * 100, 0)}%`,
    );
  });
}
console.log('   crossovers (rules at least 2 s apart on both sides):');
for (const cross of findCrossovers(points, 2).sort((a, b) => a.occupancy - b.occupancy)) {
  console.log(
    `   ${PURE_IDS[cross.a]} / ${PURE_IDS[cross.b]} at ${num(cross.occupancy * 100, 0, 3)}%`,
  );
}

// ---------------------------------------------------------------------------------------
console.log(
  '\n3. The ten spaces nearest the door, share of the time empty (default lot, 70% full)',
);
for (const rule of PURE_IDS) {
  const empty = seeds.map((seed) => {
    const r = runSteady(DEFAULT_CONFIG, rule, seed, { cars: CARS, warmup: WARMUP });
    return 1 - mean(Array.from(r.profile.slice(0, 10)));
  });
  console.log(`   ${name(rule)}${num(mean(empty) * 100)}%`);
}

// ---------------------------------------------------------------------------------------
console.log('\n4. One driver against the crowd (default lot, 97% follow the row’s rule, seconds)');
console.log('   crowd        ' + PURE_IDS.map((id) => id.padStart(11)).join(''));
for (const crowd of PURE_IDS) {
  const runs = seeds.map((seed) =>
    loneDrivers(DEFAULT_CONFIG, crowd, seed, { cars: 300_000, warmup: WARMUP }),
  );
  const cost = PURE_IDS.map((_, i) => mean(runs.map((r) => r.cost[i])));
  const err = PURE_IDS.map((_, i) => error(runs.map((r) => r.cost[i])));
  console.log(`   ${name(crowd)}  ` + cost.map((v) => num(v, 1, 11)).join(''));
  console.log(`   ${name('  +-')}  ` + err.map((v) => num(v, 2, 11)).join(''));
}

// ---------------------------------------------------------------------------------------
console.log(
  '\n5. Everyone uses the threshold rule: which limit is cheapest? (default lot, 70% full)',
);
{
  const rows: Array<[number, number]> = [];
  for (const threshold of [1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60]) {
    const total = mean(
      seeds.slice(0, 5).map(
        (seed) =>
          runSteady({ ...DEFAULT_CONFIG, threshold }, 'threshold', seed, {
            cars: CARS,
            warmup: WARMUP,
          }).summary.total,
      ),
    );
    rows.push([threshold, total]);
  }
  console.log('   ' + rows.map(([x, t]) => `${x}: ${t.toFixed(1)}`).join('   '));
}

// ---------------------------------------------------------------------------------------
console.log(`\n6. Single afternoons from an empty lot (default settings, ${afternoonSeeds} seeds)`);
{
  const rules: PureId[] = ['meek', 'optimistic', 'prudent'];
  const wins = [0, 0, 0];
  const totals: number[][] = [[], [], []];
  const worst: number[][] = [[], [], []];
  for (let seed = 1; seed <= afternoonSeeds; seed++) {
    const drivers = generateDrivers(DEFAULT_CONFIG, seed);
    const results = rules.map((rule) => {
      const sim = createSimulation(DEFAULT_CONFIG, rule, drivers);
      sim.advance(DEFAULT_CONFIG.duration);
      return summarise(sim);
    });
    const best = Math.min(...results.map((r) => r.total));
    results.forEach((r, i) => {
      if (r.total === best) wins[i]++;
      totals[i].push(r.total);
      worst[i].push(r.worst);
    });
  }
  rules.forEach((rule, i) => {
    console.log(
      `   ${name(rule)} average ${num(mean(totals[i]))} s, cheapest in ${wins[i]} afternoons, slowest driver ${num(mean(worst[i]))} s on average`,
    );
  });
}
