import { rollingMean } from '../algos/qlearning';
import { h } from './dom';

export const CHART_WINDOW = 50;

interface Series {
  returns: number[];
}

/**
 * Reward-per-episode line chart on a canvas.
 * Current run: faint raw returns + a 2px rolling mean. Compare: previous run's rolling mean.
 * Optional dashed target line (e.g. the level 7 challenge threshold). Hover shows a crosshair readout.
 */
export class RewardChart {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private readout: HTMLElement;
  private legend: HTMLElement;
  private current: Series = { returns: [] };
  private previous: Series | null = null;
  private compare = false;
  private target: number | null = null;
  private totalEpisodes = 0;
  private hoverX: number | null = null;
  private geom = { left: 40, right: 8, top: 8, bottom: 22, w: 0, h: 0, x0: 0, x1: 1, y0: 0, y1: 1 };

  constructor() {
    this.canvas = h('canvas', {
      class: 'chart-canvas',
      role: 'img',
      'aria-label': 'Reward per episode',
    });
    this.readout = h(
      'div',
      { class: 'chart-readout small muted' },
      'Hover the chart to read values.',
    );
    this.legend = h('div', { class: 'chart-legend small' });
    this.el = h(
      'figure',
      { class: 'card chart' },
      h('figcaption', { class: 'px card-title' }, 'REWARD PER EPISODE'),
      this.legend,
      this.canvas,
      this.readout,
    );
    this.canvas.addEventListener('pointermove', (e) => {
      const b = this.canvas.getBoundingClientRect();
      this.hoverX = e.clientX - b.left;
      this.draw();
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverX = null;
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(this.el);
  }

  /** Start a new run; the old current run becomes "previous" for Compare. */
  startRun(totalEpisodes: number): void {
    if (this.current.returns.length) this.previous = { returns: this.current.returns.slice() };
    this.current = { returns: [] };
    this.totalEpisodes = totalEpisodes;
    this.draw();
  }

  update(returns: number[]): void {
    this.current.returns = returns;
    this.draw();
  }

  setCompare(on: boolean): void {
    this.compare = on;
    this.draw();
  }

  setTarget(t: number | null): void {
    this.target = t;
    this.draw();
  }

  get hasPrevious(): boolean {
    return this.previous !== null;
  }

  private css(name: string): string {
    return getComputedStyle(this.el).getPropertyValue(name).trim();
  }

  draw(): void {
    const cs = getComputedStyle(this.el);
    const width = this.el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (width <= 0) return;
    const height = 170;
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ink = this.css('--text');
    const muted = this.css('--muted');
    const grid = this.css('--border');
    const s1 = this.css('--series-1');
    const s2 = this.css('--series-2');

    const cur = this.current.returns;
    const curMean = rollingMean(cur, CHART_WINDOW);
    const prev = this.compare && this.previous ? this.previous.returns : null;
    const prevMean = prev ? rollingMean(prev, CHART_WINDOW) : null;

    this.legend.replaceChildren(
      h(
        'span',
        { class: 'key' },
        h('i', { style: `background:${s1}` }),
        `This run (${CHART_WINDOW}-episode mean)`,
      ),
      prev
        ? h(
            'span',
            { class: 'key' },
            h('i', { class: 'dash', style: `border-color:${s2}` }),
            'Previous run',
          )
        : '',
      this.target !== null
        ? h(
            'span',
            { class: 'key' },
            h('i', { class: 'dot', style: `border-color:${this.css('--yellow')}` }),
            `Target ${this.target}`,
          )
        : '',
    );

    const g = this.geom;
    g.w = width - g.left - g.right;
    g.h = height - g.top - g.bottom;
    g.x0 = 1;
    g.x1 = Math.max(this.totalEpisodes, cur.length, prev?.length ?? 0, 10);
    // Y range from the rolling means (raw returns can dip to −2000 early on and would flatten everything).
    const ys = [...curMean, ...(prevMean ?? []), ...(this.target !== null ? [this.target] : [])];
    // Ignore the very first (random-walk) episodes when choosing the floor: use the 5th percentile.
    const sorted = ys.slice().sort((p, q) => p - q);
    let y0 = sorted.length ? sorted[Math.floor(sorted.length * 0.05)] : -100;
    if (this.target !== null) y0 = Math.min(y0, this.target);
    let y1 = ys.length ? Math.max(...ys) : 0;
    if (y1 - y0 < 10) {
      y0 -= 5;
      y1 += 5;
    }
    const pad = (y1 - y0) * 0.08;
    [g.y0, g.y1] = niceRange(y0 - pad, y1 + pad);

    const X = (ep: number) => g.left + ((ep - g.x0) / (g.x1 - g.x0 || 1)) * g.w;
    const Y = (v: number) => g.top + (1 - (v - g.y0) / (g.y1 - g.y0)) * g.h;

    // Recessive grid + axis labels.
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = muted;
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of ticks(g.y0, g.y1, 4)) {
      const y = Math.round(Y(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g.left, y);
      ctx.lineTo(g.left + g.w, y);
      ctx.stroke();
      ctx.fillText(String(t), g.left - 6, y);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of ticks(0, g.x1, 4)) {
      if (t < 1) continue;
      ctx.fillText(String(t), X(t), g.top + g.h + 6);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(g.left, g.top, g.w, g.h);
    ctx.clip();

    if (this.target !== null) {
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = this.css('--yellow');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.left, Y(this.target));
      ctx.lineTo(g.left + g.w, Y(this.target));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const line = (vals: number[], color: string, width: number, alpha = 1, dash: number[] = []) => {
      if (vals.length < 2) return;
      ctx.setLineDash(dash);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      vals.forEach((v, i) => (i === 0 ? ctx.moveTo(X(i + 1), Y(v)) : ctx.lineTo(X(i + 1), Y(v))));
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
    };
    line(cur, s1, 1, 0.25);
    if (prevMean) line(prevMean, s2, 2, 1, [6, 4]);
    line(curMean, s1, 2);
    ctx.restore();

    // Hover crosshair + readout.
    if (this.hoverX !== null && (cur.length || prev)) {
      const ep = Math.round(g.x0 + ((this.hoverX - g.left) / g.w) * (g.x1 - g.x0));
      const i = Math.min(Math.max(ep, 1), Math.max(cur.length, prev?.length ?? 0)) - 1;
      const x = X(i + 1);
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(x, g.top);
      ctx.lineTo(x, g.top + g.h);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const dot = (v: number | undefined, color: string) => {
        if (v === undefined) return;
        ctx.beginPath();
        ctx.arc(x, Y(v), 4, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = this.css('--surface');
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      dot(curMean[i], s1);
      dot(prevMean?.[i], s2);
      const parts = [`Episode ${i + 1}`];
      if (cur[i] !== undefined)
        parts.push(`return ${cur[i].toFixed(0)}`, `mean ${curMean[i].toFixed(1)}`);
      if (prevMean?.[i] !== undefined) parts.push(`previous mean ${prevMean[i].toFixed(1)}`);
      this.readout.textContent = parts.join(' · ');
    } else if (cur.length) {
      this.readout.textContent = `${cur.length} episodes · last ${CHART_WINDOW}-episode mean ${curMean[curMean.length - 1].toFixed(1)}`;
    }
  }
}

function niceStep(span: number, count: number): number {
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

function niceRange(lo: number, hi: number): [number, number] {
  const step = niceStep(hi - lo, 4);
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

function ticks(lo: number, hi: number, count: number): number[] {
  const step = niceStep(hi - lo || 1, count);
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step)
    out.push(Math.round(t * 1e6) / 1e6);
  return out;
}
