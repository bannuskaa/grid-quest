import type { Action } from '../env/GridEnv';

export interface SearchStats {
  expanded: number;
  maxFrontier: number;
}

/** One yield per node expansion. `visited` and `g` are live views; `frontier` is a snapshot. */
export interface SearchStep {
  kind: 'search';
  current: number;
  frontier: number[];
  visited: Uint8Array;
  /** Cost-so-far per cell (Infinity = not reached). BFS/DFS fill it with step counts. */
  g: Float64Array;
  /** Heuristic per cell (A* only). */
  h?: Float64Array;
  /** Weight used for f = g + w·h (A* only). */
  w?: number;
  /** Set on the final step: the path found, or null for "no path". */
  path?: number[] | null;
  cost?: number;
  done: boolean;
  stats: SearchStats;
}

export interface SearchOptions {
  /** Neighbour order as action ids, default N-E-S-W = [0,1,2,3]. */
  order?: Action[];
  /** Override the start cell. */
  start?: number;
}

export type Heuristic = 'none' | 'manhattan' | 'euclidean';

export interface AStarOptions extends SearchOptions {
  heuristic?: Heuristic;
  weight?: number;
}

export interface SearchResult {
  path: number[] | null;
  cost: number;
  expanded: number;
}

export interface VIStep {
  kind: 'vi';
  sweep: number;
  delta: number;
  V: Float64Array;
  /** Greedy action per state, −1 for walls and terminals. */
  policy: Int8Array;
  done: boolean;
}

export interface QStep {
  kind: 'q';
  episode: number;
  t: number;
  state: number;
  action: number;
  reward: number;
  /** True on the last step of an episode. */
  episodeEnd: boolean;
  /** True on the very last step of training. */
  done: boolean;
  trail: number[];
  Q: Float32Array;
  /** Return of every finished episode so far. */
  returns: number[];
  epsilon: number;
  /** Which terminal ended the last finished episode ('goal', 'treasure', 'hole', or 'timeout'). */
  outcome?: string;
}

export type AnyStep = SearchStep | VIStep | QStep;
