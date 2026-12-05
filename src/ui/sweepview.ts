import { STRATEGIES, type Crossover, type StrategyId, type SweepPoint } from '../sim';
import { clock, niceCeil, tickStep } from './format';
import { fitCanvas, type Palette } from './theme';

interface LineStyle {
  colour: 'ink' | 'accent' | 'muted';
  dash: number[];
  width: number;
}

/** One accent and one ink, so the five lines are told apart by dash pattern and labelled directly. */
export const LINE_STYLES: Record<StrategyId, LineStyle> = {
  meek: { colour: 'ink', dash: [], width: 2 },
  optimistic: { colour: 'ink', dash: [6, 4], width: 2 },
  prudent: { colour: 'accent', dash: [], width: 2.5 },
  threshold: { colour: 'accent', dash: [2, 3], width: 2.5 },
  mix: { colour: 'muted', dash: [9, 3, 2, 3], width: 2 },
};

export interface SweepData {
  strategies: StrategyId[];
  points: SweepPoint[];
  crossovers: Crossover[];
  /** Offered load of the current settings as a share of the lot. */
  current: number;
  range: [number, number];
}

export function drawSweep(canvas: HTMLCanvasElement, data: SweepData, palette: Palette) {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const narrow = width < 520;
  const height = narrow ? 300 : 380;
  const ctx = fitCanvas(canvas, width, height);
  ctx.clearRect(0, 0, width, height);

  const left = 44;
  const right = narrow ? 78 : 104;
  const top = 26;
  const bottom = 40;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const [from, to] = data.range;
  const highest = Math.max(60, ...data.points.flatMap((p) => p.total));
  const yMax = niceCeil(highest * 1.05);
  const x = (occupancy: number) => left + ((occupancy - from) / (to - from)) * plotW;
  const y = (seconds: number) => top + plotH - (seconds / yMax) * plotH;

  ctx.font = `500 11px ${palette.fontSans}`;
  ctx.textBaseline = 'middle';

  // Past 100% more cars want in than fit.
  if (to > 1) {
    ctx.fillStyle = palette.surface;
    ctx.fillRect(x(1), top, x(to) - x(1), plotH);
  }

  ctx.strokeStyle = palette.line;
  ctx.fillStyle = palette.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const step = tickStep(yMax, 5);
  ctx.textAlign = 'right';
  for (let v = 0; v <= yMax; v += step) {
    const ty = Math.round(y(v)) + 0.5;
    ctx.moveTo(left, ty);
    ctx.lineTo(left + plotW, ty);
    ctx.fillText(clock(v), left - 8, ty);
  }
  ctx.stroke();
  ctx.textAlign = 'center';
  for (let v = Math.ceil(from * 5) / 5; v <= to + 1e-9; v += 0.2) {
    ctx.fillText(`${Math.round(v * 100)}%`, x(v), top + plotH + 14);
  }
  ctx.textAlign = 'left';
  ctx.fillText(
    narrow
      ? 'offered load, share of the lot'
      : 'cars wanting a space at once, as a share of the lot',
    left,
    height - 8,
  );
  ctx.fillText('minutes per driver', left, 9);

  if (data.points.length === 0) return;

  const colourOf = (id: StrategyId) => palette[LINE_STYLES[id].colour];
  data.strategies.forEach((id, s) => {
    const style = LINE_STYLES[id];
    ctx.strokeStyle = colourOf(id);
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    data.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(p.occupancy), y(p.total[s]));
      else ctx.lineTo(x(p.occupancy), y(p.total[s]));
    });
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Names at the right end of each line, pushed apart where the lines finish close together.
  const last = data.points[data.points.length - 1];
  const labels = data.strategies
    .map((id, s) => ({ id, y: y(last.total[s]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) {
    labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 14);
  }
  const overflow = labels.length > 0 ? labels[labels.length - 1].y - (top + plotH) : 0;
  if (overflow > 0) for (const label of labels) label.y -= overflow;
  ctx.font = `650 12px ${palette.fontSans}`;
  ctx.textAlign = 'left';
  for (const label of labels) {
    ctx.fillStyle = colourOf(label.id);
    ctx.fillText(STRATEGIES[label.id].name, x(last.occupancy) + 8, label.y);
  }

  // Where two rules swap places.
  ctx.font = `650 11px ${palette.fontSans}`;
  ctx.textAlign = 'center';
  let lastX = -Infinity;
  let below = false;
  for (const cross of [...data.crossovers].sort((p, q) => p.occupancy - q.occupancy)) {
    const cx = x(cross.occupancy);
    const cy = y(cross.cost);
    ctx.fillStyle = palette.paper;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Neighbouring crossovers take turns above and below so their figures do not collide.
    below = cx - lastX < 30 ? !below : false;
    lastX = cx;
    ctx.fillStyle = palette.ink;
    ctx.fillText(`${Math.round(cross.occupancy * 100)}%`, cx, cy + (below ? 14 : -13));
  }

  // The current settings.
  if (data.current >= from && data.current <= to) {
    const cx = Math.round(x(data.current)) + 0.5;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, top - 4);
    ctx.lineTo(cx, top + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = palette.accent;
    ctx.textAlign = cx > left + plotW - 40 ? 'right' : 'center';
    ctx.fillText('your lot', cx, top - 13);
  }
}

/** Mean cost of one strategy at an occupancy between sweep points. */
export function costAt(points: SweepPoint[], index: number, occupancy: number): number {
  if (points.length === 0) return NaN;
  for (let i = 1; i < points.length; i++) {
    if (occupancy <= points[i].occupancy) {
      const a = points[i - 1];
      const b = points[i];
      const f = Math.max(0, (occupancy - a.occupancy) / (b.occupancy - a.occupancy));
      return a.total[index] + f * (b.total[index] - a.total[index]);
    }
  }
  return points[points.length - 1].total[index];
}
