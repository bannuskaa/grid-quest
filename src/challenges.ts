import { astar } from './algos/astar';
import { bfs } from './algos/bfs';
import { dfs } from './algos/dfs';
import { dijkstra } from './algos/dijkstra';
import { argmax, rollingMean } from './algos/qlearning';
import { rollout, touchesHoleEdge } from './algos/policy';
import { solve } from './algos/search';
import { valueIteration } from './algos/valueIteration';
import type { AlgoId, Level } from './env/levels';
import { makeEnv, neighbourOrder, type Params } from './params';

/** What the challenge needs to know about the most recent finished run. */
export interface RunSummary {
  algo: AlgoId;
  params: Params;
  /** Episode returns (Q-learning only). */
  returns?: number[];
  /** Final Q table (Q-learning only). */
  Q?: Float32Array;
}

export interface ChallengeResult {
  passed: boolean;
  /** One line explaining the current measurement. */
  detail: string;
}

export const CURVE_WINDOW = 50;

/** Evaluate a level's Tune challenge for the given parameters and last run. */
export function evaluateChallenge(level: Level, p: Params, last?: RunSummary): ChallengeResult {
  const ch = level.challenge;
  const env = makeEnv(level, p);
  const order = neighbourOrder(p);
  const steps = (path: number[] | null) => (path ? path.length - 1 : Infinity);

  switch (ch.metric) {
    case 'watchAny':
      return last
        ? { passed: true, detail: `You watched ${last.algo.toUpperCase()} solve the level.` }
        : { passed: false, detail: 'Run any algorithm once.' };

    case 'dfsTwiceBfs': {
      const b = solve(bfs(env, { order }));
      const d = solve(dfs(env, { order }));
      const ratio = steps(d.path) / steps(b.path);
      return {
        passed: ratio >= 2,
        detail: `From this start: BFS ${steps(b.path)} steps, DFS ${steps(d.path)} steps (${ratio.toFixed(2)}×).`,
      };
    }

    case 'costDiff': {
      const target = ch.target ?? 10;
      const b = solve(bfs(env, { order }));
      const d = solve(dijkstra(env, { order }));
      const diff = b.cost - d.cost;
      return {
        passed: diff > target,
        detail: `BFS path costs ${b.cost}, Dijkstra ${d.cost}: difference ${diff} (need > ${target}).`,
      };
    }

    case 'astarNodes': {
      const target = ch.target ?? 40;
      const a = solve(astar(env, { order, heuristic: p.heuristic, weight: p.weight }));
      return {
        passed: a.path !== null && a.expanded < target,
        detail: `A* expanded ${a.expanded} nodes (need < ${target}).`,
      };
    }

    case 'astarSuboptimal': {
      const a = solve(astar(env, { order, heuristic: p.heuristic, weight: p.weight }));
      const opt = solve(dijkstra(env, { order }));
      return {
        passed: a.cost > opt.cost,
        detail: `w = ${p.weight.toFixed(1)}: A* cost ${a.cost} vs optimal ${opt.cost}, ${a.expanded} nodes.`,
      };
    }

    case 'policyAvoidsEdges': {
      let lastStep;
      for (const s of valueIteration(env, { gamma: p.gamma })) lastStep = s;
      const policy = lastStep!.policy;
      const r = rollout(env, (s) => policy[s] as 0 | 1 | 2 | 3 | -1);
      const safe = r.outcome === 'goal' && !touchesHoleEdge(env, r.path);
      const why =
        r.outcome !== 'goal'
          ? `the plan does not reach the goal (${r.outcome})`
          : safe
            ? 'the plan keeps away from every hole'
            : 'the plan walks right next to a hole';
      return { passed: safe, detail: `γ = ${p.gamma.toFixed(2)}: ${why}.` };
    }

    case 'rewardCurve': {
      const target = ch.target ?? -20;
      const within = ch.within ?? 300;
      if (last?.algo !== 'q-learning' || !last.returns?.length) {
        return { passed: false, detail: 'Train Q-learning to see the reward curve.' };
      }
      const roll = rollingMean(last.returns, CURVE_WINDOW).slice(CURVE_WINDOW - 1, within);
      const best = roll.length ? Math.max(...roll) : -Infinity;
      return {
        passed: best > target,
        detail: roll.length
          ? `Best ${CURVE_WINDOW}-episode mean in the first ${within} episodes: ${best.toFixed(1)} (need > ${target}).`
          : `Train at least ${CURVE_WINDOW} episodes.`,
      };
    }

    case 'bigReward': {
      if (last?.algo !== 'q-learning' || !last.Q) {
        return {
          passed: false,
          detail: 'Train Q-learning, then check where its greedy policy goes.',
        };
      }
      const Q = last.Q;
      const r = rollout(env, (s) => argmax(Q, s));
      const where =
        r.outcome === 'goal'
          ? 'the big treasure'
          : r.outcome === 'treasure'
            ? 'the small treasure'
            : `nowhere (${r.outcome})`;
      return { passed: r.outcome === 'goal', detail: `The greedy policy goes to ${where}.` };
    }
  }
}
