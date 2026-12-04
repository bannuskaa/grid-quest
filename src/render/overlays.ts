import type { GridRenderer } from './canvas';

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Interpolate between two hex colours (single-hue sequential ramp). */
export function mix(lo: string, hi: string, t: number): string {
  const a = rgb(lo);
  const b = rgb(hi);
  const k = Math.min(1, Math.max(0, t));
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function drawCells(r: GridRenderer, cells: Iterable<number>, color: string): void {
  for (const s of cells) r.fillCell(s, color);
}

/** Frontier style: 2 px cyan inner outline. */
export function drawFrontier(r: GridRenderer, cells: Iterable<number>, color = r.theme.cyan): void {
  for (const s of cells) r.outlineCell(s, color, 2);
}

/** Final path: pink cells with a soft pink glow. */
export function drawPathCells(r: GridRenderer, path: number[], outlineOnly = false): void {
  const { ctx } = r;
  ctx.save();
  ctx.shadowColor = 'rgba(244,114,182,0.7)';
  ctx.shadowBlur = 8;
  for (const s of path) {
    if (outlineOnly) r.outlineCell(s, r.theme.pink, 2);
    else r.fillCell(s, r.theme.pink);
  }
  ctx.restore();
}

/** Thin polyline through cell centres (agent trails). */
export function drawTrail(r: GridRenderer, path: number[], color: string, width = 2): void {
  if (path.length < 2) return;
  const { ctx } = r;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  path.forEach((s, i) => {
    const [x, y] = r.center(s);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/** Shade cells by value on the given ramp; cells where mask(s) is false are skipped. */
export function drawHeatmap(
  r: GridRenderer,
  values: ArrayLike<number>,
  mask: (s: number) => boolean,
  lo: string = r.theme.heatLow,
  hi: string = r.theme.heatHigh,
): void {
  let min = Infinity;
  let max = -Infinity;
  for (let s = 0; s < values.length; s++) {
    if (!mask(s) || !Number.isFinite(values[s])) continue;
    min = Math.min(min, values[s]);
    max = Math.max(max, values[s]);
  }
  const span = max - min || 1;
  for (let s = 0; s < values.length; s++) {
    if (!mask(s) || !Number.isFinite(values[s])) continue;
    r.fillCell(s, mix(lo, hi, (values[s] - min) / span));
  }
}

/** Policy arrows (action ids 0–3 = N E S W; −1 = none). */
export function drawArrows(
  r: GridRenderer,
  policy: ArrayLike<number>,
  mask: (s: number) => boolean = () => true,
): void {
  const { ctx, cell } = r;
  ctx.fillStyle = r.theme.text;
  ctx.strokeStyle = r.theme.bg;
  ctx.lineWidth = 1.5;
  for (let s = 0; s < policy.length; s++) {
    const a = policy[s];
    if (a < 0 || !mask(s)) continue;
    const [cx, cy] = r.center(s);
    const L = cell * 0.3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate([-Math.PI / 2, 0, Math.PI / 2, Math.PI][a]);
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.lineTo(-L * 0.6, -L * 0.6);
    ctx.lineTo(-L * 0.25, 0);
    ctx.lineTo(-L * 0.6, L * 0.6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}

/** Four triangles per cell, one per action, shaded by Q(s, a) on a shared scale. */
export function drawQTriangles(
  r: GridRenderer,
  Q: Float32Array,
  mask: (s: number) => boolean,
): void {
  const { ctx, theme } = r;
  const seen: number[] = [];
  for (let s = 0; s < Q.length / 4; s++) {
    if (!mask(s)) continue;
    for (let a = 0; a < 4; a++) if (Q[s * 4 + a] !== 0) seen.push(Q[s * 4 + a]);
  }
  if (seen.length === 0) return;
  seen.sort((p, q) => p - q);
  // Clip the floor at the 5th percentile so a few −100 cliff values don't wash out the rest.
  const min = seen[Math.floor(seen.length * 0.05)];
  const max = seen[seen.length - 1];
  const span = max - min || 1;
  for (let s = 0; s < Q.length / 4; s++) {
    if (!mask(s)) continue;
    const { x, y, size } = r.rect(s);
    const cx = x + size / 2;
    const cy = y + size / 2;
    const corners: [number, number][] = [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
    ];
    // N uses the top edge (corners 0→1), E the right (1→2), S the bottom (2→3), W the left (3→0).
    for (let a = 0; a < 4; a++) {
      const q = Q[s * 4 + a];
      if (q === 0) continue;
      const [ax, ay] = corners[a];
      const [bx, by] = corners[(a + 1) % 4];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.closePath();
      ctx.fillStyle = mix(theme.heatLow, theme.heatHigh, (q - min) / span);
      ctx.fill();
      ctx.strokeStyle = theme.bg;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
