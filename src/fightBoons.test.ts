import { describe, expect, it } from 'vitest';
import { castingOf, payForCast, waysToPay } from './casting';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { acOf } from './fightFacts';
import { settleAfflictions } from './fightAfflictions';
import { crowding } from './fightSight';
import { failChanceOf, rollSave, saveOddsFor } from './fightSaves';
import { arrive, helps } from './fightSpells';
import { strikesInto } from './fightStrike';
import type { Strike } from './engine/strikes';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { turnFor } from './seatActs';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import { spellById } from './data/spells2024';
import type { Build, Ruleset } from './types';

/** §249: the commonest spells that help, and the two that undo it. */
const EDITIONS: Ruleset[] = ['2014', '2024'];
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = {
  sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const,
  houseRules: DEFAULT_HOUSE_RULES, visible: null,
};
const half = () => 0.5;
const bare = (over: Partial<Build>) => ({ ...wizard(), weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, armorId: 'none' as const, shield: false }, ...over });

/** A wizard whose turn it is, a fighter in armor and an ogre, side by side. */
function table(ruleset: Ruleset, over: Partial<Build> = {}): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 30 });
  enc = addCharacter(enc, 'c1', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: half });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  return updateEncounter(rosterOf(bare({ ruleset, ...over }), { ...fighter(), ruleset }), nextTurn(enc).encounter);
}
const [MAGE, FIGHTER, OGRE] = [0, 1, 2];
const who = (r: Roster, i: number) => activeEncounter(r).combatants.find((c) => (i === OGRE ? c.kind === 'monster' : c.kind === 'character' && c.rosterId === `c${i}`))!;
const see = (r: Roster, e: Ruleset) => viewOf(r, e);
const ac = (r: Roster, e: Ruleset, i: number) => acOf(see(r, e), who(r, i))!;
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const on = (r: Roster, i: number) => (activeEncounter(r).afflictions ?? []).filter((a) => a.on === who(r, i).id).map((a) => a.label);

/** Cast by the wizard, paid for and settled as the board does it. */
function cast(e: Ruleset, r: Roster, id: string, targets: number[], rng = () => 0.01, level?: number): Roster {
  const spell = spellById(id, e)!;
  const ctx = see(r, e).buildOf('c0')!;
  const { play } = r.entries[0];
  const casting = castingOf(ctx, play, spell, level ?? spell.level)!;
  if (casting.effect.kind !== 'save') throw new Error('expected a save');
  const paid = updatePlay(r, 'c0', payForCast(ctx, play, spell, waysToPay(ctx, play, spell).find((w) => w.kind === 'slot') ?? null).play);
  const out = arrive(see(paid, e), paid, { by: { id: who(r, MAGE).id, name: 'Mage' }, label: casting.label, effect: casting.effect, spell: true }, targets.map((i) => who(r, i).id), rng);
  return settleAfflictions(see(r, e), r, out, rng);
}
const blow = (over: Partial<Strike> = {}): Strike => ({ label: 'Club', toHit: 4, damage: [{ dice: '1d8', type: 'bludgeoning' }], magical: false, ...over });
const swing = (e: Ruleset, r: Roster, by: number, at: number, rng = half, strikes = [blow()]) =>
  strikesInto(see(r, e), field, r, { id: who(r, by).id, name: 'It' }, strikes, who(r, at), {}, rng);
const saves = (e: Ruleset, r: Roster, i: number) => saveOddsFor(see(r, e), r, who(r, i), 'wis', { spell: true })!;

describe.each(EDITIONS)('§249: spells that help, %s', (e) => {
  it('Bless adds a d4 to attacks and saves, and nobody rolls against it', () => {
    const start = table(e);
    const after = cast(e, start, 'bless', [MAGE, FIGHTER]);
    expect(log(after)).toMatch(/blessed \(\+1d4 on attack rolls and saves\)/);
    expect(log(after)).not.toMatch(/save .* vs DC/);
    expect(after.entries[0].play.concentratingOn).toBe('Bless');
    // d20 11, d4 3 and +4.
    const plain = log(swing(e, start, FIGHTER, OGRE));
    const blessed = log(swing(e, after, FIGHTER, OGRE));
    expect(plain).toMatch(/Club 15 vs/);
    expect(blessed).toMatch(/Club 18 vs AC 11 \(.*Bless \+3/);
    const before = rollSave(saves(e, start, FIGHTER), 'wis', 15, half);
    const now = rollSave(saves(e, after, FIGHTER), 'wis', 15, half);
    expect(now.total).toBe(before.total! + 3);
    expect(now.text).toMatch(/Bless \+3/);
    expect(failChanceOf(saves(e, after, FIGHTER), 15)).toBeCloseTo(failChanceOf(saves(e, start, FIGHTER), 15) - 0.125);
  });

  it('Bane takes one off, after a failed save', () => {
    const after = cast(e, table(e), 'bane', [OGRE]);
    expect(log(after)).toMatch(/CHA save .*FAIL, baned/);
    expect(log(swing(e, after, OGRE, FIGHTER))).toMatch(/Club 12 vs .*Bane −3/);
    expect(on(cast(e, table(e), 'bane', [OGRE], () => 0.99), OGRE)).toEqual([]);
  });

  it('two Blesses are one d4, and it ends with the concentration', () => {
    const after = cast(e, table(e), 'bless', [FIGHTER]);
    const enc = activeEncounter(after);
    const twice = updateEncounter(after, { ...enc, afflictions: [...enc.afflictions!, { ...enc.afflictions![0], id: 'x', by: who(after, OGRE).id }] });
    expect(saves(e, twice, FIGHTER).swings).toHaveLength(1);
    const dropped = updatePlay(after, 'c0', { ...after.entries[0].play, concentratingOn: undefined });
    expect(on(settleAfflictions(see(after, e), after, dropped, half), FIGHTER)).toEqual([]);
  });

  it('Shield of Faith is worth 2, on the card and to the dice', () => {
    const start = table(e);
    const after = cast(e, start, 'shield-of-faith', [FIGHTER]);
    expect(ac(after, e, FIGHTER)).toBe(ac(start, e, FIGHTER) + 2);
    expect(log(swing(e, after, OGRE, FIGHTER))).toContain(`vs AC ${ac(start, e, FIGHTER) + 2} (`);
  });

  it('Mage Armor gives 13 and Dexterity, only without armor, and only once', () => {
    const start = table(e);
    const dex = see(start, e).buildOf('c0')!.mods.dex;
    const after = cast(e, start, 'mage-armor', [MAGE]);
    expect(ac(start, e, MAGE)).toBe(10 + dex);
    expect(ac(after, e, MAGE)).toBe(13 + dex);
    expect(log(swing(e, after, OGRE, MAGE))).toContain(`vs AC ${13 + dex}`);
    expect(after.entries[0].play.concentratingOn).toBeUndefined();
    expect(on(cast(e, after, 'mage-armor', [MAGE]), MAGE)).toEqual(['Mage Armor']);
    expect(ac(cast(e, start, 'mage-armor', [FIGHTER]), e, FIGHTER)).toBe(ac(start, e, FIGHTER));
    // A shield still counts on top.
    const shielded = table(e, { defenses: { ...wizard().defenses, armorId: 'none', shield: true } });
    expect(ac(cast(e, shielded, 'mage-armor', [MAGE]), e, MAGE)).toBe(ac(shielded, e, MAGE) + 3);
  });

  it('Mage Armor takes the place of Unarmored Defense rather than adding to it', () => {
    const monk = table(e, { classes: [{ classId: 'monk', level: 3 }], baseScores: { str: 10, dex: 14, con: 12, int: 10, wis: 16, cha: 8 } });
    const was = ac(monk, e, MAGE);
    const { mods } = see(monk, e).buildOf('c0')!;
    expect(was).toBe(10 + mods.dex + mods.wis);
    const enc = activeEncounter(monk);
    const armored = updateEncounter(monk, { ...enc, afflictions: [{ id: 'm', on: who(monk, MAGE).id, by: 'x', label: 'Mage Armor', conditions: [], acBase: 13, save: { ability: 'wis', dc: 0, spell: true }, passes: 0, fails: 0 }] });
    expect(ac(armored, e, MAGE)).toBe(Math.max(was, 13 + mods.dex));
  });

  it('Faerie Fire gives attacks advantage, and an invisible target away', () => {
    const start = cast(e, table(e), 'greater-invisibility', [FIGHTER]);
    expect(log(swing(e, start, OGRE, FIGHTER))).toMatch(/disadvantage/);
    const enc = activeEncounter(start);
    const lit = updateEncounter(start, { ...enc, afflictions: [...enc.afflictions!, { ...enc.afflictions![0], id: 'f', label: 'Faerie Fire', conditions: [], lit: true, by: who(start, OGRE).id }] });
    const said = log(swing(e, lit, OGRE, FIGHTER));
    expect(said).toMatch(/advantage: Faerie Fire|Faerie Fire/);
    expect(said).not.toMatch(/disadvantage/);
    // And an archer beside it is seen again.
    expect(crowding(see(start, e), field, who(start, FIGHTER))).toHaveLength(0);
    expect(crowding(see(lit, e), field, who(lit, FIGHTER))).toHaveLength(1);
  });

  it('Invisibility helps the first swing, then it is gone', () => {
    const start = cast(e, table(e), 'invisibility', [FIGHTER]);
    const after = swing(e, start, FIGHTER, OGRE, half, [blow({ label: 'One' }), blow({ label: 'Two' })]);
    const [one] = log(after).split('\n').filter((l) => /One \d/.test(l));
    const [two] = log(after).split('\n').filter((l) => /Two \d/.test(l));
    expect(one).toMatch(/invisible/);
    expect(two).not.toMatch(/invisible/);
    expect(on(after, FIGHTER)).toEqual([]);
    expect(after.entries[1].play.conditions ?? []).not.toContain('invisible');
    expect(log(after)).toMatch(/they attacked/);
    expect(after.entries[0].play.concentratingOn).toBeUndefined();
    const greater = cast(e, table(e), 'greater-invisibility', [FIGHTER]);
    expect(on(swing(e, greater, FIGHTER, OGRE), FIGHTER)).toEqual(['Greater Invisibility']);
  });

  it('keeps the concentration while somebody else is still hidden by it', () => {
    const start = cast(e, table(e), 'invisibility', [MAGE, FIGHTER], half, 3);
    const after = swing(e, start, FIGHTER, OGRE);
    expect(on(after, FIGHTER)).toEqual([]);
    expect(on(after, MAGE)).toEqual(['Invisibility']);
    expect(after.entries[0].play.concentratingOn).toBe('Invisibility');
  });

  it('casting ends it too, but not the casting that began it', () => {
    const start = cast(e, table(e), 'invisibility', [MAGE]);
    expect(on(start, MAGE)).toEqual(['Invisibility']);
    const after = cast(e, start, 'mage-armor', [MAGE]);
    expect(on(after, MAGE)).toEqual(['Mage Armor']);
    expect(log(after)).toMatch(/they cast a spell/);
    expect(after.entries[0].play.concentratingOn).toBeUndefined();
  });

  it('survives being saved and read back', () => {
    let r = table(e);
    for (const id of ['mage-armor', 'shield-of-faith']) r = cast(e, r, id, [MAGE]);
    r = cast(e, r, 'bless', [MAGE, FIGHTER]);
    const back = hydrateRoster(JSON.parse(JSON.stringify(r)))!;
    expect(activeEncounter(back).afflictions).toEqual(activeEncounter(r).afflictions);
    expect(on(back, MAGE)).toContain('Bless');
  });
});

describe('§249: who they are for', () => {
  const known = (id: string) => ({ spellIds: [id], preparedIds: [id] });
  const offered = (id: string) => turnFor(see(table('2024', known(id)), '2024'), field)!.spells.find((s) => s.id === id)!;

  it('offers your own side for a boon, and whoever is there for a curse', () => {
    const r = table('2024', known('invisibility'));
    expect(offered('invisibility')).toMatchObject({ mends: true, targets: expect.arrayContaining([who(r, MAGE).id, who(r, FIGHTER).id]) });
    expect(offered('invisibility').targets).not.toContain(who(r, OGRE).id);
    expect(offered('invisibility').told).toBeUndefined();
    const ctx = see(r, '2024').buildOf('c0')!;
    const effect = (id: string) => castingOf(ctx, r.entries[0].play, spellById(id, '2024')!, 1)!.effect;
    expect([helps(effect('bless')), helps(effect('bane')), helps(effect('faerie-fire'))]).toEqual([true, false, false]);
  });
});
