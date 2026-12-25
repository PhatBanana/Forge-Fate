import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant, Square } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { feetBetween, planTurn } from './engine/enemyTurn';
import type { Actor } from './engine/enemyTurn';
import { opportunityStrike } from './engine/reactions';
import { routineOptions, strikeOf } from './engine/strikes';
import { webOf, webStrikeOf } from './engine/webs';
import { bestCast, bestWeb, castPlanned, rechargeAtStart } from './fightMonsterCast';
import { settleAfflictions } from './fightAfflictions';
import { acOf, conditionsOf, hpNowOf } from './fightFacts';
import { snareOn, tearFree } from './fightGrapple';
import { strikesInto } from './fightStrike';
import { burnsFor, cutsFor, cutWeb } from './fightWebs';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Build } from './types';

/** §209: a spider's web, shot, torn, cut and planned. One open room. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const face = (n: number) => () => (n - 0.5) / 20;
const newer = (fixture2024 as unknown as { records: Monster[] }).records;
const block = (id: string): Monster => newer.find((m) => m.id === id) ?? fixtureMonster(id);
const see = (r: Roster) => ({ ...viewOf(r), monsterById: block });
const sword: Partial<Build> = { weapons: { mainHandId: 'longsword', magicBonus: {} } };
const staff: Partial<Build> = { weapons: { mainHandId: 'quarterstaff', magicBonus: {} } };

/** The monster first, then a fighter and a wizard. */
const table = (monster: string, at: Square[], first: Partial<Build> = sword): Roster => {
  let enc = addMonster(emptyEncounter(), block(monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1'].slice(0, at.length)) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, [{ x: 3, y: 8 }, ...at][i]);
  });
  const { encounter } = nextTurn({ ...enc, combatants: enc.combatants.map((c, i) => ({ ...c, initiative: 30 - i })) });
  return updateEncounter(rosterOf({ ...fighter(), ...first }, { ...wizard(), ...staff }), encounter);
};
const who = (r: Roster, i: number) => activeEncounter(r).combatants[i];
const held = (r: Roster, i: number) => conditionsOf(see(r), who(r, i)).includes('restrained');
const log = (r: Roster) => activeEncounter(r).log!.map((l) => l.text);
const plan = (r: Roster, feet = 30) => {
  const v = see(r);
  const self = who(r, 0) as MonsterCombatant;
  const actors: Actor[] = v.encounter.combatants.map((c) => ({
    id: c.id, name: c.kind === 'monster' ? c.label : c.rosterId, side: c.kind === 'monster' ? 'foe' : 'party', at: c.at, hp: hpNowOf(v, c), ac: acOf(v, c) ?? 10,
  }));
  const candidates: Square[] = [];
  for (let x = 1; x < 29; x++) for (let y = 1; y < 15; y++) candidates.push({ x, y });
  const party = actors.filter((a) => a.side === 'party').map((a) => a.id);
  return planTurn({
    self: actors[0], actors, options: routineOptions(block(self.monsterId)), budget: { base: feet, dash: feet * 2 },
    candidates, priceOf: (at) => feetBetween(self.at!, at),
    castFrom: (spots) => bestCast(v, sight, self, party, spots),
    webFrom: (spots) => bestWeb(v, sight, self, party, spots),
  });
};
const shoot = (r: Roster, rng: () => number) => {
  const p = plan(r);
  return castPlanned(see(r), r, who(r, 0).id, p.cast!, field, rng)!;
};
const caught = (monster: string, first?: Partial<Build>) => {
  const both = monster.startsWith('2024') ? 1 : 20;
  return shoot(table(monster, [{ x: 12, y: 8 }, { x: 12, y: 9 }], first), face(both));
};

describe('reading a web', () => {
  it.each([
    ['ettercap', 'Web', ['bludgeoning']],
    ['giant-spider', 'Web', ['bludgeoning', 'poison', 'psychic']],
    ['2024:ettercap', 'Web Strand', ['bludgeoning', 'poison', 'psychic']],
    ['2024:giant-spider', 'Web', ['poison', 'psychic']],
  ])('%s: what it takes to destroy it', (id, name, immune) => {
    const web = webOf(block(id).actions.find((a) => a.name === name)!.desc)!;
    expect({ ...web, immune: [...web.immune].sort() }).toEqual({ ac: 10, hp: 5, immune, vulnerable: ['fire'] });
  });

  it('is never one of its ordinary swings', () => {
    const web = fixtureMonster('giant-spider').actions.find((a) => a.name === 'Web')!;
    expect(strikeOf(web)).toBeNull();
    expect(webStrikeOf(web)).toEqual({ label: 'Web', toHit: 5, damage: [], range: { ranged: { normal: 30, long: 60 } } });
    expect(routineOptions(fixtureMonster('giant-spider')).flat().map((s) => s.label)).toEqual(['Bite']);
    expect(webStrikeOf({ name: 'Shove', desc: 'It shoves.', toHit: 5 })).toBeNull();
  });
});

describe('being caught in one', () => {
  it('restrains whoever a 2014 web hits, with the DC its own words give and no save', () => {
    const r = table('giant-spider', [{ x: 8, y: 8 }]);
    const web = webStrikeOf(fixtureMonster('giant-spider').actions.find((a) => a.name === 'Web')!)!;
    const told: string[] = [];
    const at = (n: number) => strikesInto(see(r), field, r, { name: 'Spider', id: who(r, 0).id }, [web], who(r, 1), { tell: (l) => told.push(l) }, face(n));
    const hit = at(19);
    expect(held(hit, 1)).toBe(true);
    expect(hpNowOf(see(hit), who(hit, 1))).toBe(hpNowOf(see(r), who(r, 1)));
    expect(told[0]).toBe('Spider — Web 24: hits Basher.');
    expect(log(hit)[1]).toMatch(/Web 24 vs AC \d+: hits Basher\.$/);
    expect(snareOn(see(hit), who(hit, 1))).toMatchObject({ tear: 'str', save: { dc: 12 }, web: { ac: 10, hp: 5 } });
    expect(held(at(2), 1)).toBe(false);
  });

  it('is torn on the number and not one under', () => {
    const r = caught('giant-spider');
    const i = held(r, 1) ? 1 : 2;
    const str = see(r).buildOf(i === 1 ? 'c0' : 'c1')!.mods.str;
    expect(held(tearFree(see(r), r, who(r, i), face(12 - str)), i)).toBe(false);
    expect(held(tearFree(see(r), r, who(r, i), face(11 - str)), i)).toBe(true);
  });

  it('has no check to make in 2024', () => {
    const r = caught('2024:giant-spider');
    const i = held(r, 1) ? 1 : 2;
    expect(held(r, i)).toBe(true);
    expect(snareOn(see(r), who(r, i))).toBeUndefined();
    expect(activeEncounter(r).afflictions![0].web).toMatchObject({ hp: 5 });
  });

  it('survives a reload, and a broken one does not', () => {
    const r = caught('giant-spider');
    expect(activeEncounter(hydrateRoster(r)!).afflictions).toEqual(activeEncounter(r).afflictions);
    const [a] = activeEncounter(r).afflictions!;
    const bad = updateEncounter(r, { ...activeEncounter(r), afflictions: [{ ...a, web: { ac: 10 } as never }] });
    expect(activeEncounter(hydrateRoster(bad)!).afflictions).toBeUndefined();
  });
});

describe('cutting it', () => {
  /** The fighter held in the web of a 2024 spider, whoever the plan preferred. */
  const stuck = (monster: string, first: Partial<Build> = sword) => {
    const r = caught(monster, first);
    const [a] = activeEncounter(r).afflictions!;
    const on = who(r, 1).id;
    const play = { ...r.entries[0].play, conditions: ['restrained'] };
    const clean = updatePlay(updatePlay(r, 'c1', { ...r.entries[1].play, conditions: [], conditionSources: {} }), 'c0', play);
    return updateEncounter(clean, { ...activeEncounter(clean), afflictions: [{ ...a, on }] });
  };
  const swing = (r: Roster, i: number, rng: () => number) => {
    const { cuts } = cutsFor(see(r), who(r, i), field);
    const out = cutWeb(see(r), r, who(r, i), cuts[0], field, rng);
    return settleAfflictions(see(r), r, out, rng);
  };

  it('frees them at no hit points, for one swing of the action', () => {
    const r = stuck('2024:giant-spider');
    const out = swing(r, 1, face(16));
    expect(held(out, 1)).toBe(false);
    expect(activeEncounter(out).afflictions).toBeUndefined();
    expect(out.entries[0].play.turn).toMatchObject({ action: true, swings: 1 });
    const said = log(out).join('\n');
    expect(said).toMatch(/at the Web: (hit|CRIT), \d+ damage, destroyed\./);
    expect(said).toMatch(/no longer restrained — Web, cut free\./);
  });

  it('swings with disadvantage while held in it, and misses for nothing', () => {
    const out = swing(stuck('2024:giant-spider'), 1, face(1));
    expect(held(out, 1)).toBe(true);
    expect(log(out)[0]).toMatch(/vs AC 10 \(.*disadvantage.*\) at the Web: miss\.$/i);
  });

  it('remembers what is left of it', () => {
    const r = stuck('2024:giant-spider');
    const [a] = activeEncounter(r).afflictions!;
    const thick = updateEncounter(r, { ...activeEncounter(r), afflictions: [{ ...a, web: { ...a.web!, hp: 50 } }] });
    const out = swing(thick, 1, face(16));
    const { hp } = activeEncounter(out).afflictions![0].web!;
    expect(hp).toBeLessThan(50);
    expect(hp).toBeGreaterThan(0);
    expect(held(out, 1)).toBe(true);
  });

  it('is open to a friend beside them, and to nobody further off', () => {
    const r = stuck('2024:giant-spider');
    expect(cutsFor(see(r), who(r, 2), field).cuts.map((c) => c.held.id)).toEqual([who(r, 1).id]);
    expect(held(swing(r, 2, face(19)), 1)).toBe(false);
    const away = updateEncounter(r, placeCombatant(activeEncounter(r), who(r, 2).id, { x: 20, y: 8 }));
    expect(cutsFor(see(away), who(away, 2), field)).toEqual({ cuts: [], useless: [] });
    // The spider does not set them free.
    const near = updateEncounter(r, placeCombatant(activeEncounter(r), who(r, 0).id, { x: 11, y: 8 }));
    expect(cutsFor(see(near), who(near, 0), field).cuts).toEqual([]);
  });

  it('says when a staff would do nothing to it', () => {
    const r = stuck('2024:ettercap', staff);
    expect(cutsFor(see(r), who(r, 1), field)).toMatchObject({ cuts: [], useless: [{ id: who(r, 1).id }] });
    expect(cutsFor(see(stuck('2024:giant-spider', staff)), who(r, 1), field).cuts).toHaveLength(1);
  });

  it('is an attack for whoever hides or is reckless, and none that keeps a rage going', () => {
    const r = stuck('2024:giant-spider', { ...sword, ruleset: '2024', classes: [{ classId: 'barbarian', level: 5 }] });
    const enc = activeEncounter(r);
    const { play } = r.entries[0];
    const set = updateEncounter(
      updatePlay(r, 'c0', { ...play, turn: { ...play.turn, reckless: 'armed' } }),
      { ...enc, combatants: enc.combatants.map((c, i) => (i === 1 ? { ...c, hidden: 15 } : c)) },
    );
    const out = swing(set, 1, face(9));
    expect(log(out).join('\n')).toMatch(/Longsword \d+ vs AC 10 \([^)]*reckless[^)]*\)/i);
    expect(who(out, 1).hidden).toBeUndefined();
    expect(out.entries[0].play.turn).toMatchObject({ reckless: 'active', attacked: true, swings: 1 });
    expect(out.entries[0].play.turn.pressed).toBeFalsy();
    expect(out.entries[0].play.roused).toBeFalsy();
  });

  it('is not offered with the action gone', () => {
    const r = stuck('2024:giant-spider');
    const spent = updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, action: true } });
    expect(cutsFor(see(spent), who(spent, 1), field).cuts).toEqual([]);
  });

  /** §232 */
  describe('with a cantrip', () => {
    const mage = (spellIds: string[], more: Partial<Build> = {}): Partial<Build> => ({ classes: [{ classId: 'wizard', level: 1 }], spellIds, ...staff, defenses: wizard().defenses, ...more });
    const burn = (r: Roster, rng: () => number) => {
      const [one] = burnsFor(see(r), who(r, 1), field);
      return settleAfflictions(see(r), r, cutWeb(see(r), r, who(r, 1), one, field, rng), rng);
    };

    it('takes the action and burns it off with Fire Bolt, which it is vulnerable to', () => {
      const r = stuck('giant-spider', mage(['fire-bolt']));
      const out = burn(r, face(16));
      expect(held(out, 1)).toBe(false);
      expect(log(out).join('\n')).toMatch(/Fire Bolt \d+ vs AC 10 .*at the Web: hit, \d+ damage, destroyed\./);
      expect(log(out).join('\n')).toMatch(/Web, blasted free/);
      expect(out.entries[0].play.turn).toMatchObject({ action: true });
      expect(out.entries[0].play.turn.swings).toBeFalsy();
      expect(burnsFor(see(out), who(out, 1), field)).toEqual([]);
      expect(held(burn(r, face(1)), 1)).toBe(true);
    });

    it('reaches a friend across the room, where a blade does not', () => {
      const r = stuck('giant-spider', mage(['fire-bolt']));
      const [a] = activeEncounter(r).afflictions!;
      const enc = placeCombatant({ ...activeEncounter(r), afflictions: [{ ...a, on: who(r, 2).id }] }, who(r, 2).id, { x: 24, y: 8 });
      const far = updateEncounter(r, enc);
      expect(cutsFor(see(far), who(far, 1), field).cuts).toEqual([]);
      expect(burnsFor(see(far), who(far, 1), field).map((b) => b.held.id)).toEqual([who(far, 2).id]);
    });

    it('§233: is a shot like any other, so the spider beside them spoils it', () => {
      const r = stuck('giant-spider', mage(['fire-bolt']));
      const enc = activeEncounter(r);
      const close = updateEncounter(r, placeCombatant(enc, who(r, 0).id, { x: 11, y: 8 }));
      expect(log(burn(r, face(16))).join('\n')).not.toMatch(/within 5 feet/);
      expect(log(burn(close, face(16))).join('\n')).toMatch(/an enemy within 5 feet/);
    });

    it('is only for a cantrip whose words let it be aimed at a thing', () => {
      const lock = (ruleset: '2014' | '2024'): Partial<Build> => mage(['eldritch-blast'], { ruleset, classes: [{ classId: 'warlock', level: 5 }] });
      expect(burnsFor(see(stuck('giant-spider', lock('2014'))), who(stuck('giant-spider', lock('2014')), 1), field)).toEqual([]);
      const r = stuck('giant-spider', lock('2024'));
      expect(burnsFor(see(r), who(r, 1), field)[0].spell!.beams).toHaveLength(2);
      const [a] = activeEncounter(r).afflictions!;
      const thick = updateEncounter(r, { ...activeEncounter(r), afflictions: [{ ...a, web: { ...a.web!, hp: 90 } }] });
      expect(log(burn(thick, face(16))).filter((l) => /Eldritch Blast/.test(l))).toHaveLength(2);
      expect(log(burn(r, () => 0.95)).filter((l) => /Eldritch Blast/.test(l))).toHaveLength(1);
    });
  });
});

describe('a spider run by the app', () => {
  it.each(['giant-spider', '2024:giant-spider', 'ettercap', '2024:ettercap'])('%s webs somebody it cannot bite, and spends the web', (id) => {
    const r = table(id, [{ x: 12, y: 8 }]);
    const p = plan(r);
    expect(p.cast).toMatchObject({ targetIds: [who(r, 1).id], recharge: 'Recharge 5-6' });
    expect(p.reason).toMatch(/^Nobody to hit from here\. (Moves \d+ ft and uses|Uses) Web.* on c0 \(recharge 5-6\)\.$/);
    const out = shoot(r, face(id.startsWith('2024') ? 1 : 20));
    expect(held(out, 1)).toBe(true);
    expect(who(out, 0)).toMatchObject({ actionSpent: true });
    // Gone until it rolls it back, and they are held already.
    expect(plan(out).cast).toBeUndefined();
    const back = rechargeAtStart(see(out), out, who(out, 0).id, () => 0.99);
    expect(plan(back).cast).toBeUndefined();
  });

  it('would sooner bite', () => {
    const p = plan(table('giant-spider', [{ x: 6, y: 8 }]));
    expect(p.cast).toBeUndefined();
    expect(p.strikes.map((s) => s.label)).toEqual(['Bite']);
  });
});

describe('§209: weapons held in one hand or two', () => {
  it('have the damage of one, so a guard has something to swing', () => {
    expect(strikeOf(fixtureMonster('guard').actions[0])).toMatchObject({ label: 'Spear', damage: [{ dice: '1d6+1', type: 'piercing' }] });
    expect(routineOptions(fixtureMonster('veteran'))[0].map((s) => s.label)).toEqual(['Longsword', 'Longsword', 'Shortsword']);
  });

  it('and a spear is still in the hand when somebody walks away', () => {
    expect(opportunityStrike(fixtureMonster('guard'))).toMatchObject([{ label: 'Spear', range: { reach: 5 } }]);
    expect(opportunityStrike(fixtureMonster('guard'))[0].range?.ranged).toBeUndefined();
  });
});
