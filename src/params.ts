import { GridEnv, type Action } from './env/GridEnv';
import type { Level, ParamId } from './env/levels';
import { shuffled, mulberry32 } from './env/rng';
import type { Heuristic } from './algos/types';

export interface Params {
  order: 'nesw' | 'shuffled';
  /** Seed for the shuffled neighbour order (a new one is drawn on every shuffled run). */
  orderSeed: number;
  start: number;
  mudCost: number;
  heuristic: Heuristic;
  weight: number;
  gamma: number;
  slip: number;
  alpha: number;
  epsilon: number;
  decay: boolean;
  episodes: number;
  seed: number;
}

export type ParamDef =
  | {
      id: ParamId;
      kind: 'range';
      label: string;
      min: number;
      max: number;
      step: number;
      format?: (v: number) => string;
      help: string;
    }
  | {
      id: ParamId;
      kind: 'select';
      label: string;
      options: { value: string; label: string }[];
      help: string;
    }
  | { id: ParamId; kind: 'toggle'; label: string; help: string }
  | { id: ParamId; kind: 'number'; label: string; help: string }
  | { id: ParamId; kind: 'cell'; label: string; help: string };

export const PARAM_DEFS: Record<ParamId, ParamDef> = {
  order: {
    id: 'order',
    kind: 'select',
    label: 'Neighbour order',
    options: [
      { value: 'nesw', label: 'N-E-S-W' },
      { value: 'shuffled', label: 'Shuffled' },
    ],
    help: "DFS's path changes a lot; BFS's length never does.",
  },
  start: {
    id: 'start',
    kind: 'cell',
    label: 'Start cell',
    help: 'Tap a floor cell on the grid to move the start.',
  },
  mudCost: {
    id: 'mudCost',
    kind: 'range',
    label: 'Mud cost',
    min: 1,
    max: 20,
    step: 1,
    help: 'The path swings around the mud once it is expensive enough.',
  },
  heuristic: {
    id: 'heuristic',
    kind: 'select',
    label: 'Heuristic',
    options: [
      { value: 'none', label: 'None' },
      { value: 'manhattan', label: 'Manhattan' },
      { value: 'euclidean', label: 'Euclidean' },
    ],
    help: 'None = Dijkstra. Manhattan is the tightest on a 4-way grid.',
  },
  weight: {
    id: 'weight',
    kind: 'range',
    label: 'Weight w',
    min: 1,
    max: 5,
    step: 0.1,
    format: (v) => v.toFixed(1),
    help: 'Fewer nodes expanded, but paths get longer above some w.',
  },
  gamma: {
    id: 'gamma',
    kind: 'range',
    label: 'Discount γ',
    min: 0.5,
    max: 0.99,
    step: 0.01,
    format: (v) => v.toFixed(2),
    help: 'Low γ = short-sighted policy that risks the edges.',
  },
  slip: {
    id: 'slip',
    kind: 'range',
    label: 'Slip probability',
    min: 0,
    max: 0.4,
    step: 0.01,
    format: (v) => `${Math.round(v * 100)}%`,
    help: 'The policy moves away from holes as slip grows.',
  },
  alpha: {
    id: 'alpha',
    kind: 'range',
    label: 'Learning rate α',
    min: 0.01,
    max: 1,
    step: 0.01,
    format: (v) => v.toFixed(2),
    help: 'Too high = noisy curve, too low = slow.',
  },
  epsilon: {
    id: 'epsilon',
    kind: 'range',
    label: 'Exploration ε',
    min: 0,
    max: 1,
    step: 0.01,
    format: (v) => v.toFixed(2),
    help: "ε = 0 gets stuck on level 8's small reward.",
  },
  decay: {
    id: 'decay',
    kind: 'toggle',
    label: 'Decay ε (×0.99 per episode)',
    help: 'Explore early, exploit later.',
  },
  episodes: {
    id: 'episodes',
    kind: 'range',
    label: 'Episodes',
    min: 50,
    max: 2000,
    step: 50,
    help: 'Watch when the curve flattens. Above 200 episodes, training runs in a background worker.',
  },
  seed: {
    id: 'seed',
    kind: 'number',
    label: 'Random seed',
    help: 'Same settings, different seed, different curve: one run proves nothing.',
  },
};

/**
 * Slider defaults for a level. Tune starts from `defaults` (set so the challenge fails at first);
 * Watch additionally applies `watchDefaults` to showcase the algorithm at its best.
 */
export function defaultParams(level: Level, mode: 'tune' | 'watch' = 'tune'): Params {
  const base: Params = {
    order: 'nesw',
    orderSeed: 1,
    start: level.start,
    mudCost: level.costs?.mud ?? 5,
    heuristic: 'manhattan',
    weight: 1,
    gamma: 0.9,
    slip: level.slip,
    alpha: 0.5,
    epsilon: 0.1,
    decay: false,
    episodes: 500,
    seed: 1,
  };
  return {
    ...base,
    ...(level.defaults ?? {}),
    ...(mode === 'watch' ? (level.watchDefaults ?? {}) : {}),
  } as Params;
}

export function makeEnv(level: Level, p: Params, seed?: number): GridEnv {
  return new GridEnv(level, { slip: p.slip, costs: { mud: p.mudCost }, start: p.start, seed });
}

export function neighbourOrder(p: Params): Action[] {
  const base: Action[] = [0, 1, 2, 3];
  return p.order === 'shuffled' ? shuffled(base, mulberry32(p.orderSeed)) : base;
}

/** Short human-readable summary of the params a level exposes, for the runs table and CSV. */
export function describeParams(level: Level, p: Params): string {
  return level.params
    .map((id) => {
      const v = p[id as keyof Params];
      if (id === 'start')
        return `start=${Math.floor(p.start / level.width)},${p.start % level.width}`;
      if (id === 'order')
        return p.order === 'shuffled' ? `order=shuffled#${p.orderSeed}` : 'order=NESW';
      if (typeof v === 'number') return `${id}=${Number.isInteger(v) ? v : v.toFixed(2)}`;
      return `${id}=${v}`;
    })
    .join(' ');
}
