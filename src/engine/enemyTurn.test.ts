import { describe, expect, it } from 'vitest';
import { expectedDamage, feetBetween, planTurn } from './enemyTurn';
import type { Actor, CastPlan, Spot, TurnInput } from './enemyTurn';
import type { Strike } from './strikes';

/**
 * The planner, against battlefields small enough to draw on paper.
 *
 * Every test here states where everyone stands and what the ground costs,
 * which is the whole input - no roster, no encounter, no React. That is the
 * point of keeping it pure: a tactical decision is exactly the kind of thing
 * that is unreadable when it can only be checked through a rendered tray.
 */

const scimitar: Strike = {
  label: 'Scimitar',
  toHit: 4,
  damage: [{ dice: '1d6+2', type: 'slashing' }],
  range: { reach: 5 },
};
const shortbow: Strike = {
  label: 'Shortbow',
  toHit: 4,
  damage: [{ dice: '1d6+2', type: 'piercing' }],
  range: { ranged: { normal: 80, long: 320 } },
};

const goblin = (at: { x: number; y: number }): Actor => ({
  id: 'gob',
  name: 'Goblin A',
  side: 'foe',
  at,
  hp: 7,
  ac: 15,
});

const hero = (
  id: string,
  name: string,
  at: { x: number; y: number },
  extra: Partial<Actor> = {},
): Actor => ({ id, name, side: 'party', at, hp: 30, ac: 15, ...extra });

/**
 * Open ground: every square within `feet` costs five per step, Chebyshev.
 * Enough for the decisions under test, and the real caller hands in its own
 * Dijkstra with the walls and the fire already in it.
 */
const openGround = (self: Actor, feet: number) => {
  const from = self.at!;
  const candidates: { x: number; y: number }[] = [];
  const span = Math.ceil(feet / 5);
  for (let x = from.x - span; x <= from.x + span; x++) {
    for (let y = from.y - span; y <= from.y + span; y++) {
      if (x < 0 || y < 0) continue;
      candidates.push({ x, y });
    }
  }
  return {
    candidates,
    priceOf: (at: { x: number; y: number }) => feetBetween(from, at),
  };
};

const setup = (
  self: Actor,
  actors: Actor[],
  options: Strike[][],
  budget = { base: 30, dash: 60 },
): TurnInput => ({ self, actors, options, budget, ...openGround(self, budget.dash) });

describe('measuring the field', () => {
  it('counts a diagonal as one step, like every other distance here', () => {
    expect(feetBetween({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(5);
    expect(feetBetween({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(15);
    expect(feetBetween({ x: 2, y: 2 }, { x: 2, y: 2 })).toBe(0);
  });

  it('weighs a round by odds and averages, not by dice rolled', () => {
    // +4 against AC 15 hits on an 11: 50%. 1d6+2 averages 5.5.
    expect(expectedDamage([scimitar], 15)).toBeCloseTo(2.75, 5);
    // Two swings is twice the expectation, which is what makes a Multiattack
    // beat a single attack when both can reach.
    expect(expectedDamage([scimitar, scimitar], 15)).toBeCloseTo(5.5, 5);
  });

  it('is the same answer every time it is asked', () => {
    const input = () => setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 8, y: 5 })], [[scimitar]]);
    expect(planTurn(input())).toEqual(planTurn(input()));
  });
});

describe('attacking without moving', () => {
  it('stands still when the target is already in reach', () => {
    const plan = planTurn(
      setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 6, y: 5 })], [[scimitar]]),
    );
    expect(plan.move).toBeUndefined();
    expect(plan.targetId).toBe('a');
    expect(plan.strikes).toEqual([scimitar]);
    expect(plan.reason).toBe('Thorin is already in reach — Scimitar.');
  });

  it('shoots from where it stands rather than walking into melee', () => {
    // 40 feet away: out of a scimitar's reach, well inside a shortbow's 80.
    // A planner handed only the first action would have marched it in.
    const plan = planTurn(
      setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 13, y: 5 })], [[scimitar], [shortbow]]),
    );
    expect(plan.move).toBeUndefined();
    expect(plan.strikes.map((s) => s.label)).toEqual(['Shortbow']);
  });
});

describe('§233: shooting with somebody at its elbow', () => {
  const near = (extra: Partial<Actor> = {}) => hero('a', 'Thorin', { x: 6, y: 5 }, extra);
  const drawn = (foe: Actor, bow: Strike = shortbow) =>
    planTurn(setup(goblin({ x: 5, y: 5 }), [foe], [[bow], [scimitar]])).strikes[0];

  it('draws the scimitar, which is no worse a weapon and has no trouble', () => {
    expect(drawn(near())).toBe(scimitar);
  });

  it('does not mind one who can do nothing about it, or a feat that says so', () => {
    expect(drawn(near({ harmless: true }))).toBe(shortbow);
    expect(drawn(near(), { ...shortbow, closeOk: true }).label).toBe('Shortbow');
  });

  it('says what it expects to do from there', () => {
    const only = planTurn(setup(goblin({ x: 5, y: 5 }), [near()], [[shortbow]]));
    // Half to hit is a quarter with two dice and the worse one kept.
    expect(only.expected).toBeCloseTo(5.5 / 4, 5);
  });
});

describe('choosing who to hit', () => {
  it('takes the one it can drop this turn over the one it would hurt more', () => {
    const routine = [scimitar, scimitar, scimitar];
    // Expected against AC 15 is 8.25 over three swings: enough for the
    // 5 hp wizard, not for the 30 hp fighter, who is otherwise identical.
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [hero('fighter', 'Thorin', { x: 6, y: 5 }), hero('wizard', 'Vex', { x: 4, y: 5 }, { hp: 5 })],
        [routine],
      ),
    );
    expect(plan.targetId).toBe('wizard');
    expect(plan.reason).toBe('Vex is within one round of dropping — 3 attacks.');
  });

  it('takes the softer target when it cannot drop either', () => {
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [
          hero('plate', 'Thorin', { x: 6, y: 5 }, { ac: 20 }),
          hero('robes', 'Vex', { x: 4, y: 5 }, { ac: 12 }),
        ],
        [[scimitar]],
      ),
    );
    // Neither is droppable, so the tie-break is expected damage, and a lower
    // AC is more expected damage.
    expect(plan.targetId).toBe('robes');
  });

  it('never plans an attack on its own side', () => {
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [
          { id: 'gob2', name: 'Goblin B', side: 'foe', at: { x: 6, y: 5 }, hp: 2, ac: 15 },
          hero('a', 'Thorin', { x: 20, y: 20 }),
        ],
        [[scimitar]],
      ),
    );
    expect(plan.targetId).not.toBe('gob2');
  });

  it('ignores the dropped and the sleeping', () => {
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [
          hero('down', 'Thorin', { x: 6, y: 5 }, { hp: 0 }),
          hero('dormant', 'Vex', { x: 4, y: 5 }, { out: true }),
        ],
        [[scimitar]],
      ),
    );
    // Neither is a target, and neither counts as somebody to walk at.
    expect(plan.targetId).toBeUndefined();
    expect(plan.reason).toBe('Goblin A has nothing left to fight.');
  });
});

describe('moving in order to attack', () => {
  it('walks the shortest distance that puts the target in reach', () => {
    // 20 feet off. It needs to be adjacent, so it walks 15 and no further.
    const plan = planTurn(
      setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 9, y: 5 })], [[scimitar]]),
    );
    expect(plan.move).toMatchObject({ cost: 15, dash: false });
    expect(feetBetween(plan.move!.to, { x: 9, y: 5 })).toBe(5);
    expect(plan.targetId).toBe('a');
    expect(plan.reason).toBe('Closes 15 ft on Thorin and attacks — Scimitar.');
  });

  it('will not Dash into an attack, because the Dash is the action', () => {
    // 45 feet: reachable only by Dashing, which would leave nothing to
    // attack with. So the plan is the walk, and no swing.
    const plan = planTurn(
      setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 14, y: 5 })], [[scimitar]]),
    );
    expect(plan.strikes).toEqual([]);
    expect(plan.targetId).toBeUndefined();
    expect(plan.move).toMatchObject({ dash: true });
    expect(plan.reason).toMatch(/^Nothing in reach — Dashes \d+ ft toward Thorin\.$/);
  });

  it('prefers the round that reaches over the bigger round that does not', () => {
    const pike: Strike = {
      label: 'Pike',
      toHit: 6,
      damage: [{ dice: '2d10+4', type: 'piercing' }],
      range: { reach: 10 },
    };
    // Standing 10 ft away with 0 movement left: only the pike can be used,
    // even though it is the single swing and the other option is two.
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [hero('a', 'Thorin', { x: 7, y: 5 })],
        [[scimitar, scimitar], [pike]],
        { base: 0, dash: 0 },
      ),
    );
    expect(plan.strikes.map((s) => s.label)).toEqual(['Pike']);
  });
});

describe('when there is nothing to be done', () => {
  it('closes on the nearest enemy when none can be reached', () => {
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [hero('far', 'Thorin', { x: 40, y: 5 }), hero('nearer', 'Vex', { x: 25, y: 5 })],
        [[scimitar]],
      ),
    );
    expect(plan.strikes).toEqual([]);
    expect(plan.reason).toContain('toward Vex');
    // It spent everything it had getting there - a monster that cannot reach
    // anybody should be running.
    expect(plan.move!.cost).toBe(60);
    expect(plan.move!.dash).toBe(true);
  });

  it('holds when it can neither reach anyone nor get closer', () => {
    const plan = planTurn(
      setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 40, y: 5 })], [[scimitar]], {
        base: 0,
        dash: 0,
      }),
    );
    expect(plan.move).toBeUndefined();
    expect(plan.strikes).toEqual([]);
    expect(plan.reason).toBe('Goblin A can reach nobody and get no closer — holds.');
  });

  it('says so rather than guessing when it is not on the map', () => {
    const off: Actor = { id: 'gob', name: 'Goblin A', side: 'foe', hp: 7, ac: 15 };
    expect(
      planTurn({
        self: off,
        actors: [hero('a', 'Thorin', { x: 1, y: 1 })],
        options: [[scimitar]],
        budget: { base: 30, dash: 60 },
        priceOf: () => null,
        candidates: [],
      }),
    ).toEqual({ strikes: [], reason: 'Goblin A is not on the map.' });
  });

  it('holds when it has no attacks at all', () => {
    const plan = planTurn(setup(goblin({ x: 5, y: 5 }), [hero('a', 'Thorin', { x: 6, y: 5 })], []));
    expect(plan.strikes).toEqual([]);
    // Already adjacent, and the only square closer is the one Thorin is
    // standing in, so there is nowhere to go.
    expect(plan.reason).toBe('Goblin A can reach nobody and get no closer — holds.');
  });
});

describe('the crowd on the field', () => {
  /**
   * The walk the caller hands in prices occupied squares like any other - it
   * maps the ground, not the crowd. Left to itself the planner would cheerfully
   * plan to stand on top of the fighter, and the plan would then be refused by
   * the very move code meant to run it.
   */
  it('never plans to stand where somebody already is', () => {
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [hero('a', 'Thorin', { x: 9, y: 5 }), hero('b', 'Vex', { x: 8, y: 5 })],
        [[scimitar]],
      ),
    );
    expect(plan.move).toBeDefined();
    expect(plan.move!.to).not.toEqual({ x: 8, y: 5 });
    expect(plan.move!.to).not.toEqual({ x: 9, y: 5 });
  });

  it('counts the fallen too, because the move code does', () => {
    // A body in the doorway is still refused by `moveSelected`, so a plan
    // that walked onto it could never be run.
    const plan = planTurn(
      setup(
        goblin({ x: 5, y: 5 }),
        [
          hero('down', 'Thorin', { x: 6, y: 5 }, { hp: 0 }),
          hero('up', 'Vex', { x: 7, y: 5 }),
        ],
        [[scimitar]],
      ),
    );
    expect(plan.targetId).toBe('up');
    expect(plan.move?.to).not.toEqual({ x: 6, y: 5 });
  });
});

describe('the ground the caller priced', () => {
  it('never routes anywhere the caller refused', () => {
    /*
      The wall of fire case, in miniature. The caller's own Dijkstra has
      already decided that the direct line costs more than going around; the
      planner must take that price rather than measuring the crow's distance,
      or a monster would happily plan a walk straight through the fire.
    */
    const self = goblin({ x: 5, y: 5 });
    const plan = planTurn({
      self,
      actors: [hero('a', 'Thorin', { x: 9, y: 5 })],
      options: [[scimitar]],
      budget: { base: 30, dash: 60 },
      // The row at y=5 is on fire: priced beyond anything, so unreachable.
      // Everything else is ordinary ground.
      priceOf: (at) => (at.y === 5 && at.x > 5 ? null : feetBetween(self.at!, at)),
      candidates: [
        { x: 6, y: 5 },
        { x: 7, y: 5 },
        { x: 8, y: 5 },
        { x: 8, y: 4 },
        { x: 8, y: 6 },
      ],
    });
    // It got adjacent, but around rather than through.
    expect(plan.targetId).toBe('a');
    expect(plan.move!.to.y).not.toBe(5);
  });

  it('runs for the door rather than standing still, when a wall is in the way', () => {
    /*
      The bug a browser probe found, in miniature.

      A goblin against the west wall of its room, with the party far to the
      west. Every square inside the room is the same straight-line distance
      from them - the wall is what is in the way, not the distance - so a
      planner measuring in straight lines concludes it cannot get closer and
      stands there for the entire fight. It has to measure by walking.
    */
    const self = goblin({ x: 43, y: 21 });
    const room: { x: number; y: number }[] = [];
    for (let x = 43; x <= 47; x++) for (let y = 19; y <= 23; y++) room.push({ x, y });

    // Walking distance to the party: out of the room's door at (47,21), then
    // the long way round. Inside the room, nearer the door is nearer them.
    const approach = (at: { x: number; y: number }) => 400 - (at.x - 43) * 5;

    const straightLine = planTurn({
      self,
      actors: [hero('a', 'Thorin', { x: 3, y: 14 })],
      options: [[scimitar]],
      budget: { base: 30, dash: 60 },
      priceOf: (at) => feetBetween(self.at!, at),
      candidates: room,
    });
    // Without the walk it gives up, which is the defect.
    expect(straightLine.move).toBeUndefined();
    expect(straightLine.reason).toMatch(/holds/);

    const walked = planTurn({
      self,
      actors: [hero('a', 'Thorin', { x: 3, y: 14 })],
      options: [[scimitar]],
      budget: { base: 30, dash: 60 },
      priceOf: (at) => feetBetween(self.at!, at),
      candidates: room,
      approach,
    });
    // With it, the goblin heads for the door.
    expect(walked.move).toBeDefined();
    expect(walked.move!.to.x).toBeGreaterThan(43);
    expect(walked.reason).toMatch(/toward Thorin/);
  });

  it('never treats an unreachable square as the best place to stand', () => {
    /*
      A square the party has no route to is infinitely far, not zero -
      otherwise a sealed alcove would look like the ideal place to stand.

      Here the party is east, but the square directly east is a dead end: the
      road round to them runs west. The walk knows; a straight line would not,
      and would march the goblin into the alcove.
    */
    const self = goblin({ x: 5, y: 5 });
    const distances: Record<string, number | null> = {
      '5,5': 100, // where it stands
      '6,5': null, // the sealed alcove, toward the party but going nowhere
      '4,5': 95, // the long way round, and genuinely closer
    };
    const plan = planTurn({
      self,
      actors: [hero('a', 'Thorin', { x: 40, y: 5 })],
      options: [[scimitar]],
      budget: { base: 30, dash: 60 },
      priceOf: () => 5,
      candidates: [
        { x: 6, y: 5 },
        { x: 4, y: 5 },
      ],
      approach: (at) => distances[`${at.x},${at.y}`] ?? null,
    });
    expect(plan.move!.to).toEqual({ x: 4, y: 5 });
  });

  it('cannot stand somewhere the walk never offered', () => {
    const self = goblin({ x: 5, y: 5 });
    const plan = planTurn({
      self,
      actors: [hero('a', 'Thorin', { x: 9, y: 5 })],
      options: [[scimitar]],
      budget: { base: 30, dash: 60 },
      priceOf: () => 5,
      // A walled-in goblin: the walk reaches nowhere at all.
      candidates: [],
    });
    expect(plan.move).toBeUndefined();
    expect(plan.strikes).toEqual([]);
  });
});

/*
  §147. A monster that has broken.

  The whole plan inverts: the same measurements read the other way round.
  What these pin is that it stops attacking - a fleeing creature that still
  swings on the way past is not fleeing - and that being cornered turns it
  back, which is what stops morale from turning every fight into a chase.
*/
describe('§242: a dazed one', () => {
  it('walks up and does not swing, and swings where it stands', () => {
    const me = goblin({ x: 5, y: 5 });
    const near = planTurn({ ...setup(me, [hero('a', 'Thorin', { x: 8, y: 5 })], [[scimitar]], { base: 30, dash: 30 }), oneThing: true });
    expect(near.move).toBeDefined();
    expect(near.strikes).toEqual([]);
    const beside = planTurn({ ...setup(me, [hero('a', 'Thorin', { x: 6, y: 5 })], [[scimitar]], { base: 30, dash: 30 }), oneThing: true });
    expect(beside.move).toBeUndefined();
    expect(beside.strikes).toEqual([scimitar]);
  });
});

describe('a broken monster', () => {
  const cornered = { base: 30, dash: 60 };

  it('runs away rather than closing', () => {
    const me = goblin({ x: 5, y: 5 });
    const foe = hero('a', 'Thorin', { x: 8, y: 5 });
    const held = planTurn(setup(me, [foe], [[scimitar]]));
    const broke = planTurn({ ...setup(me, [foe], [[scimitar]]), fleeing: true });

    // Standing still, the two disagree about which way is better.
    expect(held.move?.to.x ?? 5).toBeGreaterThanOrEqual(5);
    expect(broke.move).toBeDefined();
    expect(broke.move!.to.x).toBeLessThan(5);
    expect(broke.reason).toMatch(/broken and runs/);
  });

  it('does not swing on the way out', () => {
    const me = goblin({ x: 5, y: 5 });
    const foe = hero('a', 'Thorin', { x: 6, y: 5 });
    const broke = planTurn({ ...setup(me, [foe], [[scimitar]], cornered), fleeing: true });
    // A creature that still attacks while running is not running.
    expect(broke.strikes).toEqual([]);
    expect(broke.targetId).toBeUndefined();
  });

  it('turns and fights when there is nowhere better to be', () => {
    /*
      No movement left, so every candidate square is the one it stands on.
      Cornered is what stops morale making a chase of every fight, and it
      is the DMG's own rule.
    */
    const me = goblin({ x: 5, y: 5 });
    const foe = hero('a', 'Thorin', { x: 6, y: 5 });
    const stuck = planTurn({
      ...setup(me, [foe], [[scimitar]], { base: 0, dash: 0 }),
      fleeing: true,
    });
    expect(stuck.move).toBeUndefined();
    expect(stuck.reason).toMatch(/cornered/);
  });

  it('takes the Dash, because there is no attack to protect', () => {
    const me = goblin({ x: 5, y: 5 });
    const foe = hero('a', 'Thorin', { x: 6, y: 5 });
    const broke = planTurn({ ...setup(me, [foe], [[scimitar]]), fleeing: true });
    expect(broke.move).toBeDefined();
    // Running is exactly the case Rule 3 already allows a Dash for.
    expect(broke.move!.cost).toBeGreaterThan(0);
  });
});

/** §252 */
describe('a bonus action to go with it', () => {
  const me = goblin({ x: 5, y: 5 });
  const foe = hero('a', 'Thorin', { x: 8, y: 5 });
  const gaze = (at: { x: number; y: number }): CastPlan => ({
    ability: 'Gaze', label: 'Gaze', at, cost: 0, targetIds: ['a'], expected: {}, held: { a: 4 }, leaves: ['restrained'], bonus: true, kills: 0, dealt: 4,
  });

  it('is asked about from where the walk ends, and said', () => {
    const asked: Spot[] = [];
    const plan = planTurn({ ...setup(me, [foe], [[scimitar]]), bonusFrom: (spot) => { asked.push(spot); return gaze(spot.at); } });
    expect(asked).toEqual([{ at: plan.move!.to, cost: 0 }]);
    expect(plan.strikes).toEqual([scimitar]);
    expect(plan.extra).toMatchObject({ label: 'Gaze' });
    expect(plan.reason).toMatch(/ As a bonus action it uses Gaze on Thorin\. A failed save leaves them restrained\.$/);
  });

  it('is not for one that is running, or has one thing to do and has done it', () => {
    const bonusFrom = (spot: Spot) => gaze(spot.at);
    expect(planTurn({ ...setup(me, [foe], [[scimitar]]), bonusFrom, fleeing: true }).extra).toBeUndefined();
    expect(planTurn({ ...setup(me, [hero('a', 'Thorin', { x: 6, y: 5 })], [[scimitar]]), bonusFrom, oneThing: true }).extra).toBeUndefined();
  });

  it('weighs what a hold saves against what the swing does', () => {
    const near = hero('a', 'Thorin', { x: 6, y: 5 });
    const cast = (dealt: number): CastPlan => ({ ...gaze(me.at!), bonus: undefined, spellId: 'hold-person', label: 'Hold Person', leaves: ['paralyzed'], held: { a: dealt }, dealt });
    const worth = (dealt: number) => planTurn({ ...setup(me, [near], [[scimitar]]), castFrom: () => cast(dealt) });
    expect(worth(1).cast).toBeUndefined();
    expect(worth(9).cast).toMatchObject({ label: 'Hold Person' });
    expect(worth(9).reason).toBe('Casts Hold Person on Thorin. A failed save leaves them paralyzed.');
  });
});
