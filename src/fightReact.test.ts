import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, refreshMonster } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { defaultRng, taped } from './engine/dice';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { arrive } from './fightSpells';
import { Unanswered } from './fightReact';
import type { Blow, Choice } from './fightReact';
import { castersOf } from './monsterSpells';
import { acOf } from './fightFacts';
import type { Strike } from './engine/strikes';
import type { Monster } from './data/monsters';
import type { Build, Ruleset } from './types';
import { newTurn, setTurnSlot } from './play';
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
