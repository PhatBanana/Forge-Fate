import type { TerrainKind } from './terrain';

/**
 * §175: how the building kit is drawn on a flat map.
 *
 * One path per kind, in a box from -5 to 5 with nought in the middle, so the
 * plan, the classic tactical view and the retro one all draw the same table
 * from the same line. Seen from above, the way a plan is. The 3D board builds
 * the real thing instead (`board3d/furniture.ts`).
 */
export interface TerrainMark {
  d: string;
  fill: string;
  /** It covers its whole square: a floor, not a thing standing on one. */
  floor?: boolean;
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const disc = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

export const MARKS: Partial<Record<TerrainKind, TerrainMark>> = {
  planks: { d: 'M-7 -7h14v14h-14zM-7 -3.5h14M-7 0h14M-7 3.5h14', fill: '#cdb189', floor: true },
  grass: { d: 'M-7 -7h14v14h-14zM-4 2l1 -3l1 3M2 -2l1 -3l1 3', fill: '#c3cba4', floor: true },
  earth: { d: 'M-7 -7h14v14h-14zM-3 -2h1M2 1h1M-1 4h1', fill: '#c9b08c', floor: true },
  stairs: { d: `${box(-5, -5, 10, 10)}M-5 -2.5h10M-5 0h10M-5 2.5h10`, fill: '#cfc4ad' },
  table: { d: box(-4.6, -3, 9.2, 6), fill: '#a77b4b' },
  bench: { d: box(-4.6, -1.4, 9.2, 2.8), fill: '#a77b4b' },
  chest: { d: `${box(-3.6, -2.5, 7.2, 5)}M-3.6 -0.4h7.2M-0.7 -0.9h1.4v1.8h-1.4z`, fill: '#8d6234' },
  barrel: { d: `${disc(0, 0, 3.2)}${disc(0, 0, 1.8)}`, fill: '#9b6d3e' },
  crates: { d: `${box(-4.4, -4, 5, 5)}${box(-0.6, 0.2, 4.6, 4.2)}M-4.4 -4l5 5M-0.6 0.2l4.6 4.2`, fill: '#b48a55' },
  bed: { d: `${box(-3, -4.7, 6, 9.4)}${box(-2.2, -4, 4.4, 2)}M-3 -1h6`, fill: '#b7735f' },
  bookcase: { d: `${box(-4.8, -2.2, 9.6, 4.4)}M-2.9 -2.2v4.4M-1 -2.2v4.4M1.2 -2.2v4.4M3 -2.2v4.4`, fill: '#6f4a2a' },
  altar: { d: `${box(-4.6, -2.8, 9.2, 5.6)}M0 -2v4M-1.3 -0.8h2.6`, fill: '#bdb3a2' },
  statue: { d: `${box(-3.8, -3.8, 7.6, 7.6)}${disc(0, 0, 2.2)}`, fill: '#9d9486' },
  brazier: { d: `${disc(0, 0, 3.4)}M0 -2.4q2.4 2.2 0 4.6q-2.4 -2.4 0 -4.6z`, fill: '#e0913d' },
  well: { d: `${disc(0, 0, 4.4)}${disc(0, 0, 2.7)}`, fill: '#8f9ba0' },
  cart: { d: `${box(-3, -4.4, 6, 7)}M-4.2 -2.6v3.6M4.2 -2.6v3.6M-1.4 2.6v2.4M1.4 2.6v2.4`, fill: '#a77b4b' },
  fence: { d: `${box(-7, -0.7, 14, 1.4)}${box(-5, -1.6, 1.5, 3.2)}${box(3.5, -1.6, 1.5, 3.2)}`, fill: '#8d6234' },
  bush: { d: `${disc(-1.6, 0.8, 2.7)}${disc(1.7, 1, 2.5)}${disc(0.1, -1.6, 2.6)}`, fill: '#8aa06a' },
};
