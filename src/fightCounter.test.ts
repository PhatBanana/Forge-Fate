import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, placeCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { counters } from './fightCounter';
import type { Blow, Choice } from './fightReact';
import { landDamage } from './fightDamage';
import { settleAfflictions } from './fightAfflictions';
import { arrive } from './fightSpells';
import { monsterCastingOf, wastedCast } from './casting';
import { castersOf } from './monsterSpells';
import { spellById } from './data/spells2024';
import { emptyPlay, setTurnSlot } from './play';
import type { Build, Ruleset } from './types';
import { charOf, fixtureMonster, monsterFixture, monsterOf, viewOf } from './test/fight';
import { buildOf, rosterOf } from './test/factories';

/** §205. Counterspell from either side, and the monsters whose spells it stops. */
const dungeon = generateDungeon('x', { rooms: 0, width: 24, height: 8 });
const caster = (over: Partial<Build> = {}): Build => {
  const base = buildOf();
  return {
    ...base, name: 'Vex', classes: [{ classId: 'sorcerer', level: 9 }], spellIds: ['counterspell', 'fireball'],
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
    weapons: { ...base.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...base.defenses, shield: false }, ...over,
  };
};
const table = (build = caster(), monster = 'mage', gap = 4): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  const [c, m] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, c.id, { x: 2, y: 3 }), m.id, { x: 2 + gap, y: 3 });
  return updateEncounter(rosterOf(build), enc);
};
const cast = (roster: Roster, by: 'mage' | 'Vex', level: number, answer: (choices: Choice[]) => string | null, d20: number | (() => number) = 0.5, over: Partial<Parameters<typeof counters>[2]> = {}, ruleset: Ruleset = '2014') => {
  const v = viewOf(roster, ruleset);
  const asked: { blow: Blow; choices: Choice[] }[] = [];
  const told: string[] = [];
  const done = counters(
    v, roster, { caster: by === 'mage' ? monsterOf(v) : charOf(v, 'c0'), spell: spellById('fireball', ruleset)!, level, ...over },
    {
      sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES,
      react: (_c, blow, choices) => {
        // §214: the answer to the answer is let go here, and asked about in fightReact.test.ts.
        if (blow.label === 'Counterspell') return null;
        asked.push({ blow, choices });
        return answer(choices);
      },
      reacted: (line) => void told.push(line),
    },
    typeof d20 === 'number' ? () => d20 : d20,
  );
  return { ...done, asked, told, play: done.roster.entries[0].play, log: (activeEncounter(done.roster).log ?? []).map((l) => l.text).join('\n') };
};
const first = (choices: Choice[]) => choices[0].id;
const last = (choices: Choice[]) => choices.at(-1)!.id;
const none = () => null;

describe('Counterspell, 5.1', () => {
  it('stops a spell no higher than its slot, without a roll', () => {
    const { stopped, asked, play, log, told } = cast(table(), 'mage', 3, first);
    expect(asked).toEqual([{ blow: { by: 'Mage', label: 'Fireball', level: 3 }, choices: [{ id: 'counterspell-slot-3', label: 'Counterspell, level 3 slot' }] }]);
    expect(stopped).toBe('2014');
    expect(play.slotsSpent[2]).toBe(1);
    expect(play.turn.reaction).toBe(true);
    expect(log).toMatch(/Mage’s Fireball fails/);
    expect(log).not.toMatch(/check/);
    expect(told).toHaveLength(2);
  });

  it('rolls against a higher one, or spends the slot that needs no roll', () => {
    // Charisma 16 is +3: an 11 makes 14 against DC 15, and a 12 makes it.
    const low = cast(table(), 'mage', 5, first, 10.5 / 20);
    expect(low.asked[0].choices.map((c) => c.label)).toEqual(['Counterspell, level 3 slot, DC 15 check', 'Counterspell, level 5 slot']);
    expect(low.stopped).toBeUndefined();
    expect(low.play.slotsSpent[2]).toBe(1);
    expect(low.log).toMatch(/ability check 14 vs DC 15: FAIL/);
    expect(cast(table(), 'mage', 5, first, 11.5 / 20).stopped).toBe('2014');
    const sure = cast(table(), 'mage', 5, last, 0);
    expect(sure.stopped).toBe('2014');
    expect(sure.play.slotsSpent[4]).toBe(1);
  });

  it('§241: rolls worse with Hex on the ability it is cast with', () => {
    const hexed = (ability: 'cha' | 'wis') => {
      const r = table();
      const [vex, mage] = activeEncounter(r).combatants;
      const enc = {
        ...activeEncounter(r),
        combatants: [vex, { ...mage, concentratingOn: 'Hex' }],
        marks: [{ by: mage.id, on: vex.id, spell: 'Hex' as const, ability }],
      };
      const faces = [0.95, 0];
      return cast(updateEncounter(r, enc), 'mage', 5, first, () => faces.shift() ?? 0.5);
    };
    expect(hexed('wis').stopped).toBe('2014');
    expect(hexed('cha').stopped).toBeUndefined();
  });

  it('is a monster’s as well, out of the slots on its block', () => {
    const { stopped, asked, roster } = cast(table(), 'Vex', 5, last);
    expect(asked[0].choices.map((c) => c.label)).toEqual([
      'Counterspell, level 3, 3 left, DC 15 check', 'Counterspell, level 5, 1 left',
    ]);
    expect(stopped).toBe('2014');
    expect(monsterOf(viewOf(roster))).toMatchObject({ reactionSpent: true, usesSpent: { '5th-level slots': 1 } });
  });

  it.each([
    ['a cantrip', () => cast(table(), 'mage', 0, first)],
    ['one more than 60 feet off', () => cast(table(caster(), 'mage', 13), 'mage', 3, first)],
    ['one with nothing to see', () => cast(table(), 'mage', 3, first, 0.5, { unseen: true })],
    ['a reaction already spent', () => {
      const r = table();
      return cast(updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true)), 'mage', 3, first);
    }],
    ['nobody who knows it', () => cast(table(caster({ spellIds: ['fireball'] })), 'mage', 3, first)],
    ['a caster in hiding', () => {
      const r = table();
      const enc = activeEncounter(r);
      const hidden = updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 20 } : c)) });
      return cast(hidden, 'mage', 3, first);
    }],
  ])('is not asked about %s', (_why, run) => {
    const { asked, stopped } = run();
    expect(asked).toEqual([]);
    expect(stopped).toBeUndefined();
  });

  it('tells the players what a monster did, and none of its numbers', () => {
    const { told, stopped } = cast(table(), 'Vex', 5, first, 0);
    expect(stopped).toBeUndefined();
    expect(told).toEqual(['Mage casts Counterspell on Vex’s Fireball.', 'It is not enough, and Vex’s Fireball stands.']);
    const r = table();
    const enc = activeEncounter(r);
    const hidden = updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 20 } : c)) });
    expect(cast(hidden, 'Vex', 3, first).told[0]).toBe('Something casts Counterspell on Vex’s Fireball.');
  });

  it('is not for anybody 5.1 has surprised', () => {
    const r = table();
    const enc = activeEncounter(r);
    const caught = updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => ({ ...c, surprised: true })) });
    expect(cast(caught, 'mage', 3, first).asked).toEqual([]);
  });

  it('costs nothing let go', () => {
    const roster = table();
    expect(cast(roster, 'mage', 3, none).roster).toBe(roster);
  });
});

describe('Counterspell, 5.2', () => {
  const modern = () => table(caster({ ruleset: '2024' }));

  it('asks a Constitution save of whoever is casting, at any level', () => {
    const failed = cast(modern(), 'mage', 5, first, 0, {}, '2024');
    expect(failed.asked[0].choices).toEqual([{ id: 'counterspell-slot-3', label: 'Counterspell, level 3 slot' }]);
    expect(failed.stopped).toBe('2024');
    expect(failed.log).toMatch(/Mage — CON save \d+ vs DC 15.*: FAIL/);
    expect(failed.told.join(' ')).not.toMatch(/vs DC/);
    expect(cast(modern(), 'mage', 5, first, 0.99, {}, '2024').stopped).toBeUndefined();
  });

  it('gives the slot back, where 5.1 does not, and neither holds a spell that failed', () => {
    const before = { ...emptyPlay(), slotsSpent: [1] };
    const paid = { ...before, slotsSpent: [1, 1], concentratingOn: 'Hold Person', turn: { ...before.turn, action: true } };
    const hold = spellById('hold-person', '2024')!;
    expect(wastedCast(before, paid, hold, true)).toMatchObject({ slotsSpent: [1], turn: { action: true }, concentratingOn: undefined });
    expect(wastedCast(before, paid, hold, false)).toMatchObject({ slotsSpent: [1, 1], concentratingOn: undefined });
  });
});

describe('a monster’s own spells', () => {
  const block = fixtureMonster('mage');
  const [list] = castersOf(block, '2014');
  const casting = (id: string) => monsterCastingOf(block, list, list.spells.find((s) => s.spell.id === id)!, '2014');

  it('land with the numbers on its block', () => {
    expect(casting('fireball')).toMatchObject({ label: 'Fireball', spell: true, area: { shape: 'sphere', feet: 20 }, effect: { kind: 'save', ability: 'dex', dc: 14, rolls: [{ dice: '8d6', type: 'fire' }] } });
    // A 9th-level caster's cantrip.
    expect(casting('fire-bolt')).toMatchObject({ effect: { kind: 'strikes', strikes: [{ toHit: 6, damage: [{ dice: '2d10', type: 'fire' }] }] } });
    expect(casting('fly')).toBeNull();
  });

  it('are found however the block writes them down', () => {
    const named = (id: string) => castersOf(monsterFixture.get(id)!, '2014').flatMap((c) => c.spells.map((s) => s.spell.id));
    expect(named('ice-mephit')).toEqual(['fog-cloud']);
    expect(castersOf(monsterFixture.get('ice-mephit')!, '2014')[0].spells[0].uses).toEqual({ key: 'Fog Cloud', times: 1 });
    expect(castersOf(monsterFixture.get('ice-mephit')!, '2014')[0].spells[0].level).toBe(1);
    expect(named('lamia')).toEqual(expect.arrayContaining(['major-image', 'charm-person', 'suggestion']));
    expect(named('lich')).toEqual(expect.arrayContaining(['melfs-acid-arrow']));
  });

  it('are cast at the level a 5.2 dragon’s other actions give', () => {
    const at = (desc: string) =>
      castersOf({ ...block, traits: [], actions: [
        { name: 'Multiattack', desc },
        { name: 'Spellcasting', desc: 'The dragon casts one of the following spells, using Charisma (spell save DC 21):\nAt Will: Detect Magic, Mind Spike' },
      ] }, '2024')[0].spells.map((s) => s.level);
    expect(at('It can replace one attack with a use of Spellcasting to cast Mind Spike (level 5 version).')).toEqual([1, 5]);
    expect(at('The dragon makes three Rend attacks.')).toEqual([1, 2]);
  });

  it('are held up by concentration, which hurting it can break', () => {
    const roster = table(caster(), 'cult-fanatic');
    const v0 = viewOf(roster);
    const fanatic = monsterOf(v0);
    const enc = activeEncounter(roster);
    const holding = updateEncounter(roster, { ...enc, combatants: enc.combatants.map((c) => (c.id === fanatic.id && c.kind === 'monster' ? { ...c, concentratingOn: 'Hold Person' } : c)) });
    const cult = fixtureMonster('cult-fanatic');
    const [spells] = castersOf(cult, '2014');
    const { effect } = monsterCastingOf(cult, spells, spells.spells.find((s) => s.spell.id === 'hold-person')!, '2014')!;
    const held = arrive(viewOf(holding), holding, { by: { name: 'Fanatic', id: fanatic.id }, label: 'Hold Person', effect: effect as never, spell: true }, [charOf(v0, 'c0').id], () => 0);
    expect(held.entries[0].play.conditions).toContain('paralyzed');
    const hit = (d20: number) => {
      const v = viewOf(held);
      const hurt = landDamage(v, held, monsterOf(v), 4, undefined, () => d20);
      return settleAfflictions(v, held, hurt, () => d20);
    };
    expect(activeEncounter(hit(0.95)).afflictions).toHaveLength(1);
    const freed = hit(0);
    expect(freed.entries[0].play.conditions).not.toContain('paralyzed');
    expect((activeEncounter(freed).log ?? []).map((l) => l.text).join('\n')).toMatch(/CON save .* to hold Hold Person: LOST[^]*loses concentration on Hold Person|loses concentration on Hold Person[^]*LOST/);
  });
});
