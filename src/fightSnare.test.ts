import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, startEncounter } from './encounter';
import type { MonsterCombatant } from './encounter';
import { settleAfflictions } from './fightAfflictions';
import { conditionsOf } from './fightFacts';
import { snareOn, tearFree } from './fightGrapple';
import { arrive } from './fightSpells';
import { placeSpellZone, spellZoneEdge } from './fightSpellZones';
import { spellById } from './data/spells2024';
import { planTurn } from './engine/enemyTurn';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Build, Ruleset } from './types';

/** §208: a wizard's web, vines or tentacles, with a fighter and a goblin in them. */
const low = () => 0;
const face = (n: number) => () => (n - 0.5) / 20;
const table = (ruleset: Ruleset, them: Partial<Build> = {}) => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 15 });
  enc = addMonster(enc, fixtureMonster('goblin'), { rng: low });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 2 + i, y: 3 });
  });
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 99, maxHp: 99 } : c)) };
  return updateEncounter(rosterOf({ ...wizard(), ruleset }, { ...fighter(), ruleset, ...them }), startEncounter(enc));
};
const who = (r: Roster, i: number) => activeEncounter(r).combatants[i];
const held = (r: Roster, i: number) => conditionsOf(viewOf(r), who(r, i));
const said = (r: Roster) => activeEncounter(r).log![0].text;
const caught = (r: Roster, id: string, ruleset: Ruleset): Roster => {
  const spell = spellById(id, ruleset)!;
  const { label, effect } = castingOf(viewOf(r).buildOf('c0')!, r.entries[0].play, spell, spell.level)!;
  const on = updatePlay(r, 'c0', { ...r.entries[0].play, concentratingOn: label });
  const [by, ...them] = activeEncounter(r).combatants.map((c) => c.id);
  if (effect.kind === 'strikes') throw new Error('expected a save');
  if (effect.kind !== 'zone') return arrive(viewOf(on), on, { by: { id: by, name: 'Wizard' }, label, effect, spell: true }, them, low);
  if ('lays' in effect) throw new Error('expected a save');
  const laid = placeSpellZone(viewOf(on), on, by, label, effect, { at: { x: 1, y: 1 }, angle: 0 }, them, low);
  // A web and 2014's tentacles do not ask until somebody's turn starts in them.
  return them.reduce((out, one) => spellZoneEdge(viewOf(out), out, one, 'start', low), laid);
};
const tear = (r: Roster, i: number, rng: () => number) => {
  const out = tearFree(viewOf(r), r, who(r, i), rng);
  return settleAfflictions(viewOf(r), r, out, rng);
};

describe('breaking free', () => {
  it.each([
    ['web', '2014', 'Strength'], ['web', '2024', 'Athletics'],
    ['entangle', '2014', 'Strength'], ['entangle', '2024', 'Athletics'],
    ['evards-black-tentacles', '2014', 'Dexterity'], ['evards-black-tentacles', '2024', 'Athletics'],
  ] as const)('%s in %s asks a goblin for %s, and frees it alone', (id, ruleset, check) => {
    const r = caught(table(ruleset), id, ruleset);
    expect(held(r, 1)).toContain('restrained');
    expect(held(r, 2)).toContain('restrained');
    const out = tear(r, 2, face(20));
    expect(said(out)).toMatch(new RegExp(`no longer restrained — .*, broke free, ${check} \\d+ vs DC \\d+`));
    expect(held(out, 2)).not.toContain('restrained');
    expect(held(out, 1)).toContain('restrained');
    expect(who(out, 2)).toMatchObject({ actionSpent: true });
    expect(snareOn(viewOf(out), who(out, 2))).toBeUndefined();
  });

  it('spends the action on a try that fails', () => {
    const r = caught(table('2014'), 'web', '2014');
    const out = tear(r, 1, face(1));
    expect(said(out)).toMatch(/strains against Web — Strength \d+ vs DC \d+: still restrained\./);
    expect(held(out, 1)).toContain('restrained');
    expect(out.entries[1].play.turn.action).toBe(true);
  });

  it('needs the DC and not one more', () => {
    const r = caught(table('2014'), 'web', '2014');
    const { dc } = snareOn(viewOf(r), who(r, 2))!.save;
    // A goblin's Strength is 8.
    expect(held(tear(r, 2, face(dc + 1)), 2)).not.toContain('restrained');
    expect(held(tear(r, 2, face(dc)), 2)).toContain('restrained');
  });

  it('is asked again by a web they stay in', () => {
    const out = tear(caught(table('2014'), 'web', '2014'), 1, face(20));
    expect(held(spellZoneEdge(viewOf(out), out, who(out, 1).id, 'start', low), 1)).toContain('restrained');
  });

  it('adds a 2014 bard’s half proficiency, and counts poison and exhaustion against it', () => {
    const total = (r: Roster) => Number(/(?:Strength|Athletics) (-?\d+) vs/.exec(said(r))![1]);
    const plain = caught(table('2014', { classes: [{ classId: 'fighter', level: 5 }] }), 'web', '2014');
    const bard = caught(table('2014', { classes: [{ classId: 'bard', level: 5 }] }), 'web', '2014');
    expect(total(tear(bard, 1, face(2))) - total(tear(plain, 1, face(2)))).toBe(1);
    const { play } = plain.entries[1];
    expect(said(tear(updatePlay(plain, 'c1', { ...play, conditions: [...play.conditions, 'poisoned'] }), 1, face(2)))).toContain('(disadvantage)');
    expect(said(tear(updatePlay(plain, 'c1', { ...play, exhaustion: 1 }), 1, face(2)))).toContain('(disadvantage)');
    const newer = caught(table('2024'), 'web', '2024');
    const worn = updatePlay(newer, 'c1', { ...newer.entries[1].play, exhaustion: 2 });
    expect(total(tear(newer, 1, face(10))) - total(tear(worn, 1, face(10)))).toBe(4);
  });

  it('knows a Champion’s Remarkable Athlete in either edition', () => {
    const champion = (ruleset: Ruleset, level: number) =>
      caught(table(ruleset, { classes: [{ classId: 'fighter', level, subclassId: 'champion' }] }), 'web', ruleset);
    const total = (r: Roster) => Number(/Strength (-?\d+) vs/.exec(said(tear(r, 1, face(2))))![1]);
    // Half of three, rounded up.
    expect(total(champion('2014', 7)) - total(champion('2014', 6))).toBe(2);
    expect(said(tear(champion('2024', 3), 1, face(2)))).toContain('(advantage)');
    expect(said(tear(champion('2024', 2), 1, face(2)))).not.toContain('(advantage)');
  });

  it('leaves what else is holding them on', () => {
    const r = caught(table('2014'), 'web', '2014');
    const enc = activeEncounter(r);
    const mine = enc.afflictions!.find((a) => a.on === who(r, 2).id)!;
    const vines = { ...mine, id: 'x1', label: 'Entangle', zone: undefined };
    const two = updateEncounter(r, { ...enc, afflictions: [...enc.afflictions!, vines] });
    const out = tear(two, 2, face(20));
    expect(said(out)).toMatch(/still restrained/);
    expect(snareOn(viewOf(out), who(out, 2))!.label).toBe('Entangle');
    expect(held(tear(out, 2, face(20)), 2)).not.toContain('restrained');
  });

  it('survives a reload, and is not believed when it is nonsense', () => {
    const r = caught(table('2014'), 'web', '2014');
    expect(snareOn(viewOf(hydrateRoster(r)!), who(r, 1))!.tear).toBe('str');
    const enc = activeEncounter(r);
    const bad = updateEncounter(r, { ...enc, afflictions: enc.afflictions!.map((a) => ({ ...a, tear: 'cheese' as never })) });
    expect(activeEncounter(hydrateRoster(bad)!).afflictions).toBeUndefined();
  });

  it('is what a held monster does when it can hit nobody', () => {
    const goblin = who(table('2014'), 2) as MonsterCombatant;
    const self = { id: goblin.id, name: 'Goblin', side: 'foe' as const, at: { x: 5, y: 3 }, hp: 7, ac: 15 };
    const at = (x: number, more = {}) => planTurn({
      self, actors: [self, { id: 'c1', name: 'Fighter', side: 'party', at: { x, y: 3 }, hp: 30, ac: 16 }],
      options: [[{ label: 'Scimitar', toHit: 4, damage: [{ dice: '1d6+2', type: 'slashing' }] }]],
      budget: { base: 0, dash: 0 }, priceOf: () => null, candidates: [], snare: 'Web', ...more,
    });
    expect(at(12)).toMatchObject({ tear: true, reason: 'Goblin is held by Web and tries to break free.' });
    expect(at(6)).toMatchObject({ targetId: 'c1' });
    expect(at(6).tear).toBeUndefined();
    expect(at(6, { fleeing: true }).tear).toBe(true);
    expect(at(12, { snare: undefined }).reason).toMatch(/holds/);
  });
});
