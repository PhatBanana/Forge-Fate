// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { DungeonMap } from './DungeonMap';
import type { Token } from './DungeonMap';
import { generateDungeon } from '../engine/dungeon';

/*
  §148. What the party has not seen is not on the map.

  Fog was a wash, and a wash at nine-tenths opacity still shows the tenth:
  the outline of a room nobody had entered, its number, its doors. Every
  case here is about *absence* rather than dimness, because dimness is what
  the bug looked like from the outside - the picture was atmospheric and
  wrong at the same time.
*/

const dungeon = generateDungeon('fog-seed', { rooms: 4, width: 20, height: 16 });

/** The group that holds the dungeon's fabric - rooms, doors, corridors. */
const fabricOf = (container: HTMLElement) =>
  container.querySelector('.dmap-room')?.closest('g[clip-path]') ?? null;

/** The squares a clip path actually admits, read back off its subpaths. */
const admitted = (container: HTMLElement): Set<string> => {
  const d = container.querySelector('clipPath path')?.getAttribute('d') ?? '';
  const out = new Set<string>();
  // §225: each subpath is a run of squares in one row; CELL is 14.
  for (const [, x, y, across] of d.matchAll(/M(-?\d+) (-?\d+)h(\d+)/g)) {
    for (let i = 0; i < Number(across) / 14; i++) out.add(`${Number(x) / 14 + i},${Number(y) / 14}`);
  }
  return out;
};

describe('the fog governs what is drawn, not just how brightly', () => {
  it('admits exactly the squares the party has explored', () => {
    const explored = new Set(['3,3', '3,4', '4,3']);
    const { container } = render(
      <DungeonMap dungeon={dungeon} fog={{ visible: new Set(['3,3']), explored }} />,
    );
    expect(admitted(container)).toEqual(explored);
  });

  it('clips the rooms, the doors and the corridors with it', () => {
    const { container } = render(
      <DungeonMap
        dungeon={dungeon}
        fog={{ visible: new Set(['3,3']), explored: new Set(['3,3']) }}
      />,
    );
    const fabric = fabricOf(container);
    expect(fabric).not.toBeNull();
    // One group, so a layer added later is honest without being asked.
    expect(fabric!.querySelector('.dmap-door, .dmap-floor')).not.toBeNull();
  });

  it('draws nothing of the dungeon before anybody has been anywhere', () => {
    const { container } = render(
      <DungeonMap dungeon={dungeon} fog={{ visible: new Set(), explored: new Set() }} />,
    );
    // An empty clip is legal and says exactly the right thing.
    expect(admitted(container).size).toBe(0);
    expect(fabricOf(container)).not.toBeNull();
  });

  it('clips nothing at all when no fog was given - the editor and the page', () => {
    const { container } = render(<DungeonMap dungeon={dungeon} authoring />);
    expect(container.querySelector('clipPath')).toBeNull();
    expect(fabricOf(container)).toBeNull();
    expect(container.querySelector('.dmap-room')).not.toBeNull();
  });

  it('leaves the DM’s own tools outside the clip - they are not party sight', () => {
    const { container } = render(
      <DungeonMap
        dungeon={dungeon}
        fog={{ visible: new Set(['3,3']), explored: new Set(['3,3']) }}
        reach={[{ at: { x: 9, y: 9 } }]}
      />,
    );
    // The reach wash is the DM measuring, and a measurement that stopped at
    // the fog would be a worse lie than the one this section fixed.
    const wash = container.querySelector('.dmap-reach');
    expect(wash).not.toBeNull();
    expect(wash!.closest('g[clip-path]')).toBeNull();
  });
});

/*
  §149. A monster is its own shape and its own colour, even on the plan.

  The top-down map is the default view, so art that only existed in the
  tactical one would be art most tables never saw. What it gets is the
  simple version - a family outline, the monster's colour and the size line -
  because a plan drawing that turned into a cartoon would have cost more
  than it gained.
*/

const beast = (over: Partial<Token['beast']> = {}): Token['beast'] => ({
  monsterId: 'goblin',
  family: 'humanoid',
  primary: [0.35, 0.5, 0.25],
  secondary: [0.5, 0.32, 0.2],
  glow: [0.95, 0.8, 0.3],
  scale: 1,
  ...over,
});

const tokenOf = (over: Partial<Token> = {}): Token => ({
  id: 'm1',
  label: 'GO',
  at: { x: 2, y: 2 },
  kind: 'monster',
  title: 'Goblin',
  ...over,
});

describe('what a monster stands as on the flat map', () => {
  it('draws its family’s outline rather than the party’s disc', () => {
    const { container } = render(
      <DungeonMap dungeon={dungeon} tokens={[tokenOf({ beast: beast() })]} />,
    );
    const pawn = container.querySelector('.dmap-token polygon.pawn');
    expect(pawn).not.toBeNull();
    expect(pawn!.getAttribute('data-family')).toBe('humanoid');
  });

  it('gives two families two different outlines', () => {
    const points = (family: NonNullable<Token['beast']>['family']) => {
      const { container } = render(
        <DungeonMap dungeon={dungeon} tokens={[tokenOf({ beast: beast({ family }) })]} />,
      );
      return container.querySelector('.dmap-token polygon.pawn')?.getAttribute('points') ?? '';
    };
    expect(points('dragon')).not.toBe(points('undead'));
    expect(points('beast')).not.toBe(points('construct'));
    // §263: no corners, but still a body.
    expect(points('ooze').split(' ')).toHaveLength(24);
  });

  it('grows the outline with the size line', () => {
    const spread = (scale: number) => {
      const { container } = render(
        <DungeonMap dungeon={dungeon} tokens={[tokenOf({ beast: beast({ scale }) })]} />,
      );
      const points = container
        .querySelector('.dmap-token polygon.pawn')!
        .getAttribute('points')!
        .split(/[ ,]/)
        .map(Number);
      return Math.max(...points.map(Math.abs));
    };
    expect(spread(2.7)).toBeGreaterThan(spread(1));
    expect(spread(0.62)).toBeLessThan(spread(1));
  });

  it('carries the monster’s colour, and ink that can be read on it', () => {
    const { container } = render(
      <DungeonMap
        dungeon={dungeon}
        tokens={[tokenOf({ beast: beast({ primary: [0.05, 0.05, 0.05] }) })]}
      />,
    );
    const group = container.querySelector('.dmap-token') as SVGGElement;
    expect(group.style.getPropertyValue('--pawn')).toBe('rgb(13 13 13)');
    // Initials in the map's own dark ink would vanish on a black pudding.
    expect(group.style.getPropertyValue('--pawn-ink')).toBe('var(--paper)');
  });

  it('keeps the disc for the party, who should not need decoding', () => {
    const { container } = render(
      <DungeonMap
        dungeon={dungeon}
        tokens={[tokenOf({ id: 'c1', kind: 'character', label: 'NY', title: 'Nyx' })]}
      />,
    );
    expect(container.querySelector('.dmap-token circle.pawn')).not.toBeNull();
    expect(container.querySelector('.dmap-token polygon.pawn')).toBeNull();
  });

  it('§216: gives a face the disc, at the monster’s size, and keeps its initials', () => {
    const across = (scale: number) => {
      const { container } = render(
        <DungeonMap
          dungeon={dungeon}
          tokens={[tokenOf({ label: 'GB', beast: beast({ scale }), portrait: 'data:image/jpeg;base64,AAAA' })]}
        />,
      );
      const image = container.querySelector('.dmap-token image')!;
      expect(image.getAttribute('href')).toBe('data:image/jpeg;base64,AAAA');
      expect(container.querySelector('.dmap-token polygon.pawn')).toBeNull();
      expect(container.querySelector('.dmap-token circle.pawn')).not.toBeNull();
      expect(container.querySelector('.dmap-token text')?.textContent).toBe('GB');
      return Number(image.getAttribute('width'));
    };
    expect(across(2.7)).toBeGreaterThan(across(1));
  });

  it('still shows the initials, because two goblins are two goblins', () => {
    const { container } = render(
      <DungeonMap dungeon={dungeon} tokens={[tokenOf({ label: 'GB', beast: beast() })]} />,
    );
    expect(container.querySelector('.dmap-token text')?.textContent).toBe('GB');
  });
});

/*
  §150. The walls, on the map that prints.

  The tactical view got coursed masonry it can afford to draw; this one gets
  the plan drawing's own answer, which is older and cheaper: hatching. What
  is asserted here is the part that breaks silently - an id is a
  document-wide name, and two maps on one page sharing one would have the
  second silently painting with the first's pattern.
*/
describe('a wall on the flat map', () => {
  it('is hatched over its fill, not left a flat block', () => {
    const { container } = render(
      <DungeonMap dungeon={dungeon} terrain={{ '1,1': 'wall' }} authoring />,
    );
    expect(container.querySelector('.dmap-t-wall')).not.toBeNull();
    const hatch = container.querySelector('.dmap-t-hatch');
    expect(hatch).not.toBeNull();
    expect(hatch!.getAttribute('fill')).toMatch(/^url\(#dmap-hatch-/);
  });

  it('points at a pattern that is actually in the drawing', () => {
    const { container } = render(
      <DungeonMap dungeon={dungeon} terrain={{ '1,1': 'wall' }} authoring />,
    );
    const id = container
      .querySelector('.dmap-t-hatch')!
      .getAttribute('fill')!
      .replace(/^url\(#|\)$/g, '');
    expect(container.querySelector(`#${CSS.escape(id)}`)).not.toBeNull();
  });

  it('names it per drawing, because an id is a document-wide name', () => {
    const idOf = (container: HTMLElement) =>
      container.querySelector('.dmap-t-hatch')!.getAttribute('fill');
    const first = render(<DungeonMap dungeon={dungeon} terrain={{ '1,1': 'wall' }} authoring />);
    const second = render(<DungeonMap dungeon={dungeon} terrain={{ '1,1': 'wall' }} authoring />);
    expect(idOf(first.container)).not.toBe(idOf(second.container));
  });
});
