import type { CellType, Level, Rewards } from './levels';
import { mulberry32 } from './rng';

/** Actions in N-E-S-W order. Index = action id. */
export const ACTIONS = [
  { name: 'up', dr: -1, dc: 0 },
  { name: 'right', dr: 0, dc: 1 },
  { name: 'down', dr: 1, dc: 0 },
  { name: 'left', dr: 0, dc: -1 },
] as const;
export type Action = 0 | 1 | 2 | 3;

export interface Transition {
  p: number;
  next: number;
  reward: number;
  done: boolean;
}

export interface StepResult {
  state: number;
  reward: number;
  done: boolean;
  /** True when slip sent the agent sideways instead of where it asked. */
  slipped: boolean;
  /** The action that actually happened. */
  actual: Action;
}

export interface EnvOptions {
  slip?: number;
  /** Overrides for the cost of entering each cell type (search algorithms and step reward). */
  costs?: Partial<Record<CellType, number>>;
  seed?: number;
  start?: number;
}

const BASE_COSTS: Record<CellType, number> = {
  floor: 1,
  wall: Infinity,
  mud: 5,
  hole: 1,
  goal: 1,
  cliff: 1,
  treasure: 1,
};

/**
 * The single environment model shared by the human player, the search algorithms,
 * value iteration and Q-learning, so every comparison is on the same rules.
 */
export class GridEnv {
  readonly level: Level;
  readonly width: number;
  readonly height: number;
  readonly nStates: number;
  readonly cells: CellType[];
  readonly rewards: Rewards;
  readonly slip: number;
  readonly costs: Record<CellType, number>;
  readonly start: number;
  readonly maxSteps: number;
  state: number;
  private rng: () => number;

  constructor(level: Level, opts: EnvOptions = {}) {
    this.level = level;
    this.width = level.width;
    this.height = level.height;
    this.nStates = level.width * level.height;
    this.cells = level.cells;
    this.rewards = level.rewards;
    this.slip = opts.slip ?? level.slip;
    this.costs = { ...BASE_COSTS, ...(level.costs ?? {}), ...(opts.costs ?? {}) };
    this.start = opts.start ?? level.start;
    this.maxSteps = level.maxSteps ?? this.nStates * 2;
    this.rng = mulberry32(opts.seed ?? 1);
    this.state = this.start;
  }

  reseed(seed: number): void {
    this.rng = mulberry32(seed);
  }

  reset(): number {
    this.state = this.start;
    return this.state;
  }

  row(s: number): number {
    return Math.floor(s / this.width);
  }

  col(s: number): number {
    return s % this.width;
  }

  isWall(s: number): boolean {
    return this.cells[s] === 'wall';
  }

  /** Goal, hole and treasure cells end the episode. Cliffs send you back to start instead. */
  isTerminal(s: number): boolean {
    const t = this.cells[s];
    return t === 'goal' || t === 'hole' || t === 'treasure';
  }

  /** Cells a planner should never route through. */
  isDeadly(s: number): boolean {
    const t = this.cells[s];
    return t === 'hole' || t === 'cliff';
  }

  /** Cost of entering cell s. */
  cost(s: number): number {
    return this.costs[this.cells[s]];
  }

  /** Deterministic move: edges and walls leave the agent where it is. */
  move(s: number, a: Action): number {
    const { dr, dc } = ACTIONS[a];
    const r = this.row(s) + dr;
    const c = this.col(s) + dc;
    if (r < 0 || r >= this.height || c < 0 || c >= this.width) return s;
    const n = r * this.width + c;
    return this.isWall(n) ? s : n;
  }

  /** Reward for arriving in `next`; special cells replace the step reward. */
  reward(next: number): number {
    switch (this.cells[next]) {
      case 'goal':
        return this.rewards.goal;
      case 'hole':
        return this.rewards.hole;
      case 'cliff':
        return this.rewards.cliff;
      case 'treasure':
        return this.rewards.treasure;
      default:
        return this.rewards.step * this.cost(next);
    }
  }

  /** Apply the cliff rule: landing on a cliff teleports back to start. */
  private resolve(landed: number): { next: number; reward: number; done: boolean } {
    const reward = this.reward(landed);
    if (this.cells[landed] === 'cliff') return { next: this.start, reward, done: false };
    return { next: landed, reward, done: this.isTerminal(landed) };
  }

  /** The two sideways actions for slip: perpendicular to a. */
  static perpendicular(a: Action): [Action, Action] {
    return [((a + 3) % 4) as Action, ((a + 1) % 4) as Action];
  }

  /** Full transition model for (s, a), duplicates merged. Used by value iteration. */
  transitions(s: number, a: Action, slip = this.slip): Transition[] {
    const outcomes: [Action, number][] = [[a, 1 - slip]];
    if (slip > 0) {
      const [l, r] = GridEnv.perpendicular(a);
      outcomes.push([l, slip / 2], [r, slip / 2]);
    }
    const merged = new Map<number, Transition>();
    for (const [act, p] of outcomes) {
      const { next, reward, done } = this.resolve(this.move(s, act));
      const prev = merged.get(next);
      if (prev) prev.p += p;
      else merged.set(next, { p, next, reward, done });
    }
    return [...merged.values()];
  }

  /** Sample one move from the current state, with slip from the seeded RNG. */
  step(a: Action): StepResult {
    let actual = a;
    if (this.slip > 0 && this.rng() < this.slip) {
      const [l, r] = GridEnv.perpendicular(a);
      actual = this.rng() < 0.5 ? l : r;
    }
    const { next, reward, done } = this.resolve(this.move(this.state, actual));
    this.state = next;
    return { state: next, reward, done, slipped: actual !== a, actual };
  }

  /** Uniform random float from the env's RNG (shared with Q-learning's ε-greedy). */
  random(): number {
    return this.rng();
  }
}
