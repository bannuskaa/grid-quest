import { astar } from '../algos/astar';
import { bfs } from '../algos/bfs';
import { dfs } from '../algos/dfs';
import { dijkstra, optimal } from '../algos/dijkstra';
import { rollout } from '../algos/policy';
import { bestReward } from '../algos/bestReward';
import { argmax, episodesToConvergence, meanLast, qlearning } from '../algos/qlearning';
import { solve } from '../algos/search';
import type { AnyStep, QStep, SearchResult, SearchStep, VIStep } from '../algos/types';
import { valueIteration } from '../algos/valueIteration';
import type { WorkerProgress, WorkerRequest } from '../algos/worker';
import { evaluateChallenge, type ChallengeResult, type RunSummary } from '../challenges';
import { ACTIONS, GridEnv, type Action } from '../env/GridEnv';
import type { AlgoId, Level } from '../env/levels';
import { bindInput } from '../input';
import { downloadCSV, logRun } from '../log';
import { defaultParams, describeParams, makeEnv, neighbourOrder, type Params } from '../params';
import { GridRenderer } from '../render/canvas';
import {
  drawArrows,
  drawCells,
  drawFrontier,
  drawHeatmap,
  drawPathCells,
  drawQTriangles,
  drawTrail,
} from '../render/overlays';
import { Runner } from '../runner';
import { levelProgress, updateLevel } from '../storage';
import { clear, fmt, h, prefersReducedMotion } from './dom';
import { RewardChart } from './rewardChart';
import { RunsTable, type RunRow } from './runsTable';
import { buildSliders, type SliderPanel } from './sliders';
import { TOKENS } from './theme';

export type Mode = 'play' | 'watch' | 'tune';

export const ALGO_LABEL: Record<AlgoId, string> = {
  bfs: 'BFS',
  dfs: 'DFS',
  dijkstra: 'Dijkstra',
  astar: 'A*',
  'value-iteration': 'Value iteration',
  'q-learning': 'Q-learning',
};
const ALGO_SHORT: Record<AlgoId, string> = {
  bfs: 'BFS',
  dfs: 'DFS',
  dijkstra: 'DIJKSTRA',
  astar: 'A*',
  'value-iteration': 'VALUE ITER.',
  'q-learning': 'Q-LEARNING',
};

/** Episode count above which Q-learning trains in a Web Worker. */
export const WORKER_THRESHOLD = 200;
const SPEEDS = [1, 10, 50];
const ARROWS = ['▲', '▶', '▼', '◀'];
const OUTCOME: Record<string, string> = {
  goal: 'the goal',
  treasure: 'the small treasure',
  hole: 'a hole',
  loop: 'nowhere (loops)',
  cliff: 'the cliff',
  timeout: 'nowhere (timeout)',
  stuck: 'nowhere',
};
const isRL = (a: AlgoId) => a === 'value-iteration' || a === 'q-learning';
const isSearch = (a: AlgoId) => !isRL(a);

const LOCK_SVG =
  '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path fill="currentColor" d="M2 4V3a3 3 0 0 1 6 0v1h1v6H1V4h1zm1 0h4V3a2 2 0 0 0-4 0v1z"/></svg>';

export interface ScreenHost {
  levels: Level[];
}

interface PlayState {
  env: GridEnv;
  steps: number;
  ret: number;
  cost: number;
  t0: number | null;
  elapsed: number;
  done: boolean;
  trail: number[];
  timer: number;
}

interface Chip {
  el: HTMLElement;
  label: HTMLElement;
  value: HTMLElement;
}

function chip(color: string): Chip {
  const label = h('span', { class: 'px chip-label' });
  const value = h('span', { class: 'px chip-value', style: `color:${color}` }, '--');
  return { el: h('div', { class: 'chip' }, label, value), label, value };
}

export class LevelScreen {
  readonly el: HTMLElement;
  private readonly level: Level;
  private readonly host: ScreenHost;
  private mode: Mode;
  private renderer: GridRenderer;
  private canvas: HTMLCanvasElement;
  private frame: HTMLElement;
  private overlay: HTMLElement;
  private summary: HTMLElement;
  private inspect: HTMLElement;
  private underGrid: HTMLElement;
  private side: HTMLElement;
  private tabs: Record<Mode, HTMLButtonElement>;
  private chips = { a: chip(TOKENS.cyan), b: chip(TOKENS.pink), you: chip(TOKENS.textMuted) };
  private cleanup: (() => void)[] = [];
  private unbindKeys?: () => void;

  // Play
  private play!: PlayState;
  private playMsg = h('p', { class: 'msg', 'aria-live': 'polite' });

  // Watch / Tune
  private algo: AlgoId;
  private params: Params;
  private runParams: Params;
  private runEnv: GridEnv;
  private ref: SearchResult;
  private runner: Runner<AnyStep>;
  private worker: Worker | null = null;
  private workerState: {
    episode: number;
    total: number;
    Q: Float32Array;
    returns: number[];
    epsilon: number;
    ms: number;
    done: boolean;
  } | null = null;
  private stats = h('dl', { class: 'stats' });
  private status = h('p', { class: 'status', 'aria-live': 'polite' });
  private runBtn = h('button', { class: 'btn go', type: 'button' }, '▶ Run');
  private speedBtns: HTMLButtonElement[] = [];
  private versus = h('section', { class: 'card versus' });
  private chart = new RewardChart();
  private runs = new RunsTable();
  private sliders: SliderPanel | null = null;
  private challengeBox = h('section', { class: 'card challenge' });
  private compareBox = h('input', { type: 'checkbox', id: 'compare' });

  constructor(level: Level, mode: Mode, host: ScreenHost) {
    this.level = level;
    this.host = host;
    this.algo = level.algorithms[0];
    this.params = defaultParams(level);
    this.runParams = this.params;
    this.runEnv = makeEnv(level, this.params);
    this.ref = optimal(this.runEnv);

    this.canvas = h('canvas', {
      class: 'grid-canvas',
      role: 'img',
      'aria-describedby': 'grid-summary',
    });
    this.renderer = new GridRenderer(this.canvas);
    this.renderer.setLevel(level);
    this.overlay = h('div', { class: 'result-layer', hidden: true });
    this.summary = h('p', { id: 'grid-summary', class: 'sr-only', 'aria-live': 'polite' });
    this.inspect = h('p', { class: 'inspect' }, ' ');
    this.frame = h('div', { class: 'frame' }, this.canvas, this.overlay);
    this.underGrid = h('div', { class: 'under-grid' });
    this.side = h('aside', { class: 'side' });

    this.tabs = {
      play: h('button', { class: 'tab', type: 'button' }),
      watch: h('button', { class: 'tab', type: 'button' }),
      tune: h('button', { class: 'tab', type: 'button' }),
    };
    for (const m of ['play', 'watch', 'tune'] as Mode[])
      this.tabs[m].addEventListener('click', () => this.setMode(m));

    this.el = h(
      'div',
      { class: 'screen level-screen' },
      h(
        'header',
        { class: 'top' },
        h(
          'div',
          { class: 'brand' },
          h('a', { class: 'px logo', href: '#/' }, 'GRID QUEST'),
          h(
            'a',
            { class: 'px lv', href: '#/levels', title: 'Back to level select' },
            `LV ${level.id} · ${level.name.toUpperCase()}`,
          ),
        ),
        h(
          'nav',
          { class: 'tabs', 'aria-label': 'Mode' },
          this.tabs.play,
          this.tabs.watch,
          this.tabs.tune,
        ),
        h('div', { class: 'chips' }, this.chips.a.el, this.chips.b.el, this.chips.you.el),
      ),
      h('p', { class: 'hint' }, level.hint),
      h(
        'main',
        { class: 'main' },
        h(
          'section',
          { class: 'stage-col' },
          this.frame,
          this.summary,
          this.inspect,
          this.underGrid,
        ),
        this.side,
      ),
    );

    this.runner = new Runner<AnyStep>({
      onFrame: () => this.redraw(),
      onDone: (s) => this.finishRun(s),
      onState: () => this.syncControls(),
    });
    this.runner.speed = prefersReducedMotion() ? 1 : 10;
    this.runBtn.addEventListener('click', () => this.onRun());
    this.compareBox.addEventListener('change', () =>
      this.chart.setCompare(this.compareBox.checked),
    );

    this.canvas.addEventListener('pointermove', (e) =>
      this.onHover(this.renderer.cellAt(e.clientX, e.clientY)),
    );
    this.canvas.addEventListener('pointerleave', () => (this.inspect.textContent = ' '));
    this.canvas.addEventListener('click', (e) =>
      this.onCellClick(this.renderer.cellAt(e.clientX, e.clientY)),
    );

    const ro = new ResizeObserver(() => this.fit());
    ro.observe(this.el.querySelector('.stage-col')!);
    this.cleanup.push(() => ro.disconnect());
    // Fonts load asynchronously; redraw so the pixel-font S / G letters use the right face.
    document.fonts?.ready.then(() => this.redraw());

    this.mode = this.allowed(mode) ? mode : 'play';
    this.newPlay();
    this.renderMode();
  }

  destroy(): void {
    this.runner.reset();
    this.stopWorker();
    this.unbindKeys?.();
    clearInterval(this.play?.timer);
    this.cleanup.forEach((f) => f());
  }

  // ---------------------------------------------------------------- modes

  private allowed(m: Mode): boolean {
    const p = levelProgress(this.level.id);
    if (m === 'watch') return p.played || p.watched;
    if (m === 'tune') return p.watched;
    return true;
  }

  setMode(m: Mode): void {
    if (!this.allowed(m) || m === this.mode) return;
    this.mode = m;
    history.replaceState(null, '', `#/level/${this.level.id}/${m}`);
    this.renderMode();
  }

  private syncTabs(): void {
    for (const m of ['play', 'watch', 'tune'] as Mode[]) {
      const t = this.tabs[m];
      const ok = this.allowed(m);
      t.classList.toggle('on', m === this.mode);
      t.setAttribute('aria-pressed', String(m === this.mode));
      t.disabled = !ok;
      t.title = ok
        ? ''
        : m === 'watch'
          ? 'Finish Play to unlock Watch'
          : 'Watch a run to unlock Tune';
      t.innerHTML = (ok ? '' : `${LOCK_SVG} `) + m.toUpperCase();
      if (!ok) t.setAttribute('aria-label', `${m} (locked: ${t.title})`);
      else t.removeAttribute('aria-label');
    }
  }

  private renderMode(): void {
    this.syncTabs();
    this.runner.reset();
    this.stopWorker();
    this.hideOverlay();
    this.unbindKeys?.();
    this.unbindKeys = undefined;
    clear(this.side);
    clear(this.underGrid);
    this.el.dataset.mode = this.mode;

    if (this.mode === 'play') {
      this.unbindKeys = bindInput(this.canvas, (a) => this.move(a));
      this.renderPlay();
    } else {
      this.runParams = this.activeParams();
      this.rebuildEnv();
      this.renderAlgo();
    }
    this.fit();
  }

  /** Watch shows the level's showcase settings; Tune uses the player's sliders. */
  private activeParams(): Params {
    return this.mode === 'tune' ? this.params : defaultParams(this.level, 'watch');
  }

  private fit(): void {
    const col = this.el.querySelector<HTMLElement>('.stage-col')!;
    const avail = col.clientWidth - 24; // frame padding + border
    const maxH = Math.max(240, window.innerHeight - (window.innerWidth >= 900 ? 300 : 260));
    this.renderer.resize(avail, maxH);
    this.redraw();
  }

  private updateChips(): void {
    const { a, b, you } = this.chips;
    const best = levelProgress(this.level.id).bestSteps;
    you.label.textContent = 'YOU';
    you.value.textContent = best === null ? '--' : String(best);
    you.el.title = best === null ? 'Play the level to set your best' : `Your best: ${best} steps`;
    if (this.mode === 'play') {
      const p = this.play;
      const rl = this.level.algorithms.some(isRL);
      a.label.textContent = 'STEPS';
      a.value.textContent = String(p.steps);
      b.label.textContent = rl ? 'REWARD' : 'TIME';
      b.value.textContent = rl ? fmt(p.ret) : `${Math.floor(p.elapsed / 1000)}S`;
      return;
    }
    const last = this.runner.last;
    if (this.algo === 'q-learning') {
      const returns = this.workerState?.returns ?? (last?.kind === 'q' ? last.returns : []);
      a.label.textContent = 'EPISODE';
      a.value.textContent = returns.length ? String(returns.length) : '--';
      b.label.textContent = 'MEAN 50';
      b.value.textContent = returns.length ? fmt(meanLast(returns, 50)) : '--';
    } else if (this.algo === 'value-iteration') {
      a.label.textContent = 'SWEEPS';
      a.value.textContent = last?.kind === 'vi' ? String(last.sweep) : '--';
      b.label.textContent = 'V(START)';
      b.value.textContent = last?.kind === 'vi' ? fmt(last.V[this.runParams.start], 1) : '--';
    } else {
      a.label.textContent = 'NODES';
      a.value.textContent = last?.kind === 'search' ? String(last.stats.expanded) : '--';
      b.label.textContent = 'PATH';
      b.value.textContent =
        last?.kind === 'search' && last.path ? String(last.path.length - 1) : '--';
    }
  }

  // ---------------------------------------------------------------- play

  private newPlay(): void {
    clearInterval(this.play?.timer);
    const env = new GridEnv(this.level, { seed: (Math.random() * 2 ** 31) | 0 });
    this.play = {
      env,
      steps: 0,
      ret: 0,
      cost: 0,
      t0: null,
      elapsed: 0,
      done: false,
      trail: [env.reset()],
      timer: 0,
    };
    this.playMsg.textContent = '';
    this.hideOverlay();
    this.updateChips();
    this.redraw();
  }

  private renderPlay(): void {
    const pad = (a: Action, glyph: string, label: string, cls: string) =>
      h(
        'button',
        {
          class: `btn pad ${cls}`,
          type: 'button',
          'aria-label': `Move ${label}`,
          onclick: () => this.move(a),
        },
        glyph,
      );
    this.underGrid.append(
      h(
        'div',
        { class: 'dpad', role: 'group', 'aria-label': 'Direction pad' },
        pad(0, '▲', 'up', 'up'),
        pad(3, '◀', 'left', 'left'),
        pad(2, '▼', 'down', 'down'),
        pad(1, '▶', 'right', 'right'),
      ),
    );
    this.side.append(
      h(
        'section',
        { class: 'card' },
        h('span', { class: 'px card-title cyan' }, 'YOUR TURN'),
        h(
          'p',
          {},
          'Reach the ',
          h('strong', { class: 'yellow' }, 'G'),
          ' cell. Use the arrow keys or WASD, swipe on the grid, or tap the pad.',
        ),
        this.level.slip > 0
          ? h(
              'p',
              { class: 'muted' },
              `On ice, ${Math.round(this.level.slip * 100)}% of moves slide sideways, for you and for the algorithm alike.`,
            )
          : '',
        this.playMsg,
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => this.newPlay() }, 'Restart'),
        ),
      ),
      this.challengeCard(),
      legend(this.level, false),
    );
    this.renderChallenge(null);
  }

  private move(a: Action): void {
    const p = this.play;
    if (this.mode !== 'play' || p.done) return;
    if (p.t0 === null) {
      p.t0 = performance.now();
      p.timer = window.setInterval(() => {
        p.elapsed = performance.now() - p.t0!;
        this.updateChips();
      }, 250);
    }
    const env = p.env;
    const from = p.trail[p.trail.length - 1];
    const r = env.step(a);
    const landed = env.cells[env.move(from, r.actual)];
    p.steps++;
    p.ret += r.reward;
    p.cost += env.cost(r.state);
    p.trail.push(r.state);
    const rl = this.level.algorithms.some(isRL);
    const msgs: string[] = [];
    if (r.slipped) msgs.push(`You slid ${ACTIONS[r.actual].name}!`);
    if (landed === 'cliff') msgs.push(`Fell off the cliff: ${r.reward}, back to the start.`);
    else if (rl) msgs.push(`Reward ${r.reward > 0 ? '+' : ''}${r.reward}`);
    this.playMsg.textContent = msgs.join(' ');
    if (r.done) this.endPlay(env.cells[r.state]);
    this.updateChips();
    this.redraw();
  }

  private endPlay(outcome: string): void {
    const p = this.play;
    p.done = true;
    clearInterval(p.timer);
    p.elapsed = p.t0 ? performance.now() - p.t0 : 0;
    const seconds = Math.round(p.elapsed / 1000);
    const finished = outcome === 'goal' || outcome === 'treasure';
    logRun({
      level: this.level.id,
      mode: 'play',
      algorithm: 'human',
      parameters: '',
      seed: '',
      steps: p.steps,
      cost: p.cost,
      return: p.ret,
      timeMs: Math.round(p.elapsed),
      work: '',
      outcome,
    });

    if (finished) {
      const prev = levelProgress(this.level.id);
      const best =
        outcome === 'goal' ? Math.min(prev.bestSteps ?? Infinity, p.steps) : prev.bestSteps;
      updateLevel(this.level.id, { played: true, bestSteps: Number.isFinite(best) ? best : null });
      this.updatePlayerRow();
      this.syncTabs();
    }

    const title =
      outcome === 'goal'
        ? 'GOAL!'
        : outcome === 'treasure'
          ? `TREASURE +${this.level.rewards.treasure}`
          : 'FELL IN A HOLE';

    this.showOverlay(
      h(
        'div',
        { class: 'result-card', role: 'dialog', 'aria-label': 'Result' },
        h('h2', { class: 'px', style: `color:${finished ? TOKENS.yellow : TOKENS.pink}` }, title),
        h('p', { class: 'big' }, `You: ${p.steps} steps, ${seconds} s`),
        this.level.algorithms.some(isRL)
          ? this.rewardVersus(p.ret)
          : finished
            ? this.stepsVersus(p.steps, p.cost)
            : '',
        outcome === 'treasure'
          ? h('p', { class: 'muted' }, 'Was that the best treasure on the map?')
          : '',
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            { class: 'btn', type: 'button', onclick: () => this.newPlay() },
            'Play again',
          ),
          finished
            ? h(
                'button',
                { class: 'btn go', type: 'button', onclick: () => this.setMode('watch') },
                'Watch the algorithm ▶',
              )
            : '',
          h(
            'button',
            { class: 'btn', type: 'button', onclick: () => downloadCSV() },
            'Download CSV',
          ),
        ),
      ),
    );
  }

  /** Search levels: your steps (or cost, with mud) against Dijkstra's optimal path. */
  private stepsVersus(steps: number, cost: number): HTMLElement | '' {
    const ref = optimal(new GridEnv(this.level));
    if (!ref.path) return '';
    const useCost = this.level.cells.includes('mud');
    const unit = useCost ? 'cost' : 'steps';
    const you = useCost ? cost : steps;
    const opt = useCost ? ref.cost : ref.path.length - 1;
    const max = Math.max(you, opt, 1);
    return h(
      'div',
      { class: 'versus-rows' },
      h('span', { class: 'px card-title yellow' }, `YOU VS OPTIMAL · ${unit.toUpperCase()}`),
      blockRow('You', you, max, 'on-a'),
      blockRow('Optimal (Dijkstra)', opt, max, 'on-d'),
    );
  }

  /** Value-iteration and Q-learning levels: your total reward against the best achievable. */
  private rewardVersus(ret: number): HTMLElement {
    const best = bestReward(new GridEnv(this.level));
    if (!Number.isFinite(best.value)) return h('p', {}, `Total reward: ${fmt(ret)}`);
    const lo = Math.min(0, ret, best.value);
    const hi = Math.max(0, ret, best.value);
    return h(
      'div',
      { class: 'versus-rows' },
      h('span', { class: 'px card-title yellow' }, 'YOU VS BEST · REWARD'),
      blockRow('You', ret, hi, 'on-a', lo),
      blockRow(
        best.expected ? 'Best expected reward' : 'Best possible',
        best.value,
        hi,
        'on-d',
        lo,
      ),
    );
  }

  private updatePlayerRow(): void {
    const best = levelProgress(this.level.id).bestSteps;
    this.runs.setPlayer(
      best === null
        ? null
        : {
            label: 'Your best',
            settings: 'played by hand',
            work: null,
            workLabel: '',
            steps: best,
            score: null,
            scoreLabel: '',
            optimal: null,
            challenge: false,
            isPlayer: true,
          },
    );
  }

  private showOverlay(content: HTMLElement): void {
    clear(this.overlay);
    this.overlay.append(content);
    this.overlay.hidden = false;
    (
      content.querySelector<HTMLButtonElement>('.btn.go') ??
      content.querySelector<HTMLButtonElement>('.btn')
    )?.focus();
  }

  private hideOverlay(): void {
    this.overlay.hidden = true;
    clear(this.overlay);
  }

  // ---------------------------------------------------------------- watch / tune

  private renderAlgo(): void {
    const tune = this.mode === 'tune';
    const rlLevel = this.level.algorithms.every(isRL);

    // Control bar under the grid.
    this.speedBtns = SPEEDS.map((k) => {
      const b = h(
        'button',
        { class: 'btn speed', type: 'button', 'aria-label': `Speed ${k} times` },
        `${k}×`,
      );
      b.addEventListener('click', () => {
        this.runner.speed = k;
        this.syncControls();
      });
      return b;
    });
    this.underGrid.append(
      h(
        'div',
        { class: 'control-bar' },
        this.runBtn,
        h('button', { class: 'btn', type: 'button', onclick: () => this.onStep() }, 'Step'),
        h('button', { class: 'btn', type: 'button', onclick: () => this.resetRun() }, 'Reset'),
        ...this.speedBtns,
      ),
      this.status,
    );

    // Right panel.
    const seg = h('div', { class: 'segmented' });
    for (const a of this.level.algorithms) {
      const b = h(
        'button',
        { class: 'seg', type: 'button', 'aria-pressed': String(a === this.algo) },
        ALGO_SHORT[a],
      );
      b.addEventListener('click', () => {
        this.algo = a;
        seg.querySelectorAll('button').forEach((x) => {
          x.setAttribute('aria-pressed', String(x === b));
          x.classList.toggle('on', x === b);
        });
        this.resetRun();
        this.chartVisibility();
      });
      b.classList.toggle('on', a === this.algo);
      seg.append(b);
    }
    this.side.append(
      h(
        'div',
        { class: 'picker' },
        h(
          'span',
          { class: 'px section-label' },
          rlLevel ? 'CHOOSE YOUR LEARNER' : 'CHOOSE YOUR SEARCHER',
        ),
        seg,
      ),
      this.versus,
      h('section', { class: 'card' }, h('span', { class: 'px card-title' }, 'STATS'), this.stats),
      this.chart.el,
      this.challengeCard(),
    );

    if (tune) {
      this.sliders = buildSliders(this.level, this.params, () => this.onParam());
      this.side.append(
        h(
          'section',
          { class: 'card' },
          h('span', { class: 'px card-title cyan' }, 'TUNE'),
          this.level.params.length
            ? this.sliders.el
            : h('p', { class: 'muted' }, 'Nothing to tune on this level: just watch.'),
          this.level.params.length
            ? h(
                'div',
                { class: 'row' },
                h(
                  'button',
                  { class: 'btn', type: 'button', onclick: () => this.resetDefaults() },
                  'Reset to defaults',
                ),
              )
            : '',
          this.level.algorithms.includes('q-learning')
            ? h(
                'label',
                { class: 'toggle', for: 'compare' },
                this.compareBox,
                'Compare: overlay the previous reward curve',
              )
            : '',
        ),
        this.runs.el,
      );
    }
    this.side.append(
      legend(this.level, true),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => downloadCSV() }, 'Download CSV'),
      ),
    );
    this.updatePlayerRow();
    this.chart.setTarget(
      this.level.challenge.metric === 'rewardCurve' ? (this.level.challenge.target ?? null) : null,
    );
    this.chartVisibility();
    this.renderVersus();
    this.renderChallenge(this.liveChallenge());
    this.syncControls();
    this.renderStats();
  }

  private challengeCard(): HTMLElement {
    return this.challengeBox;
  }

  private chartVisibility(): void {
    this.chart.el.hidden = this.algo !== 'q-learning';
    if (!this.chart.el.hidden) requestAnimationFrame(() => this.chart.draw());
  }

  private onParam(): void {
    if (this.params.order === 'shuffled') this.params.orderSeed = (Math.random() * 1e6) | 0;
    this.resetRun();
    this.renderChallenge(this.liveChallenge());
  }

  private resetDefaults(): void {
    Object.assign(this.params, defaultParams(this.level));
    this.sliders?.sync(this.params);
    this.resetRun();
    this.renderChallenge(this.liveChallenge());
  }

  private onCellClick(s: number): void {
    if (this.mode !== 'tune' || s < 0 || !this.level.params.includes('start')) return;
    if (this.level.cells[s] !== 'floor') return;
    this.params.start = s;
    this.sliders?.sync(this.params);
    this.resetRun();
    this.renderChallenge(this.liveChallenge());
  }

  /** Challenges that don't need a training run are checked live as the sliders move (Tune only). */
  private liveChallenge(): ChallengeResult | null {
    const m = this.level.challenge.metric;
    if (this.mode !== 'tune' || m === 'watchAny' || m === 'rewardCurve' || m === 'bigReward')
      return null;
    return evaluateChallenge(this.level, this.params);
  }

  private renderChallenge(result: ChallengeResult | null): void {
    const ch = this.level.challenge;
    if (result?.passed && !levelProgress(this.level.id).challenge)
      updateLevel(this.level.id, { challenge: true });
    const done = levelProgress(this.level.id).challenge;
    const next = this.host.levels.find((l) => l.id === this.level.id + 1);
    const box = this.challengeBox;
    clear(box);
    box.classList.toggle('done', done);
    box.append(
      h(
        'span',
        { class: `px card-title ${done ? 'yellow' : 'cyan'}` },
        done ? 'CHALLENGE COMPLETE' : 'CHALLENGE',
      ),
      h(
        'p',
        { class: 'challenge-text' },
        ch.text,
        next && !done ? ` Unlocks level ${next.id}.` : '',
      ),
      result ? h('p', { class: result.passed ? 'ok' : 'muted' }, result.detail) : '',
      done
        ? next
          ? h('a', { class: 'btn go', href: `#/level/${next.id}` }, `Next: ${next.name} ▶`)
          : h('p', {}, 'You have finished every level of Grid Quest.')
        : h('details', {}, h('summary', {}, 'Hint'), h('p', { class: 'muted' }, ch.hint)),
    );
  }

  /** VERSUS card: every search algorithm on this level, run to completion with the current settings. */
  private renderVersus(): void {
    const box = this.versus;
    clear(box);
    const algos = this.level.algorithms.filter(isSearch);
    if (algos.length === 0) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const p = this.runParams;
    const env = this.runEnv;
    const order = neighbourOrder(p);
    const results = algos.map((a) => {
      const gen =
        a === 'bfs'
          ? bfs(env, { order, start: p.start })
          : a === 'dfs'
            ? dfs(env, { order, start: p.start })
            : a === 'dijkstra'
              ? dijkstra(env, { order, start: p.start })
              : astar(env, { order, start: p.start, heuristic: p.heuristic, weight: p.weight });
      return { a, r: solve(gen) };
    });
    const max = Math.max(...results.map((x) => x.r.expanded), 1);
    box.append(h('span', { class: 'px card-title yellow' }, 'VERSUS · NODES EXPANDED'));
    for (const { a, r } of results) {
      box.append(blockRow(ALGO_LABEL[a], r.expanded, max, a === this.algo ? 'on-a' : 'on-d'));
    }
    box.append(h('p', { class: 'muted versus-line' }, versusLine(results, env, this.ref)));
  }

  private rebuildEnv(): void {
    const p = this.runParams;
    this.runEnv = makeEnv(this.level, p, p.seed);
    this.ref = optimal(this.runEnv, p.start);
  }

  private resetRun(): void {
    this.runner.reset();
    this.stopWorker();
    this.runParams = this.activeParams();
    this.rebuildEnv();
    this.renderVersus();
    this.syncControls();
    this.renderStats();
    this.redraw();
  }

  private load(): boolean {
    this.runner.reset();
    this.stopWorker();
    const p = (this.runParams = this.activeParams());
    this.rebuildEnv();
    const env = this.runEnv;
    const order = neighbourOrder(p);
    const start = p.start;
    switch (this.algo) {
      case 'bfs':
        this.runner.load(bfs(env, { order, start }));
        break;
      case 'dfs':
        this.runner.load(dfs(env, { order, start }));
        break;
      case 'dijkstra':
        this.runner.load(dijkstra(env, { order, start }));
        break;
      case 'astar':
        this.runner.load(astar(env, { order, start, heuristic: p.heuristic, weight: p.weight }));
        break;
      case 'value-iteration':
        this.runner.load(valueIteration(env, { gamma: p.gamma }));
        break;
      case 'q-learning':
        this.chart.startRun(p.episodes);
        if (p.episodes > WORKER_THRESHOLD) {
          this.startWorker(p);
          return false;
        }
        this.runner.load(qlearning(env, p), (s) => (s as QStep).episodeEnd);
        break;
    }
    return true;
  }

  private onRun(): void {
    if (this.worker && !this.workerState?.done) return;
    if (this.runner.isPlaying) return this.runner.pause();
    if (!this.runner.isLoaded && !this.load()) return this.syncControls();
    this.runner.play();
  }

  private onStep(): void {
    if (this.worker && !this.workerState?.done) return;
    if (this.algo === 'q-learning' && this.runParams.episodes > WORKER_THRESHOLD) return;
    if (!this.runner.isLoaded && !this.load()) return this.syncControls();
    this.runner.step();
    this.syncControls();
  }

  private syncControls(): void {
    const busy = !!this.worker && !this.workerState?.done;
    this.runBtn.textContent = this.runner.isPlaying
      ? 'Pause'
      : this.runner.isLoaded && this.runner.last
        ? '▶ Resume'
        : '▶ Run';
    this.runBtn.disabled = busy;
    this.speedBtns.forEach((b, i) => {
      const on = SPEEDS[i] === this.runner.speed;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const p = this.activeParams();
    const workerRun = this.algo === 'q-learning' && p.episodes > WORKER_THRESHOLD;
    this.status.textContent = busy
      ? `Training in a background worker: episode ${this.workerState?.episode ?? 0} of ${this.workerState?.total}.`
      : workerRun
        ? `More than ${WORKER_THRESHOLD} episodes train in a background worker, so Step is off.`
        : this.algo === 'q-learning'
          ? 'Run plays one episode per tick; Step plays a single move.'
          : this.algo === 'value-iteration'
            ? 'Each tick is one sweep over every state.'
            : 'Each tick expands one node. Step advances exactly one.';
  }

  // ---------------------------------------------------------------- worker

  private startWorker(p: Params): void {
    const worker = new Worker(new URL('../algos/worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    this.workerState = {
      episode: 0,
      total: p.episodes,
      Q: new Float32Array(this.runEnv.nStates * 4),
      returns: [],
      epsilon: p.epsilon,
      ms: 0,
      done: false,
    };
    // Progress can arrive faster than the screen refreshes; draw only the newest message per frame.
    let pending: WorkerProgress | null = null;
    const apply = () => {
      const m = pending;
      pending = null;
      if (!m || this.worker !== worker) return;
      this.workerState = {
        episode: m.episode,
        total: p.episodes,
        Q: m.Q,
        returns: m.returns,
        epsilon: m.epsilon,
        ms: m.ms,
        done: m.type === 'done',
      };
      this.chart.update(m.returns);
      this.redraw();
      this.syncControls();
      if (m.type === 'done') {
        worker.terminate();
        this.finishQ(m.Q, m.returns, m.ms);
      }
    };
    worker.onmessage = (e: MessageEvent<WorkerProgress>) => {
      if (this.worker !== worker) return;
      const first = pending === null;
      pending = e.data;
      if (first) requestAnimationFrame(apply);
    };
    const req: WorkerRequest = { level: this.level, slip: p.slip, opts: { ...p } };
    worker.postMessage(req);
    this.syncControls();
  }

  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    this.workerState = null;
  }

  // ---------------------------------------------------------------- results

  private finishRun(step: AnyStep): void {
    if (step.kind === 'q') return this.finishQ(step.Q, step.returns, this.runner.ms);
    const p = this.runParams;
    const settings = describeParams(this.level, p);
    const base = {
      level: this.level.id,
      mode: this.mode as 'watch' | 'tune',
      algorithm: this.algo,
      parameters: settings,
    };
    let row: Omit<RunRow, 'challenge'>;
    if (step.kind === 'search') {
      const path = step.path ?? null;
      const steps = path ? path.length - 1 : null;
      const cost = path ? step.cost! : null;
      logRun({
        ...base,
        seed: '',
        steps: steps ?? '',
        cost: cost ?? '',
        return: '',
        timeMs: this.runner.ms,
        work: step.stats.expanded,
        outcome: path ? 'goal' : 'no path',
      });
      row = {
        label: ALGO_LABEL[this.algo],
        settings,
        work: step.stats.expanded,
        workLabel: 'nodes',
        steps,
        score: cost,
        scoreLabel: 'cost',
        optimal: path ? cost === this.ref.cost : this.ref.path === null,
      };
    } else {
      const r = rollout(this.runEnv, (s) => step.policy[s] as Action | -1, p.start);
      logRun({
        ...base,
        seed: '',
        steps: r.path.length - 1,
        cost: '',
        return: step.V[p.start],
        timeMs: this.runner.ms,
        work: step.sweep,
        outcome: r.outcome,
      });
      row = {
        label: ALGO_LABEL[this.algo],
        settings,
        work: step.sweep,
        workLabel: 'sweeps',
        steps: r.path.length - 1,
        score: step.V[p.start],
        scoreLabel: 'V(start)',
        optimal: null,
      };
    }
    this.afterRun({ algo: this.algo, params: { ...p } }, row);
  }

  private finishQ(Q: Float32Array, returns: number[], ms: number): void {
    const p = this.runParams;
    const r = rollout(this.runEnv, (s) => argmax(Q, s), p.start);
    const mean = meanLast(returns, 50);
    const settings = describeParams(this.level, p);
    logRun({
      level: this.level.id,
      mode: this.mode as 'watch' | 'tune',
      algorithm: this.algo,
      parameters: settings,
      seed: p.seed,
      steps: r.path.length - 1,
      cost: '',
      return: mean,
      timeMs: ms,
      work: returns.length,
      outcome: r.outcome,
    });
    this.afterRun(
      { algo: 'q-learning', params: { ...p }, returns: returns.slice(), Q },
      {
        label: ALGO_LABEL[this.algo],
        settings,
        work: returns.length,
        workLabel: 'episodes',
        steps: r.outcome === 'goal' || r.outcome === 'treasure' ? r.path.length - 1 : null,
        score: mean,
        scoreLabel: 'mean return',
        optimal: null,
      },
    );
  }

  private afterRun(summary: RunSummary, row: Omit<RunRow, 'challenge'>): void {
    const firstWatch = !levelProgress(this.level.id).watched;
    updateLevel(this.level.id, { watched: true });
    const result = evaluateChallenge(this.level, summary.params, summary);
    this.runs.add({ ...row, challenge: result.passed });
    this.renderChallenge(result);
    if (firstWatch) {
      this.syncTabs();
      this.status.textContent = 'Tune is unlocked: change the parameters and compare runs.';
    }
    this.renderStats();
    this.redraw();
  }

  private renderStats(): void {
    const items: [string, string][] = [];
    const last = this.runner.last;
    const ms = `${this.runner.ms.toFixed(1)} ms`;
    const start = this.runParams.start;
    if (this.workerState) {
      const w = this.workerState;
      items.push(
        ['Episodes', `${w.episode} / ${w.total}`],
        ['ε now', w.epsilon.toFixed(3)],
        ['Mean return (last 50)', fmt(meanLast(w.returns, 50))],
      );
      if (w.done) {
        const r = rollout(this.runEnv, (s) => argmax(w.Q, s), start);
        items.push(
          ['Episodes to convergence', String(episodesToConvergence(w.returns))],
          ['Greedy policy reaches', OUTCOME[r.outcome] ?? r.outcome],
        );
      }
      items.push(['Time', `${w.ms.toFixed(0)} ms`]);
    } else if (!last) {
      items.push(['Status', 'Press Run or Step to start.']);
      if (this.ref.path && isSearch(this.algo))
        items.push(['Optimal cost (Dijkstra)', fmt(this.ref.cost)]);
    } else if (last.kind === 'search') {
      items.push(
        ['Nodes expanded', String(last.stats.expanded)],
        ['Frontier size', String(last.frontier.length)],
      );
      if (last.done) {
        if (last.path) {
          items.push(
            ['Path length', `${last.path.length - 1} steps`],
            ['Path cost', fmt(last.cost!)],
            [
              'Optimal?',
              last.cost === this.ref.cost ? 'yes' : `no (best is ${fmt(this.ref.cost)})`,
            ],
          );
        } else items.push(['Result', 'no path']);
      }
      items.push(['Time', ms]);
    } else if (last.kind === 'vi') {
      items.push(
        ['Sweeps', String(last.sweep)],
        ['Max change Δ', last.delta.toExponential(2)],
        ['V(start)', fmt(last.V[start], 2)],
      );
      if (last.done) {
        const r = rollout(this.runEnv, (s) => last.policy[s] as Action | -1, start);
        items.push(
          ['Converged', last.delta < 1e-4 ? 'yes, Δ < 1e-4' : 'stopped at 500 sweeps'],
          ['Plan reaches', OUTCOME[r.outcome] ?? r.outcome],
        );
      }
      items.push(['Time', ms]);
    } else {
      const total = this.runParams.episodes;
      items.push(
        [
          'Episode',
          `${Math.min(last.returns.length + (last.episodeEnd ? 0 : 1), total)} / ${total}`,
        ],
        ['ε now', last.epsilon.toFixed(3)],
        ['Last return', last.returns.length ? fmt(last.returns[last.returns.length - 1]) : '—'],
        ['Mean return (last 50)', fmt(meanLast(last.returns, 50))],
      );
      if (last.done) {
        const r = rollout(this.runEnv, (s) => argmax(last.Q, s), start);
        items.push(
          ['Episodes to convergence', String(episodesToConvergence(last.returns))],
          ['Greedy policy reaches', OUTCOME[r.outcome] ?? r.outcome],
        );
      }
      items.push(['Time', ms]);
    }
    clear(this.stats);
    for (const [k, v] of items) this.stats.append(h('dt', {}, k), h('dd', {}, v));
  }

  // ---------------------------------------------------------------- drawing

  private redraw(): void {
    if (!this.renderer.level) return;
    const r = this.renderer;
    r.drawBase();
    if (this.mode === 'play') {
      r.drawMarkers();
      if (this.play.trail.length > 1) drawTrail(r, this.play.trail, TOKENS.cyan, 2);
      r.drawAgent(this.play.env.state);
      this.summary.textContent = `${this.level.name}. You are at row ${this.play.env.row(this.play.env.state) + 1}, column ${this.play.env.col(this.play.env.state) + 1}, after ${this.play.steps} steps.`;
      this.updateChips();
      return;
    }
    const start = this.runParams.start;
    if (this.workerState) {
      this.drawQ(this.workerState.Q, null, this.workerState.done);
    } else {
      const s = this.runner.last;
      if (!s) {
        r.drawMarkers(start);
        r.drawAgent(start);
        this.summary.textContent = `${this.level.name}: ${ALGO_LABEL[this.algo]} is ready. Press Run.`;
      } else if (s.kind === 'search') this.drawSearch(s);
      else if (s.kind === 'vi') this.drawVI(s);
      else this.drawQ(s.Q, s, s.done);
    }
    this.updateChips();
    this.renderStats();
  }

  private drawSearch(s: SearchStep): void {
    const r = this.renderer;
    const visited: number[] = [];
    s.visited.forEach((v, i) => v && visited.push(i));
    if (this.algo === 'dijkstra' || this.algo === 'astar') {
      // Shade explored cells by g (Dijkstra) or f = g + w·h (A*).
      const w = s.w ?? 1;
      const val = new Float64Array(s.g.length);
      for (let i = 0; i < val.length; i++) val[i] = s.g[i] + (s.h ? w * s.h[i] : 0);
      const set = new Set(visited);
      drawHeatmap(r, val, (i) => set.has(i), TOKENS.exploreLow, TOKENS.exploreHigh);
    } else {
      drawCells(r, visited, TOKENS.cellExplored);
    }
    drawFrontier(r, s.frontier);
    if (s.current >= 0 && !s.done) r.outlineCell(s.current, TOKENS.yellow, 2);
    if (s.path) drawPathCells(r, s.path);
    r.drawMarkers(this.runParams.start);
    this.summary.textContent = s.done
      ? s.path
        ? `${ALGO_LABEL[this.algo]} expanded ${s.stats.expanded} cells and found a ${s.path.length - 1}-step path costing ${fmt(s.cost!)}.`
        : `${ALGO_LABEL[this.algo]} expanded ${s.stats.expanded} cells and found no path.`
      : `${ALGO_LABEL[this.algo]} has expanded ${s.stats.expanded} cells; ${s.frontier.length} are on the frontier.`;
  }

  private drawVI(s: VIStep): void {
    const r = this.renderer;
    const env = this.runEnv;
    const free = (i: number) => !env.isWall(i) && !env.isTerminal(i) && env.cells[i] !== 'cliff';
    drawHeatmap(r, s.V, free);
    let ro;
    if (s.done) {
      ro = rollout(env, (i) => s.policy[i] as Action | -1, this.runParams.start);
      drawPathCells(r, ro.path, true);
    }
    r.drawMarkers(this.runParams.start);
    drawArrows(r, s.policy, (i) => free(i) && i !== this.runParams.start);
    this.summary.textContent =
      `Value iteration sweep ${s.sweep}, largest change ${s.delta.toExponential(2)}.` +
      (ro ? ` The plan from the start reaches ${OUTCOME[ro.outcome] ?? ro.outcome}.` : '');
  }

  private drawQ(Q: Float32Array, s: QStep | null, done: boolean): void {
    const r = this.renderer;
    const env = this.runEnv;
    const free = (i: number) => !env.isWall(i) && !env.isTerminal(i) && env.cells[i] !== 'cliff';
    drawQTriangles(r, Q, free);
    const policy = new Int8Array(env.nStates).fill(-1);
    for (let i = 0; i < env.nStates; i++) {
      if (free(i) && (Q[i * 4] || Q[i * 4 + 1] || Q[i * 4 + 2] || Q[i * 4 + 3]))
        policy[i] = argmax(Q, i);
    }
    let ro;
    if (done) {
      ro = rollout(env, (i) => argmax(Q, i), this.runParams.start);
      drawPathCells(r, ro.path, true);
    }
    r.drawMarkers(this.runParams.start);
    drawArrows(r, policy, (i) => free(i) && i !== this.runParams.start);
    if (!done && s) {
      drawTrail(r, s.trail, TOKENS.pink, 2);
      r.drawAgent(s.state);
    }
    const n = this.workerState?.episode ?? s?.returns.length ?? 0;
    this.summary.textContent =
      `Q-learning after ${n} episodes.` +
      (ro ? ` The greedy policy reaches ${OUTCOME[ro.outcome] ?? ro.outcome}.` : '');
  }

  private onHover(s: number): void {
    if (s < 0) {
      this.inspect.textContent = ' ';
      return;
    }
    const env = this.mode === 'play' ? this.play.env : this.runEnv;
    const where = `Row ${env.row(s) + 1}, col ${env.col(s) + 1}: ${env.cells[s]}${env.cells[s] === 'mud' ? ` (cost ${env.cost(s)})` : ''}`;
    let detail = '';
    const last = this.runner.last;
    if (this.mode !== 'play') {
      const Q = this.workerState?.Q ?? (last?.kind === 'q' ? last.Q : null);
      if (last?.kind === 'search') {
        const g = last.g[s];
        if (Number.isFinite(g)) {
          detail = `g = ${fmt(g)}`;
          if (last.h) {
            const w = last.w ?? 1;
            detail += `, h = ${fmt(last.h[s])}, f = g + ${fmt(w)}·h = ${fmt(g + w * last.h[s])}`;
          }
        } else detail = 'not reached yet';
      } else if (last?.kind === 'vi') {
        detail = `V = ${last.V[s].toFixed(2)}${last.policy[s] >= 0 ? `, best move ${ARROWS[last.policy[s]]}` : ''}`;
      } else if (Q) {
        detail =
          'Q: ' + [0, 1, 2, 3].map((a) => `${ARROWS[a]} ${Q[s * 4 + a].toFixed(1)}`).join('  ');
      }
      if (this.mode === 'tune' && this.level.params.includes('start') && env.cells[s] === 'floor')
        detail += ' · click to start here';
    }
    this.inspect.textContent = detail ? `${where} · ${detail}` : where;
  }
}

/**
 * One labelled row of 20 pixel blocks: how far `value` sits between `min` and `max`.
 * With a negative `min` (rewards), even the lowest value keeps one block so both rows show.
 */
export function blockRow(
  label: string,
  value: number,
  max: number,
  onClass: 'on-a' | 'on-d',
  min = 0,
): HTMLElement {
  const share = (value - min) / Math.max(max - min, 1);
  const filled = value <= min && min >= 0 ? 0 : Math.max(1, Math.min(20, Math.round(20 * share)));
  const blocks = h('div', { class: 'blocks', 'aria-hidden': 'true' });
  for (let k = 0; k < 20; k++)
    blocks.append(h('span', { class: `blk${k < filled ? ` ${onClass}` : ''}` }));
  return h(
    'div',
    { class: 'versus-row' },
    h(
      'div',
      { class: 'versus-head' },
      h('span', {}, label),
      h('span', { class: `px versus-num ${onClass === 'on-a' ? 'pink' : ''}` }, fmt(value)),
    ),
    blocks,
  );
}

function versusLine(
  results: { a: AlgoId; r: SearchResult }[],
  env: GridEnv,
  ref: SearchResult,
): string {
  const found = results.filter((x) => x.r.path);
  if (found.length === 0) return 'No algorithm found a path.';
  if (results.length === 1) {
    const { a, r } = results[0];
    const open = env.cells.filter((c) => c !== 'wall').length;
    return `${ALGO_LABEL[a]} checked ${r.expanded} of ${open} open cells to find the ${r.path!.length - 1}-step path.`;
  }
  const [x, y] = results;
  const lenX = x.r.path ? x.r.path.length - 1 : Infinity;
  const lenY = y.r.path ? y.r.path.length - 1 : Infinity;
  const fewer = x.r.expanded <= y.r.expanded ? x : y;
  const more = fewer === x ? y : x;
  const saved = Math.round(100 * (1 - fewer.r.expanded / Math.max(more.r.expanded, 1)));
  if (x.r.cost === y.r.cost && lenX === lenY) {
    return saved > 0
      ? `Same ${lenX}-step path. ${ALGO_LABEL[fewer.a]} checked ${saved}% fewer cells.`
      : `Same ${lenX}-step path, same number of cells checked.`;
  }
  const worse = x.r.cost > y.r.cost ? x : y;
  const better = worse === x ? y : x;
  const opt = better.r.cost === ref.cost ? ' (optimal)' : '';
  return (
    `${ALGO_LABEL[better.a]}'s path costs ${fmt(better.r.cost)}${opt}, ${ALGO_LABEL[worse.a]}'s ${fmt(worse.r.cost)}.` +
    (worse === fewer && saved > 0
      ? ` ${ALGO_LABEL[worse.a]} checked ${saved}% fewer cells but paid for it.`
      : '')
  );
}

function legend(level: Level, overlays: boolean): HTMLElement {
  const items: [string, string][] = [];
  if (overlays) items.push(['explored', 'Explored'], ['frontier', 'Frontier'], ['path', 'Path']);
  items.push(
    ['wall', 'Wall'],
    ['start', 'Start'],
    ['goal', level.algorithms.some(isRL) ? `Goal (+${level.rewards.goal})` : 'Goal'],
  );
  const has = (t: string) => level.cells.includes(t as never);
  if (has('mud')) items.push(['mud', `Mud (cost ${level.costs?.mud ?? 5})`]);
  if (has('hole')) items.push(['hole', `Hole (${level.rewards.hole})`]);
  if (has('cliff')) items.push(['cliff', `Cliff (${level.rewards.cliff})`]);
  if (has('treasure')) items.push(['treasure', `Treasure (+${level.rewards.treasure})`]);
  if (level.slip > 0) items.push(['ice', 'Ice']);
  if (!overlays) items.unshift(['agent', 'You']);
  return h(
    'ul',
    { class: 'legend', 'aria-label': 'Legend' },
    ...items.map(([k, label]) =>
      h('li', {}, h('span', { class: `sw sw-${k}`, 'aria-hidden': 'true' }), label),
    ),
  );
}
