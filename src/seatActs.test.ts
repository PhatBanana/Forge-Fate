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

  it('only the spells the fight resolves, and the ground for one that has some', () => {
    const { spells } = table(fight('c1')).turn!;
    const ids = spells.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['fire-bolt', 'magic-missile', 'scorching-ray', 'hold-person', 'fireball']));
    for (const not of ['shield', 'mage-armor']) expect(ids).not.toContain(not);
    expect(spells.find((s) => s.id === 'fireball')).toMatchObject({
      targets: [],
      area: { shape: 'sphere', feet: 20, self: false, range: 150 },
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
    // The rest of what an action buys went with the first.
    expect(once.turn!.deeds.filter((d) => !d.bonus)).toEqual([]);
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
      { type: 'place', spellId: 'x', slot: 1, at: { x: 1.5, y: 2 } },
      { type: 'place', spellId: 'x', slot: 1, at: '1,2' },
      { type: 'deed', deed: 'win' },
    ]) {
      expect(isActAsk({ ...good, act })).toBe(false);
    }
    expect(isActAsk({ ...good, id: undefined })).toBe(false);
  });
});
