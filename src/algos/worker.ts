/// <reference lib="webworker" />
import { GridEnv } from '../env/GridEnv';
import type { Level } from '../env/levels';
import { qlearning, type QOptions } from './qlearning';

export interface WorkerRequest {
  level: Level;
  slip: number;
  opts: QOptions;
}

export interface WorkerProgress {
  type: 'progress' | 'done';
  episode: number;
  returns: number[];
  Q: Float32Array;
  epsilon: number;
  ms: number;
}

/** Runs Q-learning off the main thread, posting progress every 10 episodes. */
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { level, slip, opts } = e.data;
  const env = new GridEnv(level, { slip });
  const t0 = performance.now();
  let lastPosted = -1;
  for (const step of qlearning(env, opts)) {
    if (!step.episodeEnd) continue;
    const ep = step.episode + 1;
    if (step.done || ep - lastPosted >= 10) {
      lastPosted = ep;
      const msg: WorkerProgress = {
        type: step.done ? 'done' : 'progress',
        episode: ep,
        returns: step.returns.slice(),
        Q: step.Q.slice(),
        epsilon: step.epsilon,
        ms: performance.now() - t0,
      };
      (self as unknown as Worker).postMessage(msg);
    }
  }
};
