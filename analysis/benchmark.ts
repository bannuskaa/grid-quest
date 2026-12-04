/**
 * Offline benchmark of the game's algorithms on the real level files.
 *
 *   npm run bench
 *
 * Writes:
 *   analysis/search.csv     one row per (level, algorithm): nodes expanded, path length, path cost
 *   analysis/qlearning.csv  one row per (level, ε, seed, episode): the episode's return
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { astar } from '../src/algos/astar';
import { bfs } from '../src/algos/bfs';
import { dfs } from '../src/algos/dfs';
import { dijkstra } from '../src/algos/dijkstra';
import { meanLast, qlearning } from '../src/algos/qlearning';
import { solve } from '../src/algos/search';
import type { SearchResult, SearchStep } from '../src/algos/types';
import { GridEnv } from '../src/env/GridEnv';
import { LEVEL_FILES, parseLevel, type AlgoId, type Level } from '../src/env/levels';
import { defaultParams, makeEnv } from '../src/params';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const SEARCH_ALGOS = ['bfs', 'dfs', 'dijkstra', 'astar'] as const;
const EPSILONS = [0, 0.1, 0.3];
const SEEDS = Array.from({ length: 10 }, (_, i) => i + 1);

const levels: Level[] = LEVEL_FILES.map((f) =>
  parseLevel(JSON.parse(readFileSync(join(ROOT, 'public', 'levels', f), 'utf8'))),
);

function toCSV(header: string[], rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}

const isSearch = (a: AlgoId) => (SEARCH_ALGOS as readonly string[]).includes(a);

// ---------------------------------------------------------------- (1) search

const searchHeader = [
  'level',
  'level_name',
  'algorithm',
  'heuristic',
  'nodes_expanded',
  'path_length',
  'path_cost',
  'optimal_cost',
  'optimal',
];
const searchRows: (string | number)[][] = [];

for (const level of levels.filter((l) => l.algorithms.some(isSearch))) {
  // The level's own settings (start, mud cost); the default N-E-S-W neighbour order.
  const env = makeEnv(level, defaultParams(level));
  const ref = solve(dijkstra(env));
  const runs: Record<(typeof SEARCH_ALGOS)[number], () => Generator<SearchStep>> = {
    bfs: () => bfs(env),
    dfs: () => dfs(env),
    dijkstra: () => dijkstra(env),
    // Standard A*: Manhattan heuristic, w = 1 (the level's Tune defaults may differ).
    astar: () => astar(env, { heuristic: 'manhattan', weight: 1 }),
  };
  for (const algo of SEARCH_ALGOS) {
    const r: SearchResult = solve(runs[algo]());
    const found = r.path !== null;
    searchRows.push([
      level.id,
      level.name,
      algo,
      algo === 'astar' ? 'manhattan' : '',
      r.expanded,
      found ? r.path!.length - 1 : '',
      found ? r.cost : '',
      ref.cost,
      found && r.cost === ref.cost ? 'yes' : 'no',
    ]);
  }
}

writeFileSync(join(HERE, 'search.csv'), toCSV(searchHeader, searchRows));

// ---------------------------------------------------------------- (2) Q-learning

const qHeader = ['level', 'level_name', 'epsilon', 'seed', 'episode', 'return'];
const qRows: (string | number)[][] = [];
const qSummary: string[] = [];

for (const level of levels.filter((l) => l.algorithms.includes('q-learning'))) {
  // Everything except ε and the seed comes from the level's defaults (α, γ, episodes; no decay).
  const base = defaultParams(level);
  for (const epsilon of EPSILONS) {
    const finals: number[] = [];
    for (const seed of SEEDS) {
      const env = new GridEnv(level, { slip: base.slip });
      let returns: number[] = [];
      for (const step of qlearning(env, { ...base, epsilon, decay: false, seed })) {
        if (step.done) returns = step.returns;
      }
      returns.forEach((G, i) => qRows.push([level.id, level.name, epsilon, seed, i + 1, G]));
      finals.push(meanLast(returns, 50));
    }
    const mean = finals.reduce((a, b) => a + b, 0) / finals.length;
    qSummary.push(
      `  level ${level.id} ε=${epsilon}: ${base.episodes} episodes × ${SEEDS.length} seeds, ` +
        `mean return of last 50 episodes ${mean.toFixed(1)} ` +
        `(seed range ${Math.min(...finals).toFixed(1)} to ${Math.max(...finals).toFixed(1)})`,
    );
  }
}

writeFileSync(join(HERE, 'qlearning.csv'), toCSV(qHeader, qRows));

// ---------------------------------------------------------------- report

console.log(`search.csv: ${searchRows.length} rows`);
for (const r of searchRows) {
  console.log(
    `  level ${r[0]} ${String(r[2]).padEnd(8)} nodes ${String(r[4]).padStart(4)}  ` +
      `path ${String(r[5]).padStart(3)}  cost ${String(r[6]).padStart(3)}  optimal ${r[8]}`,
  );
}
console.log(`qlearning.csv: ${qRows.length} rows`);
qSummary.forEach((line) => console.log(line));
