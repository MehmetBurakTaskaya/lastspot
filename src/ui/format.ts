/** Durations in words: "2 min 5 s". */
export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'no end';
  if (seconds > 0 && seconds < 9.95) return `${decimal(seconds)} s`;
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m === 0 ? `${h} h` : `${h} h ${m} min`;
  if (m === 0) return `${s} s`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

/** 138 becomes "2:18", for the big readouts and the clock. */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  return `${m}:${String(total % 60).padStart(2, '0')}`;
}

/** 4500 becomes "1:15", hours and minutes since the gate opened. */
export function hourClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function ordinal(rank: number): string {
  return ['1st', '2nd', '3rd'][rank] ?? `${rank + 1}th`;
}

export function decimal(value: number, digits = 1): string {
  const text = value.toFixed(digits);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** A share as a whole percentage, keeping "under 1%" apart from "none". */
export function percent(share: number): string {
  if (share <= 0) return '0%';
  if (share < 0.005) return 'under 1%';
  return `${Math.round(share * 100)}%`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A round number of seconds at or above `value`, for the end of an axis. */
export function niceCeil(value: number): number {
  const steps = [30, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2700, 3600];
  return steps.find((step) => step >= value) ?? Math.ceil(value / 1800) * 1800;
}

/** Tick spacing in seconds that gives a handful of labels up to `max`. */
export function tickStep(max: number, wanted = 5): number {
  const steps = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((step) => max / step <= wanted) ?? 3600;
}
