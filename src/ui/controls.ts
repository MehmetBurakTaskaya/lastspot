import { PURE_IDS, STRATEGIES, offeredLoad } from '../sim';
import { decimal, percent } from './format';
import { LIMITS, type AppState } from './state';

type Hint = string | ((state: AppState) => string);

interface SliderSpec {
  kind: 'slider';
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  read: (state: AppState) => number;
  write: (state: AppState, value: number) => void;
  format: (value: number, state: AppState) => string;
  hint?: Hint;
}

interface ToggleSpec {
  kind: 'toggle';
  id: string;
  label: string;
  read: (state: AppState) => boolean;
  write: (state: AppState, value: boolean) => void;
  hint?: Hint;
}

type Spec = SliderSpec | ToggleSpec;

interface Group {
  title: string;
  note?: string;
  fields: Spec[];
}

const kmh = (value: number) => `${decimal(value)} km/h`;

const mixShare = (state: AppState, index: number) => {
  const total = state.config.mix.reduce((sum, w) => sum + w, 0);
  return total > 0 ? state.config.mix[index] / total : 0;
};

const GROUPS: Group[] = [
  {
    title: 'The lot',
    fields: [
      {
        kind: 'slider',
        id: 'spaces',
        label: 'Spaces in the row',
        min: LIMITS.spaces[0],
        max: LIMITS.spaces[1],
        step: 5,
        read: (s) => s.config.spaces,
        write: (s, v) => (s.config.spaces = v),
        format: String,
        hint: (s) =>
          `${decimal(s.config.spaces * s.config.spacing)} m from the gate to the door, at ${decimal(s.config.spacing)} m a space.`,
      },
      {
        kind: 'slider',
        id: 'cars',
        label: 'Cars arriving',
        min: LIMITS.arrivals[0],
        max: LIMITS.arrivals[1],
        step: 0.1,
        read: (s) => s.config.arrivalsPerMin,
        write: (s, v) => (s.config.arrivalsPerMin = v),
        format: (v) => `${decimal(v)} a minute`,
      },
      {
        kind: 'slider',
        id: 'stay',
        label: 'Average stay',
        min: LIMITS.stay[0],
        max: LIMITS.stay[1],
        step: 5,
        read: (s) => s.config.meanStayMin,
        write: (s, v) => (s.config.meanStayMin = v),
        format: (v) => `${v} min`,
        hint: (s) => {
          const load = offeredLoad(s.config);
          const share = load / s.config.spaces;
          return share > 1
            ? `${decimal(load)} cars want to be parked at once, more than the lot holds. Cars are turned away.`
            : `${decimal(load)} cars parked at once on average: the lot is ${percent(share)} full.`;
        },
      },
      {
        kind: 'slider',
        id: 'open',
        label: 'Gate open for',
        min: LIMITS.open[0],
        max: LIMITS.open[1],
        step: 30,
        read: (s) => s.config.duration / 60,
        write: (s, v) => (s.config.duration = v * 60),
        format: (v) => (v % 60 === 0 ? `${v / 60} h` : `${decimal(v / 60)} h`),
      },
    ],
  },
  {
    title: 'Getting around',
    fields: [
      {
        kind: 'slider',
        id: 'drive',
        label: 'Driving in the lot',
        min: LIMITS.drive[0],
        max: LIMITS.drive[1],
        step: 1,
        read: (s) => s.config.driveSpeed * 3.6,
        write: (s, v) => (s.config.driveSpeed = v / 3.6),
        format: kmh,
      },
      {
        kind: 'slider',
        id: 'walk',
        label: 'Walking',
        min: LIMITS.walk[0],
        max: LIMITS.walk[1],
        step: 0.5,
        read: (s) => s.config.walkSpeed * 3.6,
        write: (s, v) => (s.config.walkSpeed = v / 3.6),
        format: kmh,
      },
      {
        kind: 'slider',
        id: 'turn',
        label: 'Lost when backing out from the door',
        min: LIMITS.turn[0],
        max: LIMITS.turn[1],
        step: 5,
        read: (s) => s.config.turnPenalty,
        write: (s, v) => (s.config.turnPenalty = v),
        format: (v) => `${v} s`,
        hint: 'Stopping, finding reverse, waiting for whoever is behind. The distance driven backwards is counted on top.',
      },
      {
        kind: 'toggle',
        id: 'back',
        label: 'Count the walk back to the car',
        read: (s) => s.config.walkLegs === 2,
        write: (s, v) => (s.config.walkLegs = v ? 2 : 1),
      },
    ],
  },
  {
    title: 'Threshold drivers',
    fields: [
      {
        kind: 'slider',
        id: 'near',
        label: 'Start looking within',
        min: LIMITS.threshold[0],
        max: LIMITS.threshold[1],
        step: 1,
        read: (s) => Math.min(s.config.threshold, LIMITS.threshold[1]),
        write: (s, v) => (s.config.threshold = v),
        format: (v) => `${v} spaces`,
        hint: (s) =>
          `${decimal(Math.min(s.config.threshold, s.config.spaces) * s.config.spacing)} m from the door. At 1 this is almost the optimistic rule; with the whole lot inside it is the meek one.`,
      },
    ],
  },
  {
    title: 'Mixed crowd',
    note: 'Who is in a lot set to “Mixed crowd”. The four weights are turned into shares.',
    fields: PURE_IDS.map((id, index): SliderSpec => ({
      kind: 'slider',
      id: `mix-${id}`,
      label: STRATEGIES[id].name,
      min: 0,
      max: 100,
      step: 1,
      read: (s) => s.config.mix[index],
      write: (s, v) => (s.config.mix[index] = v),
      format: (_, s) => percent(mixShare(s, index)),
    })),
  },
];

export interface SettingsPanel {
  /** Pushes a state into the inputs, for restores from the URL, presets and resets. */
  sync(state: AppState): void;
}

export function buildSettings(
  root: HTMLElement,
  state: () => AppState,
  onChange: () => void,
): SettingsPanel {
  const painters: Array<(state: AppState) => void> = [];
  const syncers: Array<(state: AppState) => void> = [];

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.title;
    fieldset.append(legend);
    if (group.note) {
      const note = document.createElement('p');
      note.className = 'field-hint group-note';
      note.textContent = group.note;
      fieldset.append(note);
    }

    for (const spec of group.fields) {
      const id = `setting-${spec.id}`;
      const field = document.createElement('div');
      field.className = `field field-${spec.kind}`;

      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = id;
      label.textContent = spec.label;

      const hint = document.createElement('p');
      hint.className = 'field-hint';
      const paintHint = (current: AppState) => {
        hint.textContent = typeof spec.hint === 'function' ? spec.hint(current) : (spec.hint ?? '');
        hint.hidden = hint.textContent === '';
      };

      const input = document.createElement('input');
      input.id = id;
      if (spec.kind === 'slider') {
        const output = document.createElement('output');
        output.htmlFor = id;
        input.type = 'range';
        input.min = String(spec.min);
        input.max = String(spec.max);
        input.step = String(spec.step);
        // One slider can change what another one shows (the mix shares), so every field
        // repaints after any change.
        painters.push((current) => {
          const value = Number(input.value);
          output.textContent = spec.format(value, current);
          input.style.setProperty(
            '--fill',
            `${((value - spec.min) / (spec.max - spec.min)) * 100}%`,
          );
          paintHint(current);
        });
        input.addEventListener('input', () => {
          spec.write(state(), Number(input.value));
          for (const paint of painters) paint(state());
          onChange();
        });
        field.append(label, output, input);
        syncers.push(
          (current) => (input.value = String(Math.round(spec.read(current) * 100) / 100)),
        );
      } else {
        input.type = 'checkbox';
        painters.push(paintHint);
        input.addEventListener('change', () => {
          spec.write(state(), input.checked);
          onChange();
        });
        field.append(input, label);
        syncers.push((current) => (input.checked = spec.read(current)));
      }

      field.append(hint);
      fieldset.append(field);
    }
    root.append(fieldset);
  }

  const panel: SettingsPanel = {
    sync(current) {
      for (const sync of syncers) sync(current);
      for (const paint of painters) paint(current);
    },
  };
  panel.sync(state());
  return panel;
}
