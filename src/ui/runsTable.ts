import { clear, fmt, h } from './dom';

export interface RunRow {
  label: string;
  settings: string;
  /** Nodes expanded (search), sweeps (VI) or episodes (Q-learning). */
  work: number | null;
  workLabel: string;
  steps: number | null;
  /** Path cost for search; mean return of the last 50 episodes for RL. */
  score: number | null;
  scoreLabel: string;
  optimal: boolean | null;
  challenge: boolean;
  isPlayer?: boolean;
}

const MAX_ROWS = 12;

/** Small table of recent runs, newest first, with the player's own best score pinned on top. */
export class RunsTable {
  readonly el: HTMLElement;
  private rows: RunRow[] = [];
  private player: RunRow | null = null;
  private body: HTMLTableSectionElement;

  constructor() {
    this.body = h('tbody');
    this.el = h(
      'section',
      { class: 'card runs' },
      h('span', { class: 'px card-title' }, 'RUNS'),
      h(
        'table',
        {},
        h('caption', { class: 'sr-only' }, 'Runs on this level, newest first'),
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, '#'),
            h('th', { scope: 'col' }, 'Run'),
            h('th', { scope: 'col', class: 'num' }, 'Work'),
            h('th', { scope: 'col', class: 'num' }, 'Steps'),
            h('th', { scope: 'col', class: 'num' }, 'Score'),
            h('th', { scope: 'col', title: 'Optimal path?' }, 'Opt'),
            h('th', { scope: 'col', title: 'Challenge passed?' }, 'Chal'),
          ),
        ),
        this.body,
      ),
    );
    this.render();
  }

  setPlayer(row: RunRow | null): void {
    this.player = row;
    this.render();
  }

  add(row: RunRow): void {
    this.rows.unshift(row);
    this.rows.length = Math.min(this.rows.length, MAX_ROWS);
    this.render();
  }

  get count(): number {
    return this.rows.length;
  }

  private render(): void {
    clear(this.body);
    const all = [...(this.player ? [this.player] : []), ...this.rows];
    if (all.length === 0) {
      this.body.append(
        h('tr', {}, h('td', { colspan: 7, class: 'empty' }, 'Runs you make appear here.')),
      );
      return;
    }
    let n = this.rows.length;
    for (const r of all) {
      const yes = (v: boolean | null) => (v === null ? '—' : v ? 'yes' : 'no');
      this.body.append(
        h(
          'tr',
          { class: r.isPlayer ? 'player' : '' },
          h('td', {}, r.isPlayer ? 'You' : String(n--)),
          h(
            'td',
            { class: 'run-cell' },
            h('strong', {}, r.label),
            h('span', { class: 'settings' }, r.settings || 'defaults'),
          ),
          h(
            'td',
            { class: 'num', title: r.workLabel },
            r.work === null ? '—' : fmt(r.work),
            h('span', { class: 'unit' }, r.workLabel),
          ),
          h('td', { class: 'num' }, r.steps === null ? '—' : fmt(r.steps)),
          h(
            'td',
            { class: 'num', title: r.scoreLabel },
            r.score === null ? '—' : fmt(r.score),
            h('span', { class: 'unit' }, r.scoreLabel),
          ),
          h('td', {}, yes(r.optimal)),
          h('td', { class: r.challenge ? 'ok' : '' }, r.challenge ? 'yes' : ''),
        ),
      );
    }
  }
}
