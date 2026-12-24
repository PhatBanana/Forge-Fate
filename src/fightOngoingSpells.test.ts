import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { spellById } from './data/spells2024';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { deriveBuild } from './engine/character';
import { dungeonFrom } from './engine/dungeon';
import { legendarySaveOf } from './engine/saveAttack';
import { arrive } from './fightSpells';
import { guardiansAtEdge, guardiansOnPlacement, guardiansOnWalk, placeGuardians, settleGuardians } from './fightGuardians';
import { movingMark, setMark } from './fightMarks';
import { strikesInto } from './fightStrike';
import { loadHouseRules } from './houseRules';
import { damageMonster } from './monsterInstance';
import { takeAct, turnFor } from './seatActs';
import { readTurn } from './seatTurn';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, rosterOf, wizard } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { Square } from './encounter';
import type { Ruleset } from './types';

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

function table(ruleset: Ruleset, classId: 'ranger' | 'cleric' | 'wizard' = 'ranger') {
  const build = classId === 'wizard'
    ? { ...wizard(10), ruleset, preparedIds: ['fireball'], weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false } }
    : buildOf({
        ruleset, classes: [{ classId, level: 9 }],
        spellIds: ['hunters-mark', 'spirit-guardians'], preparedIds: ['hunters-mark', 'spirit-guardians'],
        weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false },
      });
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  const [caster, target, other] = enc.combatants;
  enc = placeCombatant(enc, caster.id, { x: 5, y: 5 });
  enc = placeCombatant(enc, target.id, { x: 7, y: 5 });
  enc = placeCombatant(enc, other.id, { x: 10, y: 5 });
  const roster = updateEncounter(rosterOf(build), nextTurn(enc).encounter);
  return { roster, caster, target, other, build, who: { name: 'Caster', id: caster.id } };
}

describe('marks', () => {
  it.each(['2014', '2024'] as const)('the seat casts without rolling in %s and only eligible attacks add dice', (edition) => {
    const { roster, caster, target, who } = table(edition);
    const view = viewOf(roster, edition);
    const cast = takeAct(view, field, { rosterId: 'c0', act: {
      type: 'cast', spellId: 'hunters-mark', slot: 1, targets: [target.id],
    } }, () => { throw new Error('marking should not roll dice'); });
    if ('why' in cast) throw new Error(cast.why);
    expect(activeEncounter(cast.roster).marks?.[0]).toMatchObject({ by: caster.id, on: target.id });
    const strike = { label: 'Ray', toHit: 20, spell: true, damage: [{ dice: '2', type: 'fire' }] };
    const after = strikesInto(viewOf(cast.roster, edition), field, cast.roster, who, [strike], target, undefined, () => 0.55);
    const hp = (r: typeof roster) => activeEncounter(r).combatants.find((c) => c.id === target.id);
    expect(hp(after)).toMatchObject({ hp: (target.kind === 'monster' ? target.hp : 0) - (edition === '2024' ? 6 : 2) });
  });

  it.each(['2014', '2024'] as const)('moves a dropped mark according to %s timing', (edition) => {
    let { roster, target, other, who } = table(edition);
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, concentratingOn: "Hunter's Mark" });
    roster = setMark(viewOf(roster), roster, who.id, target.id, "Hunter's Mark", false);
    const hit = { label: 'Sword', toHit: 20, damage: [{ dice: '200', type: 'slashing' }] };
    roster = strikesInto(viewOf(roster), field, roster, who, [hit], target, undefined, () => 0.5);
    const current = activeEncounter(roster).combatants.find((c) => c.id === who.id)!;
    expect(!!movingMark(viewOf(roster), roster, current)).toBe(edition === '2024');
    if (edition === '2014') {
      for (let i = 0; i < 3; i++) roster = updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);
    }
    const moved = takeAct(viewOf(roster), field, {
      rosterId: 'c0', act: { type: 'deed', deed: 'move-mark', bonus: true, target: other.id },
    });
    if ('why' in moved) throw new Error(moved.why);
    expect(activeEncounter(moved.roster).marks?.[0].on).toBe(other.id);
    expect(moved.roster.entries[0].play.turn.bonusAction).toBe(true);
  });
});

describe('Spirit Guardians', () => {
  it.each(['2014', '2024'] as const)('follows its caster, observes %s triggers and goes away on concentration loss', (edition) => {
    let { roster, target, other, who, build } = table(edition, 'cleric');
    const paid = { ...roster.entries[0].play, concentratingOn: 'Spirit Guardians' };
    const casting = castingOf(deriveBuild(build), paid, spellById('spirit-guardians', edition)!, 4)!;
    roster = placeGuardians(updatePlay(roster, 'c0', paid), who.id, casting, [other.id]);
    const rng = () => 0;
    const start = guardiansAtEdge(viewOf(roster), roster, target.id, 'start', rng);
    expect(start === roster).toBe(edition === '2024');
    const end = guardiansAtEdge(viewOf(roster), roster, target.id, 'end', rng);
    expect(end === roster).toBe(edition === '2014');
    if (edition === '2024') expect(guardiansAtEdge(viewOf(end), end, target.id, 'end', rng)).toBe(end);
    const at = { x: 12, y: 5 };
    const placed = updateEncounter(roster, placeCombatant(activeEncounter(roster), who.id, at));
    const walked = guardiansOnWalk(viewOf(placed), placed, who.id, [{ x: 5, y: 5 }, at], rng);
    expect(activeEncounter(walked).zones?.[0]).toMatchObject({ at, effect: { damage: { dice: '4d8' } } });
    const released = updatePlay(walked, 'c0', { ...paid, concentratingOn: undefined });
    expect(activeEncounter(settleGuardians(viewOf(released), released)).zones).toEqual([]);
  });
});

it('offers Sculpt Spells through the seat and spares only chosen targets from an empowered Fireball', () => {
  const { roster, target, other } = table('2024', 'wizard');
  const view = viewOf(roster);
  const at = { x: 8, y: 5 };
  const way = turnFor(view, field)!.spells.find((spell) => spell.id === 'fireball')!.ways[0];
  expect(way.sculpt).toBe(4);
  const cast = takeAct(view, field, { rosterId: 'c0', act: {
    type: 'place', spellId: 'fireball', slot: 3, at, spared: [target.id],
  } }, () => 0);
  if ('why' in cast) throw new Error(cast.why);
  const expected = damageMonster(view.encounter, other.id, 10);
  expect(activeEncounter(cast.roster).combatants.find((c) => c.id === target.id)).toMatchObject(target);
  expect(activeEncounter(cast.roster).combatants.find((c) => c.id === other.id))
    .toMatchObject(expected.combatants.find((c) => c.id === other.id)!);
});

it('reads Wing Attack from the legendary stat block and rolls it as a save', () => {
  const { roster, target, who } = table('2014');
  const wing = fixtureMonster('adult-red-dragon').legendary.find((ability) => ability.name.startsWith('Wing Attack'))!;
  const casting = legendarySaveOf(wing)!;
  expect(casting.area).toEqual({ shape: 'sphere', feet: 10, self: true });
  expect(casting.effect.kind).toBe('save');
  if (casting.effect.kind !== 'save') return;
  const next = arrive(viewOf(roster), roster, { by: who, label: casting.label, spell: false, effect: casting.effect }, [target.id], () => 0);
  expect(activeEncounter(next).log?.map((line) => line.text).join('\n')).toMatch(/DEX save .*DC 22.*takes 10/);
  // §200 reads the rest of the sentence, so the wings knock people down as well.
  expect(casting.effect.inflicts?.conditions).toEqual(['prone']);
});

// ------------------------------------------------------- where the order matters

const at = (roster: Roster, id: string) => activeEncounter(roster).combatants.find((c) => c.id === id)!;
const hurt = (roster: Roster, id: string) => {
  const c = at(roster, id);
  return c.kind === 'monster' ? c.maxHp - c.hp : 0;
};
const moveTo = (roster: Roster, id: string, to: Square) =>
  updateEncounter(roster, placeCombatant(activeEncounter(roster), id, to));

/** A cleric with the aura already up, nobody inside it yet. */
function aura(ruleset: Ruleset, spared: (t: ReturnType<typeof table>) => string[] = () => []) {
  const t = table(ruleset, 'cleric');
  let roster = moveTo(moveTo(t.roster, t.target.id, { x: 10, y: 5 }), t.other.id, { x: 20, y: 5 });
  const paid = { ...roster.entries[0].play, concentratingOn: 'Spirit Guardians' };
  const casting = castingOf(deriveBuild(t.build), paid, spellById('spirit-guardians', ruleset)!, 3)!;
  roster = placeGuardians(updatePlay(roster, 'c0', paid), t.who.id, casting, spared(t));
  return { ...t, roster };
}

/** Fails every save and rolls the middle of every die. */
const fails = () => 0.2;

describe('an aura crossing a creature’s space', () => {
  it.each(['2014', '2024'] as const)('the caster walking past somebody, in %s', (edition) => {
    const { roster, who, target } = aura(edition);
    const route = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((x) => ({ x, y: 5 }));
    const moved = moveTo(roster, who.id, route[route.length - 1]);
    const after = guardiansOnWalk(viewOf(moved, edition), moved, who.id, route, fails, field);
    expect(hurt(after, target.id) > 0).toBe(edition === '2024');
    expect(activeEncounter(after).zones![0].at).toEqual({ x: 15, y: 5 });
  });

  it('bites a creature that walks through once in a turn, and again the next', () => {
    let { roster, target } = aura('2024');
    const through = [10, 9, 8, 9, 10].map((x) => ({ x, y: 5 }));
    roster = guardiansOnWalk(viewOf(roster), roster, target.id, through, fails, field);
    const once = hurt(roster, target.id);
    expect(once).toBeGreaterThan(0);
    roster = guardiansOnWalk(viewOf(roster), roster, target.id, through, fails, field);
    expect(hurt(roster, target.id)).toBe(once);
    roster = updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);
    roster = guardiansOnWalk(viewOf(roster), roster, target.id, through, fails, field);
    expect(hurt(roster, target.id)).toBeGreaterThan(once);
  });

  it('lets 2014 count starting there and entering apart', () => {
    let { roster, target } = aura('2014');
    roster = moveTo(roster, target.id, { x: 7, y: 5 });
    roster = guardiansAtEdge(viewOf(roster), roster, target.id, 'start', fails, field);
    const started = hurt(roster, target.id);
    expect(started).toBeGreaterThan(0);
    const back = [7, 8, 9, 10, 9, 8, 7].map((x) => ({ x, y: 5 }));
    roster = guardiansOnWalk(viewOf(roster, '2014'), roster, target.id, back, fails, field);
    expect(hurt(roster, target.id)).toBeGreaterThan(started);
  });

  it('spares whoever was designated', () => {
    const { roster, target } = aura('2024', (t) => [t.target.id]);
    const through = [10, 9, 8].map((x) => ({ x, y: 5 }));
    expect(guardiansOnWalk(viewOf(roster), roster, target.id, through, fails, field)).toBe(roster);
  });

  it('answers a shove or a dragged token in a fight, but not the board being set', () => {
    const { roster, target } = aura('2024');
    const pushed = moveTo(roster, target.id, { x: 7, y: 5 });
    expect(hurt(guardiansOnPlacement(viewOf(pushed), roster, pushed, fails, field), target.id)).toBeGreaterThan(0);
    const setting = updateEncounter(pushed, { ...activeEncounter(pushed), round: 0 });
    expect(guardiansOnPlacement(viewOf(setting), roster, setting, fails, field)).toBe(setting);
  });

  it('counts a walk once when the same write is seen as a placement too', () => {
    const { roster, who, target } = aura('2024');
    const route = [5, 6, 7, 8].map((x) => ({ x, y: 5 }));
    const moved = moveTo(roster, who.id, { x: 8, y: 5 });
    const walked = guardiansOnWalk(viewOf(moved), moved, who.id, route, fails, field);
    const settled = guardiansOnPlacement(viewOf(walked), roster, walked, fails, field);
    expect(hurt(walked, target.id)).toBeGreaterThan(0);
    expect(hurt(settled, target.id)).toBe(hurt(walked, target.id));
  });

  it('does not count whoever the caster is dragging as walking in', () => {
    let { roster, who, target } = aura('2024', () => []);
    roster = moveTo(roster, target.id, { x: 6, y: 5 });
    roster = updateEncounter(roster, {
      ...activeEncounter(roster),
      combatants: activeEncounter(roster).combatants.map((c) =>
        c.id === target.id ? { ...c, conditions: ['grappled'], conditionSources: { grappled: who.id } } : c),
    });
    const route = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((x) => ({ x, y: 5 }));
    const moved = moveTo(moveTo(roster, who.id, { x: 15, y: 5 }), target.id, { x: 14, y: 5 });
    let after = guardiansOnWalk(viewOf(moved), moved, who.id, route, fails, field);
    after = guardiansOnWalk(viewOf(after), after, target.id, [{ x: 6, y: 5 }, { x: 14, y: 5 }], fails, field);
    after = guardiansOnPlacement(viewOf(after), roster, after, fails, field);
    expect(hurt(after, target.id)).toBe(0);
  });

  it('bites nobody once its caster cannot hold it', () => {
    let { roster, target } = aura('2024');
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, conditions: ['stunned'] });
    roster = moveTo(roster, target.id, { x: 7, y: 5 });
    expect(guardiansAtEdge(viewOf(roster), roster, target.id, 'end', fails, field)).toBe(roster);
    const settled = settleGuardians(viewOf(roster), roster);
    expect(activeEncounter(settled).zones).toEqual([]);
    expect(settled.entries[0].play.concentratingOn).toBeUndefined();
  });

  it('tells a phone nobody it cannot see', () => {
    const { roster, other } = table('2024', 'cleric');
    const hidden = updateEncounter(roster, {
      ...activeEncounter(roster),
      combatants: activeEncounter(roster).combatants.map((c) => (c.id === other.id ? { ...c, hidden: 15 } : c)),
    });
    const turn = turnFor(viewOf(hidden), field)!;
    const spell = turn.spells.find((s) => s.id === 'spirit-guardians')!;
    expect(spell.guardians).toBe(true);
    expect(spell.targets).not.toContain(other.id);
    expect(readTurn(JSON.parse(JSON.stringify(turn)))).toEqual(turn);
  });
});

describe('a mark dropping in the middle of a turn', () => {
  it('stops adding its dice when concentration goes, and never marks its own caster', () => {
    let { roster, caster, target, who } = table('2024');
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, concentratingOn: "Hunter's Mark" });
    expect(setMark(viewOf(roster), roster, who.id, caster.id, "Hunter's Mark", false)).toBe(roster);
    roster = setMark(viewOf(roster), roster, who.id, target.id, "Hunter's Mark", false);
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, concentratingOn: undefined });
    const hit = { label: 'Ray', toHit: 20, spell: true, damage: [{ dice: '2', type: 'fire' }] };
    const after = strikesInto(viewOf(roster), field, roster, who, [hit], target, undefined, () => 0.55);
    expect(hurt(after, target.id)).toBe(2);
  });

  it('is offered to the seat straight away in 2024, on the living, seen and not itself', () => {
    let { roster, caster, target, other, who } = table('2024');
    roster = updatePlay(roster, 'c0', { ...roster.entries[0].play, concentratingOn: "Hunter's Mark" });
    roster = setMark(viewOf(roster), roster, who.id, target.id, "Hunter's Mark", false);
    const hit = { label: 'Sword', toHit: 20, damage: [{ dice: '200', type: 'slashing' }] };
    roster = strikesInto(viewOf(roster), field, roster, who, [hit], target, undefined, () => 0.5);
    const deed = turnFor(viewOf(roster), field)!.deeds.find((d) => d.id === 'move-mark')!;
    expect(deed.targets).toEqual([other.id]);
    expect(deed.targets).not.toContain(caster.id);
  });
});

describe('Sculpt Spells and Empowered Evocation', () => {
  it('refuses to spare the caster, a stranger or somebody twice', () => {
    const { roster, who, target } = table('2024', 'wizard');
    const view = viewOf(roster);
    for (const spared of [[who.id], ['nobody'], [target.id, target.id]]) {
      expect(takeAct(view, field, { rosterId: 'c0', act: {
        type: 'place', spellId: 'fireball', slot: 3, at: { x: 6, y: 5 }, spared,
      } }, () => 0)).toEqual({ why: 'You cannot spare those targets.' });
    }
  });

  it('adds Intelligence once, from 10th level', () => {
    const cast = (level: number, spellId: string) => {
      const build = { ...wizard(level), preparedIds: [spellId] };
      return castingOf(deriveBuild(build), rosterOf(build).entries[0].play, spellById(spellId, '2014')!, 3)!;
    };
    const mod = deriveBuild(wizard(10)).mods.int;
    expect(mod).toBeGreaterThan(0);
    expect(cast(10, 'fireball').effect).toMatchObject({ rolls: [{ dice: `8d6+${mod}` }] });
    expect(cast(9, 'fireball').effect).toMatchObject({ rolls: [{ dice: '8d6' }] });
    const darts = cast(10, 'magic-missile').effect;
    if (darts.kind !== 'sure') throw new Error('darts always land');
    expect(darts.rolls[0].dice).toBe(`${darts.laterRolls![0].dice}+${mod}`);
  });
});

it.each([
  ['lich', 'Frightening Gaze', { range: 10, area: undefined }],
  ['lich', 'Disrupt Life', { excludesUndead: true, area: { shape: 'sphere', feet: 20, self: true } }],
  ['solar', 'Searing Burst', { area: { shape: 'sphere', feet: 10, self: true } }],
])('reads the %s’s %s off its block', (id, name, want) => {
  const casting = legendarySaveOf(fixtureMonster(id).legendary.find((a) => a.name.startsWith(name))!)!;
  for (const [key, value] of Object.entries(want)) expect(casting[key as keyof typeof casting]).toEqual(value);
});
