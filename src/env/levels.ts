export type CellType = 'floor' | 'wall' | 'mud' | 'hole' | 'goal' | 'cliff' | 'treasure';

export type AlgoId = 'bfs' | 'dfs' | 'dijkstra' | 'astar' | 'value-iteration' | 'q-learning';

export type ParamId =
  | 'order'
  | 'start'
  | 'mudCost'
  | 'heuristic'
  | 'weight'
  | 'gamma'
  | 'slip'
  | 'alpha'
  | 'epsilon'
  | 'decay'
  | 'episodes'
  | 'seed';

export type ChallengeMetric =
  | 'watchAny'
  | 'dfsTwiceBfs'
  | 'costDiff'
  | 'astarNodes'
  | 'astarSuboptimal'
  | 'policyAvoidsEdges'
  | 'rewardCurve'
  | 'bigReward';

export interface Challenge {
  metric: ChallengeMetric;
  /** What the player must do, shown in the Tune panel. */
  text: string;
  hint: string;
  /** Threshold used by some metrics (e.g. 40 nodes, −20 return, 10 cost). */
  target?: number;
  /** Episode budget for the reward-curve metric. */
  within?: number;
}

export interface Rewards {
  step: number;
  goal: number;
  hole: number;
  cliff: number;
  treasure: number;
}

export interface LevelJSON {
  id: number;
  name: string;
  width: number;
  height: number;
  map: string[];
  legend?: Record<string, CellType | 'start'>;
  costs?: Partial<Record<CellType, number>>;
  rewards?: Partial<Rewards>;
  slip?: number;
  maxSteps?: number;
  algorithms: AlgoId[];
  params: ParamId[];
  /** Per-level overrides of the slider defaults. */
  defaults?: Record<string, number | string | boolean>;
  /** Extra overrides for Watch mode, e.g. show A* with a heuristic while Tune starts without one. */
  watchDefaults?: Record<string, number | string | boolean>;
  hint: string;
  challenge: Challenge;
}

export interface Level extends Omit<LevelJSON, 'legend' | 'rewards' | 'slip'> {
  cells: CellType[];
  start: number;
  rewards: Rewards;
  slip: number;
}

export const DEFAULT_LEGEND: Record<string, CellType | 'start'> = {
  '.': 'floor',
  '#': 'wall',
  '~': 'mud',
  H: 'hole',
  G: 'goal',
  S: 'start',
  C: 'cliff',
  T: 'treasure',
};

export const DEFAULT_REWARDS: Rewards = { step: -1, goal: 10, hole: -10, cliff: -100, treasure: 5 };

export class LevelError extends Error {}

export const LEVEL_FILES = [
  '01-first-steps.json',
  '02-the-maze.json',
  '03-mud-and-road.json',
  '04-shortcut.json',
  '05-greedy-trap.json',
  '06-ice-lake.json',
  '07-cliff-walk.json',
  '08-hidden-treasure.json',
];

/** Parse and validate a level object (as read from JSON). Throws LevelError on bad input. */
export function parseLevel(raw: unknown): Level {
  const json = raw as LevelJSON;
  const where = `level ${json?.id ?? '?'} (${json?.name ?? 'unnamed'})`;
  if (!json || !Array.isArray(json.map)) throw new LevelError(`${where}: missing map`);
  const { width, height, map } = json;

  if (map.length !== height) {
    throw new LevelError(`${where}: map has ${map.length} rows, expected height ${height}`);
  }
  map.forEach((row, r) => {
    if (row.length !== width) {
      throw new LevelError(`${where}: row ${r} has ${row.length} cells, expected width ${width}`);
    }
  });

  const legend = { ...DEFAULT_LEGEND, ...(json.legend ?? {}) };
  const cells: CellType[] = [];
  let start = -1;
  let starts = 0;
  let goals = 0;
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const ch = map[r][c];
      const type = legend[ch];
      if (!type) throw new LevelError(`${where}: unknown map character '${ch}' at ${r},${c}`);
      if (type === 'start') {
        starts++;
        start = r * width + c;
        cells.push('floor');
      } else {
        if (type === 'goal') goals++;
        cells.push(type);
      }
    }
  }
  if (starts !== 1) throw new LevelError(`${where}: expected exactly one S, found ${starts}`);
  if (goals < 1) throw new LevelError(`${where}: expected at least one G`);

  const level: Level = {
    ...json,
    cells,
    start,
    rewards: { ...DEFAULT_REWARDS, ...(json.rewards ?? {}) },
    slip: json.slip ?? 0,
  };
  if (!goalReachable(level)) throw new LevelError(`${where}: no goal is reachable from S`);
  return level;
}

/** Plain BFS over non-wall cells: can any goal be reached from the start? */
export function goalReachable(level: Level, from = level.start): boolean {
  const { width, height, cells } = level;
  const seen = new Uint8Array(cells.length);
  const queue = [from];
  seen[from] = 1;
  for (let i = 0; i < queue.length; i++) {
    const s = queue[i];
    if (cells[s] === 'goal') return true;
    const r = Math.floor(s / width);
    const c = s % width;
    const next = [
      r > 0 ? s - width : -1,
      c < width - 1 ? s + 1 : -1,
      r < height - 1 ? s + width : -1,
      c > 0 ? s - 1 : -1,
    ];
    for (const n of next) {
      if (n >= 0 && !seen[n] && cells[n] !== 'wall') {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return false;
}

/** Fetch every level file from public/levels/ (browser only). */
export async function loadAllLevels(base: string): Promise<Level[]> {
  return Promise.all(
    LEVEL_FILES.map(async (file) => {
      const res = await fetch(`${base}levels/${file}`);
      if (!res.ok) throw new LevelError(`could not load ${file}: HTTP ${res.status}`);
      return parseLevel(await res.json());
    }),
  );
}
