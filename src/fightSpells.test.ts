import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter } from './encounter';
import type { EncounterState } from './encounter';
import { setDormant, toggleMonsterCondition } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { arrive, halved, oddsAgainst } from './fightSpells';
import type { ArrivingEffect } from './fightSpells';
import { failChanceOf, rollSave, saveOddsFor } from './fightSaves';
import type { SaveOdds } from './fightSaves';
import { hpNowIn } from './fightFacts';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Build } from './types';

/**
 * §166. A spell arriving: one roll, everybody's own save, one write.
 */

/** Feeds the dice a script, face by face, then repeats the last. */
const faces = (...script: [face: number, die: number][]) => {
  let i = 0;
  return () => {
    const [face, die] = script[Math.min(i++, script.length - 1)];
    return (face - 0.5) / die;
  };
};

const table = (monster = 'ogre', builds: Build[] = [fighter(), wizard()], more = (e: EncounterState) => e): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  if (builds.length > 1) enc = addCharacter(enc, 'c1', { initiative: 10 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  return updateEncounter(rosterOf(...builds), more(enc));
};

const by = { name: 'Wren', id: 'who' };
const fire = (over: Partial<Extract<ArrivingEffect, { kind: 'save' }>> = {}): ArrivingEffect => ({
  kind: 'save', ability: 'dex', dc: 15, half: true, many: true, rolls: [{ dice: '2d6', type: 'fire' }], ...over,
});
const cast = (roster: Roster, effect: ArrivingEffect, ids: string[], rng: () => number, spell = true) =>
  arrive(viewOf(roster), roster, { by, label: 'Fireball', effect, spell }, ids, rng);
const lines = (roster: Roster) => (activeEncounter(roster).log ?? []).map((l) => l.text).reverse();
const lost = (before: Roster, after: Roster, id: string) => {
  const c = activeEncounter(before).combatants.find((x) => x.id === id)!;
  const now = activeEncounter(after).combatants.find((x) => x.id === id)!;
  return hpNowIn(viewOf(before), before, c) - hpNowIn(viewOf(after), after, now);
};

describe('a spell that calls for a save', () => {
  it('rolls the damage once and lets each of them save against it', () => {
    const roster = table();
    const v = viewOf(roster);
    const [who, ogre] = [charOf(v, 'c0').id, monsterOf(v).id];
    // 6 and 5 on the fire; the fighter rolls 20, the ogre 2.
    const after = cast(roster, fire(), [who, ogre], faces([6, 6], [5, 6], [20, 20], [2, 20]));
    expect(lost(roster, after, who)).toBe(5);
    expect(lost(roster, after, ogre)).toBe(11);
    const said = lines(after);
    expect(said[0]).toBe('Wren — Fireball: 11 fire.');
    expect(said[1]).toMatch(/DEX save \d+ vs DC 15: pass, takes 5\.$/);
    expect(said[2]).toMatch(/DEX save \d+ vs DC 15: FAIL, takes 11\.$/);
  });

  it('puts it on the caster\'s tally', () => {
    const roster = table();
    const ogre = monsterOf(viewOf(roster)).id;
    const after = cast(roster, fire(), [ogre], faces([6, 6], [6, 6], [1, 20]));
    expect(activeEncounter(after).tally?.who?.dealt).toBe(12);
  });

  it('does nothing on a pass when it is all or nothing', () => {
    const roster = table();
    const ogre = monsterOf(viewOf(roster)).id;
    const after = cast(roster, fire({ half: false }), [ogre], faces([6, 6], [6, 6], [20, 20]));
    expect(lost(roster, after, ogre)).toBe(0);
    expect(lines(after).at(-1)).toMatch(/pass, no damage\.$/);
  });

  it('puts each damage type through the defences by itself', () => {
    // A fire elemental is immune to the fire half and takes the radiant one.
    const roster = table('fire-elemental');
    const id = monsterOf(viewOf(roster)).id;
    const both = fire({ rolls: [{ dice: '1d6', type: 'fire' }, { dice: '1d6', type: 'radiant' }] });
    const after = cast(roster, both, [id], faces([6, 6], [4, 6], [1, 20]));
    expect(lost(roster, after, id)).toBe(4);
    expect(lines(after).at(-1)).toMatch(/takes 4 \(immune to fire\)/);
  });

  it('wakes a dormant monster it burns, and makes a caster hold on', () => {
    let roster = table('ogre', [fighter(), wizard()], (e) => setDormant(e, e.combatants.at(-1)!.id, true));
    const entry = roster.entries.find((e) => e.id === 'c1')!;
    roster = updatePlay(roster, 'c1', { ...entry.play, concentratingOn: 'Haste' });
    const v = viewOf(roster);
    const after = cast(roster, fire({ rolls: [{ dice: '1d6', type: 'fire' }] }), [charOf(v, 'c1').id, monsterOf(v).id], faces([3, 6], [1, 20]));
    expect(lines(after).some((l) => /activates!/.test(l))).toBe(true);
    expect(lines(after).some((l) => /to hold Haste: LOST/.test(l))).toBe(true);
    expect(after.entries.find((e) => e.id === 'c1')!.play.concentratingOn).toBeUndefined();
  });

  it('halves the total rather than each part, so nothing is lost to rounding', () => {
    expect(halved([13, 13])).toEqual([6, 7]);
    expect(halved([5])).toEqual([2]);
    expect(halved([1, 1, 1]).reduce((a, b) => a + b)).toBe(1);
  });

  it('says so when it catches nobody', () => {
    const after = cast(table(), fire(), [], faces([1, 6]));
    expect(lines(after)).toEqual(['Wren — Fireball catches nobody.']);
  });
});

describe('a spell that lands, and one that mends', () => {
  it('needs no roll to hit', () => {
    const roster = table();
    const id = monsterOf(viewOf(roster)).id;
    const after = cast(roster, { kind: 'sure', times: 1, rolls: [{ dice: '1d4+1', type: 'force' }] }, [id], faces([3, 4]));
    expect(lost(roster, after, id)).toBe(4);
  });

  it('picks somebody up off the floor', () => {
    let roster = table();
    const entry = roster.entries.find((e) => e.id === 'c0')!;
    roster = updatePlay(roster, 'c0', { ...entry.play, currentHp: 0, deathSaves: { successes: 1, failures: 2 } });
    const after = cast(roster, { kind: 'heal', dice: '1d4+3', targets: 1 }, [charOf(viewOf(roster), 'c0').id], faces([2, 4]));
    const play = after.entries.find((e) => e.id === 'c0')!.play;
    expect(play.currentHp).toBe(5);
    expect(play.deathSaves).toEqual({ successes: 0, failures: 0 });
  });
});

describe('what stands behind a save', () => {
  const oddsOf = (roster: Roster, ability: 'dex' | 'wis' | 'str', spell: boolean, kind: 'monster' | 'c0' = 'monster') => {
    const v = viewOf(roster);
    return saveOddsFor(v, roster, kind === 'monster' ? monsterOf(v) : charOf(v, 'c0'), ability, { spell })!;
  };

  it('reads Magic Resistance, against spells and nothing else', () => {
    const roster = table('imp');
    expect(oddsOf(roster, 'wis', true)).toMatchObject({ mode: 'advantage', notes: ['advantage: Magic Resistance'] });
    expect(oddsOf(roster, 'wis', false)).toMatchObject({ mode: 'normal', notes: [] });
  });

  it('gives a gnome cunning against magic, but not with the body', () => {
    const roster = table('ogre', [{ ...wizard(), raceId: 'gnome-forest' }]);
    expect(viewOf(roster).buildOf('c0')!.race.id).toBe('gnome-forest');
    expect(oddsOf(roster, 'wis', true, 'c0').mode).toBe('advantage');
    expect(oddsOf(roster, 'wis', false, 'c0').mode).toBe('normal');
    expect(oddsOf(roster, 'dex', true, 'c0').mode).toBe('normal');
  });

  it('fails the helpless without a roll, on the body and not the mind', () => {
    const stunned = table('ogre', [fighter()], (e) => toggleMonsterCondition(e, e.combatants.at(-1)!.id, 'stunned'));
    const odds = oddsOf(stunned, 'dex', true);
    expect(odds.fails).toBe(true);
    expect(rollSave(odds, 'dex', 10, () => 0.99)).toEqual({
      total: null, pass: false, text: 'DEX save vs DC 10 (stunned): FAIL',
    });
    expect(oddsOf(stunned, 'wis', true).fails).toBe(false);
  });

  it('hampers the restrained, and lets that cancel against an advantage', () => {
    const tie = (id: string) => table(id, [fighter()], (e) => toggleMonsterCondition(e, e.combatants.at(-1)!.id, 'restrained'));
    expect(oddsOf(tie('ogre'), 'dex', true).mode).toBe('disadvantage');
    expect(oddsOf(tie('imp'), 'dex', true).mode).toBe('normal');
  });

  it('knows a Rogue of 7th level evades and one of 6th does not', () => {
    const at = (level: number) => {
      const roster = table('ogre', [{ ...fighter(), classes: [{ classId: 'rogue', level }] }]);
      const v = viewOf(roster);
      const c = charOf(v, 'c0');
      return { roster, c, does: saveOddsFor(v, roster, c, 'dex', { spell: true })!.evasion };
    };
    expect(at(6).does).toBe(false);
    const { roster, c, does } = at(7);
    expect(does).toBe(true);
    // 12 fire: half on a failure, none on a pass.
    expect(lost(roster, cast(roster, fire({ dc: 30 }), [c.id], faces([6, 6], [6, 6], [1, 20])), c.id)).toBe(6);
    expect(lost(roster, cast(roster, fire({ dc: 5 }), [c.id], faces([6, 6], [6, 6], [20, 20])), c.id)).toBe(0);
  });

  it('puts a percentage on it that the dice keep', () => {
    const plain = { bonus: 2, mode: 'normal' as const, fails: false, notes: [], evasion: false };
    // DC 15 at +2 needs a 13: twelve faces in twenty fail.
    expect(failChanceOf(plain, 15)).toBeCloseTo(0.6);
    expect(failChanceOf({ ...plain, mode: 'advantage' }, 15)).toBeCloseTo(0.36);
    expect(failChanceOf({ ...plain, mode: 'disadvantage' }, 15)).toBeCloseTo(0.84);
    expect(failChanceOf({ ...plain, fails: true }, 1)).toBe(1);
    expect(failChanceOf({ ...plain, bonus: 30 }, 15)).toBe(0);
  });
});

describe('cover against a save', () => {
  const covered = (over = {}, coverAt = () => 'half' as const) => {
    const roster = table();
    const ogre = monsterOf(viewOf(roster));
    const at = { ...ogre, at: { x: 1, y: 1 } };
    const effect = fire(over) as Extract<ArrivingEffect, { kind: 'save' }>;
    return oddsAgainst(viewOf(roster), roster, at, { effect, spell: true, coverAt }) as SaveOdds;
  };

  it('is worth on a Dexterity save what it is worth to armor class', () => {
    const open = oddsAgainst(viewOf(table()), table(), monsterOf(viewOf(table())), {
      effect: fire() as Extract<ArrivingEffect, { kind: 'save' }>, spell: true,
    }) as SaveOdds;
    expect(covered().bonus).toBe(open.bonus + 2);
    expect(covered().notes).toEqual(['half cover +2']);
  });

  it('does nothing for the other saves, nor against Sacred Flame', () => {
    expect(covered({ ability: 'con' }).notes).toEqual([]);
    expect(covered({ ignoresCover: true }).notes).toEqual([]);
  });
});
