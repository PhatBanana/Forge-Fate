import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { spellById } from './data/spells2024';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { deriveBuild } from './engine/character';
import { dungeonFrom } from './engine/dungeon';
import { guardiansAtEdge, guardiansOnWalk, placeGuardians } from './fightGuardians';
import { walkPlanFor } from './fightMovement';
import { crossSpellZones, placeSpellZone, spellZoneEdge } from './fightSpellZones';
import { loadHouseRules } from './houseRules';
import { sameSpell, strongestFirst } from './spellStack';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, rosterOf, wizard } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { Square } from './encounter';
import type { Ruleset } from './types';
import type { Zone } from './zones';

const field = {
  visible: null,
  sight: {
    dungeon: dungeonFrom('x', 'small', 0, {
      rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [],
    }),
    terrain: {}, elevation: {},
  },
  houseRules: loadHouseRules(),
  litAt: () => 'bright' as const,
};
/** Fails every save and rolls the same low face on every die. */
const fails = () => 0.2;

const caster = (ruleset: Ruleset, classId: 'cleric' | 'wizard', spellId: string) => ({
  ...buildOf({
    ruleset, classes: [{ classId, level: 9 }], spellIds: [spellId], preparedIds: [spellId],
    weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false },
  }),
});

/** Two casters and an ogre at (10, 5), outside both areas until one is moved. */
function table(ruleset: Ruleset, classId: 'cleric' | 'wizard', spellId: string) {
  const build = caster(ruleset, classId, spellId);
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  enc = addCharacter(enc, 'c1', { initiative: 40 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  enc = { ...enc, combatants: enc.combatants.map((c) => c.kind === 'monster' ? { ...c, hp: 500, maxHp: 500 } : c) };
  const [first, second, ogre] = enc.combatants;
  enc = placeCombatant(enc, first.id, { x: 5, y: 5 });
  enc = placeCombatant(enc, second.id, { x: 5, y: 7 });
  enc = placeCombatant(enc, ogre.id, { x: 12, y: 5 });
  const roster = updateEncounter(rosterOf(build, build), nextTurn(enc).encounter);
  return { roster, first, second, ogre, build };
}

const hurt = (roster: Roster, id: string) => {
  const c = activeEncounter(roster).combatants.find((x) => x.id === id)!;
  return c.kind === 'monster' ? c.maxHp - c.hp : 0;
};
const moveTo = (roster: Roster, id: string, to: Square) =>
  updateEncounter(roster, placeCombatant(activeEncounter(roster), id, to));
const newTurn = (roster: Roster) => updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);

/** Spirit Guardians from both clerics, at the given slot levels, in the order given. */
function auras(ruleset: Ruleset, slots: [number, number]) {
  const t = table(ruleset, 'cleric', 'spirit-guardians');
  let { roster } = t;
  [t.first, t.second].forEach((who, i) => {
    const id = `c${i}`;
    const paid = { ...roster.entries[i].play, concentratingOn: 'Spirit Guardians' };
    const casting = castingOf(deriveBuild(t.build), paid, spellById('spirit-guardians', ruleset)!, slots[i])!;
    roster = placeGuardians(updatePlay(roster, id, paid), who.id, casting, [i ? t.first.id : t.second.id]);
  });
  return { ...t, roster };
}

/** What one casting alone does to the ogre, for the sum to be compared with. */
function alone(ruleset: Ruleset, slot: number) {
  const t = auras(ruleset, [slot, slot]);
  const enc = activeEncounter(t.roster);
  const roster = updateEncounter(t.roster, { ...enc, zones: enc.zones!.slice(0, 1) });
  const inside = moveTo(roster, t.ogre.id, { x: 7, y: 6 });
  const edge = ruleset === '2014' ? 'start' : 'end';
  return hurt(guardiansAtEdge(viewOf(inside, ruleset), inside, t.ogre.id, edge, fails, field), t.ogre.id);
}

describe('§212: two castings of Spirit Guardians over one creature', () => {
  it.each([
    ['2014', 'start', [3, 5]], ['2014', 'start', [5, 3]], ['2024', 'end', [3, 5]], ['2024', 'end', [5, 3]],
  ] as const)('%s bites once at the turn %s, the stronger one, whichever was cast first %j', (ruleset, edge, slots) => {
    const { roster, ogre } = auras(ruleset, [...slots]);
    const inside = moveTo(roster, ogre.id, { x: 7, y: 6 });
    const after = guardiansAtEdge(viewOf(inside, ruleset), inside, ogre.id, edge, fails, field);
    expect(alone(ruleset, 5)).toBeGreaterThan(alone(ruleset, 3));
    expect(hurt(after, ogre.id)).toBe(alone(ruleset, 5));
  });

  it.each(['2014', '2024'] as const)('one step into both is one bite, the stronger, in %s', (ruleset) => {
    const { roster, ogre } = auras(ruleset, [3, 5]);
    const route = [{ x: 12, y: 5 }, { x: 8, y: 6 }];
    const after = guardiansOnWalk(viewOf(roster, ruleset), roster, ogre.id, route, fails, field);
    expect(hurt(after, ogre.id)).toBe(alone(ruleset, 5));
  });

  it.each(['2014', '2024'] as const)('walking on from the weaker into the stronger is not a second bite in %s', (ruleset) => {
    const { roster, ogre, second } = auras(ruleset, [5, 3]);
    // The second cleric stands further east, so a walk west meets the weaker area first.
    const moved = moveTo(roster, second.id, { x: 9, y: 5 });
    const shifted = updateEncounter(moved, {
      ...activeEncounter(moved),
      zones: activeEncounter(moved).zones!.map((z, i) => i ? { ...z, at: { x: 9, y: 5 } } : z),
    });
    const route = [13, 12, 11, 10, 9, 8, 7].map((x) => ({ x, y: 5 }));
    let after = guardiansOnWalk(viewOf(shifted, ruleset), shifted, ogre.id, route, fails, field);
    expect(hurt(after, ogre.id)).toBe(alone(ruleset, 3));
    after = newTurn(after);
    after = guardiansOnWalk(viewOf(after, ruleset), after, ogre.id, route, fails, field);
    expect(hurt(after, ogre.id)).toBe(alone(ruleset, 3) * 2);
  });

  it('2014 lets the one that bit at the start bite again on entry, and still not the other', () => {
    const { roster, ogre } = auras('2014', [3, 5]);
    let after = moveTo(roster, ogre.id, { x: 7, y: 6 });
    after = guardiansAtEdge(viewOf(after, '2014'), after, ogre.id, 'start', fails, field);
    const out = [7, 8, 9, 10, 9, 8, 7].map((x) => ({ x, y: 6 }));
    after = guardiansOnWalk(viewOf(after, '2014'), after, ogre.id, out, fails, field);
    expect(hurt(after, ogre.id)).toBe(alone('2014', 5) * 2);
  });

  it('2024 does not bite at the turn end after the other bit on the way in', () => {
    const { roster, ogre } = auras('2024', [3, 5]);
    const inside = moveTo(roster, ogre.id, { x: 7, y: 6 });
    const walked = guardiansOnWalk(viewOf(inside), inside, ogre.id, [{ x: 12, y: 5 }, { x: 7, y: 6 }], fails, field);
    expect(guardiansAtEdge(viewOf(walked), walked, ogre.id, 'end', fails, field)).toBe(walked);
  });

  it('two different spells each bite', () => {
    const { roster, ogre } = auras('2024', [3, 3]);
    const enc = activeEncounter(roster);
    const renamed = updateEncounter(roster, {
      ...enc, zones: enc.zones!.map((z, i) => i ? { ...z, label: 'Another aura' } : z),
    });
    const other = updatePlay(renamed, 'c1', { ...renamed.entries[1].play, concentratingOn: 'Another aura' });
    const inside = moveTo(other, ogre.id, { x: 7, y: 6 });
    const after = guardiansAtEdge(viewOf(inside), inside, ogre.id, 'end', fails, field);
    expect(hurt(after, ogre.id)).toBe(alone('2024', 3) * 2);
  });

  it.each(['2014', '2024'] as const)('halves speed once, not twice, in %s', (ruleset) => {
    const { roster, ogre } = auras(ruleset, [3, 3]);
    const enc = activeEncounter(roster);
    const one = updateEncounter(roster, { ...enc, zones: enc.zones!.slice(0, 1) });
    const cost = (r: Roster) => {
      const inside = moveTo(r, ogre.id, { x: 7, y: 6 });
      const live = activeEncounter(inside);
      const c = live.combatants.find((x) => x.id === ogre.id)!;
      return walkPlanFor(viewOf(inside, ruleset), field.sight, c, live.zones).walk!.cost.get('8,6');
    };
    expect(cost(roster)).toBe(cost(one));
    expect(cost(roster)).toBe(10);
  });
});

describe('§212: what counts as the same spell', () => {
  const zone = (id: string, over: Partial<Zone>): Zone =>
    ({ id, label: 'Web', shape: 'cube', at: { x: 0, y: 0 }, feet: 20, angle: 0, tint: 0, ...over });
  const by = (who: string, dc: number): Partial<Zone> =>
    ({ condition: { id: 'web', ruleset: '2024', by: who, dc } });

  it('needs a caster on both, two different ones, and one name', () => {
    expect(sameSpell(zone('a', by('p', 13)), zone('b', by('q', 15)))).toBe(true);
    expect(sameSpell(zone('a', by('p', 13)), zone('b', by('p', 15)))).toBe(false);
    expect(sameSpell(zone('a', by('p', 13)), zone('b', {}))).toBe(false);
    expect(sameSpell(zone('a', {}), zone('b', {}))).toBe(false);
    expect(sameSpell(zone('a', by('p', 13)), zone('b', { ...by('q', 15), label: 'Grease' }))).toBe(false);
  });

  it('puts the higher save first within a spell and leaves ties and other spells alone', () => {
    const list = [
      zone('a', by('p', 13)), zone('g', { ...by('p', 10), label: 'Grease' }),
      zone('b', by('q', 15)), zone('c', by('r', 15)),
    ];
    expect(strongestFirst(list).map((z) => z.id)).toEqual(['b', 'c', 'a', 'g']);
  });
});

describe('§212: two casters’ standing areas with a save', () => {
  /** Both cast over the same ground, the second with the harder save. */
  function both(ruleset: Ruleset, spellId: string) {
    const t = table(ruleset, 'wizard', spellId);
    const casting = castingOf(deriveBuild(t.build), t.roster.entries[0].play, spellById(spellId, ruleset)!, 4)!;
    if (casting.effect.kind !== 'zone') throw new Error('expected a standing area');
    let { roster } = t;
    [t.first, t.second].forEach((who, i) => {
      const effect = { ...casting.effect, dc: 13 + i } as Extract<typeof casting.effect, { kind: 'zone'; dc: number }>;
      roster = updatePlay(roster, `c${i}`, { ...roster.entries[i].play, concentratingOn: casting.label });
      roster = placeSpellZone(viewOf(roster, ruleset), roster, who.id, casting.label, effect,
        { at: { x: 12, y: 3 }, angle: 0 }, [], fails);
    });
    return { ...t, roster };
  }
  const lines = (roster: Roster) => (activeEncounter(roster).log ?? []).map((l) => l.text);
  const since = (before: Roster, after: Roster) => lines(after).filter((l) => !lines(before).includes(l));

  it.each(['2014', '2024'] as const)('walking into both webs asks for one save, the harder, in %s', (ruleset) => {
    const { roster, ogre } = both(ruleset, 'web');
    // Entering only counts on its own turn, which is the third.
    const outside = moveTo(newTurn(newTurn(roster)), ogre.id, { x: 11, y: 4 });
    const crossed = crossSpellZones(viewOf(outside, ruleset), outside, ogre.id,
      [{ x: 11, y: 4 }, { x: 12, y: 4 }], () => 0.999).roster;
    const said = since(outside, crossed);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('DC 14');
  });

  it.each(['2014', '2024'] as const)('Black Tentacles hurts once at the turn edge in %s', (ruleset) => {
    const { roster, ogre } = both(ruleset, 'evards-black-tentacles');
    const inside = moveTo(roster, ogre.id, { x: 12, y: 4 });
    const edge = ruleset === '2014' ? 'start' : 'end';
    const after = spellZoneEdge(viewOf(inside, ruleset), inside, ogre.id, edge, fails);
    expect(since(inside, after).filter((l) => l.includes('Black Tentacles'))).toHaveLength(1);
    expect(activeEncounter(after).afflictions).toHaveLength(1);
    // Next turn the one hold still counts for whichever casting is asked.
    const later = newTurn(after);
    const again = spellZoneEdge(viewOf(later, ruleset), later, ogre.id, edge, fails);
    expect(activeEncounter(again).afflictions).toHaveLength(1);
    expect(hurt(again, ogre.id)).toBeGreaterThan(hurt(after, ogre.id));
  });
});
