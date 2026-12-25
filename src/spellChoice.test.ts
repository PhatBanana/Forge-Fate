import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { spellById } from './data/spells2024';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { deriveBuild } from './engine/character';
import { dungeonFrom } from './engine/dungeon';
import { badCheckOn, rollHide } from './fightGrapple';
import { hydrateMarks, marksOn, movingMark, settleMarks } from './fightMarks';
import { loadHouseRules } from './houseRules';
import { damageMonster } from './monsterInstance';
import { emptyPlay } from './play';
import { takeAct, turnFor } from './seatActs';
import type { Done } from './seatActs';
import { isActAsk, readTurn } from './seatTurn';
import { choicesOf, chosenOf, withChoice } from './spellChoice';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, rosterOf, wizard } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import { ABILITIES } from './types';
import type { Ruleset } from './types';

/** §241. What a spell does, where that is the caster's to say. */
const field = {
  visible: null,
  sight: {
    dungeon: dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] }),
    terrain: {}, elevation: {},
  },
  houseRules: loadHouseRules(),
  litAt: () => 'bright' as const,
};
const build = (ruleset: Ruleset, spellId: string) => buildOf({
  name: 'Vex', ruleset, classes: [spellId === 'hex' ? { classId: 'warlock', level: 11 } : { classId: 'wizard', level: 11 }],
  spellIds: [spellId], preparedIds: [spellId], weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false },
});
function table(ruleset: Ruleset, spellId: string) {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  for (let i = 0; i < 2; i++) enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  const [me, ogre, other] = enc.combatants;
  [me, ogre, other].forEach((c, i) => { enc = placeCombatant(enc, c.id, { x: 5 + i * 2, y: 5 }); });
  const roster = updateEncounter(rosterOf(build(ruleset, spellId)), nextTurn(enc).encounter);
  const view = viewOf(roster, ruleset);
  const option = turnFor(view, field)!.spells.find((s) => s.id === spellId)!;
  const cast = (choice?: string) =>
    takeAct(view, field, { rosterId: 'c0', act: {
      type: 'cast', spellId, slot: option.ways[0].slot, targets: [ogre.id], ...(choice ? { choice } : {}),
    } }, () => 0);
  return { roster, view, option, cast, me, ogre, other };
}
const done = (result: Done | { why: string }): Done => {
  if ('why' in result) throw new Error(result.why);
  return result;
};
const named = (roster: Roster, id: string) => activeEncounter(roster).combatants.find((c) => c.id === id)!;

describe('Hex', () => {
  it.each(['2014', '2024'] as const)('is on the ability its caster names, and only that one, in %s', (edition) => {
    const { option, cast, ogre, other } = table(edition, 'hex');
    expect(option.choices?.map((c) => c.id)).toEqual(ABILITIES);
    const { roster, lines } = done(cast('dex'));
    const view = viewOf(roster, edition);
    expect(lines).toContain('Vex places Hex: disadvantage on Dexterity checks.');
    expect(activeEncounter(roster).log?.[0].text).toMatch(/places Hex on Ogre.*: disadvantage on Dexterity checks\./);
    expect(ABILITIES.filter((a) => badCheckOn(view, named(roster, ogre.id), a))).toEqual(['dex']);
    expect(badCheckOn(view, named(roster, other.id), 'dex')).toBe(false);
  });

  it('is on Strength when an older phone does not say', () => {
    const { cast, ogre } = table('2024', 'hex');
    const { roster } = done(cast());
    expect(marksOn(roster, ogre.id)).toMatchObject([{ spell: 'Hex', ability: 'str' }]);
  });

  it('makes the check itself worse', () => {
    const { cast, ogre } = table('2014', 'hex');
    const dice = () => { const faces = [0.9, 0.1]; return () => faces.shift() ?? 0.1; };
    const hides = (roster: Roster) =>
      activeEncounter(rollHide(viewOf(roster), roster, named(roster, ogre.id), false, dice())).log![0].text;
    // The ogre's Dexterity is 8: 19 less one, or the 3 beside it.
    expect(hides(done(cast('wis')).roster)).toMatch(/Stealth 18/);
    expect(hides(done(cast('dex')).roster)).toMatch(/Stealth 2/);
  });

  it('ends with the concentration, and keeps its ability when it moves', () => {
    const { cast, ogre, other, me } = table('2024', 'hex');
    let { roster } = done(cast('wis'));
    const lost = updatePlay(roster, 'c0', { ...roster.entries[0].play, concentratingOn: undefined });
    expect(badCheckOn(viewOf(lost), named(lost, ogre.id), 'wis')).toBe(false);

    roster = updateEncounter(roster, damageMonster(activeEncounter(roster), ogre.id, 500));
    roster = settleMarks(viewOf(roster), roster);
    expect(marksOn(roster, ogre.id)).toEqual([]);
    for (let i = 0; i < 3; i++) roster = updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, turn: emptyPlay().turn });
    expect(movingMark(viewOf(roster), roster, named(roster, me.id))).toBeTruthy();
    const moved = done(takeAct(viewOf(roster), field, { rosterId: 'c0', act: { type: 'deed', deed: 'move-mark', bonus: true, target: other.id } }, () => 0));
    expect(marksOn(moved.roster, other.id)).toMatchObject([{ ability: 'wis' }]);
  });

  it('comes back off the disk, and one with an ability nobody has does not', () => {
    const mark = { by: 'a', on: 'b', spell: 'Hex' };
    expect(hydrateMarks([mark, { ...mark, ability: 'cha' }, { ...mark, ability: 'luck' }])).toEqual([mark, { ...mark, ability: 'cha' }]);
  });
});

describe('one effect or another', () => {
  it.each([
    ['blindness-deafness', '2014', 'deafened'],
    ['blindness-deafness', '2024', 'deafened'],
    ['eyebite', '2014', 'frightened'],
    ['eyebite', '2024', 'poisoned'],
  ] as const)('%s in %s leaves them %s when that is what was asked for', (spellId, edition, wanted) => {
    const { cast, ogre, option } = table(edition, spellId);
    expect(option.choices?.map((c) => c.id)).toContain(wanted);
    const { roster } = done(cast(wanted));
    const held = activeEncounter(roster).afflictions!.find((a) => a.on === ogre.id)!;
    expect(held.conditions).toEqual([wanted]);
    // Asleep is the one that ends with a blow.
    expect(held.onDamage).toBeUndefined();
  });

  it('does the first when nobody says, and refuses what it cannot do', () => {
    const { cast, option, ogre } = table('2024', 'blindness-deafness');
    expect(cast('stunned')).toEqual({ why: 'Blindness/Deafness cannot do that.' });
    const { roster } = done(cast());
    expect(activeEncounter(roster).afflictions!.find((a) => a.on === ogre.id)!.conditions).toEqual([option.choices![0].id]);
  });

  it('asks nothing of a spell that does one thing', () => {
    const casting = castingOf(deriveBuild(build('2024', 'hold-person')), emptyPlay(), spellById('hold-person', '2024')!, 2)!;
    expect(choicesOf(casting.effect)).toEqual([]);
    expect(withChoice(casting.effect, 'str')).toBeNull();
    expect(chosenOf(casting.effect)).toBe('paralyzed');
  });
});

it('is read off the wire whole, and not when it is misshapen', () => {
  const { view } = table('2024', 'hex');
  const turn = turnFor(view, field)!;
  expect(readTurn(JSON.parse(JSON.stringify(turn)))!.spells[0].choices).toHaveLength(6);
  expect(readTurn({ ...turn, spells: [{ ...turn.spells[0], choices: ['str'] }] })!.spells).toEqual([]);
  const ask = (choice: unknown) => ({ rosterId: 'c0', id: 'a', turn: 't', act: { type: 'cast', spellId: 'hex', slot: 1, targets: ['m'], choice } });
  expect(isActAsk(ask('dex'))).toBe(true);
  expect(isActAsk(ask(3))).toBe(false);
});
