import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, startEncounter } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf, losesActionInZone } from './fightFacts';
import { speedOf } from './fightMovement';
import { arrive } from './fightSpells';
import { dropZone } from './fightZones';
import { crossSpellZones, placeSpellZone, spellZoneEdge } from './fightSpellZones';
import { spellById } from './data/spells2024';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { charOf, fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Ruleset } from './types';

const low = () => 0;
const high = () => 0.999999;
const table = (ruleset: Ruleset, monsters: [string, number][] = [['bandit', 8]]) => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 15 });
  for (const [id, hp] of monsters) {
    const monster = fixtureMonster(id);
    enc = addMonster(enc, monster, { rng: low });
    const last = enc.combatants.at(-1)!;
    enc = { ...enc, combatants: enc.combatants.map((c) => c.id === last.id && c.kind === 'monster' ? { ...c, hp, maxHp: hp } : c) };
  }
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: i * 2, y: 3 });
  });
  return updateEncounter(rosterOf({ ...wizard(), ruleset }, { ...fighter(), ruleset }), startEncounter(enc));
};
const foes = (r: Roster) => activeEncounter(r).combatants.filter((c) => c.kind === 'monster');
const caster = (r: Roster) => charOf(viewOf(r), 'c0');
const pc = (r: Roster) => charOf(viewOf(r), 'c1');
const on = (r: Roster, id: string) => conditionsOf(viewOf(r), activeEncounter(r).combatants.find((c) => c.id === id)!);
const casting = (r: Roster, id: string, ruleset: Ruleset, slot?: number) => {
  const spell = spellById(id, ruleset)!;
  return castingOf(viewOf(r).buildOf('c0')!, r.entries[0].play, spell, slot ?? spell.level)!;
};
const cast = (r: Roster, id: string, ruleset: Ruleset, targets: string[], rng = low) => {
  const { label, effect } = casting(r, id, ruleset);
  if (effect.kind === 'strikes' || effect.kind === 'zone') throw new Error('expected an arrival');
  return arrive(viewOf(r), r, { by: { id: caster(r).id, name: 'Wizard' }, label, effect, spell: true }, targets, rng);
};
const place = (r: Roster, id: string, ruleset: Ruleset, caught: string[] = [], rng = low) => {
  const { label, effect } = casting(r, id, ruleset);
  if (effect.kind !== 'zone' || 'lays' in effect) throw new Error('expected a standing area');
  if (effect.rule.concentration) r = updatePlay(r, 'c0', { ...r.entries[0].play, concentratingOn: label });
  return placeSpellZone(viewOf(r), r, caster(r).id, label, effect, { at: { x: 3, y: 3 }, angle: 0 }, caught, rng);
};

describe('§201: hit point spells', () => {
  it('2014 Sleep skips ineligible bodies before spending its pool on the smallest', () => {
    const start = table('2014', [['bandit', 24], ['skeleton', 1], ['bandit', 17], ['bandit', 2]]);
    const [large, undead, small, down] = foes(start);
    const setup = updateEncounter(start, { ...activeEncounter(start), combatants:
      activeEncounter(start).combatants.map((c) => c.kind === 'monster' && c.id === down.id ? { ...c, conditions: ['unconscious'] } : c),
    });
    const slept = cast(setup, 'sleep', '2014', [large.id, undead.id, small.id, down.id], high);
    expect(on(slept, small.id)).toEqual(['unconscious']);
    expect(on(slept, large.id)).toEqual([]);
    expect(on(slept, undead.id)).toEqual([]);
    expect(casting(start, 'sleep', '2014', 3).effect).toMatchObject({ kind: 'hp', rule: { dice: '9d8' } });
    expect(casting(table('2024'), 'sleep', '2024').effect).toMatchObject({ kind: 'save', ability: 'wis' });
  });

  it('2014 Color Spray skips blindness and wears off on the caster’s next turn', () => {
    const start = table('2014', [['bandit', 55], ['bandit', 20]]);
    const [sighted, blind] = foes(start);
    const setup = updateEncounter(start, { ...activeEncounter(start), combatants:
      activeEncounter(start).combatants.map((c) => c.kind === 'monster' && c.id === blind.id ? { ...c, conditions: ['blinded'] } : c),
    });
    const sprayed = cast(setup, 'color-spray', '2014', [blind.id, sighted.id], high);
    expect(on(sprayed, sighted.id)).toContain('blinded');
    const cleared = turnEdge(viewOf(sprayed), sprayed, caster(sprayed).id, 'start', low);
    expect(on(cleared, sighted.id)).toEqual([]);
    expect(on(cleared, blind.id)).toContain('blinded');
    expect(casting(table('2024'), 'color-spray', '2024').effect).toMatchObject({ kind: 'save', ability: 'con' });
  });

  it.each(['2014', '2024'] as const)('Power Word Stun lands without rolling at 150 in %s', (edition) => {
    const start = table(edition, [['bandit', 150]]);
    const id = foes(start)[0].id;
    const stunned = cast(start, 'power-word-stun', edition, [id], () => { throw new Error('initial save'); });
    expect(on(stunned, id)).toContain('stunned');
    expect(on(turnEdge(viewOf(stunned), stunned, id, 'end', high), id)).toEqual([]);
  });

  it('above 150, only 2024 stops movement, until the caster’s next turn', () => {
    const start = table('2024', [['bandit', 151]]);
    const id = foes(start)[0].id;
    const slowed = cast(start, 'power-word-stun', '2024', [id]);
    const saved = hydrateRoster(slowed)!;
    expect(on(saved, id)).toEqual([]);
    expect(speedOf(viewOf(saved), foes(saved)[0])).toBe(0);
    const clear = turnEdge(viewOf(saved), saved, caster(saved).id, 'start', low);
    expect(speedOf(viewOf(clear), foes(clear)[0])).toBeGreaterThan(0);
    const old = table('2014', [['bandit', 151]]);
    expect(activeEncounter(cast(old, 'power-word-stun', '2014', [foes(old)[0].id])).afflictions).toBeUndefined();
  });

  it('Power Word Kill bypasses temp HP and death saves, and rolls psychic damage above 100 in 2024', () => {
    const start = table('2024', [['bandit', 101]]);
    const withTempHp = updatePlay(start, 'c1', { ...start.entries[1].play, tempHp: 150 });
    const dead = cast(withTempHp, 'power-word-kill', '2024', [pc(start).id]);
    expect(dead.entries[1].play).toMatchObject({ currentHp: 0, tempHp: 0, deathSaves: { failures: 3 } });
    const id = foes(start)[0].id;
    const old = table('2014', [['bandit', 101]]);
    expect(foes(cast(old, 'power-word-kill', '2014', [foes(old)[0].id]))[0].hp).toBe(101);
    expect(foes(cast(start, 'power-word-kill', '2024', [id]))[0].hp).toBe(89);
  });
});

it('§201: a player hears that a creature was unaffected, not why', () => {
  const start = table('2014', [['skeleton', 1]]);
  const { label, effect } = casting(start, 'sleep', '2014');
  if (effect.kind !== 'hp') throw new Error('expected hit points');
  const told: string[] = [];
  const out = arrive(viewOf(start), start, {
    by: { id: caster(start).id, name: 'Wizard' }, label, effect, spell: true, tell: (line) => told.push(line),
  }, [foes(start)[0].id], high);
  expect(activeEncounter(out).log?.[0].text).toContain('undead are unaffected');
  expect(told.at(-1)).toBe('Skeleton — unaffected.');
});

it('§201: 2014 Sleep does not take a creature magic cannot put to sleep', () => {
  const start = table('2014', [['drow', 5]]);
  const id = foes(start)[0].id;
  expect(on(cast(start, 'sleep', '2014', [id], high), id)).toEqual([]);
});

describe('§201: standing spell areas', () => {
  it('2024 Web stops a crossing at entry and lets go on leaving or lost concentration', () => {
    const start = table('2024');
    const id = pc(start).id;
    const web = place(start, 'web', '2024');
    expect(on(web, id)).toEqual([]);
    const route = [2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 3 }));
    const result = crossSpellZones(viewOf(web), web, id, route, low);
    expect(result.route).toEqual(route.slice(0, 2));
    expect(on(result.roster, id)).toContain('restrained');
    const moved = updateEncounter(result.roster, placeCombatant(activeEncounter(result.roster), id, { x: 7, y: 3 }));
    expect(on(settleAfflictions(viewOf(moved), result.roster, moved, low), id)).toEqual([]);
    const lost = updatePlay(result.roster, 'c0', { ...result.roster.entries[0].play, concentratingOn: undefined });
    const cleared = settleAfflictions(viewOf(lost), result.roster, lost, low);
    expect(on(cleared, id)).toEqual([]);
    expect(activeEncounter(cleared).zones).toBeUndefined();
  });

  it('persists once-per-turn saves so exiting and entering again cannot prompt another roll', () => {
    const start = table('2024');
    const id = pc(start).id;
    const web = place(start, 'web', '2024');
    const route = [{ x: 2, y: 3 }, { x: 3, y: 3 }];
    const passed = crossSpellZones(viewOf(web), web, id, route, high).roster;
    const restored = hydrateRoster(passed)!;
    const again = crossSpellZones(viewOf(restored), restored, id, route, low).roster;
    expect(on(again, id)).toEqual([]);
    expect(activeEncounter(again).log).toEqual(activeEncounter(restored).log);
  });

  it('a save at the start of a turn does not use up the first time walking in', () => {
    const start = table('2024');
    const id = pc(start).id;
    const web = place(start, 'web', '2024');
    const inside = updateEncounter(web, placeCombatant(activeEncounter(web), id, { x: 3, y: 3 }));
    const stood = spellZoneEdge(viewOf(inside), inside, id, 'start', high);
    const outside = updateEncounter(stood, placeCombatant(activeEncounter(stood), id, { x: 2, y: 3 }));
    const back = crossSpellZones(viewOf(outside), outside, id, [{ x: 2, y: 3 }, { x: 3, y: 3 }], low);
    expect(on(back.roster, id)).toContain('restrained');
  });

  it('webs burn, and take what they held with them', () => {
    const start = table('2024', [['bandit', 40]]);
    const id = foes(start)[0].id;
    const web = place(start, 'web', '2024');
    const inside = updateEncounter(web, placeCombatant(activeEncounter(web), id, { x: 3, y: 3 }));
    const stuck = spellZoneEdge(viewOf(inside), inside, id, 'start', low);
    expect(on(stuck, id)).toContain('restrained');
    const fire = { id: 'f', label: 'Fire', shape: 'cube' as const, at: { x: 3, y: 3 }, feet: 5, angle: 0, tint: 0,
      effect: { surface: 'fire' as const } };
    const burnt = settleAfflictions(viewOf(stuck), stuck, dropZone(viewOf(stuck), stuck, fire, low), low);
    expect(on(burnt, id)).toEqual([]);
  });

  it('Black Tentacles hurts again on a second failure without holding twice', () => {
    const start = table('2024', [['bandit', 40]]);
    const id = foes(start)[0].id;
    const caught = place(start, 'evards-black-tentacles', '2024', [id]);
    const enc = activeEncounter(caught);
    const later = updateEncounter(caught, { ...enc, round: enc.round + 1 });
    const again = spellZoneEdge(viewOf(later), later, id, 'end', low);
    expect(foes(again)[0].hp).toBeLessThan(foes(caught)[0].hp);
    expect(activeEncounter(again).afflictions).toHaveLength(1);
  });

  it.each(['2014', '2024'] as const)('Stinking Cloud only triggers at turn start in %s', (edition) => {
    const start = table(edition);
    const id = pc(start).id;
    const cloud = place(start, 'stinking-cloud', edition, [id]);
    expect(losesActionInZone(viewOf(cloud), id)).toBeUndefined();
    const inside = spellZoneEdge(viewOf(cloud), cloud, id, 'start', low);
    expect(losesActionInZone(viewOf(inside), id)).toBe(edition === '2014' ? 'action' : 'both');
    expect(on(inside, id)).toEqual(edition === '2014' ? [] : ['poisoned']);
    expect(inside.entries[1].play.turn.action).toBe(true);
    const clear = turnEdge(viewOf(inside), inside, id, 'end', low);
    expect(on(clear, id)).toEqual([]);
    expect(losesActionInZone(viewOf(clear), id)).toBeUndefined();
  });

  it('Black Tentacles uses Strength on placement in 2024 and shares that save with the end edge', () => {
    const start = table('2024', [['bandit', 25]]);
    const id = foes(start)[0].id;
    const caught = place(start, 'evards-black-tentacles', '2024', [id]);
    expect(on(caught, id)).toContain('restrained');
    expect(foes(caught)[0].hp).toBe(22);
    expect(activeEncounter(caught).log?.[0].text).toContain('STR save');
    expect(spellZoneEdge(viewOf(caught), caught, id, 'end', low)).toBe(caught);
  });
});

it('§201: Fear permits the repeat save only on the end edge behind a sight blocker', () => {
  const start = table('2024');
  const prepared = updatePlay(start, 'c0', { ...start.entries[0].play, concentratingOn: 'Fear' });
  const id = foes(prepared)[0].id;
  const scared = cast(prepared, 'fear', '2024', [id]);
  const dungeon = generateDungeon('open', { rooms: 0, width: 20, height: 20 });
  const open = { dungeon, terrain: {}, elevation: {} };
  const blocked = { ...open, terrain: { '2,3': 'pillar' as const } };
  expect(turnEdge(viewOf(scared), scared, id, 'end', high, open)).toBe(scared);
  expect(turnEdge(viewOf(scared), scared, id, 'start', high, blocked)).toBe(scared);
  expect(on(turnEdge(viewOf(scared), scared, id, 'end', high, blocked), id)).toEqual([]);
});
