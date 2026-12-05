import './styles.css';
import {
  PURE_IDS,
  STRATEGIES,
  STRATEGY_IDS,
  createSimulation,
  findCrossovers,
  generateDrivers,
  offeredLoad,
  summarise,
  type Drivers,
  type LoneResult,
  type LotConfig,
  type Mix,
  type Simulation,
  type StrategyId,
  type Summary,
  type SweepPoint,
} from './sim';
import { buildSettings } from './ui/controls';
import { clock, decimal, duration, hourClock, niceCeil, percent } from './ui/format';
import { LaneView } from './ui/laneview';
import { loneSummary, renderLoneTable } from './ui/loneview';
import {
  DEFAULT_STATE,
  SPEEDS,
  cloneState,
  decodeState,
  encodeState,
  type AppState,
} from './ui/state';
import { costAt, drawSweep } from './ui/sweepview';
import { initTheme, lossRamp, readPalette } from './ui/theme';
import type { AnalysisMessage, AnalysisRequest } from './worker/analysis.worker';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const state: AppState = decodeState(window.location.search);
let drivers: Drivers;
let sims: Simulation[] = [];
let simTime = 0;
let playing = !reducedMotion.matches;
let lastFrame = 0;
let needsDraw = true;
let lastNumbers = 0;
let palette = readPalette();
let ramp = lossRamp(palette);

// ---------------------------------------------------------------------------------------
// Lanes

const lanesRoot = $('lanes');
const lanes = state.lanes.map(
  (_, index) =>
    new LaneView(lanesRoot, index, {
      onStrategy(strategy) {
        state.lanes[index] = strategy;
        settingsChanged();
      },
      onPick(driver) {
        state.follow = driver === state.follow ? -1 : driver;
        followChanged();
      },
    }),
);

/** Seconds of loss at which the car colours stop changing: half the gap between the best and the worst space. */
function lossScale(config: LotConfig): number {
  const perSpace = Math.abs(
    (config.walkLegs * config.spacing) / config.walkSpeed - config.spacing / config.driveSpeed,
  );
  return Math.max(20, 0.5 * config.spaces * perSpace);
}

function restart() {
  drivers = generateDrivers(state.config, state.seed);
  sims = state.lanes.map((strategy) => createSimulation(state.config, strategy, drivers));
  sims.forEach((sim, i) => {
    lanes[i].setStrategy(state.lanes[i]);
    lanes[i].setSim(sim);
  });
  simTime = 0;
  // Without animation the page opens on the finished afternoon instead of an empty lot.
  if (reducedMotion.matches && !playing) simTime = state.config.duration;
  for (const sim of sims) sim.advance(simTime);
  $('ramp-label').textContent = `Time lost: none to ${duration(lossScale(state.config))} or more`;
  needsDraw = true;
  refreshNumbers();
}

const finished = () => simTime >= state.config.duration;

// ---------------------------------------------------------------------------------------
// Numbers and verdict

/** Share of the time since opening that the `count` spaces nearest the door stood empty. */
function doorSpacesEmpty(sim: Simulation, count: number, time: number): number {
  if (time <= 0) return 1;
  let taken = 0;
  for (let i = 0; i < sim.arrived; i++) {
    const k = sim.space[i];
    if (k < 1 || k > count) continue;
    const from = sim.drivers.arrival[i];
    taken += Math.min(time, from + sim.drivers.stay[i]) - from;
  }
  return 1 - taken / (count * time);
}

const lower = (id: StrategyId) => (id === 'mix' ? 'mixed' : STRATEGIES[id].name.toLowerCase());

function refreshNumbers() {
  const summaries = sims.map((sim) => summarise(sim));
  const scale = niceCeil(Math.max(60, ...summaries.map((s) => s.worst * 1.04)));
  const ready = summaries.every((s) => s.parked > 0);
  const ranks = summaries.map((s) =>
    ready ? summaries.filter((other) => other.total < s.total - 1e-9).length : -1,
  );
  lanes.forEach((lane, i) => {
    lane.update(summaries[i], ranks[i], scale);
    lane.describe(state.follow, simTime);
  });
  $('clock').textContent = hourClock(simTime);
  writeVerdict(summaries);
}

function writeVerdict(summaries: Summary[]) {
  const line = $('verdict-line');
  const detail = $('verdict-detail');
  const fewest = Math.min(...summaries.map((s) => s.parked));
  if (fewest < 25) {
    line.dataset.pending = '';
    line.textContent = 'The gate has just opened. The first cars all find a space by the door.';
    detail.textContent = '';
    return;
  }
  delete line.dataset.pending;

  const order = summaries.map((_, i) => i).sort((a, b) => summaries[a].total - summaries[b].total);
  const best = order[0];
  const worst = order[2];
  const gap = summaries[worst].total - summaries[best].total;
  const tense = finished() ? 'took' : 'are taking';
  if (gap < 0.5) {
    line.textContent = `All three lots cost the same: ${duration(summaries[best].total)} per driver.`;
    detail.textContent = 'Give the lots different rules to see a difference.';
    return;
  }
  line.textContent =
    `${STRATEGIES[state.lanes[best]].name} drivers ${tense} ${duration(summaries[best].total)} on average, ` +
    `${duration(gap)} less than the ${lower(state.lanes[worst])} lot.`;

  const b = summaries[best];
  const w = summaries[worst];
  const parts = [
    `In the ${lower(state.lanes[best])} lot that is ${duration(b.drive)} in the car and ${duration(b.walk)} on foot; in the ${lower(state.lanes[worst])} lot ${duration(w.drive)} and ${duration(w.walk)}.`,
  ];
  const slowest = summaries.map((s) => s.worst);
  const unlucky = slowest.indexOf(Math.max(...slowest));
  parts.push(
    `The unluckiest driver of all needed ${duration(slowest[unlucky])}, in the ${lower(state.lanes[unlucky])} lot.`,
  );
  const near = Math.min(10, Math.floor(state.config.spaces / 4));
  const empty = sims.map((sim) => doorSpacesEmpty(sim, near, simTime));
  const emptiest = empty.indexOf(Math.max(...empty));
  const fullest = empty.indexOf(Math.min(...empty));
  if (empty[emptiest] - empty[fullest] > 0.1) {
    parts.push(
      `The ${near} spaces nearest the door stood empty ${percent(empty[emptiest])} of the time in the ${lower(state.lanes[emptiest])} lot and ${percent(empty[fullest])} in the ${lower(state.lanes[fullest])} one.`,
    );
  }
  if (b.turnedAway > 0) {
    parts.push(`${b.turnedAway} cars found every lot full and were turned away.`);
  }
  detail.textContent = parts.join(' ');
}

// ---------------------------------------------------------------------------------------
// Frame loop

function frame(now: number) {
  const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (playing && !finished()) {
    simTime = Math.min(state.config.duration, simTime + elapsed * state.speed);
    for (const sim of sims) sim.advance(simTime);
    needsDraw = true;
    if (finished()) {
      playing = false;
      syncTransport();
      lastNumbers = 0;
    }
  }
  if (needsDraw) {
    needsDraw = false;
    const options = {
      time: simTime,
      trail: 1.8 * state.speed,
      lossScale: lossScale(state.config),
      follow: state.follow,
      palette,
      ramp,
    };
    for (const lane of lanes) lane.draw(options);
    if (now - lastNumbers > 200) {
      lastNumbers = now;
      refreshNumbers();
    }
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------
// Transport

function syncTransport() {
  $('play').textContent = finished() ? 'Replay' : playing ? 'Pause' : 'Play';
  $('speed').textContent = `${state.speed}×`;
  $<HTMLButtonElement>('slower').disabled = state.speed === SPEEDS[0];
  $<HTMLButtonElement>('faster').disabled = state.speed === SPEEDS[SPEEDS.length - 1];
  $<HTMLButtonElement>('skip').disabled = finished();
  $('follow').textContent = state.follow >= 0 ? 'Stop following' : 'Follow a driver';
  $<HTMLInputElement>('seed').value = String(state.seed);
}

function togglePlay() {
  if (finished()) {
    restartAndPlay();
    return;
  }
  playing = !playing;
  syncTransport();
}

function restartAndPlay() {
  playing = true;
  restart();
  syncTransport();
}

function skipToEnd() {
  simTime = state.config.duration;
  for (const sim of sims) sim.advance(simTime);
  playing = false;
  needsDraw = true;
  refreshNumbers();
  syncTransport();
}

function changeSpeed(direction: number) {
  const at = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
  state.speed = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, at + direction))];
  needsDraw = true;
  syncTransport();
  scheduleUrl();
}

function newSeed() {
  state.seed = Math.floor(Math.random() * 1_000_000);
  state.follow = -1;
  settingsChanged();
}

function toggleFollow() {
  if (state.follow >= 0) state.follow = -1;
  else {
    // The next car through the gate, or the last one once the gate has closed.
    const next = sims[0].arrived;
    state.follow = Math.min(next, drivers.count - 1);
  }
  followChanged();
}

function followChanged() {
  needsDraw = true;
  refreshNumbers();
  syncTransport();
  scheduleUrl();
}

$('play').addEventListener('click', togglePlay);
$('restart').addEventListener('click', restartAndPlay);
$('skip').addEventListener('click', skipToEnd);
$('follow').addEventListener('click', toggleFollow);
$('slower').addEventListener('click', () => changeSpeed(-1));
$('faster').addEventListener('click', () => changeSpeed(1));
$('reseed').addEventListener('click', newSeed);
$<HTMLInputElement>('seed').addEventListener('change', (event) => {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value)) state.seed = Math.min(999999, Math.max(0, Math.round(value)));
  state.follow = -1;
  settingsChanged();
});

// ---------------------------------------------------------------------------------------
// Settings, presets and the URL

let urlTimer = 0;
function scheduleUrl() {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    window.history.replaceState(null, '', `?${encodeState(state)}`);
  }, 250);
}

const settings = buildSettings($('settings'), () => state, settingsChanged);

function settingsChanged() {
  if (state.follow >= 0 && state.config.duration <= 0) state.follow = -1;
  const wasPlaying = playing || finished();
  playing = wasPlaying && !reducedMotion.matches;
  restart();
  syncTransport();
  writeNotes();
  scheduleUrl();
  analysisStale();
}

function applyState(next: AppState) {
  const copy = cloneState(next);
  state.config = copy.config;
  state.lanes = copy.lanes;
  state.follow = -1;
  settings.sync(state);
  settingsChanged();
}

const withConfig = (lanesFor: AppState['lanes'], changes: Partial<LotConfig> = {}): AppState => ({
  ...DEFAULT_STATE,
  lanes: lanesFor,
  config: { ...DEFAULT_STATE.config, ...changes },
});

const occupancyRate = (share: number) =>
  Math.round(((share * DEFAULT_STATE.config.spaces) / DEFAULT_STATE.config.meanStayMin) * 10) / 10;

const PRESETS: Record<string, () => AppState> = {
  default: () => withConfig(['meek', 'optimistic', 'prudent']),
  quiet: () =>
    withConfig(['meek', 'optimistic', 'prudent'], { arrivalsPerMin: occupancyRate(0.3) }),
  full: () =>
    withConfig(['meek', 'optimistic', 'prudent'], { arrivalsPerMin: occupancyRate(0.95) }),
  mixed: () => withConfig(['prudent', 'mix', 'optimistic'], { mix: [1, 1, 1, 0] as Mix }),
  threshold: () => withConfig(['threshold', 'optimistic', 'prudent'], { threshold: 15 }),
  // Walking as fast as driving, one way, nothing lost turning: the cost of Krapivsky and Redner.
  paper: () =>
    withConfig(['meek', 'optimistic', 'prudent'], {
      driveSpeed: 5 / 3.6,
      walkSpeed: 5 / 3.6,
      turnPenalty: 0,
      walkLegs: 1,
      spaces: 120,
      arrivalsPerMin: 2,
      meanStayMin: 30,
    }),
  long: () =>
    withConfig(['meek', 'optimistic', 'prudent'], {
      spaces: 120,
      arrivalsPerMin: 2.8,
      walkSpeed: 3.5 / 3.6,
      duration: 3 * 3600,
    }),
};

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
  button.addEventListener('click', () => applyState(PRESETS[button.dataset.preset!]()));
}

$('reset').addEventListener('click', () => {
  state.seed = DEFAULT_STATE.seed;
  state.speed = DEFAULT_STATE.speed;
  applyState(DEFAULT_STATE);
});

$('copy-link').addEventListener('click', async () => {
  const button = $('copy-link');
  window.clearTimeout(urlTimer);
  window.history.replaceState(null, '', `?${encodeState(state)}`);
  try {
    await navigator.clipboard.writeText(window.location.href);
    button.textContent = 'Link copied';
  } catch {
    button.textContent = 'Copy it from the address bar';
  }
  window.setTimeout(() => (button.textContent = 'Copy link to this setup'), 2000);
});

// On a wide screen the rail is always open; on a phone it starts folded away.
const wide = window.matchMedia('(min-width: 62rem)');
const settingsDetails = $<HTMLDetailsElement>('settings-details');
const syncRail = () => (settingsDetails.open = wide.matches);
wide.addEventListener('change', syncRail);
syncRail();

// ---------------------------------------------------------------------------------------
// The long analysis: cost against crowding, and one driver against the crowd

const SWEEP_FROM = 0.1;
const SWEEP_TO = 1.1;
const SWEEP_STEP = 0.05;
const SWEEP_CARS = 30_000;
const SWEEP_WARMUP = 3_000;
const LONE_CARS = 200_000;
// Seconds two rules have to differ by before a change of order counts.
const CROSS_GAP = 2;

const sweepCanvas = $<HTMLCanvasElement>('sweep');
const loneTable = $<HTMLTableElement>('lone');
const occupancies: number[] = [];
for (let o = SWEEP_FROM; o <= SWEEP_TO + 1e-9; o += SWEEP_STEP)
  occupancies.push(Math.round(o * 100) / 100);

let worker: Worker | null = null;
let analysisKey = '';
let analysisVisible = false;
let analysisTimer = 0;
let sweepStrategies: StrategyId[] = [...PURE_IDS];
let sweepPoints: SweepPoint[] = [];
let loneResults: LoneResult[] = [];
let analysisDone = false;

$('sweep-count').textContent = String(occupancies.length);
$('sweep-cars').textContent = SWEEP_CARS.toLocaleString('en').replace(/,/g, ' ');

function wantedStrategies(): StrategyId[] {
  return state.lanes.includes('mix') ? [...STRATEGY_IDS] : [...PURE_IDS];
}

function currentKey() {
  // Speed, follow and the length of the afternoon do not change the long run.
  return JSON.stringify([{ ...state.config, duration: 0 }, state.seed, wantedStrategies()]);
}

function paintAnalysis() {
  drawSweep(
    sweepCanvas,
    {
      strategies: sweepStrategies,
      points: sweepPoints,
      crossovers: analysisDone ? findCrossovers(sweepPoints, CROSS_GAP) : [],
      current: offeredLoad(state.config) / state.config.spaces,
      range: [SWEEP_FROM, SWEEP_TO],
    },
    palette,
  );
}

function sweepSummary(): string {
  const share = offeredLoad(state.config) / state.config.spaces;
  const at = Math.min(SWEEP_TO, Math.max(SWEEP_FROM, share));
  const ranked = sweepStrategies
    .map((id, i) => ({ id, cost: costAt(sweepPoints, i, at) }))
    .sort((a, b) => a.cost - b.cost);
  const parts = [
    `With the lot ${percent(at)} full, as it is set now, the long run puts ${lower(ranked[0].id)} first at ${duration(ranked[0].cost)} per driver, then ` +
      ranked
        .slice(1)
        .map((r) => `${lower(r.id)} (${duration(r.cost)})`)
        .join(', ') +
      '.',
  ];
  // The chart marks every swap; the sentence keeps to the rules that are in the lots above.
  const shown = new Set(state.lanes);
  const swaps = findCrossovers(sweepPoints, CROSS_GAP)
    .filter(
      (cross) =>
        shown.size < 2 ||
        (shown.has(sweepStrategies[cross.a]) && shown.has(sweepStrategies[cross.b])),
    )
    .sort((a, b) => a.occupancy - b.occupancy)
    .map((cross) => {
      const after =
        sweepPoints.find((p) => p.occupancy > cross.occupancy) ??
        sweepPoints[sweepPoints.length - 1];
      const [cheap, dear] =
        after.total[cross.a] < after.total[cross.b] ? [cross.a, cross.b] : [cross.b, cross.a];
      return `${lower(sweepStrategies[cheap])} gets cheaper than ${lower(sweepStrategies[dear])} above ${percent(cross.occupancy)}`;
    });
  if (swaps.length > 0) {
    const text = swaps.join('; ');
    parts.push(`The order is not fixed: ${text}.`);
  } else {
    parts.push(
      'Among the rules in the lots above, the order is the same at every level of crowding.',
    );
  }
  return parts.join(' ');
}

function runAnalysis() {
  window.clearTimeout(analysisTimer);
  worker?.terminate();
  analysisKey = currentKey();
  sweepStrategies = wantedStrategies();
  sweepPoints = [];
  loneResults = [];
  analysisDone = false;
  sweepCanvas.removeAttribute('data-stale');
  loneTable.removeAttribute('data-stale');
  $('sweep-summary').textContent = '';
  $('lone-summary').textContent = '';
  renderLoneTable(loneTable, loneResults);
  paintAnalysis();

  const status = $('analysis-status');
  status.textContent = 'Starting…';
  worker = new Worker(new URL('./worker/analysis.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<AnalysisMessage>) => {
    const message = event.data;
    if (message.kind === 'point') {
      sweepPoints.push(message.point);
      status.textContent = `${sweepPoints.length} of ${occupancies.length} levels of crowding`;
      paintAnalysis();
    } else if (message.kind === 'lone') {
      loneResults.push(message.result);
      if (loneResults.length === 1) {
        analysisDone = true;
        paintAnalysis();
        $('sweep-summary').textContent = sweepSummary();
      }
      status.textContent = `One driver against the crowd: ${loneResults.length} of ${PURE_IDS.length} crowds`;
      renderLoneTable(loneTable, loneResults);
    } else {
      status.textContent = 'Done.';
      $('lone-summary').textContent = loneSummary(loneResults);
    }
  };
  const request: AnalysisRequest = {
    config: state.config,
    seed: state.seed,
    strategies: sweepStrategies,
    occupancies,
    cars: SWEEP_CARS,
    warmup: SWEEP_WARMUP,
    loneCars: LONE_CARS,
  };
  worker.postMessage(request);
}

function analysisStale() {
  if (analysisKey === '' || analysisKey === currentKey()) {
    paintAnalysis();
    return;
  }
  sweepCanvas.setAttribute('data-stale', '');
  loneTable.setAttribute('data-stale', '');
  $('analysis-status').textContent = 'The settings changed.';
  window.clearTimeout(analysisTimer);
  // A slider being dragged fires many changes; the rerun waits until it rests.
  if (analysisVisible) analysisTimer = window.setTimeout(runAnalysis, 700);
}

$('analysis-run').addEventListener('click', runAnalysis);

// The first run starts by itself, but only once the panel is about to be seen.
new IntersectionObserver(
  (entries) => {
    analysisVisible = entries.some((entry) => entry.isIntersecting);
    if (analysisVisible && analysisKey !== currentKey()) runAnalysis();
  },
  { rootMargin: '200px' },
).observe($('analysis'));

// ---------------------------------------------------------------------------------------
// The parts of "How it works" that would otherwise drift away from the code

$('rule-table').querySelector('tbody')!.innerHTML = STRATEGY_IDS.map(
  (id) => `<tr><th scope="row">${STRATEGIES[id].name}</th><td>${STRATEGIES[id].rule}</td></tr>`,
).join('');

function writeNotes() {
  const c = state.config;
  const drive = c.spacing / c.driveSpeed;
  const walk = (c.walkLegs * c.spacing) / c.walkSpeed;
  const saving = walk - drive;
  $('cost-note').textContent =
    `Driving is counted from the gate to the space at ${decimal(c.driveSpeed * 3.6)} km/h, by way of the door for anyone who goes there first, plus ${c.turnPenalty} s for every backing-out. ` +
    `Walking is from the space to the door${c.walkLegs === 2 ? ' and back' : ''} at ${decimal(c.walkSpeed * 3.6)} km/h. ` +
    (saving > 0
      ? `With these settings each space closer to the door saves ${decimal(saving)} s: ${decimal(walk)} s less on foot for ${decimal(drive)} s more in the car.`
      : `With these settings a space closer to the door saves nothing: the ${decimal(drive)} s more in the car outweigh the ${decimal(walk)} s less on foot.`) +
    ` Stays last ${c.meanStayMin} minutes on average and never less than ${clock(Math.min(c.stayFloor, c.meanStayMin * 60))}.`;
}

// ---------------------------------------------------------------------------------------
// Theme, resize, keyboard

const toggleTheme = initTheme(() => {
  palette = readPalette();
  ramp = lossRamp(palette);
  needsDraw = true;
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  paintAnalysis();
});
$('theme-toggle').addEventListener('click', toggleTheme);

new ResizeObserver(() => {
  needsDraw = true;
  paintAnalysis();
}).observe(lanesRoot);

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || shortcuts.open) return;
  const target = event.target as HTMLElement;
  const typing =
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== 'range' && target.type !== 'checkbox');
  if (typing) return;
  // Space on a focused button or checkbox should press it, not toggle playback as well.
  const pressable =
    target instanceof HTMLButtonElement ||
    (target instanceof HTMLInputElement && target.type === 'checkbox');
  if (event.key === ' ' && pressable) return;

  switch (event.key.toLowerCase()) {
    case ' ':
      event.preventDefault();
      togglePlay();
      break;
    case 'f':
      toggleFollow();
      break;
    case 'r':
      restartAndPlay();
      break;
    case 'n':
      newSeed();
      break;
    case 's':
      skipToEnd();
      break;
    case '[':
      changeSpeed(-1);
      break;
    case ']':
      changeSpeed(1);
      break;
    case 'a':
      runAnalysis();
      break;
    case 't':
      toggleTheme();
      break;
    case '?':
      shortcuts.showModal();
      break;
  }
});

// ---------------------------------------------------------------------------------------

restart();
syncTransport();
writeNotes();
document.fonts.ready.then(() => {
  palette = readPalette();
  ramp = lossRamp(palette);
  needsDraw = true;
  paintAnalysis();
});
requestAnimationFrame((now) => {
  lastFrame = now;
  requestAnimationFrame(frame);
});
