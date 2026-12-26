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
import { bestAlongside, bestCast, castPlanned, mayStrike, poisonOf } from './fightMonsterCast';
import { runWorth } from './fightCharge';
import { withRider } from './fightHits';
import { conditionsOf, hpNowIn } from './fightFacts';
import { landDamage } from './fightDamage';
import { dayPasses, lacks, settleAfflictions, sparedBy } from './fightAfflictions';
import { arrive, oddsAgainst } from './fightSpells';
import { opportunitySwing, strikesInto } from './fightStrike';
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

describe('what the second reading of it found', () => {
  const me = (r: Roster) => at(r, 0) as MonsterCombatant;
  const cond = (r: Roster, e: Ruleset, i = 1) => [...conditionsOf(view(r, e), at(r, i))].sort();
  const settle = (before: Roster, after: Roster, e: Ruleset, rng = low) => settleAfflictions(view(after, e), before, after, rng);
  const wound = (r: Roster, i: number, to: number): Roster =>
    updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c, n) => (n === i && c.kind === 'monster' ? { ...c, hp: to } : c)) });
  const saveOf = (e: Ruleset, who: string, ability: string, part = 0) => {
    const { effect } = saveAttackOf(breathsOf(named(e, who, ability))[part])!;
    if (effect.kind !== 'save') throw new Error('no save');
    return effect;
  };
  const sing = (r: Roster, e: Ruleset, who: string, ability: string, rng = low, part = 0) =>
    arrive(view(r, e), r, { by: { name: 'It', id: me(r).id }, label: ability, effect: saveOf(e, who, ability, part), spell: false } as never, [at(r, 1).id], rng);

  it('has something to swing at somebody leaving, and never a stomp at somebody up', () => {
    const r = table('2014', 'Elephant');
    const swung = (x: Roster) => opportunitySwing(view(x, '2014'), at(x, 0), () => [], at(x, 1)).map((s) => s.label);
    expect(swung(r)).toEqual(['Gore']);
    expect(swung(put(r, ['prone']))).toHaveLength(1);
  });

  it('does not reel anybody through a pillar', () => {
    const r0 = table('2024', 'Roper', [{ x: 8, y: 8 }]);
    const r = put(r0, ['grappled'], me(r0).id);
    const walled = { ...ctx, sight: { ...sight, terrain: { '6,8': 'pillar' as const } } };
    const { effect } = saveAttackOf(named('2024', 'Roper', 'Reel'))!;
    const after = arrive(view(r, '2024'), r, { by: { name: 'It', id: me(r).id }, label: 'Reel', effect, spell: false, asks: walled } as never, [at(r, 1).id], low);
    expect(at(after, 1).at).toEqual({ x: 7, y: 8 });
  });

  it('gives an aboleth nothing for draining nobody', () => {
    const { effect } = legendarySaveOf(named('2014', 'Aboleth', 'Psychic Drain'), block('2014', 'Aboleth').actions)!;
    const r = wound(table('2014', 'Aboleth'), 0, 50);
    expect(hp(use(r, '2014', effect, low), '2014', 0)).toBe(50);
  });

  it('counts a glare as a drop, and ends what they were holding', () => {
    const effect = saveOf('2014', 'Sea Hag', 'Death Glare');
    const r0 = put(table('2014', 'Sea Hag'), ['frightened']);
    const c = at(r0, 1);
    if (c.kind !== 'character') throw new Error('not them');
    const r = updatePlay(r0, c.rosterId, { ...r0.entries.find((x) => x.id === c.rosterId)!.play, concentratingOn: 'Bless', tempHp: 7 });
    const after = use(r, '2014', effect, low);
    const play = after.entries.find((x) => x.id === c.rosterId)!.play;
    expect(play).toMatchObject({ currentHp: 0 });
    expect(play.concentratingOn).toBeUndefined();
    expect(activeEncounter(after).tally?.[c.id]?.drops).toBe(1);
  });

  it('keeps a harpy singing, and stops when it cannot', () => {
    const r = table('2024', 'Harpy');
    const sung = sing(r, '2024', 'Harpy', 'Luring Song');
    expect(me(sung).concentratingOn).toBe('Luring Song');
    expect(cond(sung, '2024')).toContain('charmed');
    // Again would let go of them, so it is not offered.
    expect(bestCast(view(sung, '2024'), sight, me(sung), [at(sung, 1).id], [{ at: me(sung).at!, cost: 0 }])?.label).not.toBe('Luring Song');
    const out = updateEncounter(sung, { ...activeEncounter(sung), combatants: activeEncounter(sung).combatants.map((c, i) => (i || c.kind !== 'monster' ? c : { ...c, conditions: ['stunned'] })) });
    expect(cond(settle(sung, out, '2024'), '2024')).not.toContain('charmed');
  });

  it('saves again when somebody else hurts them, and not when the harpy does', () => {
    const sung = sing(table('2014', 'Harpy'), '2014', 'Harpy', 'Luring Song');
    expect(cond(sung, '2014')).toContain('charmed');
    const by = (who: string | undefined) => settle(sung, landDamage(view(sung, '2014'), sung, at(sung, 1), 1, who, high), '2014', high);
    expect(cond(by(me(sung).id), '2014')).toContain('charmed');
    expect(cond(by(undefined), '2014')).not.toContain('charmed');
  });

  it('frees whoever a dead aboleth had, and a charm a day later', () => {
    const held = sing(table('2014', 'Aboleth'), '2014', 'Aboleth', 'Enslave');
    expect(cond(held, '2014')).toContain('charmed');
    expect(cond(settle(held, wound(held, 0, 0), '2014'), '2014')).not.toContain('charmed');
    const vampire = 'Vampire, Vampire Form';
    const charmed = sing(table('2014', vampire), '2014', vampire, 'Charm');
    expect(cond(charmed, '2014')).toContain('charmed');
    expect(cond(dayPasses(view(charmed, '2014'), charmed, at(charmed, 1).id, low), '2014')).not.toContain('charmed');
  });

  it('leaves them deafened when the fright of a second roar is gone, and passes over the deaf', () => {
    const part = breathsOf(named('2014', 'Androsphinx', 'Roar')).findIndex((b) => b.name.startsWith('Second'));
    const r = table('2014', 'Androsphinx');
    const roared = sing(r, '2014', 'Androsphinx', 'Roar', low, part);
    expect(cond(roared, '2014')).toEqual(['deafened', 'frightened', 'paralyzed']);
    const c = at(roared, 1);
    if (c.kind !== 'character') throw new Error('not them');
    const play = roared.entries.find((x) => x.id === c.rosterId)!.play;
    const bold = updatePlay(roared, c.rosterId, { ...play, conditions: play.conditions!.filter((x) => x !== 'frightened') });
    expect(cond(settle(roared, bold, '2014'), '2014')).toEqual(['deafened']);
    expect(oddsAgainst(view(put(r, ['deafened']), '2014'), put(r, ['deafened']), at(r, 1), { effect: saveOf('2014', 'Androsphinx', 'Roar', part), spell: false })).toBe('cannot hear it');
  });

  it('plans claws and then a bite for a vampire spawn, and bites nobody it missed', () => {
    const r = table('2024', 'Vampire Spawn');
    const claw = strike('2024', 'Vampire Spawn', 'Claw');
    const here = { at: me(r).at!, cost: 0 };
    const v = view(r, '2024');
    const them = at(r, 1).id;
    const offer = (left: ReturnType<typeof strike>[]) => bestAlongside(v, sight, me(r), [them], here, them, () => left).map((o) => o.cast);
    expect(offer([])).toEqual([]);
    const [bite] = offer([claw, claw]);
    expect(bite).toMatchObject({ label: 'Bite', targetIds: [them], after: true });
    // Two chances to have hold of them, and short of certain.
    expect(bite.expected[them]).toBeGreaterThan(offer([claw])[0].expected[them]);
    // Missed, so nothing is bitten and nothing is spent.
    expect(castPlanned(v, r, me(r).id, bite, ctx, low)).toBeNull();
    const held = put(r, ['grappled'], me(r).id);
    const bitten = castPlanned(view(held, '2024'), held, me(held).id, bite, ctx, low)!;
    expect(hp(bitten, '2024', 1)).toBeLessThan(hp(held, '2024', 1));
  });

  it('slams everybody an otyugh has hold of', () => {
    for (const e of ['2014', '2024'] as const) {
      const r0 = table(e, 'Otyugh', [{ x: 4, y: 8 }, { x: 3, y: 7 }]);
      const holding = (r: Roster, i: number): Roster => {
        const c = at(r, i);
        return c.kind === 'character' ? updatePlay(r, c.rosterId, { ...r.entries.find((x) => x.id === c.rosterId)!.play, conditions: ['grappled'], conditionSources: { grappled: me(r).id } }) : r;
      };
      const one = holding(r0, 1);
      const both = holding(one, 2);
      const slams = (r: Roster) => bestCast(view(r, e), sight, me(r), [at(r, 1).id, at(r, 2).id], [{ at: me(r).at!, cost: 0 }]);
      expect(slams(r0), e).toBeNull();
      expect(slams(one)?.targetIds, e).toEqual([at(r0, 1).id]);
      expect([...slams(both)!.targetIds].sort(), e).toEqual([at(r0, 1).id, at(r0, 2).id].sort());
    }
  });

  it('knows how far off a glare or a trample may be', () => {
    expect(saveAttackOf(named('2014', 'Sea Hag', 'Death Glare'))?.range).toBe(30);
    expect(saveAttackOf(named('2024', 'Sea Hag', 'Death Glare'))?.range).toBe(30);
    expect(saveAttackOf(named('2024', 'Elephant', 'Trample'))?.range).toBe(5);
    expect(saveAttackOf(named('2024', 'Otyugh', 'Tentacle Slam'))?.range).toBeUndefined();
  });
});

/** §264: "is pushed up to 60 feet straight away from the dragon". */
describe('a failed save that knocks them back', () => {
  const breath = (e: Ruleset, who: string) => {
    const m = block(e, who);
    return saveAttackOf(m.actions.flatMap(breathsOf).find((a) => a.name === 'Repulsion Breath')!)!;
  };
  const push = (e: Ruleset, who: string) => {
    const { effect } = breath(e, who);
    return effect.kind === 'save' ? effect.push : undefined;
  };
  const sizes = ['Bronze Dragon Wyrmling', 'Young Bronze Dragon', 'Adult Bronze Dragon', 'Ancient Bronze Dragon'];

  it('is read off every bronze dragon, by age', () => {
    for (const e of ['2014', '2024'] as const) expect(sizes.map((s) => push(e, s))).toEqual([30, 40, 60, 60]);
    expect(breath('2014', 'Adult Bronze Dragon')).toMatchObject({ area: expect.anything(), effect: { rolls: [], push: 60 } });
  });

  it('is not read off a bulette, which pushes whoever saves', () => {
    for (const e of ['2014', '2024'] as const) {
      expect(saveAttackOf(named(e, 'Bulette', 'Deadly Leap')) ?? { effect: {} }).not.toHaveProperty('effect.push');
    }
  });

  const both = (r: Roster, e: Ruleset, effect: ReturnType<typeof breath>['effect'], rng: () => number, on = ctx) =>
    arrive(view(r, e), r, { by: { name: 'It', id: at(r, 0).id }, label: 'That', effect, spell: false, asks: on } as never, [at(r, 1).id, at(r, 2).id], rng);

  it('moves whoever fails, the back row first, and nobody who saves', () => {
    for (const e of ['2014', '2024'] as const) {
      const r = table(e, 'Bronze Dragon Wyrmling', [{ x: 4, y: 8 }, { x: 5, y: 8 }]);
      const { effect } = breath(e, 'Bronze Dragon Wyrmling');
      const after = both(r, e, effect, low);
      expect([at(after, 1).at, at(after, 2).at]).toEqual([{ x: 10, y: 8 }, { x: 11, y: 8 }]);
      expect(log(after)).toMatch(/is pushed back 30 feet/);
      expect(log(after)).not.toMatch(/unaffected/);
      expect(conditionsOf(view(after, e), at(after, 1)).includes('prone')).toBe(e === '2024');
      const safe = both(r, e, effect, high);
      expect([at(safe, 1).at, at(safe, 2).at]).toEqual([{ x: 4, y: 8 }, { x: 5, y: 8 }]);
    }
  });

  it('stops where there is no more floor', () => {
    const edge = dungeon.width - 1;
    const r = table('2014', 'Adult Bronze Dragon', [{ x: 4, y: 8 }, { x: edge - 2, y: 8 }]);
    const to = at(both(r, '2014', breath('2014', 'Adult Bronze Dragon').effect, low), 2).at!;
    expect(to.y).toBe(8);
    expect(to.x).toBeGreaterThanOrEqual(edge - 2);
    expect(to.x).toBeLessThanOrEqual(edge);
  });

  it('leaves somebody in the same square where they are, and says nothing of it', () => {
    const { effect } = saveAttackOf(named('2024', 'Air Elemental', 'Whirlwind'))!;
    expect(effect).toMatchObject({ push: 20 });
    const r = table('2024', 'Air Elemental', [{ x: 3, y: 8 }]);
    const after = use(r, '2024', effect, low);
    expect(at(after, 1).at).toEqual({ x: 3, y: 8 });
    expect(log(after)).not.toMatch(/pushed back/);
  });
});

/** §265: "the target is pushed up to 10 feet away" on an ordinary hit. */
describe('a hit that moves them', () => {
  const low = () => 0;
  const high = () => 0.9;
  /** 0.9 is a 19 and hits; then the d20 of the save, after the damage dice. */
  const hitThen = (rest: number) => { let i = 0; return () => (i++ ? rest : 0.9); };
  const hit = (e: Ruleset, who: string, label: string, from: Square, rng: () => number, first = (r: Roster) => r) => {
    const r = first(table(e, who, [from]));
    return strikesInto(view(r, e), ctx, r, { name: 'It', id: at(r, 0).id }, [strike(e, who, label)], at(r, 1), undefined, rng);
  };
  const cond = (r: Roster, e: Ruleset) => conditionsOf(view(r, e), at(r, 1));

  it('pushes away and pulls in, and misses move nobody', () => {
    const back = hit('2024', 'Tough Boss', 'Warhammer', { x: 4, y: 8 }, high);
    expect(at(back, 1).at).toEqual({ x: 6, y: 8 });
    expect(log(back)).toMatch(/is pushed back 10 feet\./);
    const closer = hit('2024', 'Merrow', 'Harpoon', { x: 7, y: 8 }, high);
    expect(at(closer, 1).at).toEqual({ x: 4, y: 8 });
    expect(log(closer)).toMatch(/is pulled 15 feet closer\./);
    expect(at(hit('2024', 'Tough Boss', 'Warhammer', { x: 4, y: 8 }, low), 1).at).toEqual({ x: 4, y: 8 });
  });

  it('pulls no nearer than beside it', () => {
    expect(at(hit('2024', 'Merrow', 'Harpoon', { x: 5, y: 8 }, high), 1).at).toEqual({ x: 4, y: 8 });
  });

  it('leaves whoever is too big where they are, and on their feet', () => {
    const big = (r: Roster) => {
      const enc = addMonster(activeEncounter(r), block('2024', 'Adult Red Dragon'), { rng: () => 0.5 });
      return updateEncounter(r, placeCombatant(enc, enc.combatants.at(-1)!.id, { x: 8, y: 8 }));
    };
    const r = big(table('2024', 'Balor', [{ x: 4, y: 4 }]));
    const dragon = at(r, 2);
    const go = (who: string, label: string) => strikesInto(view(r, '2024'), ctx, r, { name: 'It', id: at(r, 0).id }, [strike('2024', who, label)], dragon, undefined, high);
    const hooves = go('Satyr', 'Hooves');
    expect(at(hooves, 2).at).toEqual({ x: 8, y: 8 });
    expect(log(hooves)).toMatch(/too big to be pushed/);
  });

  it('pulls and fells with a flame whip, and still pulls somebody already down', () => {
    const from = { x: 9, y: 8 };
    const felled = hit('2024', 'Balor', 'Flame Whip', from, high);
    expect(at(felled, 1).at).toEqual({ x: 4, y: 8 });
    expect(cond(felled, '2024')).toEqual(['prone']);
    const again = hit('2024', 'Balor', 'Flame Whip', from, high, (r) => put(r, ['prone']));
    expect(at(again, 1).at).toEqual({ x: 4, y: 8 });
    expect(cond(again, '2024')).toEqual(['prone']);
  });

  it('asks a save first where the older book does', () => {
    const from = { x: 9, y: 8 };
    const failed = hit('2014', 'Balor', 'Whip', from, hitThen(0));
    expect(at(failed, 1).at).toEqual({ x: 4, y: 8 });
    expect(log(failed)).toMatch(/STR save -?\d+ vs DC 20: FAIL/);
    // The swing, its five damage dice at their lowest, and then a natural 20.
    let i = 0;
    const kept = hit('2014', 'Balor', 'Whip', from, () => { i += 1; return i === 1 ? 0.9 : i <= 6 ? 0 : 0.999; });
    expect(log(kept)).toMatch(/STR save \d+ vs DC 20: pass/);
    expect(at(kept, 1).at).toEqual(from);
    const tail = hit('2014', 'Dragon Turtle', 'Tail', { x: 4, y: 8 }, hitThen(0));
    expect(at(tail, 1).at!.x).toBe(6);
    expect(cond(tail, '2014')).toEqual(['prone']);
  });

  it('spoils the next swing of whoever a fire giant’s hammer finds', () => {
    const r = hit('2024', 'Fire Giant', 'Hammer Throw', { x: 8, y: 8 }, high);
    expect(at(r, 1).at).toEqual({ x: 11, y: 8 });
    expect(activeEncounter(r).afflictions).toMatchObject([{ on: at(r, 1).id, sapped: true }]);
  });

  it('drags whoever fails against a chain', () => {
    const read = saveAttackOf(named('2014', 'Chain Devil', 'Chain')) ?? saveAttackOf(named('2024', 'Chain Devil', 'Conjure Infernal Chain'));
    expect(read!.effect).toMatchObject({ push: 30, toward: true });
    const r = table('2024', 'Chain Devil', [{ x: 10, y: 8 }]);
    const go = (rng: () => number) => arrive(view(r, '2024'), r, { by: { name: 'It', id: at(r, 0).id }, label: 'Chain', effect: read!.effect, spell: false, asks: ctx } as never, [at(r, 1).id], rng);
    expect(at(go(low), 1).at).toEqual({ x: 4, y: 8 });
    expect(log(go(low))).toMatch(/is pulled 30 feet closer/);
    expect(at(go(() => 0.999), 1).at).toEqual({ x: 10, y: 8 });
  });
});
