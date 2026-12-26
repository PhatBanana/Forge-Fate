import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant, sortCombatants } from './encounter';
import type { EncounterState, MonsterCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { dungeonFrom } from './engine/dungeon';
import { lightingOf, partyVisible } from './fightSight';
import { loadHouseRules } from './houseRules';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import { takeAct, turnFor, turnKey, whoActs } from './seatActs';
import type { Done } from './seatActs';
import { isActAsk, readTurn } from './seatTurn';
import type { Act } from './seatTurn';
import type { Build } from './types';

/**
 * §173. One open room. The one who is up stands at 5,5 with a goblin beside
 * them, an orc forty feet off and an ogre behind a wall.
 */
const sword = () => ({ ...fighter(), weapons: { mainHandId: 'longsword', magicBonus: {} } });
const mage = (hands: Partial<Build> = { weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false } }) => ({
  ...wizard(),
  ...hands,
  spellIds: ['fire-bolt', 'fireball', 'magic-missile', 'scorching-ray', 'hold-person', 'shield', 'jump'],
  preparedIds: ['fireball', 'magic-missile', 'scorching-ray', 'hold-person', 'shield', 'jump'],
});

function fight(
  first: 'c0' | 'c1',
  change: (enc: EncounterState) => EncounterState = (e) => e,
  fog = true,
): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: first === 'c0' ? 30 : 5 });
  enc = addCharacter(enc, 'c1', { initiative: first === 'c1' ? 30 : 4 });
  for (const id of ['goblin', 'orc', 'ogre']) enc = addMonster(enc, fixtureMonster(id), { rng: () => 0.5 });
  const [a, b, goblin, orc, ogre] = enc.combatants;
  for (const [c, x, y] of [
    [a, 5, 5],
    [b, 5, 4],
    [goblin, 6, 5],
    [orc, 13, 5],
    [ogre, 5, 12],
  ] as const) {
    enc = placeCombatant(enc, c.id, { x, y });
  }
  const wall = Object.fromEntries(Array.from({ length: 36 }, (_, x) => [`${x},9`, 'wall' as const]));
  enc = { ...enc, mapSize: 'small', mapRooms: 0, terrain: wall, ...(fog ? { fog } : {}) };
  return updateEncounter(rosterOf(sword(), mage()), change(nextTurn(enc).encounter));
}

function table(roster: Roster) {
  const view = viewOf(roster);
  const enc = view.encounter;
  const dungeon = dungeonFrom('x', 'small', 0, {
    rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }],
    corridors: [],
    doors: [],
    traps: [],
  });
  const sight = { dungeon, terrain: enc.terrain ?? {}, elevation: {} };
  const { litAt } = lightingOf(enc, dungeon);
  const field = { sight, litAt, houseRules: loadHouseRules(), visible: partyVisible(view, sight, dungeon, litAt) };
  const id = (label: string) =>
    enc.combatants.find((c) => (c.kind === 'monster' ? c.label === label : c.rosterId === label))!.id;
  return {
    view,
    id,
    turn: turnFor(view, field),
    act: (rosterId: string, act: Exclude<Act, { type: 'end' | 'react' }>, rng = () => 0.7) =>
      takeAct(view, field, { rosterId, act }, rng),
  };
}
const named = (enc: EncounterState, label: string) =>
  enc.combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.label === label)!;
const change = (label: string, to: Partial<MonsterCombatant>) => (enc: EncounterState) => ({
  ...enc,
  combatants: enc.combatants.map((c) => (c === named(enc, label) ? { ...c, ...to } : c)),
});
const done = (result: Done | { why: string }): Done => {
  if ('why' in result) throw new Error(result.why);
  return result;
};
const hurt = (roster: Roster, label: string) => {
  const c = named(activeEncounter(roster), label);
  return c.maxHp - c.hp;
};

describe('what the one who is up can do', () => {
  it('a sword reaches the goblin beside them and nobody further off', () => {
    const t = table(fight('c0'));
    expect(t.turn!.attacks).toEqual([{ id: '0', label: 'Longsword', targets: [t.id('Goblin')] }]);
  });

  it('§195: says how many slots are left at each level they have', () => {
    expect(table(fight('c1')).turn!.slots).toEqual([
      { level: 1, left: 4 },
      { level: 2, left: 3 },
      { level: 3, left: 3 },
      { level: 4, left: 3 },
      { level: 5, left: 1 },
    ]);
  });

  it('spells reach further, but not through a wall or to someone hiding', () => {
    const t = table(fight('c1'));
    const bolt = t.turn!.spells.find((s) => s.id === 'fire-bolt')!;
    expect(new Set(bolt.targets)).toEqual(new Set([t.id('Goblin'), t.id('Orc')]));
    for (const fog of [true, false]) {
      const sneaky = table(fight('c1', change('Orc', { hidden: 18 }), fog));
      expect(JSON.stringify(sneaky.turn)).not.toContain(sneaky.id('Orc'));
      expect(JSON.stringify(sneaky.turn)).not.toContain(sneaky.id('Ogre'));
    }
  });

  it('the spells the fight resolves, and the ground for one that has some', () => {
    const { spells } = table(fight('c1')).turn!;
    const ids = spells.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['fire-bolt', 'magic-missile', 'scorching-ray', 'hold-person', 'fireball']));
    expect(ids).not.toContain('shield');
    expect(spells.find((s) => s.id === 'fireball')).toMatchObject({
      targets: [],
      area: { shape: 'sphere', feet: 20, self: false, range: 150 },
    });
  });

  describe('§248: a spell the app has nothing for', () => {
    const cast = (spellId: string, targets: string[] = [], slot = 1): Act & { type: 'cast' } => ({ type: 'cast', spellId, slot, targets });

    it('is offered for whoever is in reach, the caster too', () => {
      const t = table(fight('c1'));
      const jump = t.turn!.spells.find((s) => s.id === 'jump')!;
      expect(jump).toMatchObject({ told: true, ways: [{ slot: 1, level: 1, picks: 3 }, { slot: 2 }, { slot: 3 }, { slot: 4 }, { slot: 5 }] });
      expect(new Set(jump.targets)).toEqual(new Set([t.id('c0'), t.id('c1'), t.id('Goblin')]));
      expect(readTurn(JSON.parse(JSON.stringify(t.turn)))!.spells).toEqual(t.turn!.spells);
    });

    it('takes the slot and the action, and says the DM has the rest', () => {
      const t = table(fight('c1'));
      const after = done(t.act('c1', cast('jump', [t.id('c0')], 2)));
      const { play } = after.roster.entries[1];
      expect(play.turn.action).toBe(true);
      expect([play.slotsSpent[0] ?? 0, play.slotsSpent[1]]).toEqual([0, 1]);
      expect(after.lines).toEqual([expect.stringMatching(/^Jump on .+: .*the DM settles it\.$/)]);
      expect(activeEncounter(after.roster).log!.map((l) => l.text).join('\n')).toMatch(/casts Jump[^]*the DM settles it|the DM settles it[^]*casts Jump/);
    });

    it('may name nobody, where one the app resolves may not', () => {
      const t = table(fight('c1'));
      expect(done(t.act('c1', cast('jump'))).lines[0]).toMatch(/^Jump: /);
      expect(isActAsk({ rosterId: 'c1', id: 'a', turn: 'k', act: cast('jump') })).toBe(true);
      expect(t.act('c1', cast('hold-person', [], 2))).toEqual({ why: 'Choose who it is for first.' });
      expect(t.act('c1', cast('jump', [t.id('Orc')]))).toEqual({ why: 'You cannot reach them with that from here.' });
    });

    it('holds the concentration of one that needs it', () => {
      const roster = fight('c1');
      const known = { ...roster.entries[1].build, spellIds: ['invisibility'], preparedIds: ['invisibility'] };
      const t = table({ ...roster, entries: roster.entries.map((e, i) => (i === 1 ? { ...e, build: known } : e)) });
      const after = done(t.act('c1', cast('invisibility', [t.id('c1')], 2)));
      expect(JSON.stringify(after.roster.entries[1].play.concentratingOn)).toMatch(/invisibility/i);
    });
  });

  it('a bigger slot is another way, with more darts', () => {
    const missile = table(fight('c1')).turn!.spells.find((s) => s.id === 'magic-missile')!;
    expect(missile.each).toBe(true);
    expect(missile.ways.slice(0, 2)).toEqual([
      { slot: 1, level: 1, picks: 3 },
      { slot: 2, level: 2, picks: 4 },
    ]);
  });

  it('says why, when their hands are too full to cast', () => {
    const roster = fight('c1');
    const armed = { ...roster.entries[1], build: mage({ weapons: { magicBonus: {}, mainHandId: 'quarterstaff' }, defenses: { ...wizard().defenses, shield: true } }) };
    const { spells, blocked } = table({ ...roster, entries: [roster.entries[0], armed] }).turn!;
    expect(spells).toEqual([]);
    expect(blocked!.find((b) => b.label === 'Fire Bolt')!.why).toMatch(/both hands are full/);
  });

  it('nothing once the action is spent, or while they are held or down', () => {
    const roster = fight('c0');
    const { play } = roster.entries[0];
    const spent = table(updatePlay(roster, 'c0', { ...play, turn: { ...play.turn, action: true } })).turn!;
    expect(spent.attacks).toEqual([]);
    expect(spent.left).toEqual({ action: false, bonus: true });
    const held = table(updatePlay(roster, 'c0', { ...play, conditions: ['paralyzed'] })).turn!;
    expect(held).toMatchObject({ held: 'Paralyzed', attacks: [], spells: [] });
    expect(table(updatePlay(roster, 'c0', { ...play, currentHp: 0 })).turn!.held).toBe('Down');
  });

  it('§186: says how far they can really go', () => {
    const roster = fight('c0');
    expect(table(roster).turn!.feet).toBe(30);
    const held = updatePlay(roster, 'c0', { ...roster.entries[0].play, conditions: ['restrained'] });
    expect(readTurn(JSON.parse(JSON.stringify(table(held).turn)))!.feet).toBe(0);
  });

  it('nobody’s on a monster’s turn, or before the fight', () => {
    const theirs = fight('c0', change('Goblin', { initiative: 40 })); // first now, and turn 0 is up
    expect(table(theirs).turn).toBeNull();
    expect(table(updateEncounter(fight('c0'), { ...activeEncounter(fight('c0')), round: 0, turnIndex: -1 })).turn).toBeNull();
  });
});

describe('§233: shooting', () => {
  const archer = (r: Roster): Roster => ({
    ...r,
    entries: r.entries.map((e) => (e.id === 'c0' ? { ...e, build: { ...e.build, weapons: { mainHandId: 'shortbow', magicBonus: {} } } } : e)),
  });
  const bow = (r: Roster) => table(archer(r)).turn!.attacks.find((a) => a.label === 'Shortbow')!;

  it('says an enemy is beside the archer, and nothing of one they do not know about', () => {
    expect(bow(fight('c0')).crowded).toBe(true);
    expect(bow(fight('c0', change('Goblin', { at: { x: 9, y: 5 } })))).not.toHaveProperty('crowded');
    // The word would give the ambush away.
    expect(bow(fight('c0', change('Goblin', { hidden: 25 })))).not.toHaveProperty('crowded');
  });

  it('offers whoever is past the normal range, and says which they are', () => {
    const t = bow(fight('c0', change('Orc', { at: { x: 23, y: 5 } }), false));
    expect(t.targets).toHaveLength(2);
    expect(t.far).toHaveLength(1);
    expect(t.targets).toContain(t.far![0]);
  });

  it('and so for a spell that rolls to hit, and not for one that does not', () => {
    const spells = table(fight('c1')).turn!.spells;
    expect(spells.find((s) => s.id === 'fire-bolt')!.crowded).toBe(true);
    expect(spells.find((s) => s.id === 'magic-missile')).not.toHaveProperty('crowded');
  });

  it('reads the same over the wire', () => {
    const { turn } = table(archer(fight('c0', change('Orc', { at: { x: 23, y: 5 } }), false)));
    expect(readTurn(JSON.parse(JSON.stringify(turn)))).toEqual(turn);
    expect(readTurn({ ...turn, attacks: [{ ...turn!.attacks[0], far: 'orc' }] })!.attacks).toEqual([]);
  });
});

describe('what goes to the players', () => {
  it('has no armour class, hit points, save bonus or unseen name in it', () => {
    const t = table(fight('c1'));
    const keys = new Set<string>();
    JSON.stringify(t.turn, (key, value) => (keys.add(key), value));
    for (const key of ['ac', 'hp', 'maxHp', 'chance', 'toHit', 'dc']) expect(keys).not.toContain(key);
    expect(JSON.stringify(t.turn)).not.toMatch(/Ogre/); // the one behind the wall
    expect(readTurn(JSON.parse(JSON.stringify(t.turn)))).toEqual(t.turn);
  });

  it('says what happened without the number it had to beat', () => {
    const t = table(fight('c0'));
    const hit = done(t.act('c0', { type: 'attack', attackId: '0', target: t.id('Goblin') }));
    expect(hit.lines).toHaveLength(1);
    expect(hit.lines[0]).toMatch(/^Basher — Longsword \d+: hit, \d+ slashing to Goblin\.$/);
    // The DM's own log still has it.
    expect(activeEncounter(hit.roster).log![0].text).toMatch(/vs AC/);
    const miss = done(t.act('c0', { type: 'attack', attackId: '0', target: t.id('Goblin') }, () => 0));
    expect(miss.lines).toEqual([expect.stringMatching(/misses Goblin\.$/)]);

    const m = table(fight('c1'));
    const held = done(m.act('c1', { type: 'cast', spellId: 'hold-person', slot: 2, targets: [m.id('Orc')] }, () => 0));
    expect(held.lines.join(' ')).toMatch(/Orc — fails the save, /);
    expect(held.lines.join(' ')).not.toMatch(/DC|\d+ vs/);
  });

  it('gives no reason why something shrugged a spell off', () => {
    // An ogre is a giant, so Hold Person passes it by. The log says why.
    const near = table(fight('c1', (e) => placeCombatant(e, named(e, 'Ogre').id, { x: 7, y: 7 })));
    const out = done(near.act('c1', { type: 'cast', spellId: 'hold-person', slot: 2, targets: [near.id('Ogre')] }));
    expect(out.lines.at(-1)).toBe('Ogre is unaffected.');
  });
});

describe('doing it', () => {
  it('an attack hurts them and spends the action', () => {
    const novice = fight('c0');
    novice.entries[0].build.classes = [{ classId: 'fighter', level: 1 }];
    const t = table(novice);
    const { roster } = done(t.act('c0', { type: 'attack', attackId: '0', target: t.id('Goblin') }));
    expect(hurt(roster, 'Goblin')).toBeGreaterThan(0);
    expect(roster.entries[0].play.turn.action).toBe(true);
    expect(table(roster).act('c0', { type: 'attack', attackId: '0', target: t.id('Goblin') })).toEqual({
      why: 'Your action is spent.',
    });
  });

  it('darts go where they are sent, and the slot asked for is the one spent', () => {
    const t = table(fight('c1'));
    const [goblin, orc] = [t.id('Goblin'), t.id('Orc')];
    const cast = { type: 'cast', spellId: 'magic-missile', slot: 2, targets: [goblin, orc, orc, orc] } as const;
    const { roster } = done(t.act('c1', { ...cast, targets: [...cast.targets] }, () => 0));
    // 1d4+1 a dart, all ones.
    expect([hurt(roster, 'Goblin'), hurt(roster, 'Orc')]).toEqual([2, 6]);
    expect(roster.entries[1].play.slotsSpent[1]).toBe(1);
    expect(roster.entries[1].play.slotsSpent[0] ?? 0).toBe(0);
    expect(roster.entries[1].play.turn.action).toBe(true);
  });

  it('a held spell is concentrated on', () => {
    const t = table(fight('c1'));
    const { roster } = done(
      t.act('c1', { type: 'cast', spellId: 'hold-person', slot: 2, targets: [t.id('Orc')] }, () => 0),
    );
    expect(roster.entries[1].play.concentratingOn).toBe('Hold Person');
    expect(named(activeEncounter(roster), 'Orc').conditions).toContain('paralyzed');
  });

  it('refuses what was not on the list, and never says a hidden thing is there', () => {
    const t = table(fight('c0', change('Goblin', { hidden: 20 })));
    const swing = (target: string) => t.act('c0', { type: 'attack', attackId: '0', target });
    expect(swing(t.id('Goblin'))).toHaveProperty('why');
    expect(swing(t.id('Goblin'))).toEqual(swing('made-up'));
    expect(swing(t.id('Ogre'))).toEqual(swing('made-up'));
    expect(t.act('c0', { type: 'attack', attackId: '7', target: t.id('Goblin') })).toHaveProperty('why');

    const m = table(fight('c1'));
    const orc = m.id('Orc');
    const cast = (spellId: string, slot: number | 'pact', targets: string[]) =>
      m.act('c1', { type: 'cast', spellId, slot, targets });
    expect(cast('fireball', 3, [orc])).toHaveProperty('why'); // it is put on the ground, not on somebody
    expect(cast('magic-missile', 'pact', [orc, orc, orc])).toEqual({ why: 'You have no slot like that left.' });
    expect(cast('magic-missile', 1, [orc])).toHaveProperty('why');
    expect(cast('hold-person', 2, [orc, orc])).toHaveProperty('why');
  });
});

/** §176: a spell put on the ground. */
describe('laying ground', () => {
  const lay = (t: ReturnType<typeof table>, spellId: string, slot: number, at?: { x: number; y: number }, toward?: { x: number; y: number }) =>
    t.act('c1', { type: 'place', spellId, slot, ...(at ? { at } : {}), ...(toward ? { toward } : {}) }, () => 0);

  it('burns whoever is standing there, friend or foe, for one slot and one action', () => {
    const t = table(fight('c1'));
    const { roster, lines } = done(lay(t, 'fireball', 3, { x: 7, y: 5 })); // 20 ft: 3..11
    expect(hurt(roster, 'Goblin')).toBeGreaterThan(0);
    expect(hurt(roster, 'Orc')).toBe(0);
    expect(roster.entries[0].play.currentHp).not.toBeNull(); // Basher, at 5,5
    expect(roster.entries[1].play.slotsSpent[2]).toBe(1);
    expect(roster.entries[1].play.turn.action).toBe(true);
    expect(lines.join(' ')).toMatch(/Goblin — fails the save, takes \d+/);
    expect(lines.join(' ')).not.toMatch(/DC|\d+ vs/);
  });

  it('finds somebody hiding in it, and tells the player no more than an empty room would', () => {
    const at = { x: 13, y: 5 };
    const hiding = table(fight('c1', change('Orc', { hidden: 18 })));
    const found = done(lay(hiding, 'fireball', 3, at));
    expect(hurt(found.roster, 'Orc')).toBeGreaterThan(0);
    expect(activeEncounter(found.roster).log!.some((l) => /Orc/.test(l.text))).toBe(true);
    const empty = table(fight('c1', (e) => placeCombatant(e, named(e, 'Orc').id, { x: 30, y: 20 })));
    expect(done(lay(empty, 'fireball', 3, at)).lines).toEqual(found.lines);
  });

  it('is not put past a wall, off the known map, or nowhere', () => {
    const t = table(fight('c1'));
    expect(lay(t, 'fireball', 3, { x: 5, y: 12 })).toHaveProperty('why');
    expect(lay(t, 'fireball', 3)).toEqual({ why: 'Point it somewhere first.' });
    expect(lay(t, 'fire-bolt', 0, { x: 6, y: 5 })).toHaveProperty('why');
    expect(lay(t, 'fireball', 9, { x: 7, y: 5 })).toEqual({ why: 'You have no slot like that left.' });
  });

  it('a cone starts at the caster, wherever the ask says, and leaves them out of it', () => {
    const roster = fight('c1');
    const build = { ...mage(), spellIds: ['burning-hands'], preparedIds: ['burning-hands'] };
    const t = table({ ...roster, entries: [roster.entries[0], { ...roster.entries[1], build }] });
    expect(lay(t, 'burning-hands', 1)).toEqual({ why: 'Point it somewhere first.' });
    const out = done(lay(t, 'burning-hands', 1, { x: 30, y: 20 }, { x: 6, y: 5 }));
    expect(hurt(out.roster, 'Goblin')).toBeGreaterThan(0);
    expect(out.roster.entries[1].play.currentHp).toBeNull();
  });

  it('§264: a Thunderwave throws back whoever fails, and only them', () => {
    const roster = fight('c1');
    const build = { ...mage(), spellIds: ['thunderwave'], preparedIds: ['thunderwave'] };
    const big = { ...roster, entries: [roster.entries[0], { ...roster.entries[1], build }] };
    const from = activeEncounter(big).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!.at!;
    const start = { x: from.x + 1, y: from.y };
    const enc = activeEncounter(big);
    const there = enc.combatants.find((c) => c.at && c.at.x === start.x && c.at.y === start.y);
    const stood = updateEncounter(big, placeCombatant(
      placeCombatant(there ? placeCombatant(enc, there.id, { x: 30, y: 20 }) : enc, named(enc, 'Ogre').id, start), named(enc, 'Goblin').id, { x: 30, y: 21 }));
    // A cube in front of them, touching them.
    const cast = (rng: () => number) => done(table(stood).act('c1', { type: 'place', spellId: 'thunderwave', slot: 1, at: { x: from.x + 1, y: from.y - 1 } }, rng));
    const thrown = cast(() => 0);
    expect(named(activeEncounter(thrown.roster), 'Ogre').at).toEqual({ x: start.x + 2, y: start.y });
    expect(thrown.lines.join(' ')).toMatch(/is pushed back 10 feet/);
    expect(named(activeEncounter(cast(() => 0.999).roster), 'Ogre').at).toEqual(start);
  });
});

/** §176: the swings an Attack action has in it. */
describe('Extra Attack', () => {
  const veteran = (weapon = 'longsword') => {
    const roster = fight('c0', change('Goblin', { hp: 90, maxHp: 90 }));
    const build = { ...sword(), classes: [{ classId: 'fighter' as const, level: 5 }], weapons: { mainHandId: weapon, magicBonus: {} } };
    return table({ ...roster, entries: [{ ...roster.entries[0], build }, roster.entries[1]] });
  };
  const swing = (t: ReturnType<typeof table>) =>
    t.act('c0', { type: 'attack', attackId: '0', target: t.id('Goblin') });

  it('is a second swing and not a third', () => {
    const once = table(done(swing(veteran())).roster);
    expect(once.turn).toMatchObject({ left: { action: false }, swings: 1 });
    expect(once.turn!.attacks).toHaveLength(1);
    // The rest of what an action buys went with the first. A grab is a swing.
    expect(once.turn!.deeds.filter((d) => !d.bonus).map((d) => d.id)).toEqual(['grapple', 'shove', 'trip']);
    const twice = table(done(swing(once)).roster);
    expect(twice.turn!.attacks).toEqual([]);
    expect(swing(twice)).toEqual({ why: 'Your action is spent.' });
  });

  it('gives a crossbow one shot all the same', () => {
    const shot = table(done(swing(veteran('light-crossbow'))).roster);
    expect(shot.turn!.swings).toBe(1);
    expect(shot.turn!.attacks).toEqual([]);
  });
});

describe('everything else an action goes on', () => {
  const deed = (t: ReturnType<typeof table>, what: Extract<Act, { type: 'deed' }>['deed'], more = {}, rng = () => 0.7) =>
    t.act('c0', { type: 'deed', deed: what, ...more }, rng);
  const rogue = (roster: Roster) => ({
    ...roster,
    entries: [{ ...roster.entries[0], build: { ...sword(), classes: [{ classId: 'rogue' as const, level: 2 }] } }, roster.entries[1]],
  });
  const alone = (e: EncounterState) => ({ ...e, combatants: e.combatants.map((c) => (c.kind === 'monster' ? { ...c, at: { x: 5, y: 12 } } : c)) });

  it('costs the action and leaves what the DM’s menu would', () => {
    const t = table(fight('c0'));
    const turnOf = (d: Parameters<typeof deed>[1]) => done(deed(t, d)).roster.entries[0].play.turn;
    expect(turnOf('dash')).toMatchObject({ action: true, dashes: 1 });
    expect(turnOf('dodge')).toMatchObject({ action: true, stance: 'dodge' });
    expect(turnOf('disengage')).toMatchObject({ action: true, stance: 'disengage' });
    expect(turnOf('ready')).toMatchObject({ action: true, stance: 'ready' });
    expect(deed(t, 'dash', { bonus: true })).toHaveProperty('why');
  });

  it('a rogue does three of them with the bonus action, and can dodge as well', () => {
    const t = table(rogue(fight('c0', alone)));
    expect(t.turn!.deeds.filter((d) => d.bonus).map((d) => d.id)).toEqual(['dash', 'disengage', 'hide']);
    const dodging = table(done(deed(t, 'dodge')).roster);
    const { turn } = done(deed(dodging, 'disengage', { bonus: true })).roster.entries[0].play;
    expect(turn).toMatchObject({ action: true, bonusAction: true, stance: 'dodge', disengaged: true });
  });

  it('nobody hides from what is looking at them, and an unseen watcher is not given away', () => {
    const seen = table(fight('c0')).turn!;
    expect(seen.deeds.map((d) => d.id)).not.toContain('hide');
    expect(seen.blocked!.find((b) => b.label === 'Hide')!.why).toMatch(/can see you/);
    const lurking = table(fight('c0', (e) => ({ ...e, combatants: e.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 25 } : c)) })));
    expect(lurking.turn!.deeds.map((d) => d.id)).toContain('hide');
    const t = table(fight('c0', alone));
    const { roster, lines } = done(deed(t, 'hide'));
    expect(activeEncounter(roster).combatants[0].hidden).toBeGreaterThan(0);
    expect(lines).toEqual([expect.stringMatching(/hides — Stealth \d+/)]);
  });

  it('Help gives the next ally’s first swing advantage, once', () => {
    const t = table(fight('c0'));
    expect(t.turn!.deeds.find((d) => d.id === 'help')!.targets).toEqual([t.id('Goblin')]);
    expect(deed(t, 'help', { target: t.id('Orc') })).toHaveProperty('why');
    const { roster } = done(deed(t, 'help', { target: t.id('Goblin') }));
    const next = nextTurn(activeEncounter(roster)).encounter; // whoever is up, the wizard's ray is what counts
    const wizardUp = { ...next, turnIndex: sortCombatants(next.combatants).findIndex((c) => c.kind === 'character' && c.rosterId === 'c1') };
    const w = table(updateEncounter(roster, wizardUp));
    const goblin = w.id('Goblin');
    const cast = done(w.act('c1', { type: 'cast', spellId: 'scorching-ray', slot: 2, targets: [goblin, goblin, goblin] }, () => 0));
    const helped = activeEncounter(cast.roster).log!.filter((l) => /an ally is helping/.test(l.text));
    expect(helped).toHaveLength(1);
    expect(cast.roster.entries[0].play.turn.helping).toBeUndefined();
  });

  it('getting up costs feet and not the action', () => {
    const roster = fight('c0');
    const t = table(updatePlay(roster, 'c0', { ...roster.entries[0].play, conditions: ['prone'] }));
    expect(t.turn!.deeds[0]).toEqual({ id: 'stand', label: 'Stand up', free: true });
    const { play } = done(deed(t, 'stand')).roster.entries[0];
    expect(play.conditions).toEqual([]);
    expect(play.turn).toMatchObject({ action: false, moved: 15 });
  });
});

/** §180: hands on somebody. */
describe('§208: held in a web', () => {
  it('offers the way out, says how it went with no number in it, and spends the action', () => {
    const start = fight('c0');
    const me = activeEncounter(start).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c0')!;
    const stuck = updateEncounter(
      updatePlay(start, 'c0', { ...start.entries[0].play, conditions: ['restrained'] }),
      { ...activeEncounter(start), afflictions: [{
        id: 'a1', on: me.id, by: 'gone', label: 'Web', conditions: ['restrained'],
        save: { ability: 'dex', dc: 15, spell: true }, passes: 0, fails: 0, tear: 'str',
      }] },
    );
    const t = table(stuck);
    expect(t.turn!.deeds).toContainEqual({ id: 'tear', label: 'Break free of Web' });
    const act = (rng: () => number) => done(t.act('c0', { type: 'deed', deed: 'tear' }, rng));
    const out = act(() => 0.95);
    expect(out.lines).toEqual(['Basher breaks free of Web.']);
    expect(out.roster.entries[0].play).toMatchObject({ conditions: [], turn: { action: true } });
    const not = act(() => 0);
    expect(not.lines).toEqual(['Basher cannot break free of Web.']);
    expect(table(not.roster).turn!.deeds.some((d) => d.id === 'tear')).toBe(false);
  });
});

describe('§209: a spider’s web, cut', () => {
  const web = { ac: 10, hp: 5, immune: ['bludgeoning'], vulnerable: ['fire'] };
  const stuck = (who: 'c0' | 'c1', up: 'c0' | 'c1' = 'c0') => {
    const start = fight(up);
    const on = activeEncounter(start).combatants.find((c) => c.kind === 'character' && c.rosterId === who)!.id;
    const { play } = start.entries.find((e) => e.id === who)!;
    return updateEncounter(updatePlay(start, who, { ...play, conditions: ['restrained'] }), {
      ...activeEncounter(start), afflictions: [{
        id: 'a1', on, by: 'gone', label: 'Web', conditions: ['restrained'],
        save: { ability: 'dex', dc: 13, spell: false }, passes: 0, fails: 0, web,
      }],
    });
  };
  const cut = (t: ReturnType<typeof table>, target: string, rng: () => number) =>
    t.act('c0', { type: 'deed', deed: 'cut', target }, rng);

  it('offers their own and a friend’s, says how it went with no number in it, and takes a swing', () => {
    for (const who of ['c0', 'c1'] as const) {
      const t = table(stuck(who));
      expect(t.turn!.deeds).toContainEqual({ id: 'cut', label: 'Cut a web', targets: [t.id(who)] });
      const whose = who === 'c0' ? '' : ' holding Ünwyn';
      const out = done(cut(t, t.id(who), () => 0.9));
      expect(out.lines).toEqual([`Basher cuts through the Web${whose}.`]);
      expect(out.roster.entries.find((e) => e.id === who)!.play.conditions).toEqual([]);
      expect(out.roster.entries[0].play.turn).toMatchObject({ action: true, swings: 1 });
      expect(done(cut(t, t.id(who), () => 0)).lines).toEqual([`Basher swings and does nothing to the Web${whose}.`]);
      expect(cut(t, t.id('Goblin'), () => 0.9)).toEqual({ why: 'You cannot reach them from here.' });
    }
  });

  it('§232: is offered with a cantrip too, and says which', () => {
    const r = stuck('c0');
    Object.assign(r.entries[0].build, { classes: [{ classId: 'wizard', level: 1 }], spellIds: ['fire-bolt'], weapons: { magicBonus: {} }, defenses: wizard().defenses });
    const t = table(r);
    expect(t.turn!.deeds).toContainEqual({ id: 'burn', label: 'Blast a web with Fire Bolt', targets: [t.id('c0')] });
    const out = done(t.act('c0', { type: 'deed', deed: 'burn', target: t.id('c0') }, () => 0.9));
    expect(out.lines).toEqual(['Basher casts Fire Bolt and destroys the Web.']);
    expect(out.roster.entries[0].play.turn.action).toBe(true);
  });

  it('says why somebody with nothing sharp is not offered it', () => {
    const { turn } = table(stuck('c1', 'c1'));
    expect(turn!.deeds.some((d) => d.id === 'cut')).toBe(false);
    expect(turn!.blocked).toContainEqual({ label: 'Cut a web', why: 'you have no weapon in hand that would hurt it' });
  });
});

describe('§210: on fire', () => {
  it('is put out by whoever is beside them, for an action', () => {
    const start = fight('c0');
    const on = activeEncounter(start).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!.id;
    const t = table(updateEncounter(start, { ...activeEncounter(start), afflictions: [{
      id: 'a1', on, by: 'gone', label: 'Touch', conditions: [], save: { ability: 'con', dc: 0, spell: false },
      passes: 0, fails: 0, harms: { dice: '1d10', type: 'fire', at: 'start' }, douse: 'anyone',
    }] }));
    expect(t.turn!.deeds).toContainEqual({ id: 'douse', label: 'Put out the fire', targets: [on] });
    const out = done(t.act('c0', { type: 'deed', deed: 'douse', target: on }));
    expect(out.lines).toEqual(['Basher puts out the fire on Ünwyn.']);
    expect(activeEncounter(out.roster).afflictions).toBeUndefined();
    expect(out.roster.entries[0].play.turn.action).toBe(true);
    expect(table(out.roster).turn!.deeds.some((d) => d.id === 'douse')).toBe(false);
  });
});

describe('§231: somebody dying', () => {
  const down = (mine: Partial<Build> = {}, saves = { successes: 1, failures: 2 }) => {
    const r = fight('c0');
    Object.assign(r.entries[0].build, mine);
    const { play } = r.entries[1];
    return updatePlay(r, 'c1', { ...play, currentHp: 0, deathSaves: saves });
  };
  const act = (r: Roster, rng?: () => number) => {
    const t = table(r);
    expect(t.turn!.deeds).toContainEqual({ id: 'steady', label: 'Steady the dying', targets: [t.id('c1')] });
    return done(t.act('c0', { type: 'deed', deed: 'steady', target: t.id('c1') }, rng));
  };
  const log = (r: Roster) => activeEncounter(r).log![0].text;

  it('is steadied on a Medicine check, and the action goes either way', () => {
    const good = act(down(), () => 0.9);
    expect(good.lines).toEqual(['Basher steadies Ünwyn, who is stable.']);
    expect(good.roster.entries[1].play.deathSaves).toEqual({ successes: 3, failures: 0 });
    expect(log(good.roster)).toMatch(/Medicine \d+ vs DC 10: stable/);
    const bad = act(down(), () => 0);
    expect(bad.lines).toEqual(['Basher cannot steady Ünwyn.']);
    expect(bad.roster.entries[1].play.deathSaves).toEqual({ successes: 1, failures: 2 });
    for (const out of [good, bad]) {
      expect(out.roster.entries[0].play.turn.action).toBe(true);
      expect(table(out.roster).turn!.deeds.some((d) => d.id === 'steady')).toBe(false);
    }
  });

  it('needs no roll with a kit, or with the cantrip', () => {
    expect(log(act(down({ gear: [{ gearId: 'healers-kit', quantity: 1 }] }), () => 0).roster)).toBe("Basher steadies Ünwyn with a healer's kit: stable.");
    const cleric: Partial<Build> = { classes: [{ classId: 'cleric', level: 1 }], spellIds: ['spare-the-dying'], weapons: { magicBonus: {} }, defenses: { ...fighter().defenses, shield: false } };
    const cast = act(down(cleric), () => 0).roster;
    expect(log(cast)).toBe('Basher casts Spare the Dying on Ünwyn: stable.');
    expect(cast.entries[0].play.turn.action).toBe(true);
  });

  it('is not offered for the stable, the dead, or from across the room', () => {
    const offered = (r: Roster) => table(r).turn!.deeds.some((d) => d.id === 'steady');
    expect(offered(down({}, { successes: 3, failures: 0 }))).toBe(false);
    expect(offered(down({}, { successes: 0, failures: 3 }))).toBe(false);
    const r = down();
    const far = placeCombatant(activeEncounter(r), table(r).id('c1'), { x: 5, y: 8 });
    expect(offered(updateEncounter(r, far))).toBe(false);
    const wise: Partial<Build> = { ruleset: '2024', classes: [{ classId: 'cleric', level: 1 }], spellIds: ['spare-the-dying'], weapons: { magicBonus: {} }, defenses: { ...fighter().defenses, shield: false } };
    const reach = down(wise);
    expect(offered(updateEncounter(reach, placeCombatant(activeEncounter(reach), table(reach).id('c1'), { x: 5, y: 8 })))).toBe(true);
  });
});

describe('grappling and shoving', () => {
  const wins = (): (() => number) => { let n = 0; return () => (n++ % 2 ? 0.05 : 0.95); };
  const deed = (t: ReturnType<typeof table>, what: Extract<Act, { type: 'deed' }>['deed'], target?: string, rng = wins()) =>
    t.act('c0', { type: 'deed', deed: what, ...(target ? { target } : {}) }, rng);
  const ids = (t: ReturnType<typeof table>) => t.turn!.deeds.map((d) => d.id);

  it('takes hold, says so with no number in it, and leaves the second swing', () => {
    const roster = fight('c0');
    roster.entries[0].build.classes = [{ classId: 'fighter', level: 5 }];
    const t = table(roster);
    const held = done(deed(t, 'grapple', t.id('Goblin')));
    expect(held.lines).toEqual(['Basher has hold of Goblin.']);
    expect(named(activeEncounter(held.roster), 'Goblin').conditions).toContain('grappled');
    const next = table(held.roster);
    expect(next.turn).toMatchObject({ left: { action: false }, swings: 1 });
    expect(next.turn!.attacks).toHaveLength(1);
    // One hold at a time, and letting go of it costs nothing.
    expect(ids(next)).toEqual(['release', 'shove', 'trip']);
    const loose = done(deed(next, 'release'));
    expect(named(activeEncounter(loose.roster), 'Goblin').conditions).not.toContain('grappled');
    expect(loose.roster.entries[0].play.turn.swings).toBe(1);
  });

  it('shoves them a square and says where they went, and knocks them down', () => {
    const t = table(fight('c0'));
    const back = done(deed(t, 'shove', t.id('Goblin')));
    expect(named(activeEncounter(back.roster), 'Goblin').at).toEqual({ x: 7, y: 5 });
    expect(back.events).toEqual([expect.objectContaining({ kind: 'walk', slide: true })]);
    expect(back.lines).toEqual(['Basher shoves Goblin back five feet.']);
    const down = done(deed(t, 'trip', t.id('Goblin')));
    expect(named(activeEncounter(down.roster), 'Goblin').conditions).toContain('prone');
    const again = table(updatePlay(down.roster, 'c0', { ...down.roster.entries[0].play, turn: fight('c0').entries[0].play.turn }));
    expect(ids(again)).not.toContain('trip');
    const firm = done(deed(t, 'shove', t.id('Goblin'), () => 0.5));
    expect(firm.lines[0]).not.toMatch(/\d/);
  });

  it('is not offered on what is too big, out of reach or unseen, and needs a hand', () => {
    const beside = fight('c0', (e) => placeCombatant(e, named(e, 'Ogre').id, { x: 4, y: 5 }));
    const targets = (r: Roster) => table(r).turn!.deeds.find((d) => d.id === 'shove')!.targets;
    const ogre = table(beside).id('Ogre');
    expect(targets(beside)).toContain(ogre); // one size up
    beside.entries[0].build.raceId = 'halfling-lightfoot';
    expect(targets(beside)).not.toContain(ogre); // two
    expect(targets(beside)).not.toContain(table(beside).id('Orc'));
    const lurking = table(fight('c0', change('Goblin', { hidden: 20 })));
    expect(ids(lurking)).not.toContain('shove');
    expect(deed(lurking, 'shove', lurking.id('Goblin'))).toHaveProperty('why');
    const roster = fight('c0');
    roster.entries[0].build.weapons = { mainHandId: 'greatsword', magicBonus: {} };
    // §234: two hands to swing it, and one to hold it.
    expect(ids(table(roster))).toContain('grapple');
    roster.entries[0].build.weapons = { mainHandId: 'shortsword', offHandId: 'dagger', magicBonus: {} };
    const full = table(roster);
    expect(ids(full)).toContain('shove');
    expect(ids(full)).not.toContain('grapple');
    expect(full.turn!.blocked!.find((b) => b.label === 'Grapple')!.why).toMatch(/hands are full/);
  });
});

/** §180: something out of the pack. */
describe('potions', () => {
  const stocked = (ruleset: '2014' | '2024' = '2014', more = {}) => {
    const roster = fight('c0');
    roster.entries[0].build = {
      ...roster.entries[0].build,
      ruleset,
      items: [
        { itemId: 'cloak-of-protection', attuned: false },
        { itemId: 'potion-of-healing', quantity: 2, attuned: false },
        { itemId: 'potion-of-climbing', attuned: false },
        { itemId: 'oil-of-sharpness', attuned: false },
      ],
    };
    roster.entries[1].play = { ...roster.entries[1].play, currentHp: 0, ...more };
    return roster;
  };
  const use = (t: ReturnType<typeof table>, itemId: string, target: string) => t.act('c0', { type: 'use', itemId, target }, () => 0);

  it('brings up somebody who is down beside them, for one potion and the action', () => {
    const t = table(stocked());
    expect(t.turn!.items).toEqual([
      { id: 'potion-of-healing', label: 'Potion of Healing', count: 2, targets: [t.id('c0'), t.id('c1')] },
      { id: 'potion-of-climbing', label: 'Potion of Climbing', count: 1, targets: [t.id('c0'), t.id('c1')] },
    ]);
    const { roster, lines } = done(use(t, 'potion-of-healing', t.id('c1')));
    expect(roster.entries[1].play.currentHp).toBe(4); // 2d4+2, all ones
    expect(roster.entries[0].build.items![1]).toMatchObject({ quantity: 1 });
    expect(roster.entries[0].play.turn).toMatchObject({ action: true, bonusAction: false });
    expect(lines[0]).toMatch(/^Basher gives .+ Potion of Healing: 4 back\.$/);
    expect(table(roster).turn!.items).toEqual([]);
  });

  it('is a bonus action in 2024, and one the app cannot track says what it does', () => {
    const t = table(stocked('2024'));
    expect(t.turn!.items[0].bonus).toBe(true);
    const { roster, lines } = done(use(t, 'potion-of-climbing', t.id('c0')));
    expect(roster.entries[0].play.turn).toMatchObject({ action: false, bonusAction: true });
    expect(roster.entries[0].build.items!.map((i) => i.itemId)).not.toContain('potion-of-climbing');
    expect(lines[0]).toMatch(/drinks Potion of Climbing: A climbing speed/);
  });

  it('not for the dead, for a monster, or out of nowhere', () => {
    const t = table(stocked('2014', { deathSaves: { successes: 0, failures: 3 } }));
    expect(t.turn!.items[0].targets).toEqual([t.id('c0')]);
    for (const [item, who] of [['potion-of-healing', 'c1'], ['potion-of-healing', 'Goblin'], ['oil-of-sharpness', 'c0'], ['potion-of-flying', 'c0']]) {
      expect(use(t, item, t.id(who))).toHaveProperty('why');
    }
  });
});

/** §180: spells pointed at several who have to be close together. */
describe('each creature you choose', () => {
  const casting = (ids: string[], level = 5, ruleset: '2014' | '2024' = '2014', classId: 'wizard' | 'bard' = 'wizard') => {
    const roster = fight('c1');
    const build = { ...mage(), ruleset, classes: [{ classId, level }], spellIds: ids, preparedIds: ids };
    return table({ ...roster, entries: [roster.entries[0], { ...roster.entries[1], build }] });
  };

  it('two within five feet of each other for Acid Splash', () => {
    const t = casting(['acid-splash']);
    expect(t.turn!.spells[0]).toMatchObject({ near: 5, ways: [{ picks: 2 }] });
    const cast = (...targets: string[]) => t.act('c1', { type: 'cast', spellId: 'acid-splash', slot: 0, targets });
    expect(cast(t.id('Goblin'), t.id('Orc'))).toEqual({ why: 'The others have to be within 5 feet of the first.' });
    expect(done(cast(t.id('Goblin'))).lines.join(' ')).toMatch(/Goblin/);
  });

  it('a bolt and three that leap thirty feet for Chain Lightning, one more a slot above', () => {
    const t = casting(['chain-lightning'], 13);
    expect(t.turn!.spells[0]).toMatchObject({ near: 30, ways: [{ level: 6, picks: 4 }, { level: 7, picks: 5 }] });
  });

  it('as many as there are for Compulsion', () => {
    const t = casting(['compulsion'], 7, '2024', 'bard');
    const [spell] = t.turn!.spells;
    expect(spell.targets.length).toBeGreaterThan(0);
    expect(spell.ways[0].picks).toBe(spell.targets.length);
  });

  it('and a wall is the DM’s to lay, said rather than left out', () => {
    const { spells, blocked } = casting(['wall-of-ice'], 11).turn!;
    expect(spells).toEqual([]);
    expect(blocked).toContainEqual({ label: 'Wall of Ice', why: 'the DM has to lay this one out' });
  });
});

describe('whose act it is', () => {
  const roster = fight('c0');
  const view = viewOf(roster);
  const ask = (over = {}) => ({ rosterId: 'c0', id: 'a', turn: turnKey(view), act: { type: 'end' } as const, ...over });

  it('is only the character who is up, on this turn, while the DM allows it', () => {
    expect(whoActs(view, ask(), true)).toHaveProperty('me');
    expect(whoActs(view, ask({ rosterId: 'c1' }), true)).toEqual({ why: 'It is not your turn.' });
    expect(whoActs(view, ask({ turn: '0:x' }), true)).toEqual({ why: 'That turn is over.' });
    expect(whoActs(view, ask(), false)).toHaveProperty('why');
  });

  it('and only when it is shaped like one', () => {
    const good = { rosterId: 'c0', id: 'a', turn: '1:x', act: { type: 'attack', attackId: '0', target: 'm' } };
    expect(isActAsk(good)).toBe(true);
    for (const act of [
      null,
      { type: 'win' },
      { type: 'attack', attackId: 0, target: 'm' },
      { type: 'cast', spellId: 'x', slot: 'all', targets: ['m'] },
      { type: 'cast', spellId: 'x', slot: 1, targets: Array(101).fill('m') },
      { type: 'place', spellId: 'x', slot: 1, at: { x: 1.5, y: 2 } },
      { type: 'place', spellId: 'x', slot: 1, at: '1,2' },
      { type: 'deed', deed: 'win' },
      { type: 'use', itemId: 'potion-of-healing' },
    ]) {
      expect(isActAsk({ ...good, act })).toBe(false);
    }
    expect(isActAsk({ ...good, id: undefined })).toBe(false);
  });
});

/** §183: a Barbarian in the wizard's place. */
describe('Rage', () => {
  const barbarian = (play = {}, armorId = 'none', ruleset: Build['ruleset'] = '2024') => {
    const roster = fight('c1');
    const was = mage();
    const build: Build = { ...was, ruleset, classes: [{ classId: 'barbarian', level: 5 }], defenses: { ...was.defenses, armorId } };
    return {
      ...roster,
      entries: roster.entries.map((e) => (e.id === 'c1' ? { ...e, build, play: { ...e.play, ...play } } : e)),
    };
  };
  const playOf = (roster: Roster) => roster.entries.find((e) => e.id === 'c1')!.play;
  const ids = (roster: Roster) => table(roster).turn!.deeds.map((d) => d.id);

  it('takes the bonus action and a use', () => {
    const t = table(barbarian());
    const after = done(t.act('c1', { type: 'deed', deed: 'rage', bonus: true })).roster;
    expect(playOf(after)).toMatchObject({ rage: { rounds: 100 }, resourcesSpent: { 'barbarian:rage': 1 } });
    expect(playOf(after).turn.bonusAction).toBe(true);
  });

  it('is kept with a bonus action, on a 2024 turn that has not attacked', () => {
    const on = { rage: { rounds: 50 } };
    expect(ids(barbarian(on))).toContain('keep-rage');
    expect(ids(barbarian(on))).not.toContain('rage');
    expect(ids(barbarian(on, 'none', '2014'))).not.toContain('keep-rage');
    const kept = done(table(barbarian(on)).act('c1', { type: 'deed', deed: 'keep-rage', bonus: true })).roster;
    expect(playOf(kept).turn).toMatchObject({ pressed: true, bonusAction: true });
  });

  it('says why not, in heavy armor', () => {
    expect(ids(barbarian({}, 'plate'))).not.toContain('rage');
    expect(table(barbarian({}, 'plate')).turn!.blocked).toContainEqual({ label: 'Rage', why: 'not in heavy armor' });
  });
});

/** §235: and a Paladin in it. */
describe('Divine Smite from a seat', () => {
  it.each(['2014', '2024'] as const)('is offered by slot on a hit in %s, and the ask does it', (ruleset) => {
    const roster = fight('c1', change('Goblin', { hp: 90, maxHp: 90, at: { x: 5, y: 3 } }));
    const build: Build = { ...mage(), ruleset, classes: [{ classId: 'paladin', level: 5 }], weapons: { mainHandId: 'longsword', magicBonus: {} } };
    const armed = { ...roster, entries: roster.entries.map((e) => (e.id === 'c1' ? { ...e, build } : e)) };
    const t = table(armed);
    const hit = table(done(t.act('c1', { type: 'attack', attackId: '0', target: t.id('Goblin') })).roster);
    const bonus = ruleset === '2024' ? { bonus: true as const } : {};
    const offer = readTurn(JSON.parse(JSON.stringify(hit.turn)))!.deeds.find((d) => d.id === 'divine-2');
    expect(offer).toMatchObject({ label: 'Divine Smite 3d8', ...bonus });
    const after = done(hit.act('c1', { type: 'deed', deed: 'divine-2', ...bonus }));
    expect(after.lines[0]).toMatch(/Divine Smite: \d+ radiant to Goblin/);
    expect(table(after.roster).turn!.deeds.filter((d) => d.id.startsWith('divine'))).toEqual([]);
  });
});

/** §185: a 2024 bladelock in the wizard's place. */
describe('Eldritch Smite from a seat', () => {
  it('is a free deed once the blade has landed, and the ask does it', () => {
    const roster = fight('c1', change('Goblin', { hp: 90, maxHp: 90, at: { x: 5, y: 3 } }));
    const build: Build = {
      ...mage(),
      ruleset: '2024',
      classes: [{ classId: 'warlock', level: 5 }],
      weapons: { mainHandId: 'longsword', magicBonus: {} },
      classOptionIds: ['pact-of-the-blade', 'eldritch-smite'],
    };
    const armed = { ...roster, entries: roster.entries.map((e) => (e.id === 'c1' ? { ...e, build } : e)) };
    const t = table(armed);
    expect(t.turn!.deeds.map((d) => d.id)).not.toContain('smite');
    expect(done(t.act('c1', { type: 'attack', attackId: '0', target: t.id('Goblin') })).lines).toHaveLength(1);
    const hit = table(done(t.act('c1', { type: 'attack', attackId: '0', target: t.id('Goblin') })).roster);
    const offer = readTurn(JSON.parse(JSON.stringify(hit.turn)))!.deeds.find((d) => d.id === 'smite-prone');
    expect(offer).toMatchObject({ free: true, label: 'Eldritch Smite 4d8, knocked prone' });
    const after = done(hit.act('c1', { type: 'deed', deed: 'smite-prone' }));
    expect(after.lines[0]).toMatch(/Eldritch Smite: 24 force to Goblin, knocked prone/);
    expect(table(after.roster).turn!.deeds.map((d) => d.id)).not.toContain('smite');
    expect('why' in table(after.roster).act('c1', { type: 'deed', deed: 'smite' })).toBe(true);
  });
});

/** §182: a 2024 Sorcerer in the wizard's place. */
describe('Innate Sorcery', () => {
  const sorcerer = (level: number, play = {}) => {
    const roster = fight('c1');
    const build: Build = {
      ...mage(),
      ruleset: '2024',
      classes: [{ classId: 'sorcerer', level }],
      baseScores: { str: 8, dex: 14, con: 14, int: 8, wis: 10, cha: 15 },
      spellIds: ['fire-bolt', 'scorching-ray', 'hold-person', 'fireball'],
      preparedIds: ['scorching-ray', 'hold-person', 'fireball'],
    };
    return {
      ...roster,
      entries: roster.entries.map((e) => (e.id === 'c1' ? { ...e, build, play: { ...e.play, ...play } } : e)),
    };
  };
  const playOf = (roster: Roster) => roster.entries.find((e) => e.id === 'c1')!.play;
  const offered = (t: ReturnType<typeof table>) => t.turn!.deeds.find((d) => d.id === 'innate');
  const on = { type: 'deed', deed: 'innate', bonus: true } as const;
  const logOf = (roster: Roster) => activeEncounter(roster).log!.map((l) => l.text).join('\n');

  it('takes the bonus action and a use, and is not offered twice', () => {
    const t = table(sorcerer(5));
    expect(offered(t)).toMatchObject({ label: 'Innate Sorcery', bonus: true });
    const after = done(t.act('c1', on)).roster;
    expect(playOf(after)).toMatchObject({ innateSorcery: 10, resourcesSpent: { 'sorcerer:innate-sorcery': 1 } });
    expect(playOf(after).turn.bonusAction).toBe(true);
    expect(offered(table(updatePlay(after, 'c1', { ...playOf(after), turn: { ...playOf(after).turn, bonusAction: false } })))).toBeUndefined();
    expect(isActAsk({ rosterId: 'c1', id: 'x', turn: 'y', act: on })).toBe(true);
  });

  it('gives a Sorcerer spell advantage to hit, and one more to beat', () => {
    const bolt = (play: object) => {
      // §233: with the goblin at their elbow the two would cancel.
      const near = sorcerer(5, play);
      const t = table(updateEncounter(near, change('Goblin', { at: { x: 9, y: 7 } })(activeEncounter(near))));
      return logOf(done(t.act('c1', { type: 'cast', spellId: 'fire-bolt', slot: 0, targets: [t.id('Orc')] })).roster);
    };
    expect(bolt({})).not.toContain('Innate Sorcery');
    expect(bolt({ innateSorcery: 3 })).toContain('advantage: Innate Sorcery');
    const dc = (play: object) => {
      const t = table(sorcerer(5, play));
      const out = done(t.act('c1', { type: 'place', spellId: 'fireball', slot: 3, at: { x: 13, y: 5 } })).roster;
      return Number(/DC (\d+)/.exec(logOf(out))![1]);
    };
    expect(dc({ innateSorcery: 3 })).toBe(dc({}) + 1);
  });

  it('costs 2 sorcery points from 7th level, once the uses are gone', () => {
    const spent = { resourcesSpent: { 'sorcerer:innate-sorcery': 2 } };
    expect(offered(table(sorcerer(6, spent)))).toBeUndefined();
    const t = table(sorcerer(7, spent));
    expect(offered(t)!.label).toBe('Innate Sorcery (2 sorcery points)');
    expect(playOf(done(t.act('c1', on)).roster).resourcesSpent).toEqual({
      'sorcerer:innate-sorcery': 2,
      'sorcerer:sorcery-points': 2,
    });
    const broke = { resourcesSpent: { 'sorcerer:innate-sorcery': 2, 'sorcerer:sorcery-points': 6 } };
    expect(offered(table(sorcerer(7, broke)))).toBeUndefined();
  });

  it('is nobody else’s', () => {
    expect(offered(table(fight('c1')))).toBeUndefined();
  });
});
