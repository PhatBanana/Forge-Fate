import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { makeRng } from '../engine/dungeon';

/**
 * §171: the surfaces, painted at start-up.
 *
 * Drawn in code rather than shipped as pictures: there is nothing to
 * download, nothing to licence, and a grid line can sit exactly where a
 * square ends. Each canvas covers four squares by four, so the pattern does
 * not repeat on every tile.
 */

export type Surface = 'stone' | 'grass' | 'wall' | 'cliff' | 'water' | 'wood' | 'earth';

/** Squares along one side of a painted canvas. */
export const SPAN = 4;
const PX = 512;
const TILE = PX / SPAN;

type Paint = CanvasRenderingContext2D;
type Rng = () => number;

const grey = (v: number, warm = 0) =>
  `rgb(${Math.round(v + warm)},${Math.round(v)},${Math.round(v - warm * 1.4)})`;

function speckle(ctx: Paint, rng: Rng, count: number, size: number, alpha: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rng() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    const s = 1 + rng() * size;
    ctx.fillRect(rng() * PX, rng() * PX, s, s);
  }
}

/** A slab with a lit top-left edge and a shaded bottom-right one. */
function slab(ctx: Paint, x: number, y: number, w: number, h: number, tone: string) {
  ctx.fillStyle = tone;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x, y, w, 2);
  ctx.fillRect(x, y, 2, h);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.fillRect(x + w - 3, y, 3, h);
}

function stone(ctx: Paint, rng: Rng) {
  ctx.fillStyle = grey(58, 5);
  ctx.fillRect(0, 0, PX, PX);
  for (let ty = 0; ty < SPAN; ty++) {
    for (let tx = 0; tx < SPAN; tx++) {
      const x = tx * TILE + 2.5;
      const y = ty * TILE + 2.5;
      const s = TILE - 5;
      const base = 142 + rng() * 34;
      const tone = () => grey(base + rng() * 8, 9);
      const cut = 0.35 + rng() * 0.3;
      const way = rng();
      // One flagstone, sometimes split in two. The split is a hairline, so
      // the dark joint always means a new square.
      if (way < 0.72) slab(ctx, x, y, s, s, tone());
      else if (way < 0.86) {
        slab(ctx, x, y, s * cut, s, tone());
        slab(ctx, x + s * cut, y, s * (1 - cut), s, tone());
      } else {
        slab(ctx, x, y, s, s * cut, tone());
        slab(ctx, x, y + s * cut, s, s * (1 - cut), tone());
      }
      if (rng() < 0.3) {
        ctx.strokeStyle = 'rgba(40,32,24,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let cx = x + rng() * s;
        let cy = y;
        ctx.moveTo(cx, cy);
        while (cy < y + s * 0.8) {
          cx = Math.min(x + s, Math.max(x, cx + (rng() - 0.5) * 24));
          cy += 8 + rng() * 14;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  }
  speckle(ctx, rng, 5000, 2, 0.05);
}

/** Faint lines where one square ends, for ground with no joints of its own. */
function gridLines(ctx: Paint) {
  ctx.strokeStyle = 'rgba(30,26,14,0.36)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= SPAN; i++) {
    ctx.strokeRect(-9, i * TILE, PX + 18, 0.01);
    ctx.strokeRect(i * TILE, -9, 0.01, PX + 18);
  }
}

function grass(ctx: Paint, rng: Rng) {
  ctx.fillStyle = 'rgb(112,128,74)';
  ctx.fillRect(0, 0, PX, PX);
  for (let i = 0; i < 90; i++) {
    const r = 14 + rng() * 46;
    const x = rng() * PX;
    const y = rng() * PX;
    ctx.fillStyle = rng() < 0.6 ? 'rgba(86,108,56,0.18)' : 'rgba(158,146,92,0.16)';
    // Drawn on both sides of the seam, so the pattern tiles.
    for (const ox of [-PX, 0, PX]) {
      for (const oy of [-PX, 0, PX]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, 7);
        ctx.fill();
      }
    }
  }
  for (let i = 0; i < 5200; i++) {
    const v = rng();
    ctx.strokeStyle = `rgba(${70 + v * 90},${98 + v * 84},${44 + v * 40},0.5)`;
    ctx.lineWidth = 1;
    const x = rng() * PX;
    const y = rng() * PX;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 5, y - 3 - rng() * 6);
    ctx.stroke();
  }
  gridLines(ctx);
}

function wall(ctx: Paint, rng: Rng) {
  ctx.fillStyle = grey(84, 6);
  ctx.fillRect(0, 0, PX, PX);
  const rows = SPAN * 4;
  const high = PX / rows;
  for (let row = 0; row < rows; row++) {
    const wide = TILE / 2;
    for (let i = -1; i <= SPAN * 2; i++) {
      const x = i * wide + (row % 2 ? wide / 2 : 0);
      slab(ctx, x + 1.5, row * high + 1.5, wide - 3, high - 3, grey(140 + rng() * 44, 9));
    }
  }
  speckle(ctx, rng, 6000, 2, 0.06);
}

function cliff(ctx: Paint, rng: Rng) {
  ctx.fillStyle = grey(110, 12);
  ctx.fillRect(0, 0, PX, PX);
  for (let i = 0; i < 520; i++) {
    const w = 20 + rng() * 80;
    const h = 6 + rng() * 20;
    slab(ctx, rng() * PX - 20, rng() * PX - 8, w, h, grey(84 + rng() * 62, 14));
  }
  speckle(ctx, rng, 6000, 3, 0.07);
}

function water(ctx: Paint, rng: Rng) {
  ctx.fillStyle = 'rgb(66,112,132)';
  ctx.fillRect(0, 0, PX, PX);
  for (let i = 0; i < 240; i++) {
    ctx.strokeStyle = rng() < 0.6 ? 'rgba(170,214,222,0.16)' : 'rgba(20,52,72,0.2)';
    ctx.lineWidth = 1 + rng() * 3;
    const x = rng() * PX;
    const y = rng() * PX;
    ctx.beginPath();
    ctx.ellipse(x, y, 14 + rng() * 34, 3 + rng() * 8, 0, 0, Math.PI);
    ctx.stroke();
  }
}

function wood(ctx: Paint, rng: Rng) {
  const planks = SPAN * 4;
  const wide = PX / planks;
  for (let i = 0; i < planks; i++) {
    const v = rng() * 26;
    ctx.fillStyle = `rgb(${132 + v},${94 + v},${58 + v * 0.7})`;
    ctx.fillRect(i * wide, 0, wide, PX);
    ctx.fillStyle = 'rgba(30,16,6,0.55)';
    ctx.fillRect(i * wide, 0, 2, PX);
    ctx.strokeStyle = 'rgba(60,34,14,0.25)';
    for (let g = 0; g < 4; g++) {
      const x = i * wide + 4 + rng() * (wide - 8);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 4, PX * 0.3, x - 4, PX * 0.6, x, PX);
      ctx.stroke();
    }
  }
  gridLines(ctx);
}

function earth(ctx: Paint, rng: Rng) {
  ctx.fillStyle = 'rgb(134,108,78)';
  ctx.fillRect(0, 0, PX, PX);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() < 0.6 ? 'rgba(92,70,46,0.16)' : 'rgba(178,150,112,0.16)';
    ctx.beginPath();
    ctx.ellipse(rng() * PX, rng() * PX, 3 + rng() * 14, 2 + rng() * 7, rng() * 3, 0, 7);
    ctx.fill();
  }
  speckle(ctx, rng, 5000, 3, 0.07);
  gridLines(ctx);
}

const PAINT: Record<Surface, (ctx: Paint, rng: Rng) => void> = { stone, grass, wall, cliff, water, wood, earth };

export function surfaceTexture(surface: Surface): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = PX;
  const ctx = canvas.getContext('2d');
  if (ctx) PAINT[surface](ctx, makeRng(surface.length * 7919 + surface.charCodeAt(0)));
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
