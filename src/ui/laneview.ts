import { STRATEGIES, STRATEGY_IDS, type Simulation, type StrategyId, type Summary } from '../sim';
import { clock, duration, hourClock, ordinal, percent } from './format';
import { fitCanvas, type Palette } from './theme';

const PAD_LEFT = 34;
const PAD_RIGHT = 26;
const WALKWAY_Y = 7;
const BAY_TOP = 14;
const BAY_HEIGHT = 24;
const AISLE_Y = BAY_TOP + BAY_HEIGHT + 14;
const LABEL_Y = AISLE_Y + 22;
const LOT_HEIGHT = LABEL_Y + 8;
const HISTORY_TOP = LOT_HEIGHT + 6;
const HISTORY_HEIGHT = 92;
const HEIGHT = HISTORY_TOP + HISTORY_HEIGHT + 4;

export interface LaneCallbacks {
  onStrategy(strategy: StrategyId): void;
  /** A car or a streak in the history was clicked; -1 for empty tarmac. */
  onPick(driver: number): void;
}

export interface DrawOptions {
  time: number;
  /** Simulated seconds a finished path stays visible. */
  trail: number;
  /** Seconds of loss at which the colour scale ends. */
  lossScale: number;
  follow: number;
  palette: Palette;
  ramp: string[];
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

/** One lot: its heading and figures in the DOM, the tarmac and its history on a canvas. */
export class LaneView {
  readonly root: HTMLElement;
  private readonly select: HTMLSelectElement;
  private readonly blurb: HTMLElement;
  private readonly rank: HTMLElement;
  private readonly time: HTMLElement;
  private readonly now: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly bar: HTMLElement;
  private readonly driveBar: HTMLElement;
  private readonly walkBar: HTMLElement;
  private readonly p90Mark: HTMLElement;
  private readonly worstMark: HTMLElement;
  private readonly figures: Record<string, HTMLElement> = {};
  private readonly fate: HTMLElement;
  private sim: Simulation | null = null;
  private width = 0;

  constructor(parent: HTMLElement, index: number, callbacks: LaneCallbacks) {
    this.root = element('article', 'lane', parent);
    const head = element('div', 'lane-head', this.root);

    const pick = element('label', 'lane-pick', head);
    const pickLabel = element('span', 'visually-hidden', pick);
    pickLabel.textContent = `Drivers in lot ${index + 1}`;
    this.select = element('select', '', pick);
    for (const id of STRATEGY_IDS) this.select.add(new Option(STRATEGIES[id].name, id));
    this.select.addEventListener('change', () =>
      callbacks.onStrategy(this.select.value as StrategyId),
    );
    this.blurb = element('p', 'lane-blurb', head);

    const read = element('div', 'lane-read', head);
    const big = element('div', 'lane-time', read);
    this.rank = element('span', 'lane-rank', big);
    this.time = element('output', '', big);
    const unit = element('span', 'lane-unit', read);
    unit.textContent = 'average per driver';
    this.now = element('p', 'lane-now', read);

    this.canvas = element('canvas', 'lane-view', this.root);
    this.canvas.setAttribute('role', 'img');
    this.canvas.addEventListener('click', (event) => {
      const box = this.canvas.getBoundingClientRect();
      callbacks.onPick(this.driverAt(event.clientX - box.left, event.clientY - box.top));
    });

    this.bar = element('div', 'cost', this.root);
    this.bar.setAttribute('role', 'img');
    const track = element('div', 'cost-track', this.bar);
    this.driveBar = element('span', 'cost-drive', track);
    this.walkBar = element('span', 'cost-walk', track);
    this.p90Mark = element('i', 'cost-p90', track);
    this.worstMark = element('i', 'cost-worst', track);

    const stats = element('dl', 'lane-stats', this.root);
    for (const [key, label] of [
      ['drive', 'Driving'],
      ['walk', 'Walking'],
      ['p90', '1 in 10 took over'],
      ['worst', 'Worst case'],
      ['back', 'Backed out from the door'],
      ['lost', 'Lost to a worse space or a detour'],
    ]) {
      const cell = element('div', '', stats);
      element('dt', '', cell).textContent = label;
      this.figures[key] = element('dd', '', cell);
    }

    this.fate = element('p', 'lane-fate', this.root);
    this.fate.hidden = true;
  }

  setStrategy(strategy: StrategyId) {
    this.select.value = strategy;
    this.blurb.textContent = STRATEGIES[strategy].blurb;
  }

  setSim(sim: Simulation) {
    this.sim = sim;
  }

  /** `scale` is the time at the right end of the cost bar, shared by the three lanes. */
  update(summary: Summary, rank: number, scale: number) {
    const sim = this.sim!;
    const some = summary.parked > 0;
    this.time.textContent = some ? clock(summary.total) : '–';
    this.rank.textContent = rank >= 0 ? ordinal(rank) : '';
    this.rank.dataset.rank = String(rank);
    const away = summary.turnedAway > 0 ? `, ${summary.turnedAway} turned away` : '';
    this.now.textContent = `${sim.parkedNow} of ${sim.config.spaces} taken${away}`;

    const share = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
    this.driveBar.style.width = share(summary.drive);
    this.walkBar.style.width = share(summary.walk);
    this.p90Mark.style.left = share(summary.p90);
    this.worstMark.style.left = share(summary.worst);
    this.p90Mark.hidden = this.worstMark.hidden = !some;
    this.bar.setAttribute(
      'aria-label',
      some
        ? `Average ${duration(summary.total)}: ${duration(summary.drive)} driving, ${duration(summary.walk)} walking. One driver in ten took over ${duration(summary.p90)}, the slowest ${duration(summary.worst)}.`
        : 'No cars yet.',
    );

    const set = (key: string, text: string) => (this.figures[key].textContent = some ? text : '–');
    set('drive', duration(summary.drive));
    set('walk', duration(summary.walk));
    set('p90', duration(summary.p90));
    set('worst', duration(summary.worst));
    set('back', percent(summary.backtrackShare));
    set('lost', duration(summary.regret));

    this.canvas.setAttribute(
      'aria-label',
      `${STRATEGIES[sim.strategy].name} lot seen from above, ${sim.parkedNow} of ${sim.config.spaces} spaces taken, with the history of every space below it.`,
    );
  }

  /** What became of the followed driver in this lot. */
  describe(follow: number, time: number) {
    const sim = this.sim;
    this.fate.hidden = follow < 0;
    if (!sim || follow < 0) return;
    const name = `Driver ${follow + 1}`;
    if (follow >= sim.drivers.count) {
      this.fate.textContent = `${name} does not turn up before the gate closes.`;
      return;
    }
    const arrival = sim.drivers.arrival[follow];
    if (follow >= sim.arrived) {
      this.fate.textContent = `${name} arrives at ${hourClock(arrival)}.`;
      return;
    }
    const k = sim.space[follow];
    if (k === 0) {
      this.fate.textContent = `${name} found the lot full at ${hourClock(arrival)} and drove off.`;
      return;
    }
    const drive = sim.drive[follow];
    const walk = sim.walk[follow];
    const lost = sim.regret[follow];
    const how = sim.backtrack[follow] ? 'backed out from the door into' : 'took';
    const gone = time >= arrival + sim.drivers.stay[follow] ? ' Gone again by now.' : '';
    this.fate.textContent =
      `${name} ${how} space ${k}: ${duration(drive)} driving and ${duration(walk)} walking, ` +
      (lost < 1
        ? 'the best that was on offer.'
        : `${duration(lost)} more than a straight drive to the best free space.`) +
      gone;
  }

  private geometry() {
    const spaces = this.sim!.config.spaces;
    const spaceW = (this.width - PAD_LEFT - PAD_RIGHT) / spaces;
    return {
      spaces,
      spaceW,
      doorX: PAD_LEFT - 7,
      gateX: this.width - PAD_RIGHT + 6,
      x: (k: number) => PAD_LEFT + (k - 0.5) * spaceW,
    };
  }

  private driverAt(x: number, y: number): number {
    const sim = this.sim;
    if (!sim || this.width === 0) return -1;
    const { spaces, spaceW } = this.geometry();
    const k = Math.floor((x - PAD_LEFT) / spaceW) + 1;
    if (k < 1 || k > spaces) return -1;
    if (y < LOT_HEIGHT) return sim.occupied[k] - 1;
    const t = ((y - HISTORY_TOP) / HISTORY_HEIGHT) * sim.config.duration;
    for (let i = sim.arrived - 1; i >= 0; i--) {
      const from = sim.drivers.arrival[i];
      if (sim.space[i] === k && t >= from && t <= from + sim.drivers.stay[i]) return i;
    }
    return -1;
  }

  draw({ time, trail, lossScale, follow, palette, ramp }: DrawOptions) {
    const sim = this.sim;
    const width = this.canvas.clientWidth;
    if (!sim || width === 0) return;
    this.width = width;
    const ctx = fitCanvas(this.canvas, width, HEIGHT);
    ctx.clearRect(0, 0, width, HEIGHT);

    const { config, drivers } = sim;
    const { spaces, spaceW, doorX, gateX, x } = this.geometry();
    const perSpaceDrive = config.spacing / config.driveSpeed;
    const origin = spaces + 1;
    const colour = (i: number) => ramp[Math.min(15, Math.round((sim.regret[i] / lossScale) * 15))];
    const carW = Math.max(1.5, spaceW * 0.7);
    const gap = spaceW > 4 ? 1 : 0.25;

    // Tarmac, bay lines, door and gate.
    ctx.fillStyle = palette.surface;
    ctx.fillRect(PAD_LEFT, BAY_TOP, spaces * spaceW, AISLE_Y + 12 - BAY_TOP);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const every = spaceW >= 5 ? 1 : spaceW >= 2.5 ? 5 : 10;
    for (let k = 0; k <= spaces; k += every) {
      const bx = Math.round(PAD_LEFT + k * spaceW) + 0.5;
      ctx.moveTo(bx, BAY_TOP);
      ctx.lineTo(bx, BAY_TOP + BAY_HEIGHT);
    }
    ctx.moveTo(PAD_LEFT, BAY_TOP + 0.5);
    ctx.lineTo(PAD_LEFT + spaces * spaceW, BAY_TOP + 0.5);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.fillRect(doorX - 5, WALKWAY_Y - 5, 5, AISLE_Y + 12 - WALKWAY_Y + 5);
    ctx.fillStyle = palette.paper;
    ctx.fillRect(doorX - 5, WALKWAY_Y - 3, 5, 9);

    ctx.strokeStyle = palette.muted;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gateX + 12, AISLE_Y);
    ctx.lineTo(gateX, AISLE_Y);
    ctx.moveTo(gateX + 5, AISLE_Y - 4);
    ctx.lineTo(gateX, AISLE_Y);
    ctx.lineTo(gateX + 5, AISLE_Y + 4);
    ctx.stroke();

    ctx.font = `500 10px ${palette.fontSans}`;
    ctx.fillStyle = palette.muted;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('door', 0, LABEL_Y);
    ctx.textAlign = 'right';
    ctx.fillText('gate', width - 2, LABEL_Y);
    ctx.textAlign = 'center';
    const tick = spaces * spaceW >= 520 ? 10 : 20;
    for (let k = tick; k <= spaces; k += tick) {
      if (x(k) > width - PAD_RIGHT - 22) break;
      ctx.fillText(String(k), x(k), LABEL_Y);
    }

    // Parked cars, coloured by what the space and the way to it cost against the best on offer.
    for (let k = 1; k <= spaces; k++) {
      const i = sim.occupied[k] - 1;
      if (i < 0) continue;
      const parkedAt = drivers.arrival[i] + sim.drive[i];
      const left = x(k) - carW / 2;
      if (time < parkedAt) {
        ctx.strokeStyle = palette.muted;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(left + 0.5, BAY_TOP + 3.5, Math.max(1, carW - 1), BAY_HEIGHT - 6);
        ctx.setLineDash([]);
        continue;
      }
      ctx.fillStyle = colour(i);
      ctx.beginPath();
      ctx.roundRect(left, BAY_TOP + 3, carW, BAY_HEIGHT - 5, Math.min(2.5, carW / 3));
      ctx.fill();
      if (i === follow) {
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(left - 2, BAY_TOP + 1, carW + 4, BAY_HEIGHT - 1);
      }
    }

    // Newcomers: the car on its way, the line it drove, and the driver walking to the door.
    const longestDrive = (2 * spaces + 1) * perSpaceDrive + config.turnPenalty;
    const longestWalk = (spaces * config.spacing) / config.walkSpeed;
    const lookBack = longestDrive + Math.max(trail, longestWalk);
    const route = (i: number, upTo: number, alpha: number, stroke: string) => {
      const k = sim.space[i];
      const elapsed = upTo - drivers.arrival[i];
      const turnsAt = origin * perSpaceDrive;
      let carX: number;
      let carY = AISLE_Y;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gateX, AISLE_Y);
      if (!sim.backtrack[i]) {
        const f = Math.min(1, elapsed / Math.max(1e-6, sim.drive[i]));
        carX = gateX + (x(k) - gateX) * f;
        ctx.lineTo(carX, AISLE_Y);
        if (f >= 1) ctx.lineTo(x(k), BAY_TOP + BAY_HEIGHT);
      } else if (elapsed < turnsAt + config.turnPenalty) {
        carX = gateX + (doorX + 8 - gateX) * Math.min(1, elapsed / turnsAt);
        ctx.lineTo(carX, AISLE_Y);
      } else {
        // The way back out is drawn a little lower so both legs stay readable.
        const f = Math.min(1, (elapsed - turnsAt - config.turnPenalty) / (k * perSpaceDrive));
        carX = doorX + 8 + (x(k) - doorX - 8) * f;
        carY = AISLE_Y + 6;
        ctx.lineTo(doorX + 8, AISLE_Y);
        ctx.lineTo(doorX + 8, carY);
        ctx.lineTo(carX, carY);
        if (f >= 1) ctx.lineTo(x(k), BAY_TOP + BAY_HEIGHT);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      return { carX, carY };
    };

    for (let i = sim.arrived - 1; i >= 0 && drivers.arrival[i] > time - lookBack; i--) {
      const k = sim.space[i];
      if (k <= 0) continue;
      const parkedAt = drivers.arrival[i] + sim.drive[i];
      if (time < parkedAt) {
        const { carX, carY } = route(i, time, 1, palette.accent);
        ctx.fillStyle = palette.ink;
        ctx.beginPath();
        ctx.roundRect(carX - 5, carY - 3.5, 10, 7, 2);
        ctx.fill();
      } else {
        if (i !== follow && time - parkedAt < trail) {
          route(i, parkedAt, 0.8 * (1 - (time - parkedAt) / trail), palette.accent);
        }
        const walked = (time - parkedAt) / ((k * config.spacing) / config.walkSpeed);
        if (walked < 1 && time < drivers.arrival[i] + drivers.stay[i]) {
          ctx.fillStyle = palette.ink;
          ctx.beginPath();
          ctx.arc(x(k) + (doorX - x(k)) * walked, WALKWAY_Y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const followed = follow >= 0 && follow < sim.arrived && sim.space[follow] > 0;
    if (followed && time < drivers.arrival[follow] + drivers.stay[follow]) {
      const parkedAt = drivers.arrival[follow] + sim.drive[follow];
      if (time >= parkedAt) route(follow, parkedAt, 1, palette.ink);
    }

    // History: one column per space, time running down. A streak is one car's stay.
    const y = (t: number) =>
      HISTORY_TOP + (Math.min(t, config.duration) / config.duration) * HISTORY_HEIGHT;
    ctx.font = `500 10px ${palette.fontSans}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.muted;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    const hours = config.duration / 3600;
    const stepMin = hours <= 1 ? 15 : hours <= 2 ? 30 : 60;
    ctx.beginPath();
    for (let m = 0; m <= config.duration / 60; m += stepMin) {
      const ty = Math.round(y(m * 60)) + 0.5;
      ctx.moveTo(PAD_LEFT, ty);
      ctx.lineTo(PAD_LEFT + spaces * spaceW, ty);
      if (m * 60 < config.duration) {
        ctx.textBaseline = 'top';
        ctx.fillText(hourClock(m * 60), 0, ty + 1);
      }
    }
    ctx.stroke();

    for (let i = 0; i < sim.arrived; i++) {
      const k = sim.space[i];
      if (k <= 0) continue;
      const top = y(drivers.arrival[i]);
      const bottom = y(Math.min(time, drivers.arrival[i] + drivers.stay[i]));
      ctx.fillStyle = colour(i);
      ctx.fillRect(
        x(k) - spaceW / 2 + gap / 2,
        top,
        Math.max(0.75, spaceW - gap),
        Math.max(1, bottom - top),
      );
      if (i === follow) {
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x(k) - spaceW / 2 - 1, top - 1, spaceW + 2, Math.max(1, bottom - top) + 2);
      }
    }

    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const nowY = Math.round(y(time)) + 0.5;
    ctx.moveTo(PAD_LEFT - 4, nowY);
    ctx.lineTo(PAD_LEFT + spaces * spaceW + 4, nowY);
    ctx.stroke();
  }
}
