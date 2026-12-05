export interface Palette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  /** The three stops of the scale that colours a car by the time its driver lost. */
  good: string;
  fair: string;
  poor: string;
  fontSans: string;
}

export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    paper: read('--paper'),
    surface: read('--surface'),
    ink: read('--ink'),
    muted: read('--muted'),
    line: read('--line'),
    accent: read('--accent'),
    good: read('--good'),
    fair: read('--fair'),
    poor: read('--poor'),
    fontSans: read('--font-sans'),
  };
}

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Sixteen steps from `good` through `fair` to `poor`; enough that the bands do not show. */
export function lossRamp(palette: Palette): string[] {
  const stops = [palette.good, palette.fair, palette.poor].map(channels);
  const ramp: string[] = [];
  for (let i = 0; i < 16; i++) {
    const at = (i / 15) * 2;
    const from = stops[Math.min(1, Math.floor(at))];
    const to = stops[Math.min(1, Math.floor(at)) + 1];
    const f = at - Math.min(1, Math.floor(at));
    const mixed = from.map((c, j) => Math.round(c + (to[j] - c) * f));
    ramp.push(`rgb(${mixed.join(' ')})`);
  }
  return ramp;
}

const STORAGE_KEY = 'theme';

export function initTheme(onChange: () => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the system preference still decides.
  }

  const apply = (theme: string) => {
    document.documentElement.dataset.theme = theme;
    onChange();
  };
  apply(stored ?? (media.matches ? 'dark' : 'light'));

  media.addEventListener('change', (event) => {
    if (!stored) apply(event.matches ? 'dark' : 'light');
  });

  return () => {
    stored = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEY, stored);
    } catch {
      // The toggle still holds for this visit.
    }
    apply(stored);
  };
}

/** Sizes a canvas for the device pixel ratio and returns a context scaled to CSS pixels. */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}
