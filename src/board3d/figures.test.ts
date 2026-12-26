/**
 * What a test can say about a miniature: it builds, it is sound geometry, it
 * stands on its base and fits it, and it is cheap enough to have a table
 * full of them. Whether it looks like a wizard, or a horse like a horse, is
 * what `scratchpad/run171-figures.mjs` is for.
 */
import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import monsters2014 from '../data/srd/srd-2014-monsters.json';
import monsters2024 from '../data/srd/srd-2024-monsters.json';
import { beastArtOf, FAMILIES, scaleOf } from '../engine/beasts';
import type { BeastArt, BeastFamily } from '../engine/beasts';
import { CLASSES as ALL } from '../data/classes';
import { SHAPE_WORDS, shapeFor, SHAPES } from './beasts3d';
import { packMini } from '../miniModel';
import { beastFigure, figureHeight, heroFigure, miniGeometry } from './figures';

const CLASSES = ALL.map((c) => c.id);
/** How far from its centre a body may reach: dragons have wings. */
const reach = (family?: BeastFamily) => (family === 'dragon' ? 0.8 : 0.55);

const art = (family: BeastFamily, size = 'medium'): BeastArt => ({
  family,
  primary: [0.5, 0.35, 0.25],
  secondary: [0.3, 0.3, 0.45],
  glow: [1, 0.75, 0.3],
  scale: scaleOf(size),
});

const figures: [string, BufferGeometry, number][] = [
  ...CLASSES.map((id): [string, BufferGeometry, number] => [id, heroFigure(id), reach()]),
  ['adventurer', heroFigure(undefined), reach()],
  ...FAMILIES.map((f): [string, BufferGeometry, number] => [f, beastFigure(art(f)), reach(f)]),
];

/** An id that asks for each shape which is not simply a family's. */
const NAMED = Object.entries(SHAPE_WORDS)
  .filter(([shape]) => !(FAMILIES as string[]).includes(shape))
  .map(([shape, words]): [string, string] => [shape, words.split(' ')[0]]);
figures.push(...NAMED.map(([shape, id]): [string, BufferGeometry, number] => [shape, beastFigure(art('beast'), id), reach()]));

const BESTIARY = [...monsters2014.records, ...monsters2024.records];

/** Where a geometry reaches: its lowest point, and how far from the middle. */
function extent(geometry: BufferGeometry): { low: number; wide: number; tris: number } {
  const position = geometry.getAttribute('position');
  let low = Infinity;
  let wide = 0;
  for (let i = 0; i < position.count; i++) {
    low = Math.min(low, position.getY(i));
    wide = Math.max(wide, Math.hypot(position.getX(i), position.getZ(i)));
  }
  return { low, wide, tris: (geometry.index ? geometry.index.count : position.count) / 3 };
}

/** Enough of a geometry to tell its shape from another, colour aside. */
function shapeOf(geometry: BufferGeometry): string {
  const position = geometry.getAttribute('position');
  let sum = 0;
  for (let i = 0; i < position.array.length; i++) sum += position.array[i] * ((i % 97) + 1);
  return `${position.count}:${sum.toFixed(2)}`;
}

describe('the miniatures', () => {
  it('covers every class the sprites do', () => {
    expect(CLASSES).toHaveLength(17);
  });

  describe.each(figures)('%s', (_name, geometry, radius) => {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');

    it('has a normal and a colour for every corner, and no NaN', () => {
      expect(position.count).toBeGreaterThan(0);
      expect(normal.count).toBe(position.count);
      expect(color.count).toBe(position.count);
      for (const attribute of [position, normal, color]) {
        expect(attribute.itemSize).toBe(3);
        expect(attribute.array.every(Number.isFinite)).toBe(true);
      }
    });

    it('stands on its base and fits it', () => {
      const { low, wide } = extent(geometry);
      expect(low).toBeGreaterThanOrEqual(-0.02);
      expect(low).toBeLessThanOrEqual(0.1);
      expect(wide).toBeLessThanOrEqual(radius);
    });

    it('stays inside the triangle budget', () => {
      expect(extent(geometry).tris).toBeLessThanOrEqual(2500);
    });
  });

  it('gives every class its own shape', () => {
    const shapes = [...CLASSES, undefined].map((id) => shapeOf(heroFigure(id)));
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('gives every family its own shape', () => {
    const shapes = FAMILIES.map((family) => shapeOf(beastFigure(art(family))));
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('has a word for every shape, and a shape for every word', () => {
    for (const shape of Object.keys(SHAPES)) {
      if (!(FAMILIES as string[]).includes(shape)) expect(SHAPE_WORDS[shape], shape).toBeTruthy();
    }
    for (const [shape, words] of Object.entries(SHAPE_WORDS)) {
      expect(SHAPES[shape], shape).toBeTypeOf('function');
      for (const word of words.split(' ')) expect(shapeFor(word), word).toBe(shape);
    }
  });

  it('gives every shape its own geometry', () => {
    const shapes = [...FAMILIES.map((f) => beastFigure(art(f))), ...NAMED.map(([, id]) => beastFigure(art('beast'), id))].map(shapeOf);
    expect(new Set(shapes).size).toBe(Object.keys(SHAPES).length);
  });

  it('reads an id by whole words, the longest first', () => {
    expect(shapeFor('pirate')).toBe('brigand');
    expect(shapeFor('2024:giant-rat')).toBe('rodent');
    expect(shapeFor('swarm-of-rats')).toBe('swarm');
    expect(shapeFor('vampire-bat')).toBe('bat');
    expect(shapeFor('vampire-spawn')).toBe('vampire');
    expect(shapeFor('minotaur-skeleton')).toBe('undead');
    expect(shapeFor('warhorse-skeleton')).toBe('horse');
    expect(shapeFor('wererat-human')).toBe('commoner');
    expect(shapeFor('giant-sea-horse')).toBe('seahorse');
    expect(shapeFor('shield-guardian')).toBeUndefined();
    expect(shapeFor(undefined)).toBeUndefined();
  });

  it('keeps the family figure for an id it does not know', () => {
    for (const family of FAMILIES) {
      expect(beastFigure(art(family), 'gribbly'), family).toBe(beastFigure(art(family)));
      /* keys every object has without being given them */
      expect(beastFigure(art(family), 'constructor'), family).toBe(beastFigure(art(family)));
    }
  });

  it('shares one geometry between monsters of one shape and colour', () => {
    expect(beastFigure(art('beast'), 'warhorse')).toBe(beastFigure(art('beast'), 'riding-horse'));
    expect(beastFigure(art('beast'), 'horse')).not.toBe(beastFigure(art('beast')));
  });

  it('fits every monster in the book to its base, at its own size', () => {
    const wrong: string[] = [];
    for (const monster of BESTIARY) {
      const look = beastArtOf(monster);
      const { low, wide, tris } = extent(beastFigure(look, monster.id));
      const s = look.scale;
      if (wide > reach(look.family) * s || low < -0.02 * s || low > 0.1 * s || tris > 2500) wrong.push(monster.id);
    }
    expect(wrong).toEqual([]);
  });

  it('stands a medium hero about a square tall', () => {
    for (const id of CLASSES) {
      /* the banner is the one thing meant to tower */
      if (id === 'marshal') continue;
      expect(figureHeight(heroFigure(id)), id).toBeGreaterThan(0.85);
      expect(figureHeight(heroFigure(id)), id).toBeLessThan(1.25);
    }
  });

  it('shares one geometry between tokens that look alike', () => {
    expect(heroFigure('wizard')).toBe(heroFigure('wizard'));
    expect(beastFigure(art('ooze'))).toBe(beastFigure(art('ooze')));
  });

  it('gives an unknown class the plain adventurer', () => {
    expect(heroFigure('mystery')).toBe(heroFigure(undefined));
    /* a key every object has without being given it */
    expect(heroFigure('toString')).toBe(heroFigure(undefined));
  });

  it('tells two colours of one family apart', () => {
    const red = beastFigure({ ...art('dragon'), primary: [0.6, 0.16, 0.14] });
    expect(red).not.toBe(beastFigure(art('dragon')));
  });

  it('grows with size and keeps its feet on the floor', () => {
    const sizes = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
    for (const family of FAMILIES) {
      const heights = sizes.map((size) => figureHeight(beastFigure(art(family, size))));
      expect(heights, family).toEqual([...heights].sort((a, b) => a - b));
      expect(heights[5]).toBeCloseTo(heights[2] * scaleOf('gargantuan'), 4);
      const big = beastFigure(art(family, 'gargantuan'));
      big.computeBoundingBox();
      expect(big.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.02 * scaleOf('gargantuan'));
      expect(big.boundingBox!.min.y).toBeLessThanOrEqual(0.1 * scaleOf('gargantuan'));
    }
  });
});

describe('a miniature from a file (§274)', () => {
  // A cube of twelve triangles, all one mid grey.
  const cube = packMini({
    at: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]),
    index: new Uint16Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
    ]),
    rgb: new Uint8Array(24).fill(188),
  });

  it('stands on its base at the size it is asked for, with hard edges kept hard', () => {
    const geometry = miniGeometry(cube)!;
    expect(extent(geometry).low).toBeCloseTo(0, 5);
    expect(figureHeight(geometry)).toBeCloseTo(1.05, 3);
    expect(figureHeight(miniGeometry(cube, 1.6)!)).toBeCloseTo(1.68, 3);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) {
      expect(Math.max(...[normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs))).toBeCloseTo(1, 3);
    }
    // Colours as light, which is how the rest of the board keeps them.
    expect(geometry.getAttribute('color').getX(0)).toBeCloseTo(0.503, 2);
  });

  it('is nothing when the string is something else', () => {
    expect(miniGeometry('data:model/x-forge-mini;base64,AAAA')).toBeNull();
  });
});
