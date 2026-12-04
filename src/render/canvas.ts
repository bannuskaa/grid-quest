import type { CellType, Level } from '../env/levels';
import { PIXEL_FONT, TOKENS, type Tokens } from '../ui/theme';

export interface Rect {
  x: number;
  y: number;
  size: number;
}

export const GAP = 3;
export const MAX_GRID_WIDTH = 600; // 620 px frame minus 10 px padding each side

/**
 * Draws the Arcade HUD grid: square cells with a 3 px gap and 2 px radius on the
 * page background (the cyan frame and glow are CSS on the wrapper). Overlays
 * (render/overlays.ts) draw on top through the same geometry.
 */
export class GridRenderer {
  readonly ctx: CanvasRenderingContext2D;
  level!: Level;
  /** Cell edge in CSS px (without the gap). */
  cell = 24;
  /** Cell edge + gap. */
  pitch = 27;
  readonly theme: Tokens = TOKENS;
  private dpr = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setLevel(level: Level): void {
    this.level = level;
  }

  /** Fit the grid into the box with an integer pitch, sharp at any devicePixelRatio. */
  resize(maxWidth: number, maxHeight: number): void {
    const { width, height } = this.level;
    const w = Math.min(maxWidth, MAX_GRID_WIDTH);
    this.pitch = Math.max(10, Math.floor(Math.min((w + GAP) / width, (maxHeight + GAP) / height)));
    this.cell = this.pitch - GAP;
    this.dpr = window.devicePixelRatio || 1;
    const cw = this.pitch * width - GAP;
    const ch = this.pitch * height - GAP;
    this.canvas.style.width = `${cw}px`;
    this.canvas.style.height = `${ch}px`;
    this.canvas.width = Math.round(cw * this.dpr);
    this.canvas.height = Math.round(ch * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  rect(s: number): Rect {
    const w = this.level.width;
    return { x: (s % w) * this.pitch, y: Math.floor(s / w) * this.pitch, size: this.cell };
  }

  center(s: number): [number, number] {
    const r = this.rect(s);
    return [r.x + r.size / 2, r.y + r.size / 2];
  }

  /** Cell index under a pointer position, or −1. */
  cellAt(clientX: number, clientY: number): number {
    const b = this.canvas.getBoundingClientRect();
    const c = Math.floor((clientX - b.left) / this.pitch);
    const r = Math.floor((clientY - b.top) / this.pitch);
    if (c < 0 || r < 0 || c >= this.level.width || r >= this.level.height) return -1;
    return r * this.level.width + c;
  }

  /** Rounded cell-shaped fill (2 px radius), optionally inset. */
  fillCell(s: number, color: string, inset = 0): void {
    const { x, y, size } = this.rect(s);
    this.ctx.fillStyle = color;
    roundRect(this.ctx, x + inset, y + inset, size - 2 * inset, size - 2 * inset, 2);
    this.ctx.fill();
  }

  /** Inner outline of a cell (frontier style: 2 px cyan). */
  outlineCell(s: number, color: string, width = 2): void {
    const { x, y, size } = this.rect(s);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    roundRect(this.ctx, x + width / 2, y + width / 2, size - width, size - width, 2);
    this.ctx.stroke();
  }

  /** Centred pixel-font letter in a cell, drawn in the page background colour. */
  letter(s: number, ch: string, color: string = this.theme.bg): void {
    if (this.cell < 12) return;
    const [cx, cy] = this.center(s);
    this.ctx.fillStyle = color;
    this.ctx.font = `${Math.max(7, Math.round(this.cell * 0.38))}px ${PIXEL_FONT}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(ch, cx, cy + 1);
  }

  floorColor(): string {
    return this.level.slip > 0 ? this.theme.cellIce : this.theme.cellEmpty;
  }

  /** Floor and walls only (special cells are drawn by drawMarkers so overlays sit under them). */
  drawBase(): void {
    const { ctx, theme } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.level.cells.forEach((type, s) => this.drawCell(type, s));
  }

  private drawCell(type: CellType, s: number): void {
    const { ctx, theme } = this;
    const { x, y, size } = this.rect(s);
    switch (type) {
      case 'wall':
        this.fillCell(s, theme.cellWallShade);
        ctx.fillStyle = theme.cellWall;
        roundRect(ctx, x, y, size, size - 3, 2);
        ctx.fill();
        break;
      case 'mud':
        this.fillCell(s, theme.cellMud);
        ctx.fillStyle = theme.cellMudDot;
        for (const [dx, dy] of [
          [0.25, 0.3],
          [0.68, 0.25],
          [0.45, 0.6],
          [0.8, 0.72],
          [0.2, 0.78],
        ]) {
          ctx.fillRect(Math.round(x + dx * size) - 1, Math.round(y + dy * size) - 1, 3, 3);
        }
        break;
      case 'cliff':
        this.fillCell(s, theme.cellCliff);
        ctx.save();
        roundRect(ctx, x, y, size, size, 2);
        ctx.clip();
        ctx.strokeStyle = theme.cellCliffHatch;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = -size; i < size; i += size / 3) {
          ctx.moveTo(x + i, y + size);
          ctx.lineTo(x + i + size, y);
        }
        ctx.stroke();
        ctx.restore();
        break;
      default:
        this.fillCell(s, this.floorColor());
    }
  }

  /** Start, goal, treasure and holes, drawn after overlays so they stay readable. */
  drawMarkers(start = this.level.start): void {
    const { ctx, theme } = this;
    this.level.cells.forEach((type, s) => {
      if (type === 'goal') {
        this.fillCell(s, theme.yellow);
        this.letter(s, 'G');
      } else if (type === 'treasure') {
        this.fillCell(s, theme.treasure);
        this.letter(s, 'T');
      } else if (type === 'hole') {
        this.fillCell(s, this.floorColor());
        const [cx, cy] = this.center(s);
        ctx.beginPath();
        ctx.arc(cx, cy, this.cell * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = theme.cellHole;
        ctx.fill();
        ctx.strokeStyle = theme.textMuted;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });
    this.fillCell(start, theme.cyan);
    this.letter(start, 'S');
  }

  /** The agent: a bright pixel block with a dark outline, readable on any cell. */
  drawAgent(s: number): void {
    const { ctx, theme } = this;
    const [cx, cy] = this.center(s);
    const half = Math.max(4, Math.round(this.cell * 0.28));
    ctx.fillStyle = theme.bg;
    ctx.fillRect(cx - half - 2, cy - half - 2, 2 * half + 4, 2 * half + 4);
    ctx.fillStyle = theme.text;
    ctx.fillRect(cx - half, cy - half, 2 * half, 2 * half);
    ctx.fillStyle = theme.cyan;
    ctx.fillRect(cx - half / 2, cy - half / 2, half, half);
  }
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
