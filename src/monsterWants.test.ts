import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { EncounterState, MonsterCombatant, Square } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { planTurn, feetBetween } from './engine/enemyTurn';
import { routineOptions, strikeOf } from './engine/strikes';
import { breathsOf, legendarySaveOf, saveAttackOf } from './engine/saveAttack';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { mayStrike, poisonOf } from './fightMonsterCast';
import { runWorth } from './fightCharge';
import { withRider } from './fightHits';
import { conditionsOf, hpNowIn } from './fightFacts';
import { landDamage } from './fightDamage';
import { lacks, sparedBy } from './fightAfflictions';
import { arrive, oddsAgainst } from './fightSpells';
import { strikesInto } from './fightStrike';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Ruleset } from './types';

/** §258: abilities that ask something of their target, and what they do then. */
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const block = (e: Ruleset, name: string) => books[e].find((m) => m.name === name)!;
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const ctx = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const view = (r: Roster, e: Ruleset) => ({ ...viewOf(r, e), monsterById: (id: string) => books[e].find((m) => m.id === id) });

/** The monster at 3,8, and the party where it is told. */
const table = (e: Ruleset, name: string, at: Square[] = [{ x: 4, y: 8 }]): Roster => {
  let enc: EncounterState = addMonster(emptyEncounter(), block(e, name), { rng: () => 0.5 });
  for (const id of ['c0', 'c1'].slice(0, at.length)) enc = addCharacter(enc, id, { initiative: 5 });
  const on = [{ x: 3, y: 8 }, ...at];
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, on[i]); });
  return updateEncounter(rosterOf(fighter(), wizard()), nextTurn({ ...enc, combatants: enc.combatants.map((c, i) => ({ ...c, initiative: 30 - i })) }).encounter);
};
const at = (r: Roster, i: number) => activeEncounter(r).combatants[i];
const put = (r: Roster, conditions: string[], from?: string) => {
  const target = at(r, 1);
  return target.kind === 'character' ? updatePlay(r, target.rosterId, {
    ...r.entries.find((e) => e.id === target.rosterId)!.play, conditions, conditionSources: from ? Object.fromEntries(conditions.map((c) => [c, from])) : {},
  }) : r;
};
const hp = (r: Roster, e: Ruleset, i: number) => hpNowIn(view(r, e), r, at(r, i));
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).reverse().join('\n');
const named = (e: Ruleset, who: string, ability: string) => {
  const m = block(e, who);
  return [m.actions, m.bonusActions, m.legendary].flatMap((l) => l ?? []).find((a) => a.name.startsWith(ability))!;
};
const strike = (e: Ruleset, who: string, label: string) => {
  const m = block(e, who);
  return withRider(m, strikeOf(m.actions.find((a) => a.name.startsWith(label))!)!);
};
const swing = (r: Roster, e: Ruleset, strikes: ReturnType<typeof strike>[], rng = () => 0.7) =>
  strikesInto(view(r, e), ctx, r, { name: 'It', id: at(r, 0).id }, strikes, at(r, 1), undefined, rng);
const use = (r: Roster, e: Ruleset, effect: NonNullable<ReturnType<typeof legendarySaveOf>>['effect'], rng: () => number, i = 1) =>
  arrive(view(r, e), r, { by: { name: 'It', id: at(r, 0).id }, label: 'That', effect, spell: false, asks: ctx } as never, [at(r, i).id], rng);

const low = () => 0.001;
const high = () => 0.999;

describe('a target that has to be down, or held', () => {
  it('refuses a stomp on somebody standing, and lands it on somebody prone', () => {
    const r = table('2014', 'Elephant');
    const stomp = strike('2014', 'Elephant', 'Stomp');
    const no = swing(r, '2014', [stomp]);
    expect(hp(no, '2014', 1)).toBe(hp(r, '2014', 1));
    expect(log(no)).toMatch(/Stomp: .* is not prone\./);
    const down = put(r, ['prone']);
    expect(hp(swing(down, '2014', [stomp], high), '2014', 1)).toBeLessThan(hp(down, '2014', 1));
  });

  it('counts only its own grip, where the book says whose', () => {
    const r = table('2014', 'Roper', [{ x: 4, y: 8 }]);
    const me = at(r, 0).id;
    const wants = { any: [], mine: ['grappled'] };
    const lacking = (x: Roster) => lacks(view(x, '2014'), at(x, 1), me, wants);
    expect(lacking(r)).toMatch(/^not grappled by /);
    expect(lacking(put(r, ['grappled'], me))).toBeNull();
    expect(lacking(put(r, ['grappled'], 'somebody-else'))).toMatch(/^not grappled by /);
    // Put on by hand, with nobody named: the table knows who.
    expect(lacking(put(r, ['grappled']))).toBeNull();
  });

  it('lets anybody be willing, but does not plan on it', () => {
    const r = table('2014', 'Vampire, Vampire Form');
    const bite = strike('2014', 'Vampire, Vampire Form', 'Bite');
    expect(bite.wants?.willing).toBe(true);
    expect(lacks(view(r, '2014'), at(r, 1), at(r, 0).id, bite.wants)).toBeNull();
    expect(lacks(view(r, '2014'), at(r, 1), at(r, 0).id, bite.wants, true)).not.toBeNull();
  });
});

describe('Run it, and what it may use', () => {
  const plan = (r: Roster, e: Ruleset, feet: number) => {
    const v = view(r, e);
    const me = at(r, 0) as MonsterCombatant;
    const candidates: Square[] = [];
    for (let x = 0; x < 30; x++) for (let y = 0; y < 16; y++) if (feetBetween(me.at!, { x, y }) <= feet) candidates.push({ x, y });
    const m = v.monsterById(me.monsterId)!;
    return planTurn({
      self: { id: me.id, name: 'It', side: 'foe', at: me.at, hp: me.hp, ac: 10 },
      actors: [{ id: me.id, name: 'It', side: 'foe', at: me.at, hp: me.hp, ac: 10 },
        { id: at(r, 1).id, name: 'Them', side: 'party', at: at(r, 1).at, hp: 200, ac: 12 }],
      options: routineOptions(m).map((o) => o.map((s) => withRider(m, s))), budget: { base: feet, dash: feet * 2 },
      candidates, priceOf: (to) => feetBetween(me.at!, to), may: mayStrike(v, me.id),
      chargeOn: runWorth(v, me, (to) => {
        const steps: Square[] = [me.at!];
        for (let p = me.at!; p.x !== to.x || p.y !== to.y;) steps.push(p = { x: p.x + Math.sign(to.x - p.x), y: p.y + Math.sign(to.y - p.y) });
        return steps;
      }),
    });
  };

  it('stomps only on somebody down', () => {
    const r = table('2014', 'Elephant');
    expect(plan(r, '2014', 0).reason).toMatch(/Gore/);
    expect(plan(put(r, ['prone']), '2014', 0).reason).toMatch(/Stomp/);
  });

  it('still finds something for a vampire to do', () => {
    expect(plan(table('2014', 'Vampire, Vampire Form'), '2014', 0).reason).toBeTruthy();
  });

  it('takes the run up when there is room for one, and says so', () => {
    const r = table('2014', 'Rhinoceros', [{ x: 10, y: 8 }]);
    expect(plan(r, '2014', 40).reason).toMatch(/with Charge/);
    expect(plan(table('2014', 'Rhinoceros'), '2014', 0).reason).not.toMatch(/with/);
  });

  it('leaves a stomp out of the forecast', () => {
    const r = table('2014', 'Elephant');
    const names = poisonOf(view(r, '2014'), block('2014', 'Elephant'), [at(r, 1)]).monster.actions.map((a) => a.name);
    expect(names).toEqual(['Gore']);
  });
});

describe('what a grip does for an attack', () => {
  it('gives the mimic its bigger bite and the better roll, on its own prey only', () => {
    const r = table('2024', 'Mimic');
    const bite = strike('2024', 'Mimic', 'Bite');
    const held = swing(put(r, ['grappled'], at(r, 0).id), '2024', [bite]);
    expect(log(held)).toMatch(/its grip/);
    const loose = swing(r, '2024', [bite]);
    expect(log(loose)).not.toMatch(/its grip/);
    expect(hp(held, '2024', 1)).toBeLessThan(hp(loose, '2024', 1));
  });
});

describe('the abilities themselves', () => {
  it('drops them to 0, and only from where the hag can', () => {
    const { effect } = saveAttackOf(named('2024', 'Sea Hag', 'Death Glare'))!;
    expect(effect).toMatchObject({ downs: 20 });
    const hale = put(table('2024', 'Sea Hag'), ['frightened']);
    const hurtBy = (by: number) => landDamage(view(hale, '2024'), hale, at(hale, 1), by, undefined, low);
    const r = hurtBy(hp(hale, '2024', 1) - 20);
    expect(hp(r, '2024', 1)).toBe(20);
    const one = hurtBy(hp(hale, '2024', 1) - 21);
    expect(hp(use(one, '2024', effect, low), '2024', 1)).toBeGreaterThan(0);
    expect(hp(use(r, '2024', effect, low), '2024', 1)).toBe(0);
    expect(hp(use(r, '2024', effect, high), '2024', 1)).toBe(hp(r, '2024', 1));
    // Nobody is frightened to death who is not frightened.
    const calm = table('2024', 'Sea Hag');
    expect(hp(use(calm, '2024', effect, low), '2024', 1)).toBe(hp(calm, '2024', 1));
  });

  it('gives the aboleth back what it drained', () => {
    const { effect } = legendarySaveOf(named('2014', 'Aboleth', 'Psychic Drain'), block('2014', 'Aboleth').actions)!;
    expect(effect).toMatchObject({ feeds: true });
    const free = table('2014', 'Aboleth');
    const r = put(free, ['charmed'], at(free, 0).id);
    const hurt = updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c, i) => (i || c.kind !== 'monster' ? c : { ...c, hp: 50 })) });
    const after = use(hurt, '2014', effect, () => 0.05);
    const lost = hp(hurt, '2014', 1) - hp(after, '2014', 1);
    expect(lost).toBeGreaterThan(0);
    expect(hp(after, '2014', 0)).toBeGreaterThan(50);
  });

  it('hauls them in until they are beside the roper', () => {
    const r0 = table('2024', 'Roper', [{ x: 8, y: 8 }]);
    const r = put(r0, ['grappled'], at(r0, 0).id);
    const { effect } = saveAttackOf(named('2024', 'Roper', 'Reel'))!;
    const after = use(r, '2024', effect, low);
    const pulled = feetBetween(at(r, 1).at!, at(after, 1).at!);
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThanOrEqual(effect.kind === 'save' ? effect.pull! : 0);
    expect(at(after, 1).at!.x).toBeLessThan(8);
    expect(log(after)).toMatch(/hauled \d+ feet closer/);
  });

  it('lets them take the save they are better at', () => {
    const r = table('2014', 'Bulette', [{ x: 4, y: 8 }, { x: 5, y: 8 }]);
    const effect = { kind: 'save' as const, ability: 'str' as const, or: 'dex' as const, dc: 16, half: true, many: true, rolls: [] };
    const odds = (i: number) => oddsAgainst(view(r, '2014'), r, at(r, i), { effect, spell: false });
    // The fighter is the strong one and the wizard the quick one.
    const [fists, feet] = [odds(1), odds(2)];
    expect(fists).not.toHaveProperty('as');
    expect(feet).toHaveProperty('as', 'dex');
  });

  it('shakes the concentration out of somebody too big to fall', () => {
    const tarrasque = block('2024', 'Tarrasque');
    const { effect } = legendarySaveOf(named('2024', 'Tarrasque', 'World-Shaking'), tarrasque.actions)!;
    let r = table('2024', 'Tarrasque');
    r = updateEncounter(r, addMonster(activeEncounter(r), block('2024', 'Hill Giant'), { rng: () => 0.5 }));
    const i = activeEncounter(r).combatants.findIndex((c) => c.kind === 'monster' && c.monsterId === block('2024', 'Hill Giant').id);
    r = updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c, n) => (n === i ? { ...c, concentratingOn: 'Bless' } as typeof c : c)) });
    const after = use(r, '2024', effect, low, i);
    expect((at(after, i) as MonsterCombatant).concentratingOn).toBeFalsy();
    expect(conditionsOf(view(after, '2024'), at(after, i))).not.toContain('prone');
  });

  it('spares whoever a song or a charm is not for', () => {
    const { effect } = saveAttackOf(breathsOf(named('2014', 'Harpy', 'Luring Song'))[0])!;
    const hold = effect.kind === 'save' ? effect.inflicts! : undefined!;
    expect(hold.only).toBe('humanoid or giant');
    let r = table('2014', 'Harpy');
    for (const name of ['Hill Giant', 'Wolf']) r = updateEncounter(r, addMonster(activeEncounter(r), block('2014', name), { rng: () => 0.5 }));
    const spared = (name: string) => sparedBy(view(r, '2014'), activeEncounter(r).combatants.find((c) => c.kind === 'monster' && c.label.startsWith(name))!, hold);
    expect(sparedBy(view(r, '2014'), at(r, 1), hold)).toBeNull();
    expect(spared('Hill Giant')).toBeNull();
    expect(spared('Wolf')).toBe('not a humanoid or giant');
  });
});
