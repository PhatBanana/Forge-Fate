import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { breathsOf, saveAttackOf } from './engine/saveAttack';
import { strikeOf } from './engine/strikes';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf, hpNowOf } from './fightFacts';
import { escapeGrapple } from './fightGrapple';
import { withRider } from './fightHits';
import { arrive } from './fightSpells';
import { strikesInto } from './fightStrike';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Ruleset } from './types';

/** §255: what failing badly brings, and the other words left unread until now. */
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const block = (e: Ruleset, name: string) => books[e].find((m) => m.name === name)!;
const see = (r: Roster, e: Ruleset) => ({ ...viewOf(r, e), monsterById: (id: string) => books[e].find((m) => m.id === id) });
const face = (n: number) => () => (n - 0.5) / 20;
/** These d20 faces in turn, and the last of them from then on. */
const faces = (...ns: number[]) => { let i = 0; return () => (ns[Math.min(i++, ns.length - 1)] - 0.5) / 20; };

const table = (e: Ruleset, monster: string): Roster => {
  let enc = addMonster(emptyEncounter(), block(e, monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, { x: i ? 7 + i : 4, y: 8 }); });
  return updateEncounter(rosterOf({ ...fighter(20), ruleset: e }, { ...wizard(), ruleset: e }), nextTurn(enc).encounter);
};
const who = (r: Roster, i: number) =>
  activeEncounter(r).combatants.find((c) => (i ? c.kind === 'character' && c.rosterId === `c${i - 1}` : c.kind === 'monster'))!;
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const has = (r: Roster, e: Ruleset, i = 1) => conditionsOf(see(r, e), who(r, i)).slice().sort();
const mine = (r: Roster) => activeEncounter(r).afflictions ?? [];
const settle = (e: Ruleset, a: Roster, b: Roster) => settleAfflictions(see(a, e), a, b, face(1));
const abilityOf = (e: Ruleset, monster: string, name: string) => {
  const m = block(e, monster);
  return [...m.actions, ...(m.bonusActions ?? []), ...(m.legendary ?? [])].flatMap(breathsOf).find((a) => a.name === name)!;
};
/** The hit, then the save on this face. */
const struck = (e: Ruleset, monster: string, name: string, save: number, start = table(e, monster), on = 1) => {
  const strike = withRider(block(e, monster), strikeOf(abilityOf(e, monster, name))!);
  // One die to hit, and the damage dice low, so that only the save differs.
  let n = 0;
  const dice = strike.damage.reduce((sum, d) => sum + Number(/^(\d+)d/.exec(d.dice)?.[1] ?? 0), 0);
  const rng = () => { n += 1; return n === 1 ? 0.92 : n <= 1 + dice ? 0.01 : (save - 0.5) / 20; };
  return settle(e, start, strikesInto(see(start, e), field, start, { name: 'It', id: who(start, 0).id }, [strike], who(start, on), undefined, rng));
};
const lands = (e: Ruleset, monster: string, name: string, save: number, start = table(e, monster), on = 1) =>
  settle(e, start, arrive(see(start, e), start, {
    by: { name: 'It', id: who(start, 0).id }, label: name, effect: saveAttackOf(abilityOf(e, monster, name))!.effect, spell: false,
  }, [who(start, on).id], faces(save)));
const setHp = (r: Roster, i: number, hp: number) => {
  const id = `c${i - 1}`;
  return updatePlay(r, id, { ...r.entries.find((x) => x.id === id)!.play, currentHp: hp });
};
const cure = (r: Roster, id: string, i = 1) => {
  const entry = r.entries[i - 1];
  return updatePlay(r, entry.id, { ...entry.play, conditions: entry.play.conditions.filter((c) => c !== id) });
};
const WIZARD = 2;

describe('failing by five', () => {
  it('poisons on a near miss and puts them to sleep on a bad one', () => {
    // The wizard's Constitution save against the drow's DC 13.
    const near = struck('2014', 'Drow', 'Hand Crossbow', 9, undefined, WIZARD);
    const bad = struck('2014', 'Drow', 'Hand Crossbow', 1, undefined, WIZARD);
    expect(has(near, '2014', WIZARD)).toContain('poisoned');
    expect(has(near, '2014', WIZARD)).not.toContain('unconscious');
    expect(has(bad, '2014', WIZARD)).toEqual(expect.arrayContaining(['poisoned', 'unconscious']));
    expect(mine(bad).map((a) => a.clock?.left)).toEqual([600, 600]);
  });

  it('wakes them when they are hurt, still poisoned', () => {
    const bad = struck('2014', 'Drow', 'Hand Crossbow', 1, undefined, WIZARD);
    expect(has(bad, '2014', WIZARD)).toContain('unconscious');
    const hurt = settle('2014', bad, strikesInto(see(bad, '2014'), field, bad, { name: 'It', id: who(bad, 0).id },
      [{ label: 'Knife', toHit: 30, damage: [{ dice: '1d4', type: 'slashing' }] }], who(bad, WIZARD), undefined, face(18)));
    expect(has(hurt, '2014', WIZARD)).toContain('poisoned');
    expect(has(hurt, '2014', WIZARD)).not.toContain('unconscious');
  });

  it('wakes them when the poison is cured', () => {
    const bad = struck('2014', 'Drow', 'Hand Crossbow', 1, undefined, WIZARD);
    const cured = settle('2014', bad, cure(bad, 'poisoned', WIZARD));
    expect(has(cured, '2014', WIZARD)).toEqual([]);
    expect(mine(cured)).toEqual([]);
    expect(log(cured)).toMatch(/no longer poisoned/);
  });

  it('can put somebody to sleep who was only poisoned, and is one poison still', () => {
    const near = struck('2014', 'Drow', 'Hand Crossbow', 9, undefined, WIZARD);
    const again = struck('2014', 'Drow', 'Hand Crossbow', 1, near, WIZARD);
    expect(has(again, '2014', WIZARD)).toContain('unconscious');
    expect(mine(again)).toHaveLength(2);
    // The third wakes them, and its poison is saved against all over again.
    const badAgain = struck('2014', 'Drow', 'Hand Crossbow', 1, again, WIZARD);
    expect(has(badAgain, '2014', WIZARD)).toContain('unconscious');
    expect(mine(badAgain)).toHaveLength(2);
    const third = struck('2014', 'Drow', 'Hand Crossbow', 9, again, WIZARD);
    expect(has(third, '2014', WIZARD)).toContain('poisoned');
    expect(has(third, '2014', WIZARD)).not.toContain('unconscious');
    expect(mine(third)).toHaveLength(1);
  });

  it('counts the save itself for a sprite', () => {
    expect(has(struck('2014', 'Sprite', 'Shortbow', 1, undefined, WIZARD), '2014', WIZARD)).toContain('unconscious');
    expect(has(struck('2014', 'Sprite', 'Shortbow', 6, undefined, WIZARD), '2014', WIZARD)).not.toContain('unconscious');
  });

  it('rolls the homunculus its minutes in 2014 and gives it one in 2024', () => {
    const [poison, sleep] = mine(struck('2014', 'Homunculus', 'Bite', 1, undefined, WIZARD));
    expect(poison.clock!.left % 10).toBe(0);
    expect(poison.clock!.left).toBeLessThanOrEqual(100);
    expect(sleep.clock!.left).toBe(poison.clock!.left);
    const newer = mine(struck('2024', 'Homunculus', 'Bite', 1, undefined, WIZARD));
    expect(newer.map((a) => a.clock?.left)).toEqual([10, 10]);
  });

  it('paralyzes whoever a mummy glares at, for as long as the fear', () => {
    const bad = lands('2014', 'Mummy', 'Dreadful Glare', 1);
    expect(has(bad, '2014')).toEqual(expect.arrayContaining(['frightened', 'paralyzed']));
    // The fear is not what paralyzes them: 5.1 only says "also".
    expect(has(settle('2014', bad, cure(bad, 'frightened')), '2014')).toContain('paralyzed');
    const over = settle('2014', bad, turnEdge(see(bad, '2014'), bad, who(bad, 0).id, 'start', face(1)));
    const gone = settle('2014', over, turnEdge(see(over, '2014'), over, who(over, 0).id, 'end', face(1)));
    const twice = settle('2014', gone, turnEdge(see(gone, '2014'), gone, who(gone, 0).id, 'end', face(1)));
    expect(has(twice, '2014')).toEqual([]);
  });

  it('survives being saved and loaded', () => {
    for (const r of [struck('2014', 'Drow', 'Hand Crossbow', 1, undefined, WIZARD), lands('2014', 'Quasit', 'Scare', 1), struck('2024', 'Mimic', 'Pseudopod', 1)]) {
      expect(mine(r).length).toBeGreaterThan(0);
      expect(mine(hydrateRoster(JSON.parse(JSON.stringify(r)))!)).toEqual(mine(r));
    }
  });
});

describe('fear while it is in sight', () => {
  const scared = () => lands('2014', 'Quasit', 'Scare', 1);
  // Two dice: the first would pass, the second would not.
  const later = (r: Roster, view = see(r, '2014')) => settle('2014', r, turnEdge(view, r, who(r, 1).id, 'end', faces(20, 1), sight));

  it('saves at disadvantage', () => {
    const r = later(scared());
    expect(has(r, '2014')).toContain('frightened');
    expect(log(r)).toMatch(/is in sight/);
  });

  it('saves as usual once it is dead', () => {
    const start = scared();
    const enc = activeEncounter(start);
    const dead = updateEncounter(start, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 0 } : c)) });
    expect(has(later(dead), '2014')).not.toContain('frightened');
  });
});

describe('a blow that drops them and does not kill', () => {
  it.each([['2024', 'Phase Spider', 'Bite'], ['2024', 'Vampire Familiar', 'Umbral Dagger'], ['2014', 'Swarm of Centipedes', 'Bites']] as const)(
    '%s %s leaves them stable, poisoned and paralyzed', (e, monster, name) => {
      const r = struck(e, monster, name, 1, setHp(table(e, monster), 1, 1));
      expect(hpNowOf(see(r, e), who(r, 1))).toBe(0);
      expect(r.entries[0].play.deathSaves.successes).toBe(3);
      expect(has(r, e)).toEqual(expect.arrayContaining(['paralyzed', 'poisoned']));
      expect(log(r)).toMatch(/down but stable/);
    });

  it('says nothing about somebody still up, or already down', () => {
    expect(log(struck('2024', 'Phase Spider', 'Bite', 1))).not.toMatch(/stable/);
    expect(log(struck('2024', 'Phase Spider', 'Bite', 1, setHp(table('2024', 'Phase Spider'), 1, 0)))).not.toMatch(/stable/);
  });
});

describe('the rest', () => {
  it('sticks to a mimic', () => {
    const held = struck('2024', 'Mimic', 'Pseudopod', 1, undefined, WIZARD);
    expect(has(held, '2024', WIZARD)).toContain('grappled');
    // A 20 and then a 1: with disadvantage it is the 1.
    const tried = escapeGrapple(see(held, '2024'), held, who(held, WIZARD), faces(20, 1));
    expect(has(tried, '2024', WIZARD)).toContain('grappled');
    expect(log(tried)).toMatch(/at disadvantage/);
    // A champion has advantage on Athletics, so the two cancel out: only the 20 is rolled.
    const strong = struck('2024', 'Mimic', 'Pseudopod', 1);
    const out = escapeGrapple(see(strong, '2024'), strong, who(strong, 1), faces(20, 1));
    expect(has(out, '2024')).not.toContain('grappled');
    expect(log(out)).not.toMatch(/at disadvantage/);
  });

  it('puts the weak to sleep and hurts the rest', () => {
    const weak = lands('2024', 'Incubus', 'Nightmare', 1, setHp(table('2024', 'Incubus'), 1, 20));
    expect(has(weak, '2024')).toContain('unconscious');
    expect(hpNowOf(see(weak, '2024'), who(weak, 1))).toBe(20);
    const strong = lands('2024', 'Incubus', 'Nightmare', 1, setHp(table('2024', 'Incubus'), 1, 60));
    expect(has(strong, '2024')).not.toContain('unconscious');
    expect(hpNowOf(see(strong, '2024'), who(strong, 1))).toBeLessThan(60);
    expect(saveAttackOf(abilityOf('2024', 'Sea Hag', 'Death Glare'))).toBeNull();
  });

  it.each(['2014', '2024'] as const)('drowns people in a %s water elemental', (e) => {
    const r = lands(e, 'Water Elemental', 'Whelm', 1);
    expect(has(r, e)).toEqual(['grappled', 'restrained']);
    const before = hpNowOf(see(r, e), who(r, 1))!;
    const next = settle(e, r, turnEdge(see(r, e), r, who(r, 0).id, 'start', face(1)));
    expect(hpNowOf(see(next, e), who(next, 1))).toBeLessThan(before);
    expect(saveAttackOf(abilityOf(e, 'Water Elemental', 'Whelm'))).toMatchObject({ range: 5, effect: { many: true } });
    expect(saveAttackOf(abilityOf(e, 'Water Elemental', 'Whelm'))!.area).toBeUndefined();
  });

  it('sends somebody away until the dragon’s next turn', () => {
    const r = lands('2024', 'Adult Gold Dragon', 'Banish', 1);
    expect(has(r, '2024')).toContain('incapacitated');
    const back = settle('2024', r, turnEdge(see(r, '2024'), r, who(r, 0).id, 'start', face(1)));
    expect(has(back, '2024')).toEqual([]);
  });
});
