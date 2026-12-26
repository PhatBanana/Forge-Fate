import { describe, expect, it } from 'vitest';
import { ENVIRONMENT, addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant, refreshMonster } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Combatant, MonsterCombatant } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { defaultRng, taped } from './engine/dice';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { arrive } from './fightSpells';
import { castPlanned, payMonsterCast } from './fightMonsterCast';
import { takeAct } from './seatActs';
import { rebukes, rebukesAtEdge } from './fightRebuke';
import { landDamage } from './fightDamage';
import { readQuestions } from './seatReactions';
import { Unanswered } from './fightReact';
import type { Blow, Choice } from './fightReact';
import { castersOf } from './monsterSpells';
import { acOf } from './fightFacts';
import type { Strike } from './engine/strikes';
import type { Monster } from './data/monsters';
import type { Build, Ruleset } from './types';
import { newTurn, setTurnSlot, startOfEncounter } from './play';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import { buildOf, rosterOf, wizard as bookish } from './test/factories';

/** With a hand free, which Shield wants. */
const wizard = (): Build => {
  const build = bookish();
  return { ...build, preparedIds: ['shield', 'fireball'], weapons: { ...build.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...build.defenses, shield: false } };
};

/** §204. A hit that somebody may have an answer to. */
const dungeon = generateDungeon('x', { rooms: 0, width: 10, height: 8 });
const table = (build: Build, monster = 'goblin'): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  const [c, m] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, c.id, { x: 3, y: 3 }), m.id, { x: 4, y: 3 });
  return updateEncounter(rosterOf(build), enc);
};
const rogue = (level = 5) => buildOf({ name: 'Sly', classes: [{ classId: 'rogue', level }], baseScores: { str: 10, dex: 15, con: 14, int: 10, wis: 10, cha: 8 } });
/** d20 and then the damage die, as faces out of their own size. */
const dice = (...rolls: [number, number][]) => () => {
  const [face, of] = rolls.shift() ?? [1, 1];
  return (face - 0.5) / of;
};
const claw = (over: Partial<Strike> = {}): Strike => ({
  label: 'Claw', toHit: 5, damage: [{ dice: '1d8+1', type: 'slashing' }], range: { reach: 5 }, ...over,
} as Strike);

const swing = (roster: Roster, answer: string | null, roll: () => number, strikes = [claw()], at: 'c0' | 'monster' = 'c0', over: Partial<StrikeContext> = {}, ruleset: Ruleset = '2014') => {
  const asked: { blow: Blow; choices: Choice[] }[] = [];
  const told: string[] = [];
  const v = viewOf(roster, ruleset);
  const [by, to] = at === 'c0' ? [monsterOf(v), charOf(v, 'c0')] : [charOf(v, 'c0'), monsterOf(v)];
  const next = strikesInto(v, {
    sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES,
    react: (_who, blow, choices) => {
      asked.push({ blow, choices });
      return answer;
    },
    reacted: (line) => void told.push(line),
    ...over,
  }, roster, { name: at === 'c0' ? 'Goblin' : 'Hero', id: by.id }, strikes, to, undefined, roll);
  return { next, asked, told, play: next.entries[0].play, log: (activeEncounter(next).log ?? []).map((l) => l.text).join('\n') };
};

describe('Shield', () => {
  const ac = viewOf(table(wizard())).buildOf('c0')!.ac.total;

  it('is offered for a hit it would turn, and turns it', () => {
    const { asked, play, log, told } = swing(table(wizard()), 'shield', dice([ac - 5 + 2, 20], [8, 8]));
    expect(asked).toEqual([{ blow: { by: 'Goblin', label: 'Claw', total: ac + 2 }, choices: [{ id: 'shield', label: 'Shield, level 1 slot' }] }]);
    expect(play.currentHp).toBeNull();
    expect(play.slotsSpent[0]).toBe(1);
    expect(play.turn).toMatchObject({ reaction: true, shield: true });
    expect(log).toMatch(new RegExp(`casts Shield .*level 1 slot`));
    expect(log).toMatch(new RegExp(`vs AC ${ac + 5}.*: miss`));
    expect(told.join(' ')).toMatch(/misses/);
    expect(told.join(' ')).not.toMatch(/vs AC/);
  });

  it('is not offered when the blow would land anyway, or is a natural 20', () => {
    expect(swing(table(wizard()), 'shield', dice([19, 20], [1, 8]), [claw({ toHit: ac })]).asked).toEqual([]);
    expect(swing(table(wizard()), 'shield', dice([20, 20], [1, 8]), [claw({ toHit: ac - 18 })]).asked).toEqual([]);
  });

  it('stays up for the blows after it, and is gone at their next turn', () => {
    const near = [ac - 5 + 1, 20] as [number, number];
    const { asked, next, log } = swing(table(wizard()), 'shield', dice(near, near), [claw(), claw()]);
    expect(asked).toHaveLength(1);
    expect(log.match(/: miss/g)).toHaveLength(2);
    const v = viewOf(next);
    expect(acOf(v, charOf(v, 'c0'))).toBe(ac + 5);
    // A swing on another turn meets it as well.
    expect(swing(next, 'shield', dice(near)).log).toMatch(/Shield \+5\).*: miss/);
    const later = viewOf(updatePlay(next, 'c0', newTurn(next.entries[0].play)));
    expect(acOf(later, charOf(later, 'c0'))).toBe(ac);
  });

  it('costs nothing when they take the blow', () => {
    const { play, next } = swing(table(wizard()), null, dice([ac - 5, 20], [8, 8]));
    expect(play.currentHp).not.toBeNull();
    expect(play.turn.reaction).toBe(false);
    expect(play.slotsSpent[0] ?? 0).toBe(0);
    expect(activeEncounter(next).log?.some((l) => /Shield/.test(l.text))).toBe(false);
  });

  it.each([
    ['a spent reaction', (r: Roster) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true))],
    ['no slots', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, slotsSpent: [4, 3, 3, 3, 1] })],
    ['being stunned', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['stunned'] })],
    ['being down', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, currentHp: 0 })],
  ])('is not offered with %s', (_why, change) => {
    expect(swing(change(table(wizard())), 'shield', dice([ac - 5, 20], [1, 8])).asked).toEqual([]);
  });

  it('needs a free hand', () => {
    const full = { ...wizard(), defenses: { ...wizard().defenses, shield: true } };
    expect(swing(table(full), 'shield', dice([ac - 3, 20], [1, 8])).asked).toEqual([]);
  });

  it('pays with the next slot up when the first are gone', () => {
    const roster = table(wizard());
    const { asked, play } = swing(updatePlay(roster, 'c0', { ...roster.entries[0].play, slotsSpent: [4] }), 'shield', dice([ac - 5, 20]));
    expect(asked[0].choices[0].label).toBe('Shield, level 2 slot');
    expect(play.slotsSpent[1]).toBe(1);
  });

  it('answers Magic Missile, which does not roll', () => {
    const roster = table(wizard());
    const missile = (from: Roster, answer: string | null, asks = true) => {
      const v = viewOf(from);
      let asked = 0;
      const next = arrive(v, from, {
        by: { name: 'Mage', id: monsterOf(v).id }, label: 'Magic Missile', spell: true,
        effect: { kind: 'sure', rolls: [{ dice: '1d4+1', type: 'force' }], times: 3 } as never,
        ...(asks ? { asks: { react: () => (asked++, answer) } } : {}),
      }, [charOf(v, 'c0').id], () => 0.5);
      return { next, asked, hp: next.entries[0].play.currentHp };
    };
    const hurt = missile(roster, null);
    expect(hurt).toMatchObject({ asked: 1 });
    expect(hurt.hp).not.toBeNull();
    const saved = missile(roster, 'shield');
    expect(saved.hp).toBeNull();
    expect(missile(saved.next, null)).toMatchObject({ asked: 0, hp: null });
  });

  it('is a monster’s too, out of its own slots, and comes down when its turn comes', () => {
    const roster = table(wizard(), 'mage');
    const mage = fixtureMonster('mage');
    const { asked, next, told } = swing(roster, 'shield', dice([10, 20], [1, 8]), [claw({ toHit: mage.ac - 10 })], 'monster');
    expect(asked[0].choices).toEqual([{ id: 'shield', label: 'Shield, 4 left' }]);
    expect(told.join()).toMatch(/casts Shield\./);
    expect(told.join()).not.toMatch(/left|AC/);
    const v = viewOf(next);
    const m = monsterOf(v);
    expect(m).toMatchObject({ hp: mage.hp, reactionSpent: true, shield: true, usesSpent: { '1st-level slots': 1 } });
    expect(acOf(v, m)).toBe(mage.ac + 5);
    const back = refreshMonster(v.encounter, m).combatants.find((c) => c.id === m.id);
    expect(back).toMatchObject({ reactionSpent: undefined, shield: undefined });
  });
});

describe('Uncanny Dodge', () => {
  it('halves one blow, whatever it rolled, from somebody they can see', () => {
    const { asked, play, log } = swing(table(rogue()), 'uncanny-dodge', dice([20, 20], [7, 8], [7, 8]));
    expect(asked[0].choices).toEqual([{ id: 'uncanny-dodge', label: 'Uncanny Dodge' }]);
    // 7 + 7 + 1 on a crit is 15, and half of it 7.
    expect(log).toMatch(/CRIT, 7 slashing/);
    expect(play.turn.reaction).toBe(true);
  });

  it('halves the whole blow, not each kind of damage in it', () => {
    const fiery = claw({ damage: [{ dice: '1d8', type: 'slashing' }, { dice: '1d8', type: 'fire' }] });
    expect(swing(table(rogue()), 'uncanny-dodge', dice([19, 20], [5, 8], [5, 8]), [fiery]).log).toMatch(/2 slashing \+ 3 fire/);
  });

  it('is not spent on a blow after the one that dropped them', () => {
    const { asked, play } = swing(updatePlay(table(rogue()), 'c0', { ...table(rogue()).entries[0].play, currentHp: 1 }), null, dice([15, 20], [8, 8], [15, 20], [8, 8]), [claw(), claw()]);
    expect(asked).toHaveLength(1);
    expect(play.turn.reaction).toBe(false);
  });

  it('is not there below fifth level, nor against somebody unseen', () => {
    expect(swing(table(rogue(4)), 'uncanny-dodge', dice([19, 20], [5, 8])).asked).toEqual([]);
    const roster = table(rogue());
    const enc = activeEncounter(roster);
    const hidden = updateEncounter(roster, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 18 } : c)) });
    expect(swing(hidden, 'uncanny-dodge', dice([19, 20], [19, 20], [5, 8])).asked).toEqual([]);
  });
});

describe('Parry', () => {
  const knight = fixtureMonster('knight');
  const at = (over: Partial<Strike> = {}) => [claw({ toHit: knight.ac - 10, ...over })];

  it('takes itself, once, against a melee blow it turns', () => {
    const close = [11, 20] as [number, number];
    const { next, log, asked } = swing(table(wizard(), 'knight'), null, dice(close, close, [3, 8]), [...at(), ...at()], 'monster');
    expect(asked).toEqual([]);
    expect(log).toMatch(/parries: \+2 AC/);
    expect(log).toMatch(new RegExp(`vs AC ${knight.ac + 2}.*miss`));
    expect(monsterOf(viewOf(next))).toMatchObject({ hp: knight.hp - 4, reactionSpent: true });
  });

  it('lets an arrow through, and a blow it would not turn', () => {
    expect(swing(table(wizard(), 'knight'), null, dice([10, 20], [3, 8]), at({ range: { ranged: { normal: 80, long: 320 } } }), 'monster').log).not.toMatch(/parries/);
    expect(swing(table(wizard(), 'knight'), null, dice([19, 20], [3, 8]), at(), 'monster').log).not.toMatch(/parries/);
  });
});

describe('doing it again with the answer', () => {
  it('meets the same dice as far as it got, and new ones after', () => {
    const rolls: number[] = [];
    const first = taped(rolls, () => [defaultRng(), defaultRng()]);
    expect(rolls).toEqual(first);
    expect(taped(rolls, () => [defaultRng(), defaultRng(), defaultRng()]).slice(0, 2)).toEqual(first);
    expect(rolls).toHaveLength(3);
    // And off the tape again afterwards, whatever stopped it.
    expect(() => taped([], () => { throw new Unanswered(null as never, { label: '' }, []); })).toThrow(Unanswered);
    expect(defaultRng()).not.toBe(first[0]);
  });
});

describe('a stat block’s spells', () => {
  const blocks2024 = (fixture2024 as unknown as { records: Monster[] }).records;

  it('reads a 5.1 mage by the slot, and what it casts with', () => {
    const [mage] = castersOf(fixtureMonster('mage'), '2014');
    expect(mage).toMatchObject({ dc: 14, toHit: 6, mod: 3, casterLevel: 9 });
    const named = (id: string) => mage.spells.find((s) => s.spell.id === id);
    expect(named('counterspell')).toMatchObject({ level: 3, uses: { key: '3rd-level slots', times: 3 } });
    expect(named('fire-bolt')!.uses).toBeUndefined();
    expect(named('cone-of-cold')).toMatchObject({ level: 5, uses: { times: 1 } });
  });

  it('reads innate spells by the day', () => {
    const [couatl] = castersOf(fixtureMonster('couatl'), '2014');
    expect(couatl.spells.find((s) => s.spell.id === 'shield')).toMatchObject({ uses: { key: 'Shield', times: 3 } });
  });

  it('reads a 5.2 mage, whose reactions share three uses', () => {
    const [spells, , reactions] = castersOf(blocks2024.find((m) => m.name === 'Mage')!, '2024');
    expect(spells.spells.find((s) => s.spell.id === 'fireball')).toMatchObject({ uses: { key: 'Fireball', times: 2 } });
    expect(reactions).toMatchObject({ dc: 14 });
    expect(reactions.spells.map((s) => [s.spell.id, s.uses])).toEqual([
      ['counterspell', { key: 'Protective Magic', times: 3 }],
      ['shield', { key: 'Protective Magic', times: 3 }],
    ]);
  });
});

/** §211. A monk, and a dexterous fighter with the feat and a rapier. */
const monk = (level = 5, ruleset: Ruleset = '2014', raceId = 'human') =>
  buildOf({ name: 'Kai', ruleset, raceId, classes: [{ classId: 'monk', level }], baseScores: { str: 10, dex: 15, con: 14, int: 10, wis: 14, cha: 8 } });
const duelist = (ruleset: Ruleset = '2014', weapon = 'rapier', feats = ['defensive-duelist']): Build => {
  const build = buildOf({ name: 'Ines', ruleset, classes: [{ classId: 'fighter', level: 5 }], featIds: feats, baseScores: { str: 10, dex: 15, con: 14, int: 10, wis: 10, cha: 8 } });
  return { ...build, weapons: { ...build.weapons, mainHandId: weapon, offHandId: undefined }, defenses: { ...build.defenses, shield: false } };
};
const sheetOf = (build: Build) => viewOf(table(build)).buildOf('c0')!;
/** Out of arm's reach, where an arrow is an arrow. */
const apart = (roster: Roster) => {
  const enc = activeEncounter(roster);
  return updateEncounter(roster, placeCombatant(enc, monsterOf(viewOf(roster)).id, { x: 7, y: 3 }));
};
const arrow = (over: Partial<Strike> = {}) =>
  claw({ label: 'Arrow', damage: [{ dice: '1d8+1', type: 'piercing' }], range: { ranged: { normal: 80, long: 320 } }, ...over });
const offered = (result: ReturnType<typeof swing>) => result.asked.flatMap((one) => one.choices.map((c) => c.id));

describe('Deflect Missiles', () => {
  const dex = sheetOf(monk()).mods.dex;

  it('takes a d10, Dexterity and the monk level off an arrow that hit', () => {
    const { asked, play, log, told } = swing(apart(table(monk(3))), 'deflect-missiles', dice([19, 20], [1, 10], [8, 8]), [arrow()]);
    expect(asked[0].choices).toEqual([{ id: 'deflect-missiles', label: 'Deflect Missiles' }]);
    expect(log).toContain(`uses Deflect Missiles: ${1 + dex + 3} less damage (d10 1, Dex +${dex}, monk 3).`);
    expect(log).toContain(`${9 - (1 + dex + 3)} piercing to`);
    expect(play.currentHp).not.toBeNull();
    expect(play.turn.reaction).toBe(true);
    expect(told).toEqual(['Kai uses Deflect Missiles.', expect.stringMatching(/hit, \d+ piercing to Kai/)]);
    expect(told.join(' ')).not.toMatch(/AC|less damage|d10/);
  });

  it('never goes below nothing, and works on a critical hit', () => {
    const { play, log, told } = swing(apart(table(monk())), 'deflect-missiles', dice([20, 20], [10, 10], [1, 8], [1, 8]), [arrow()]);
    expect(log).toMatch(/CRIT, 0 piercing/);
    expect(told.join(' ')).toMatch(/CRIT, no damage/);
    expect(play.currentHp).toBeNull();
    expect(play.turn.reaction).toBe(true);
  });

  it('is for a ranged weapon attack, by a 5.1 monk of third level', () => {
    const ask = (build: Build, strikes: Strike[], roster = apart(table(build))) =>
      offered(swing(roster, null, dice([19, 20], [5, 8]), strikes, 'c0', {}, build.ruleset));
    expect(ask(monk(), [arrow()])).toEqual(['deflect-missiles']);
    expect(ask(monk(), [claw()], table(monk()))).toEqual([]);
    expect(ask(monk(), [arrow({ spell: true })])).toEqual([]);
    expect(ask(monk(2), [arrow()])).toEqual([]);
    expect(ask(monk(5, '2024'), [arrow()])).toEqual(['deflect-attacks']);
    // A stat block says it is a spell attack only in its words.
    const devil = apart(table(monk(), 'barbed-devil'));
    expect(ask(monk(), [arrow({ label: 'Hurl Flame' })], devil)).toEqual([]);
  });

  it.each([
    ['a spent reaction', (r: Roster) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true))],
    ['being stunned', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['stunned'] })],
    ['being down', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, currentHp: 0 })],
  ])('is not offered with %s', (_why, change) => {
    for (const ruleset of ['2014', '2024'] as const) {
      expect(swing(change(apart(table(monk(5, ruleset)))), null, dice([19, 20], [19, 20], [5, 8]), [arrow()], 'c0', {}, ruleset).asked).toEqual([]);
    }
  });
});

describe('Deflect Attacks', () => {
  const fire = () => claw({ damage: [{ dice: '1d8', type: 'fire' }] });
  const both = () => claw({ damage: [{ dice: '1d8', type: 'slashing' }, { dice: '1d8', type: 'fire' }] });
  const at = (build: Build, strikes: Strike[], rolls: [number, number][], answer: string | null = 'deflect-attacks') =>
    swing(table(build), answer, dice(...rolls), strikes, 'c0', {}, '2024');

  it('answers a melee blow or a spell attack with a weapon’s kind of damage in it', () => {
    expect(offered(at(monk(3, '2024'), [claw()], [[19, 20]], null))).toEqual(['deflect-attacks']);
    expect(offered(at(monk(3, '2024'), [claw({ spell: true })], [[19, 20]], null))).toEqual(['deflect-attacks']);
    expect(offered(at(monk(2, '2024'), [claw()], [[19, 20]], null))).toEqual([]);
  });

  it('takes any kind of damage from thirteenth level', () => {
    expect(offered(at(monk(12, '2024'), [fire()], [[19, 20]], null))).toEqual([]);
    expect(offered(at(monk(13, '2024'), [fire()], [[19, 20]], null))).toEqual(['deflect-attacks']);
  });

  it('takes one sum off the whole blow, part by part', () => {
    // 3 + Dex + 3 off 5 slashing and 7 fire: what the slashing cannot soak comes off the fire.
    const { log } = at(monk(3, '2024'), [both()], [[19, 20], [3, 10], [5, 8], [7, 8]]);
    expect(log).toContain(`hit, 0 slashing + ${12 - (6 + sheetOf(monk(3, '2024')).mods.dex)} fire`);
  });

  it('comes off before a resistance halves what is left', () => {
    const plain = monk(3, '2024');
    const rager = { ...plain, classes: [{ classId: 'monk' as const, level: 3 }, { classId: 'barbarian' as const, level: 1 }], defenses: { ...plain.defenses, armorId: 'none' } };
    const roster = table(rager);
    const raging = updatePlay(roster, 'c0', { ...roster.entries[0].play, rage: { rounds: 10 } });
    // 16 slashing less 8 is 8, halved to 4. Halved first it would be nothing.
    const dex = sheetOf(rager).mods.dex;
    const claws = claw({ damage: [{ dice: '2d8', type: 'slashing' }] });
    const { log } = swing(raging, 'deflect-attacks', dice([19, 20], [3, 10], [8, 8], [8, 8]), [claws], 'c0', {}, '2024');
    const left = 16 - (6 + dex);
    expect(log).toContain(`hit, ${left} → ${Math.floor(left / 2)} slashing`);
  });

  it('can leave nothing at all', () => {
    const { play, log } = at(monk(20, '2024'), [both()], [[19, 20], [1, 10], [8, 8], [8, 8]]);
    expect(log).toMatch(/hit, 0 slashing \+ 0 fire/);
    expect(log).toContain(`uses Deflect Attacks: ${1 + sheetOf(monk(20, '2024')).mods.dex + 20} less damage`);
    expect(play.currentHp).toBeNull();
  });

  it('stands beside Uncanny Dodge, and only one of them is taken', () => {
    const build = { ...monk(5, '2024'), classes: [{ classId: 'monk' as const, level: 3 }, { classId: 'rogue' as const, level: 5 }] };
    const { asked, log } = at(build, [claw()], [[19, 20], [8, 8]], 'uncanny-dodge');
    expect(asked[0].choices.map((c) => c.id)).toEqual(['uncanny-dodge', 'deflect-attacks']);
    expect(log).toMatch(/hit, 4 slashing/);
    expect(log).not.toMatch(/Deflect/);
  });

  it('does not say who swung when they could not see them', () => {
    const roster = table(monk(5, '2024'));
    const enc = activeEncounter(roster);
    const hidden = updateEncounter(roster, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 18 } : c)) });
    const { asked, told } = swing(hidden, 'deflect-attacks', dice([19, 20], [19, 20], [2, 10], [8, 8]), [claw()], 'c0', {}, '2024');
    expect(asked[0].blow.by).toBeUndefined();
    expect(told.join(' ')).not.toMatch(/Goblin|AC/);
  });

  it('rolls the same d20 again once answered, and keeps its own d10', () => {
    const rolls: number[] = [];
    let answer: string | null | undefined;
    const go = () => taped(rolls, () => swing(table(monk(20, '2024')), null, defaultRng, [claw({ toHit: 40 })], 'c0', {
      react: (who, blow, choices) => {
        if (answer === undefined) throw new Unanswered(who, blow, choices);
        return answer;
      },
    }, '2024'));
    // A d20 high enough to hit, since a natural 1 would miss and ask nothing.
    rolls.push(0.9);
    expect(go).toThrow(Unanswered);
    expect(rolls).toHaveLength(1);
    answer = 'deflect-attacks';
    const first = go();
    const length = rolls.length;
    expect(length).toBeGreaterThan(1);
    expect(go().log).toBe(first.log);
    expect(rolls).toHaveLength(length);
    expect(first.log).toContain(`d10 ${Math.floor(rolls[1] * 10) + 1},`);
  });
});

describe('Defensive Duelist', () => {
  const sheet = sheetOf(duelist());
  const ac = sheet.ac.total;
  const prof = sheet.proficiency;
  /** A d20 that meets the armour class and no more, at claw's +5. */
  const just = [ac - 5, 20] as [number, number];

  it.each(['2014', '2024'] as const)('is offered in %s for a melee hit it would turn, and turns it', (ruleset) => {
    const { asked, play, log, told } = swing(table(duelist(ruleset)), 'defensive-duelist', dice(just), [claw()], 'c0', {}, ruleset);
    expect(asked[0].choices).toEqual([{ id: 'defensive-duelist', label: 'Defensive Duelist' }]);
    expect(log).toContain(`+${prof} AC against ${ruleset === '2014' ? 'this one' : 'melee attacks until their next turn'}.`);
    expect(log).toContain(`vs AC ${ac + prof}`);
    expect(log).toMatch(/: miss/);
    expect(play.currentHp).toBeNull();
    expect(play.turn.reaction).toBe(true);
    expect(told.join(' ')).toMatch(/uses Defensive Duelist\..*misses/);
    expect(told.join(' ')).not.toMatch(/AC/);
  });

  it('holds for one attack in 2014', () => {
    const { log, play } = swing(table(duelist()), 'defensive-duelist', dice(just, just, [8, 8]), [claw(), claw()]);
    expect(log.match(/: miss/g)).toHaveLength(1);
    expect(play.turn.duelist).toBeUndefined();
  });

  it('stays up in 2024 against melee attacks, not arrows, until their next turn', () => {
    const { next, asked, log, play } = swing(table(duelist('2024')), 'defensive-duelist', dice(just, just), [claw(), claw()], 'c0', {}, '2024');
    expect(asked).toHaveLength(1);
    expect(log.match(/: miss/g)).toHaveLength(2);
    expect(log).toContain(`(Defensive Duelist +${prof})`);
    expect(play.turn.duelist).toBe(true);
    const shot = swing(apart(next), null, dice(just, [8, 8]), [arrow()], 'c0', {}, '2024');
    expect(shot.log).toContain(`vs AC ${ac}: hit`);
    const later = updatePlay(next, 'c0', newTurn(play));
    expect(swing(later, null, dice(just, [8, 8]), [claw()], 'c0', {}, '2024').play.currentHp).not.toBeNull();
    expect(startOfEncounter(play, []).turn.duelist).toBeUndefined();
  });

  it('is not offered for a crit, a blow it would not turn, or an arrow', () => {
    const ask = (roll: [number, number], strikes: Strike[], roster = table(duelist())) => offered(swing(roster, null, dice(roll, [5, 8]), strikes));
    expect(ask([20, 20], [claw({ toHit: ac - 19 })])).toEqual([]);
    expect(ask([ac - 5 + prof, 20], [claw()])).toEqual([]);
    expect(ask([ac - 5 + prof - 1, 20], [claw()])).toEqual(['defensive-duelist']);
    expect(ask(just, [arrow()], apart(table(duelist())))).toEqual([]);
  });

  it.each([
    ['without the feat', duelist('2014', 'rapier', [])],
    ['with no finesse weapon in hand', duelist('2014', 'longsword')],
    ['with a finesse weapon they are not proficient with', { ...wizard(), featIds: ['defensive-duelist'], preparedIds: [], weapons: { ...wizard().weapons, mainHandId: 'rapier', offHandId: undefined } }],
  ])('is not offered %s', (_why, build) => {
    const total = sheetOf(build).ac.total;
    expect(swing(table(build), null, dice([total - 5, 20], [5, 8])).asked).toEqual([]);
  });

  it('is not offered once the reaction is spent, nor to somebody down', () => {
    for (const play of [{ turn: { ...newTurn(table(duelist()).entries[0].play).turn, reaction: true } }, { currentHp: 0 }, { conditions: ['stunned'] }]) {
      const roster = table(duelist());
      expect(swing(updatePlay(roster, 'c0', { ...roster.entries[0].play, ...play }), null, dice(just, just, [5, 8])).asked).toEqual([]);
    }
  });
});

/** §214. A warlock, and whoever has just hurt them. */
const warlock = (ruleset: Ruleset = '2014', level = 1): Build => {
  const build = buildOf({
    name: 'Vex', ruleset, classes: [{ classId: 'warlock', level, subclassId: 'fiend' }], spellIds: ['hellish-rebuke'], preparedIds: ['hellish-rebuke'],
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 15 },
  });
  // A hand free, for the somatic component.
  return { ...build, weapons: { ...build.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...build.defenses, shield: false } };
};

describe.each(['2014', '2024'] as const)('Hellish Rebuke (%s)', (ruleset) => {
  const ogre = fixtureMonster('ogre');
  const lock = () => table(warlock(ruleset), 'ogre');
  const id = 'hellish-rebuke-pact-1';
  const bite = (roster: Roster, answer: string | null, rolls: [number, number][], strikes = [claw()], over: Partial<StrikeContext> = {}) =>
    swing(roster, answer, dice(...rolls), strikes, 'c0', over, ruleset);
  const hpOf = (roster: Roster) => (monsterOf(viewOf(roster)) as MonsterCombatant).hp;
  /** Hit, 5 on the claw's d8, then the fire's two d10 and the ogre's save. */
  const hit: [number, number][] = [[15, 20], [5, 8]];
  const fire = (save: number): [number, number][] => [[7, 10], [8, 10], [save, 20]];

  it('is asked once the damage has landed, and burns whoever did it', () => {
    const { asked, play, next, log, told } = bite(lock(), id, [...hit, ...fire(2)]);
    expect(asked).toEqual([{ blow: { by: 'Ogre', label: 'Hellish Rebuke', hurt: true }, choices: [{ id, label: 'Hellish Rebuke, pact slot, level 1' }] }]);
    expect(play).toMatchObject({ pactSpent: 1, turn: { reaction: true } });
    expect(play.currentHp).not.toBeNull();
    expect(hpOf(next)).toBe(ogre.hp - 15);
    // The log is newest first.
    expect(log.indexOf('casts Hellish Rebuke')).toBeLessThan(log.indexOf(': hit'));
    expect(told.join(' ')).toContain('Vex casts Hellish Rebuke at Ogre.');
    expect(told.join(' ')).not.toMatch(/DC|AC|HP/);
  });

  it('does half on a save', () => {
    expect(hpOf(bite(lock(), id, [...hit, ...fire(20)]).next)).toBe(ogre.hp - 7);
  });

  it('costs nothing when they let it go', () => {
    const { asked, play, next, log } = bite(lock(), null, hit);
    expect(asked).toHaveLength(1);
    expect(play.pactSpent).toBe(0);
    expect(play.turn.reaction).toBe(false);
    expect(hpOf(next)).toBe(ogre.hp);
    expect(log).not.toMatch(/Rebuke/);
  });

  it('waits for an answer, and the replay meets the same dice with nothing applied twice', () => {
    const rolls: number[] = [];
    const roster = lock();
    let answer: string | undefined;
    // High enough on the tape to hit: the dice after it may be anything.
    rolls.push(0.7);
    const go = () => taped(rolls, () => swing(roster, null, defaultRng, [claw({ toHit: 40 })], 'c0', {
      react: (who, blow, choices) => {
        if (answer === undefined) throw new Unanswered(who, blow, choices);
        return answer;
      },
    }, ruleset));
    expect(go).toThrow(Unanswered);
    const before = rolls.length;
    answer = id;
    const first = go();
    const length = rolls.length;
    expect(length).toBeGreaterThan(before);
    const again = go();
    expect(rolls).toHaveLength(length);
    expect(again.log).toBe(first.log);
    expect(again.play).toMatchObject({ pactSpent: 1, currentHp: first.play.currentHp });
    expect(hpOf(again.next)).toBe(hpOf(first.next));
  });

  it('is asked once for a whole volley, after the last of it', () => {
    // Small ones: a level 1 warlock has ten hit points.
    const small: [number, number][] = [[15, 20], [1, 8]];
    const { asked, log, play } = bite(lock(), id, [...small, ...small, ...fire(2)], [claw(), claw()]);
    expect(asked).toHaveLength(1);
    expect(log.match(/: hit/g)).toHaveLength(2);
    expect(log.indexOf('casts Hellish Rebuke')).toBeLessThan(log.indexOf(': hit'));
    expect(play.pactSpent).toBe(1);
  });

  it('is not asked for a miss, but is for damage their temporary hit points took', () => {
    expect(bite(lock(), id, [[2, 20]]).asked).toEqual([]);
    const roster = lock();
    const padded = updatePlay(roster, 'c0', { ...roster.entries[0].play, tempHp: 30 });
    expect(bite(padded, null, hit).asked).toHaveLength(1);
  });

  it.each([
    ['a spent reaction', (r: Roster) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true))],
    ['no slot left', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, pactSpent: 1 })],
    ['being stunned', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['stunned'] })],
    ['being blinded', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['blinded'] })],
    ['the blow dropping them', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, currentHp: 1 })],
    ['an invisible attacker', (r: Roster) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, conditions: ['invisible'] } : c)) });
    }],
  ])('is not offered with %s', (_why, change) => {
    expect(bite(change(lock()), id, [[15, 20], [15, 20], [5, 8]]).asked).toEqual([]);
  });

  it('answers somebody who struck from hiding, since the swing gave them away', () => {
    const enc = activeEncounter(lock());
    const hidden = updateEncounter(lock(), { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 18 } : c)) });
    expect(bite(hidden, null, [[15, 20], [15, 20], [1, 8]]).asked).toHaveLength(1);
  });

  it('is not offered without the spell', () => {
    const build = { ...warlock(ruleset), spellIds: [], preparedIds: [] };
    expect(bite(table(build, 'ogre'), id, hit).asked).toEqual([]);
  });

  it('reaches sixty feet and no further', () => {
    const wide = generateDungeon('x', { rooms: 0, width: 24, height: 8 });
    const sight = { dungeon: wide, terrain: {}, elevation: {} };
    const at = (x: number) => {
      const enc = activeEncounter(lock());
      const roster = updateEncounter(lock(), placeCombatant(enc, enc.combatants[1].id, { x, y: 3 }));
      return bite(roster, null, hit, [arrow()], { sight }).asked.length;
    };
    expect(at(15)).toBe(1);
    expect(at(16)).toBe(0);
  });

  it('takes a bigger slot for another d10 a level', () => {
    const roster = table(warlock(ruleset, 3), 'ogre');
    const { asked, log, next } = bite(roster, 'hellish-rebuke-pact-2', [...hit, [7, 10], [8, 10], [9, 10], [2, 20]]);
    expect(asked[0].choices).toEqual([{ id: 'hellish-rebuke-pact-2', label: 'Hellish Rebuke, pact slot, level 2' }]);
    expect(log).toContain('casts Hellish Rebuke');
    expect(hpOf(next)).toBe(ogre.hp - 24);
  });

  it('answers a spell’s damage too, once for all the darts', () => {
    const roster = table(warlock(ruleset, 5), 'mage');
    const enc = activeEncounter(roster);
    const [me, mage] = enc.combatants;
    const [list] = castersOf(fixtureMonster('mage'), ruleset).filter((c) => c.spells.some((s) => s.spell.id === 'magic-missile'));
    let asked = 0;
    const next = castPlanned(viewOf(roster, ruleset), roster, mage.id, { ability: list.ability.name, spellId: 'magic-missile', targetIds: [me.id] } as Parameters<typeof castPlanned>[3], {
      sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES,
      react: (_who, blow) => (blow.hurt ? (asked++, 'hellish-rebuke-pact-3') : null),
    }, () => 0.5)!;
    expect(asked).toBe(1);
    expect(next.entries[0].play.pactSpent).toBe(1);
    expect(hpOf(next)).toBeLessThan(fixtureMonster('mage').hp);
  });

  it('can be countered, and the slot comes back only in 5.2', () => {
    const roster = table(warlock(ruleset), 'mage');
    const asked: Combatant['kind'][] = [];
    const { next, play, log } = bite(roster, null, [...hit, [2, 20]], [claw()], {
      react: (who, blow, choices) => {
        if (blow.hurt) return id;
        if (blow.level === undefined) return null;
        asked.push(who.kind);
        return choices[0].id;
      },
    });
    expect(asked).toEqual(['monster']);
    expect(log).toContain('Hellish Rebuke fails.');
    expect(play.turn.reaction).toBe(true);
    expect(play.pactSpent).toBe(ruleset === '2024' ? 0 : 1);
    expect(hpOf(next)).toBe(fixtureMonster('mage').hp);
  });

  it('is not asked of the one who did the damage, nor without anybody to ask', () => {
    const roster = lock();
    const { next } = bite(roster, null, hit);
    const me = activeEncounter(roster).combatants[0];
    let asked = 0;
    const field: StrikeContext = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES, react: () => (asked++, null) };
    rebukes(viewOf(roster, ruleset), roster, next, me.id, field, () => 0.5);
    rebukes(viewOf(roster, ruleset), roster, next, undefined, field, () => 0.5);
    expect(asked).toBe(0);
  });

  it('§260: answers what the start or end of a turn did, when it was somebody’s', () => {
    const roster = lock();
    const v = viewOf(roster, ruleset);
    const [me, them] = [charOf(v, 'c0'), monsterOf(v)];
    const asks = (by: string, dealt = 1) => {
      const asked: Blow[] = [];
      const field: StrikeContext = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES, react: (_who, blow) => (asked.push(blow), id) };
      const next = rebukesAtEdge(v, roster, landDamage(v, roster, me, dealt, by, () => 0.5), field, () => 0.5);
      return { asked, hp: hpOf(next) };
    };
    const burnt = asks(them.id);
    expect(burnt.asked).toEqual([{ by: 'Ogre', label: 'Hellish Rebuke', hurt: true }]);
    expect(burnt.hp).toBeLessThan(ogre.hp);
    // Plain ground is nobody, their own fire is their own, and nothing is nothing.
    expect(asks(ENVIRONMENT).asked).toEqual([]);
    expect(asks(me.id).asked).toEqual([]);
    expect(asks(them.id, 0).asked).toEqual([]);
  });

  it('sends the phone a question it can read', () => {
    const question = { id: 'q', rosterId: 'c0', when: 'hurt', who: 'Ogre', with: 'Hellish Rebuke', choices: [{ id, label: 'Hellish Rebuke, pact slot, level 1' }] };
    expect(readQuestions([question])).toEqual([question]);
    expect(readQuestions([{ ...question, choices: undefined }])).toEqual([]);
  });
});

/** §214. Two who can counter, against a mage who can counter back. */
const counterer = (ruleset: Ruleset, name: string, spellIds = ['counterspell', 'fireball', 'magic-missile']): Build => {
  const build = buildOf({
    name, ruleset, classes: [{ classId: 'sorcerer', level: 9 }], spellIds,
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
  });
  return { ...build, weapons: { ...build.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...build.defenses, shield: false } };
};

describe.each(['2014', '2024'] as const)('countering a Counterspell (%s)', (ruleset) => {
  const field = (react: StrikeContext['react']) =>
    ({ sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES, react });
  /** The party first, then the mages, and it is the first of the party's turn. */
  const against = (builds: Build[], mages = 1): Roster => {
    let enc = emptyEncounter();
    builds.forEach((_, i) => (enc = addCharacter(enc, `c${i}`, { initiative: 30 - i })));
    for (let i = 0; i < mages; i++) enc = addMonster(enc, fixtureMonster('mage'), { rng: () => 0.5 });
    enc.combatants.forEach((c, i) => {
      enc = placeCombatant(enc, c.id, c.kind === 'character' ? { x: 2, y: 2 + i } : { x: 6, y: 2 + i - builds.length });
    });
    return updateEncounter(rosterOf(...builds), nextTurn(enc).encounter);
  };
  const vex = () => counterer(ruleset, 'Vex');
  const mages = (roster: Roster) => activeEncounter(roster).combatants.filter((c): c is MonsterCombatant => c.kind === 'monster');
  /** Whoever is asked takes their first way, unless told how to answer. */
  const asking = (how: (who: string, spell: string, choices: Choice[]) => string | null = (_who, _spell, choices) => choices[0].id) => {
    const asked: string[] = [];
    const react: StrikeContext['react'] = (who, blow, choices) => {
      const name = who.kind === 'character' ? who.rosterId : who.label;
      asked.push(`${name}: ${blow.label}`);
      return how(name, blow.label, choices);
    };
    return { asked, react };
  };
  const mageCasts = (roster: Roster, react: StrikeContext['react'], rng: () => number, spellId = 'fireball') => {
    const ability = castersOf(fixtureMonster('mage'), ruleset)[0].ability.name;
    return payMonsterCast(viewOf(roster, ruleset), roster, { id: mages(roster)[0].id, ability, spellId, slot: 'actionSpent' }, field(react), rng)!;
  };

  it('lets whoever is casting stop the Counterspell, and their spell stands', () => {
    const { asked, react } = asking();
    const { roster, stopped } = mageCasts(against([vex()]), react, () => 0);
    expect(asked).toEqual(['c0: Fireball', 'Mage: Counterspell']);
    expect(stopped).toBe(false);
    expect(mages(roster)[0]).toMatchObject({ reactionSpent: true, usesSpent: { '3rd-level slots': 2 } });
    expect(roster.entries[0].play.turn.reaction).toBe(true);
    // 5.2 gives the slot of a stopped casting back, and 5.1 does not.
    expect(roster.entries[0].play.slotsSpent[2] ?? 0).toBe(ruleset === '2014' ? 1 : 0);
  });

  it('asks a friend of the caster too, and nobody about the answer to the answer', () => {
    const { asked, react } = asking((who, spell, choices) => (who === 'Mage A' ? null : spell === 'Fireball' && who === 'c1' ? null : choices[0].id));
    const { roster, stopped } = mageCasts(against([vex(), counterer(ruleset, 'Ally')], 2), react, () => 0);
    // The friend of the party's is asked about the Fireball once Vex's has failed, and never about the mage's Counterspell.
    expect(asked).toEqual(['c0: Fireball', 'Mage A: Counterspell', 'Mage B: Counterspell', 'c1: Fireball']);
    expect(stopped).toBe(false);
    expect(mages(roster)[0]).toMatchObject({ usesSpent: { '3rd-level slots': 1 } });
    expect(mages(roster)[1]).toMatchObject({ reactionSpent: true, usesSpent: { '3rd-level slots': 1 } });
  });

  it('leaves the first Counterspell standing when it is let go', () => {
    const { asked, react } = asking((who, _spell, choices) => (who === 'Mage' ? null : choices[0].id));
    const { roster, stopped } = mageCasts(against([vex()]), react, () => 0);
    expect(asked).toEqual(['c0: Fireball', 'Mage: Counterspell']);
    expect(stopped).toBe(true);
    expect(mages(roster)[0].reactionSpent).not.toBe(true);
    expect(mages(roster)[0].usesSpent).toEqual({ '3rd-level slots': 1 });
  });

  it('is not asked of somebody whose reaction is gone', () => {
    const roster = against([vex()]);
    const enc = activeEncounter(roster);
    const spent = updateEncounter(roster, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, reactionSpent: true } : c)) });
    const { asked, react } = asking();
    expect(mageCasts(spent, react, () => 0).stopped).toBe(true);
    expect(asked).toEqual(['c0: Fireball']);
  });

  it('can fail to stop it, by the edition’s own roll', () => {
    // 5.1: a 3rd-level slot against a 5th needs 15, and the mage is +3. 5.2: Vex saves against DC 14 at +6.
    const run = (face: number) => {
      const { react } = asking((who, _spell, choices) => (who === 'c0' ? choices.at(-1)!.id : choices[0].id));
      // The save 5.2 then asks of the mage is a 1.
      return mageCasts(against([vex()]), react, dice([face, 20], [1, 20]), ruleset === '2014' ? 'cone-of-cold' : 'fireball');
    };
    const failed = run(ruleset === '2014' ? 11 : 20);
    expect(failed.stopped).toBe(true);
    expect(mages(failed.roster)[0].reactionSpent).toBe(true);
    expect(run(ruleset === '2014' ? 12 : 1).stopped).toBe(false);
  });

  it('waits for both answers, and the replay meets the same dice with nothing spent twice', () => {
    const rolls: number[] = [];
    const roster = against([vex()]);
    const answers: string[] = [];
    const go = () => taped(rolls, () => {
      let next = 0;
      return mageCasts(roster, (who, blow, choices) => {
        if (next < answers.length) return answers[next++];
        throw new Unanswered(who, blow, choices);
      }, defaultRng);
    });
    const asked = () => {
      try {
        go();
      } catch (stop) {
        return (stop as Unanswered).blow;
      }
    };
    expect(asked()).toMatchObject({ by: 'Mage', label: 'Fireball' });
    answers.push('counterspell-slot-3');
    expect(asked()).toEqual({ by: 'Vex', label: 'Counterspell', level: 3 });
    answers.push('counterspell-3');
    const done = go();
    const length = rolls.length;
    const again = go();
    expect(rolls).toHaveLength(length);
    const said = (r: Roster) => activeEncounter(r).log!.map((l) => l.text);
    expect(said(again.roster)).toEqual(said(done.roster));
    expect(mages(again.roster)[0].usesSpent).toEqual({ '3rd-level slots': 2 });
  });

  it('keeps the slot spent on the answer when another stops the spell after all', () => {
    const roster = against([vex()], 2);
    const { asked, react } = asking();
    const done = takeAct(
      viewOf(roster, ruleset),
      { ...field(react), visible: null },
      { rosterId: 'c0', act: { type: 'cast', spellId: 'magic-missile', slot: 1, targets: Array<string>(3).fill(mages(roster)[0].id) } },
      () => 0,
    );
    if ('why' in done) throw new Error(done.why);
    // Vex has answered the first mage's, so has nothing left for the second's.
    expect(asked).toEqual(['Mage A: Magic Missile', 'c0: Counterspell', 'Mage B: Magic Missile']);
    const { play } = done.roster.entries[0];
    expect(play.slotsSpent[0] ?? 0).toBe(ruleset === '2014' ? 1 : 0);
    expect(play.slotsSpent[2]).toBe(1);
    expect(play.turn).toMatchObject({ action: true, reaction: true });
    expect(mages(done.roster).map((m) => m.hp)).toEqual(mages(roster).map((m) => m.hp));
  });

  it('can save a Hellish Rebuke that was countered', () => {
    const roster = against([warlock(ruleset), counterer(ruleset, 'Ally', ['counterspell'])]);
    const [mage] = mages(roster);
    const { asked, react } = asking();
    const v = viewOf(roster, ruleset);
    // Hit, the claw's die, then the fire's two and the mage's save.
    const next = strikesInto(v, field(react), roster, { name: 'Mage', id: mage.id }, [claw()], charOf(v, 'c0'), undefined,
      dice(...(ruleset === '2014' ? [[15, 20], [5, 8]] : [[15, 20], [5, 8], [1, 20]]) as [number, number][], [7, 10], [8, 10], [2, 20]));
    expect(asked).toEqual(['c0: Hellish Rebuke', 'Mage: Hellish Rebuke', 'c1: Counterspell']);
    expect(mages(next)[0].hp).toBe(mage.hp - 15);
    expect(next.entries[0].play.pactSpent).toBe(1);
    expect(next.entries[1].play.turn.reaction).toBe(true);
  });
});
