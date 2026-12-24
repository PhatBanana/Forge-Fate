import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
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
  spellIds: ['fire-bolt', 'fireball', 'magic-missile', 'scorching-ray', 'hold-person', 'shield', 'mage-armor'],
  preparedIds: ['fireball', 'magic-missile', 'scorching-ray', 'hold-person', 'shield', 'mage-armor'],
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
    act: (rosterId: string, act: Exclude<Act, { type: 'end' }>, rng = () => 0.7) =>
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

  it('only the spells the fight resolves without ground to place', () => {
    const ids = table(fight('c1')).turn!.spells.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['fire-bolt', 'magic-missile', 'scorching-ray', 'hold-person']));
    for (const not of ['fireball', 'shield', 'mage-armor']) expect(ids).not.toContain(not);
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
    const armed = { ...roster.entries[1], build: mage({}) };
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

  it('nobody’s on a monster’s turn, or before the fight', () => {
    const theirs = fight('c0', change('Goblin', { initiative: 40 })); // first now, and turn 0 is up
    expect(table(theirs).turn).toBeNull();
    expect(table(updateEncounter(fight('c0'), { ...activeEncounter(fight('c0')), round: 0, turnIndex: -1 })).turn).toBeNull();
  });
});

describe('what goes to the players', () => {
  it('has no armour class, hit points, save bonus or unseen name in it', () => {
    const t = table(fight('c1'));
    const keys = new Set<string>();
    JSON.stringify(t.turn, (key, value) => (keys.add(key), value));
    for (const key of ['ac', 'hp', 'maxHp', 'chance', 'toHit', 'dc']) expect(keys).not.toContain(key);
    expect(JSON.stringify(t.turn)).not.toMatch(/Ogre|Orc|Goblin/); // ids alone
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
    const t = table(fight('c0'));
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
    expect(cast('fireball', 3, [orc])).toHaveProperty('why');
    expect(cast('magic-missile', 'pact', [orc, orc, orc])).toEqual({ why: 'You have no slot like that left.' });
    expect(cast('magic-missile', 1, [orc])).toHaveProperty('why');
    expect(cast('hold-person', 2, [orc, orc])).toHaveProperty('why');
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
      { type: 'cast', spellId: 'x', slot: 1, targets: [] },
      { type: 'cast', spellId: 'x', slot: 1, targets: Array(101).fill('m') },
    ]) {
      expect(isActAsk({ ...good, act })).toBe(false);
    }
    expect(isActAsk({ ...good, id: undefined })).toBe(false);
  });
});
