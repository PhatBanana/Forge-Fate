import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, endEncounter, nextTurn, placeCombatant, startEncounter } from './encounter';
import type { MonsterCombatant } from './encounter';
import { dungeonFrom } from './engine/dungeon';
import { cornered, initiativeAid, slippery } from './callFacts';
import { defencesAgainst, sheltered } from './fightClassHits';
import { afflict, settleAfflictions, turnEdge } from './fightAfflictions';
import { landDamage } from './fightDamage';
import { acOf, defencesOf } from './fightFacts';
import { speedOf, walkPlanFor } from './fightMovement';
import { saveOddsFor } from './fightSaves';
import { arrive } from './fightSpells';
import { strikesInto } from './fightStrike';
import { healFromZone } from './fightZones';
import { loadHouseRules } from './houseRules';
import { runBy } from './play';
import type { PlayState } from './play';
import { takeAct, turnFor } from './seatActs';
import type { Deed } from './seatTurn';
import { sheetOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { ClassId } from './types';

/** §253: what a Reckoner and a Harrier do besides the die. */
const field = {
  visible: null,
  sight: {
    dungeon: dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] }),
    terrain: {}, elevation: {},
  },
  houseRules: loadHouseRules(),
  litAt: () => 'bright' as const,
};
/** One character at 5,5 whose turn it is, and three ogres with 300 hit points around them. */
function table(classId: ClassId, level: number, subclassId?: string, play: Partial<PlayState> = {}): Roster {
  const build = buildOf({
    name: 'Vex', classes: [{ classId, level, subclassId }],
    baseScores: { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 14 },
    weapons: { mainHandId: 'longsword', magicBonus: {} },
  });
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  for (let i = 0; i < 3; i++) enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  const at = [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 6 }];
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, at[i]); });
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 300, maxHp: 300 } : c)) };
  const roster = updateEncounter(rosterOf(build), enc);
  return updatePlay(roster, 'c0', { ...roster.entries[0].play, ...play });
}
const viewAt = (r: Roster) => viewOf(r, r.entries[0].build.ruleset);
const foes = (r: Roster) => activeEncounter(r).combatants.filter((c): c is MonsterCombatant => c.kind === 'monster');
const me = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character')!;
const lost = (r: Roster, n = 0) => 300 - foes(r)[n].hp;
const left = (r: Roster, id: string) =>
  sheetOf(viewAt(r).buildOf('c0')!, r.entries[0].play).resources.find((x) => x.held.resource.id === id)!.left;
const deed = (r: Roster, id: Deed) => turnFor(viewAt(r), field)!.deeds.find((d) => d.id === id);
const act = (r: Roster, what: Parameters<typeof takeAct>[2]['act'], roll = 0.5) => {
  const out = takeAct(viewAt(r), field, { rosterId: 'c0', act: what }, () => roll);
  if ('why' in out) throw new Error(out.why);
  return out;
};
const call = (r: Roster, id: 'reckoning' | 'quarry', n = 0) =>
  act(r, { type: 'deed', deed: id, target: foes(r)[n].id, ...(deed(r, id)?.bonus ? { bonus: true as const } : {}) }).roster;
/** The action and its swings are handed back, so a test can go on hitting. */
const fresh = (r: Roster) =>
  updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, action: false, swings: undefined } });
const hit = (r: Roster, n = 0, roll = 0.5) => act(fresh(r), { type: 'attack', attackId: '0', target: foes(r)[n].id }, roll).roster;
const setHp = (r: Roster, hp: number, n = 0) =>
  updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c) => (c.id === foes(r)[n].id ? { ...c, hp } as typeof c : c)) });

const nextRound = (r: Roster) => {
  let enc = activeEncounter(r);
  for (let i = 0; i < 4; i++) enc = nextTurn(enc).encounter;
  return updateEncounter(r, enc);
};
type Rules = '2014' | '2024';
const as2014 = (r: Roster): Roster => ({ ...r, entries: r.entries.map((e) => ({ ...e, build: { ...e.build, ruleset: '2014' as Rules } })) });
const old = (...args: Parameters<typeof table>) => as2014(table(...args));
const log = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).join('\n');
const on = (r: Roster, n = 0) => (activeEncounter(r).afflictions ?? []).filter((a) => a.on === foes(r)[n].id);
const edge = (r: Roster, id: string, when: 'start' | 'end', roll = 0.5) => turnEdge(viewAt(r), r, id, when, () => roll);
/** One plain swing, from anybody at anybody: 10 to hit over the armour, for a flat 20. */
const swing = (r: Roster, by: string, at: string, more = {}, roll = 0.5) =>
  strikesInto(viewAt(r), field, r, { name: 'It', id: by },
    [{ label: 'Club', toHit: 30, damage: [{ dice: '20', type: 'bludgeoning' }], ...more }],
    activeEncounter(r).combatants.find((c) => c.id === at)!, undefined, () => roll);
const hpOf = (r: Roster) => r.entries[0].play.currentHp;
const odds = (r: Roster, ...ask: Parameters<typeof saveOddsFor> extends [unknown, unknown, ...infer Rest] ? Rest : never) =>
  saveOddsFor(viewAt(r), r, ...ask)!;

/** A level 5 Fighter beside them. */
const withFriend = (r: Roster, x: number, y: number): Roster => {
  const build = { ...buildOf({ name: 'Pal', classes: [{ classId: 'fighter', level: 5 }],
    baseScores: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 } }), ruleset: r.entries[0].build.ruleset };
  const both = { ...r, entries: [...r.entries, { ...rosterOf(build).entries[0], id: 'c1' }] };
  const enc = addCharacter(activeEncounter(both), 'c1', { initiative: 1 });
  return updateEncounter(both, placeCombatant(enc, enc.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!.id, { x, y }));
};
const pal = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!;
const psiSpent = (r: Roster) => {
  const { held, left: all } = sheetOf(viewAt(r).buildOf('c0')!, r.entries[0].play).resources.find((x) => x.held.resource.id === 'psi-dice')!;
  return updatePlay(r, 'c0', { ...r.entries[0].play, resourcesSpent: { [held.key]: all } });
};

/** On a 0.5 a d6 is 4, a d8 is 5, and a d20 is 11. */
describe('what a Reckoning leaves behind', () => {
  it('stops them healing until the next turn ends, on the hit with the die in it', () => {
    const once = hit(call(table('reckoner', 3, 'ledger-of-blood'), 'reckoning'));
    expect(on(once)).toMatchObject([{ label: 'Red Ink', noHeal: true }]);
    expect(on(hit(table('reckoner', 3, 'ledger-of-blood')))).toEqual([]);
    expect(on(hit(call(table('reckoner', 3, 'ledger-of-oaths'), 'reckoning')))).toEqual([]);
  });

  it('burns them once more as their next turn starts, in 2014', () => {
    const lit = hit(call(old('reckoner', 3, 'ledger-of-ash'), 'reckoning'));
    const id = foes(lit)[0].id;
    const burnt = edge(lit, id, 'start');
    expect(lost(burnt)).toBe(lost(lit) + 2);
    expect(on(edge(burnt, id, 'end'))).toEqual([]);
    expect(defencesOf(viewAt(lit), me(lit)).resist).toContain('fire');
  });

  it('slows them by 10 feet for as long as it is called', () => {
    const start = table('reckoner', 3, 'ledger-of-hours');
    const called = call(start, 'reckoning');
    expect(speedOf(viewAt(called), foes(called)[0])).toBe(speedOf(viewAt(start), foes(start)[0]) - 10);
    expect(speedOf(viewAt(called), foes(called)[1])).toBe(speedOf(viewAt(start), foes(start)[1]));
  });

  it('answers a hit with necrotic damage, and only from whoever was called', () => {
    const called = call(table('reckoner', 10, 'ledger-of-blood'), 'reckoning');
    expect(lost(swing(called, foes(called)[0].id, me(called).id))).toBe(2);
    expect(lost(swing(called, foes(called)[1].id, me(called).id), 1)).toBe(0);
  });

  it('pays in full for a creature they drop themselves, and nothing for a friend', () => {
    const hurt = setHp(call(table('reckoner', 14, 'ledger-of-blood', { currentHp: 10 }), 'reckoning'), 1);
    expect(hpOf(hit(hurt))).toBe(38);
    expect(hpOf(swing(hurt, foes(hurt)[1].id, foes(hurt)[0].id))).toBe(10);
  });

  it('halves steel from a called creature while a Reckoning is left', () => {
    const called = call(old('reckoner', 10, 'ledger-of-iron'), 'reckoning');
    const max = viewAt(called).buildOf('c0')!.hp.total;
    const after = (r: Roster, n: number) => max - hpOf(swing(r, foes(r)[n].id, me(r).id))!;
    expect(after(called, 0)).toBe(10);
    expect(after(called, 1)).toBe(20);
    const pool = sheetOf(viewAt(called).buildOf('c0')!, called.entries[0].play).resources.find((x) => x.held.resource.id === 'reckonings')!;
    const out = updatePlay(called, 'c0', { ...called.entries[0].play, resourcesSpent: { [pool.held.key]: pool.held.max } });
    expect(after(out, 0)).toBe(20);
  });

  it('writes off a blow that would drop them, but not one that kills outright', () => {
    const low = table('reckoner', 18, undefined, { currentHp: 5 });
    const stood = swing(low, foes(low)[0].id, me(low).id);
    expect(hpOf(stood)).toBe(1);
    expect(left(stood, 'reckonings')).toBe(left(low, 'reckonings') - 1);
    expect(hpOf(landDamage(viewAt(low), low, me(low), 20, undefined, () => 0.5))).toBe(1);
    expect(hpOf(swing(low, foes(low)[0].id, me(low).id, { damage: [{ dice: '900', type: 'fire' }] }))).toBe(0);
    expect(hpOf(swing(table('reckoner', 17, undefined, { currentHp: 5 }), foes(low)[0].id, me(low).id))).toBe(0);
  });
});

describe('what a quarry has to put up with', () => {
  it('loses its speed to a Snare Shot it fails to save against', () => {
    const start = call(table('harrier', 3, 'discipline-of-the-net'), 'quarry');
    const snared = swing(start, me(start).id, foes(start)[0].id, {}, 0.1);
    expect(on(snared)).toMatchObject([{ label: 'Snare Shot', rooted: true }]);
    expect(speedOf(viewAt(snared), foes(snared)[0])).toBe(0);
    expect(on(swing(start, me(start).id, foes(start)[0].id, {}, 0.95))).toEqual([]);
    expect(on(edge(snared, foes(snared)[0].id, 'end'))).toEqual([]);
  });

  it('is poisoned until it saves, one creature at a time before 11th', () => {
    const at = (level: number) => call(old('harrier', level, 'discipline-of-the-poisoner'), 'quarry');
    const coated = hit(at(3));
    expect(on(coated)).toMatchObject([{ label: 'Coat the Blade', harms: { type: 'poison' }, repeat: 'start' }]);
    const id = foes(coated)[0].id;
    const again = edge(coated, id, 'start', 0.1);
    expect(lost(again)).toBeGreaterThan(lost(coated));
    expect(on(again)).toHaveLength(1);
    expect(on(edge(again, id, 'start', 0.95))).toEqual([]);
    // Naming another takes a new turn's bonus action.
    const second = (r: Roster) => {
      const next = updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, bonusAction: false } });
      return hit(call(next, 'quarry', 1), 1);
    };
    expect([on(second(coated), 0).length, on(second(coated), 1).length]).toEqual([0, 1]);
    const both = second(hit(at(11)));
    expect([on(both, 0).length, on(both, 1).length]).toEqual([1, 1]);
  });

  it('saves worse against that below half, from 7th', () => {
    const low = (level: number) => {
      const r = setHp(hit(call(old('harrier', level, 'discipline-of-the-poisoner'), 'quarry')), 100);
      return log(edge(r, foes(r)[0].id, 'start'));
    };
    expect(low(7)).toContain('disadvantage: Deepening');
    expect(low(6)).not.toContain('Deepening');
  });

  it('swings badly at anybody beside a Warden but the Warden', () => {
    const r = call(table('harrier', 11, 'discipline-of-the-warden'), 'quarry');
    expect(log(swing(r, foes(r)[0].id, foes(r)[1].id))).toContain('Between');
    expect(log(swing(r, foes(r)[0].id, me(r).id))).not.toContain('Between');
    expect(log(swing(r, foes(r)[2].id, foes(r)[1].id))).not.toContain('Between');
  });

  it('is slowed by a Siege weapon when it is large', () => {
    const r = hit(call(old('harrier', 3, 'discipline-of-the-siege'), 'quarry'));
    expect(on(r)).toMatchObject([{ label: 'Hamstring', halfSpeed: true }]);
  });

  it('has half cover to shoot through at anybody beside a Warden', () => {
    const start = call(table('harrier', 3, 'discipline-of-the-warden'), 'quarry');
    const enc = addCharacter(activeEncounter(start), 'c1', { initiative: 1 });
    const friend = enc.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!;
    const at = (x: number) => {
      const r = updateEncounter(start, placeCombatant(enc, friend.id, { x, y: 5 }));
      const it = activeEncounter(r).combatants.find((c) => c.id === friend.id)!;
      return [0, 1].map((n) => sheltered(viewAt(r), foes(r)[n], it, 'none'));
    };
    expect(at(7)).toEqual(['half', 'none']);
    expect(at(8)).toEqual(['none', 'none']);
    expect(sheltered(viewAt(start), foes(start)[0], me(start), 'none')).toBe('none');
  });

  it('has its hide opened by a Siege Harrier of 11th, but not what is proof against fire', () => {
    const r = call(old('harrier', 11, 'discipline-of-the-siege'), 'quarry');
    const view = viewAt(r);
    const tough = { ...view, monsterById: (id: string) => {
      const m = view.monsterById(id);
      return m && { ...m, resist: ['fire', 'bludgeoning, piercing, and slashing from nonmagical attacks'] };
    } } as typeof view;
    expect(defencesAgainst(tough, me(r), foes(r)[0]).resist).toEqual(['fire']);
    expect(defencesAgainst(tough, me(r), foes(r)[1]).resist).toHaveLength(2);
  });

  it('gets no good of cover, and a shot from somebody standing still crits on 19', () => {
    const steady = call(table('harrier', 7, 'discipline-of-the-long-shot'), 'quarry');
    // 0.9 is a 19.
    expect(log(swing(steady, me(steady).id, foes(steady)[0].id, {}, 0.9))).toContain('CRIT');
    const walked = updatePlay(steady, 'c0', { ...steady.entries[0].play, turn: { ...steady.entries[0].play.turn, moved: 5 } });
    expect(log(swing(walked, me(walked).id, foes(walked)[0].id, {}, 0.9))).not.toContain('CRIT');
  });

  it('cannot slip away, and does not save well against being knocked over', () => {
    const r = call(table('harrier', 15), 'quarry');
    expect([cornered(viewAt(r), foes(r)[0]), cornered(viewAt(r), foes(r)[1])]).toEqual([true, false]);
    expect(odds(r, foes(r)[0], 'str', { spell: false, against: ['prone'] }).mode).toBe('disadvantage');
    expect(odds(r, foes(r)[0], 'str', { spell: false, against: ['poisoned'] }).mode).toBe('normal');
    expect(odds(r, foes(r)[1], 'str', { spell: false, against: ['prone'] }).mode).toBe('normal');
  });

  it('is frightened by a Sworn Hunter naming it, until the save is made', () => {
    const start = table('harrier', 20);
    const name = (roll: number) => act(start, { type: 'deed', deed: 'quarry', target: foes(start)[0].id, bonus: true }, roll).roster;
    expect(on(name(0.1))).toMatchObject([{ label: 'Sworn Hunter', conditions: ['frightened'] }]);
    expect(on(name(0.98))).toEqual([]);
  });
});

describe('what the classes do for themselves', () => {
  it('swings with advantage at whoever has not gone yet', () => {
    const r = table('harrier', 3, 'discipline-of-the-quiet-mile');
    expect(log(hit(r))).toContain('From Nowhere');
    expect(log(hit(nextRound(r)))).not.toContain('From Nowhere');
  });

  it('makes a poor target walking off', () => {
    const r = call(table('harrier', 7), 'quarry');
    expect(slippery(viewAt(r), me(r), foes(r)[1].id)).toBe('Run Them Down');
    expect(slippery(viewAt(r), me(r), foes(r)[0].id)).toBeUndefined();
    const storm = old('harrier', 11, 'discipline-of-the-storm-runner');
    expect(slippery(viewAt(storm), me(storm), foes(storm)[0].id)).toBe('No Grip');
    expect(log(swing(r, foes(r)[1].id, me(r).id, { hampered: 'Run Them Down' }))).toContain('Run Them Down');
  });

  it('adds Wisdom to saves against the quarry alone, in 2014', () => {
    const r = call(old('harrier', 7, 'discipline-of-the-cold-trail'), 'quarry');
    const bonus = (by?: string) => odds(r, me(r), 'dex', { spell: false, ...(by ? { by } : {}) }).bonus;
    expect(bonus(foes(r)[0].id)).toBe(bonus() + 2);
    expect(bonus(foes(r)[1].id)).toBe(bonus());
  });

  it('takes no poison, and is not poisoned either, as a Poisoner', () => {
    const r = old('harrier', 3, 'discipline-of-the-poisoner');
    expect(defencesOf(viewAt(r), me(r)).immune).toEqual(['poison']);
    const out = afflict(viewAt(r), r, me(r), {
      by: foes(r)[0].id, label: 'Venom', dc: 10, spell: false, hold: { conditions: ['poisoned'], save: 'con', concentration: false },
    }).roster;
    expect(activeEncounter(out).afflictions ?? []).toEqual([]);
  });

  it('gives an Adept of 18th half the psi dice back with none left, and not before', () => {
    const r = table('adept', 18);
    const { held, left: all } = sheetOf(viewAt(r).buildOf('c0')!, r.entries[0].play).resources.find((x) => x.held.resource.id === 'psi-dice')!;
    const spent = (n: number) => updatePlay(r, 'c0', { ...r.entries[0].play, resourcesSpent: { [held.key]: n } });
    expect(left(edge(spent(all), me(r).id, 'start'), 'psi-dice')).toBe(Math.ceil(all / 2));
    expect(left(edge(spent(all - 1), me(r).id, 'start'), 'psi-dice')).toBe(1);
  });
});

/** §266: what the feature lists promised and the board did not do. */
describe('what a feature does without being asked', () => {
  /** A Fighter with 14 in everything, somewhere on the board, as c1. */
  it('hardens a Marshal and whoever is beside them, and twice as well from 10th', () => {
    const at = (level: number, x: number, sub = 'doctrine-of-the-shieldwall') => {
      const r = withFriend(table('marshal', level, sub), 5, x);
      const bare = withFriend(table('marshal', level), 5, x);
      return [me, pal].map((who) => acOf(viewAt(r), who(r))! - acOf(viewAt(bare), who(bare))!);
    };
    expect(at(3, 4)).toEqual([1, 1]);
    expect(at(10, 4)).toEqual([2, 2]);
    expect(at(10, 3)).toEqual([0, 0]);
    // It turns a blow that would have landed, and says so.
    const r = withFriend(table('marshal', 10, 'doctrine-of-the-shieldwall'), 5, 4);
    const ac = acOf(viewAt(r), pal(r))!;
    const blow = (toHit: number) => swing(r, foes(r)[0].id, pal(r).id, { toHit });
    expect(log(blow(ac - 11))).toContain('Shieldwall +2');
    expect(blow(ac - 11).entries[1].play.currentHp).not.toBeNull();
    expect(blow(ac - 12).entries[1].play.currentHp).toBeNull();
  });

  it('puts heart into those who can see a Marshal of 6th', () => {
    const bonus = (level: number, x = 8, against = ['frightened']) => {
      const r = withFriend(table('marshal', level), x, 5);
      return odds(r, pal(r), 'wis', { spell: false, against }).bonus;
    };
    const cha = viewAt(table('marshal', 6)).buildOf('c0')!.mods.cha;
    expect(cha).toBeGreaterThan(0);
    expect(bonus(6) - bonus(5)).toBe(cha);
    expect(bonus(6, 12) - bonus(5)).toBe(0);
    expect(bonus(6, 8, ['poisoned']) - bonus(5)).toBe(0);
  });

  it('gets a Marshal of 10th and their neighbours moving, and a Vanguard adds half again to the rest', () => {
    const aid = (level: number, x = 8, sub?: string) => {
      const r = withFriend(old('marshal', level, sub), x, 5);
      return [me, pal].map((who) => initiativeAid(viewAt(r), who(r)).bonus);
    };
    expect(aid(9)).toEqual([0, 0]);
    expect(aid(10)).toEqual([2, 2]);
    expect(aid(10, 12)).toEqual([2, 0]);
    const first = 'doctrine-of-the-scout-master';
    expect(aid(7, 8, first)).toEqual([0, 1]);
    expect(aid(10, 8, first)).toEqual([2, 3]);
  });

  it('crits on 19 for a Marshal who is hurt worse than what they hit', () => {
    const r = old('marshal', 7, 'doctrine-of-the-executioner');
    expect(log(swing(r, me(r).id, foes(r)[0].id, {}, 0.9))).toContain('CRIT');
    expect(log(swing(setHp(r, 21), me(r).id, foes(r)[0].id, {}, 0.9))).not.toContain('CRIT');
  });

  it('keeps an Adept of 6th from being charmed or frightened, and a Still Mind on their feet', () => {
    const mode = (r: Roster, against: string[]) => odds(r, me(r), 'wis', { spell: false, against }).mode;
    const six = table('adept', 6);
    expect([mode(six, ['charmed']), mode(six, ['frightened']), mode(six, ['prone'])]).toEqual(['advantage', 'advantage', 'normal']);
    expect(mode(table('adept', 5), ['charmed'])).toBe('normal');
    const still = table('adept', 3, 'discipline-of-the-still-mind');
    expect([mode(still, ['moved']), mode(still, ['prone']), mode(still, ['restrained']), mode(still, ['charmed'])])
      .toEqual(['advantage', 'advantage', 'advantage', 'normal']);
  });

  it('holds a Still Mind of 11th together while a psi die is left', () => {
    const r = table('adept', 11, 'discipline-of-the-still-mind', { currentHp: 10 });
    expect(defencesOf(viewAt(r), me(r)).resist).toEqual(expect.arrayContaining(['psychic', 'force']));
    const stood = swing(r, foes(r)[0].id, me(r).id);
    expect(hpOf(stood)).toBe(1);
    expect(left(stood, 'psi-dice')).toBe(left(r, 'psi-dice'));
    // From 1 it does nothing, and nor does it with nothing left to spend.
    expect(hpOf(swing(stood, foes(r)[0].id, me(r).id))).toBe(0);
    const out = psiSpent(r);
    expect(hpOf(swing(out, foes(r)[0].id, me(r).id))).toBe(0);
    expect(defencesOf(viewAt(out), me(out)).resist ?? []).not.toContain('psychic');
  });

  it('adds a die to the quarry die after a run of 20 feet straight at it', () => {
    const start = call(old('harrier', 3, 'discipline-of-the-storm-runner'), 'quarry');
    const ran = (from: { x: number; y: number }, route: { x: number; y: number }[]) =>
      updatePlay(start, 'c0', runBy(start.entries[0].play, from, route));
    const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: 5, y: 5 - n + 1 + i }));
    // Down the column onto the ogre at 5,6.
    const south = foes(start)[2].id;
    const named = (r: Roster) => updateEncounter(r, { ...activeEncounter(r), called: activeEncounter(r).called!.map((one) => ({ ...one, on: south })) });
    const plain = lost(hit(named(start), 2), 2);
    expect(lost(hit(named(ran({ x: 5, y: 1 }, line(4))), 2), 2)).toBeGreaterThan(plain);
    expect(lost(hit(named(ran({ x: 5, y: 2 }, line(3))), 2), 2)).toBe(plain);
  });

  it('starts the run again for somebody who was put down elsewhere', () => {
    const play = runBy(table('harrier', 3).entries[0].play, { x: 1, y: 1 }, [{ x: 1, y: 1 }, { x: 2, y: 1 }]);
    expect(play.turn.ran).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }]);
    expect(runBy(play, { x: 2, y: 1 }, [{ x: 3, y: 1 }]).turn.ran).toHaveLength(3);
    expect(runBy(play, { x: 9, y: 9 }, [{ x: 9, y: 8 }]).turn.ran).toEqual([{ x: 9, y: 9 }, { x: 9, y: 8 }]);
  });

  it('makes hard going of the ground near a Harrier with Tangled, for their quarry alone', () => {
    const r = call(table('harrier', 7, 'discipline-of-the-net'), 'quarry');
    const cost = (n: number) => walkPlanFor(viewAt(r), field.sight, foes(r)[n], undefined).walk!.cost.get('6,4');
    expect(cost(0)).toBe(10);
    expect(cost(1)).toBeGreaterThan(0);
    const free = table('harrier', 7, 'discipline-of-the-net');
    expect(walkPlanFor(viewAt(free), field.sight, foes(free)[0], undefined).walk!.cost.get('6,4')).toBe(5);
  });

  it('keeps the quarry of a Cold Trail of 11th from mending', () => {
    const heals = (level: number, seen = true) => {
      const named = setHp(call(old('harrier', level, 'discipline-of-the-cold-trail'), 'quarry'), 100);
      const r = seen ? named : updateEncounter(named, { ...activeEncounter(named), combatants: activeEncounter(named).combatants.map((c) => (c.kind === 'character' ? { ...c, hidden: 20 } : c)) });
      const by = (more: number) => foes(settleAfflictions(viewAt(r), r, setHp(r, 100 + more), () => 0.5))[0].hp;
      return [foes(healFromZone(viewAt(r), r, foes(r)[0].id, '5', () => 0.5))[0].hp, by(30), by(-30)];
    };
    expect(heals(11)).toEqual([100, 100, 70]);
    expect(heals(10)).toEqual([105, 130, 70]);
    expect(heals(11, false)).toEqual([105, 130, 70]);
  });
});

/** §267: the ones that wait to be asked for. */
describe('what somebody has to press', () => {
  const at = (r: Roster, n: number) => foes(r)[n].at;
  /** The three ogres somewhere else, so there is room to be moved. */
  const spread = (r: Roster, ...to: { x: number; y: number }[]) => {
    let enc = activeEncounter(r);
    foes(r).forEach((f, i) => { enc = placeCombatant(enc, f.id, to[i] ?? { x: 20 + 4 * i, y: 20 }); });
    return updateEncounter(r, enc);
  };
  const press = (r: Roster, id: Deed, n?: number, roll?: number) =>
    act(r, { type: 'deed', deed: id, ...(n === undefined ? {} : { target: foes(r)[n].id }), ...(deed(r, id)?.bonus ? { bonus: true as const } : {}) }, roll);
  const made = (r: Roster, change: Partial<MonsterCombatant>) =>
    updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c) => (c.kind === 'monster' ? { ...c, ...change } : c)) });
  const sized = (r: Roster, size: MonsterCombatant['size']) => made(r, { size });

  it('reels in a quarry that was hit, once for each hit', () => {
    const net = spread(table('harrier', 3, 'discipline-of-the-net'), { x: 6, y: 5 });
    const named = call(net, 'quarry');
    expect(deed(named, 'reel')).toBeUndefined();
    // Nothing nearer to be pulled to from the next square.
    expect(deed(hit(named), 'reel')).toBeUndefined();
    const far = spread(hit(hit(named)), { x: 12, y: 5 });
    expect(deed(far, 'reel')).toMatchObject({ free: true, targets: [foes(far)[0].id] });
    const once = press(far, 'reel', 0);
    expect(at(once.roster, 0)).toEqual({ x: 10, y: 5 });
    expect(once.lines).toEqual(['Vex — Reel: Ogre A goes 10 feet toward them.']);
    const twice = press(once.roster, 'reel', 0).roster;
    expect(at(twice, 0)).toEqual({ x: 8, y: 5 });
    expect(deed(twice, 'reel')).toBeUndefined();
    expect(deed(spread(hit(net), { x: 12, y: 5 }), 'reel')).toBeUndefined();
    // Gone with the turn it was made on.
    expect(deed(nextRound(far), 'reel')).toBeUndefined();
  });

  it('fells something big once in a fight, for the die again and the ground', () => {
    const start = call(old('harrier', 15, 'discipline-of-the-siege'), 'quarry');
    const struck = hit(start);
    expect(deed(struck, 'fell')).toMatchObject({ free: true, targets: [foes(struck)[0].id] });
    const down = press(struck, 'fell', 0, 0.3).roster;
    expect(foes(down)[0].conditions).toContain('prone');
    expect(lost(down)).toBeGreaterThan(lost(struck));
    expect(deed(down, 'fell')).toBeUndefined();
    expect(deed(hit(nextRound(down)), 'fell')).toBeUndefined();
    expect(startEncounter(activeEncounter(down)).usedOnce).toBeUndefined();
    expect(endEncounter(activeEncounter(down)).usedOnce).toBeUndefined();
    const stood = press(struck, 'fell', 0, 0.95);
    expect(lost(stood.roster)).toBe(lost(struck));
    expect(stood.lines).toEqual(['Vex — Fell the Giant: Ogre A stays up.']);
    expect(deed(hit(stood.roster), 'fell')).toBeUndefined();
    expect(deed(hit(sized(start, 'Medium')), 'fell')).toBeUndefined();
    expect(deed(hit(call(old('harrier', 14, 'discipline-of-the-siege'), 'quarry')), 'fell')).toBeUndefined();
  });

  it('takes the defences of what it fells into account', () => {
    const start = call(old('harrier', 15, 'discipline-of-the-siege'), 'quarry');
    const struck = hit(start);
    const tough = made(struck, { monsterId: 'ochre-jelly' });
    expect(defencesOf(viewAt(tough), foes(tough)[0]).immune).toContain('slashing');
    const after = press(tough, 'fell', 0, 0.05).roster;
    expect(lost(after)).toBe(lost(struck));
    expect(foes(after)[0].conditions).not.toContain('prone');
  });

  const warlock = (options: string[], ruleset: Rules = '2024') => {
    const r = spread(table('warlock', 5), { x: 12, y: 5 });
    return { ...r, entries: r.entries.map((e) => ({ ...e, build: { ...e.build, ruleset, spellIds: ['eldritch-blast'], classOptionIds: options } })) };
  };
  const blast = (r: Roster) => {
    const it = turnFor(viewAt(r), field)!.spells.find((s) => s.id.startsWith('eldritch-blast'))!;
    return act(r, { type: 'cast', spellId: it.id, slot: 0, targets: Array<string>(2).fill(foes(r)[0].id) }, 0.9).roster;
  };

  it('pushes with each beam that lands, and pulls once a turn', () => {
    const both = blast(warlock(['repelling-blast', 'grasp-of-hadar']));
    expect(deed(both, 'repel')?.targets).toEqual([foes(both)[0].id]);
    const one = press(both, 'repel', 0).roster;
    expect(at(one, 0)).toEqual({ x: 14, y: 5 });
    const two = press(one, 'repel', 0).roster;
    expect(at(two, 0)).toEqual({ x: 16, y: 5 });
    expect(deed(two, 'repel')).toBeUndefined();
    const back = press(two, 'hadar', 0).roster;
    expect(at(back, 0)).toEqual({ x: 14, y: 5 });
    expect(deed(back, 'hadar')).toBeUndefined();
    expect(deed(blast(fresh(back)), 'hadar')).toBeUndefined();
    expect(deed(blast(fresh(back)), 'repel')).toBeDefined();
    expect(deed(blast(warlock([])), 'repel')).toBeUndefined();
  });

  it('moves nobody over Large with a 2024 blast', () => {
    expect(deed(blast(sized(warlock(['repelling-blast']), 'Huge')), 'repel')).toBeUndefined();
    expect(deed(blast(sized(warlock(['repelling-blast'], '2014'), 'Huge')), 'repel')).toBeDefined();
  });

  it('shoves with the mind, for the action and a psi die', () => {
    const plain = spread(table('adept', 2), { x: 9, y: 5 }, { x: 14, y: 5 });
    expect(deed(plain, 'shove-mind')?.targets).toEqual([foes(plain)[0].id]);
    const back = press(plain, 'shove-mind', 0, 0.05).roster;
    expect(at(back, 0)).toEqual({ x: 11, y: 5 });
    expect(left(back, 'psi-dice')).toBe(left(plain, 'psi-dice') - 1);
    expect(back.entries[0].play.turn.action).toBe(true);
    expect(deed(back, 'shove-mind')).toBeUndefined();
    expect(at(press(plain, 'pull-mind', 0, 0.05).roster, 0)).toEqual({ x: 7, y: 5 });
    const held = press(plain, 'shove-mind', 0, 0.95);
    expect(at(held.roster, 0)).toEqual({ x: 9, y: 5 });
    expect(held.lines).toEqual(['Vex — Telekinetic Hand: Ogre A resists.']);
    expect(left(held.roster, 'psi-dice')).toBe(left(plain, 'psi-dice') - 1);
    const far = spread(table('adept', 3, 'discipline-of-the-open-hand-mind'), { x: 9, y: 5 }, { x: 14, y: 5 }, { x: 19, y: 9 });
    expect(deed(far, 'shove-mind')?.targets).toEqual([foes(far)[0].id, foes(far)[1].id]);
    expect(at(press(far, 'shove-mind', 1, 0.05).roster, 1)).toEqual({ x: 18, y: 5 });
  });

  it('holds somebody still until the next turn ends, and crushes them from 11th', () => {
    const open = (level: number) => spread(table('adept', level, 'discipline-of-the-open-hand-mind'), { x: 9, y: 5 });
    const still = press(open(3), 'hold-mind', 0, 0.05).roster;
    const id = foes(still)[0].id;
    expect(speedOf(viewAt(still), foes(still)[0])).toBe(0);
    expect(lost(edge(still, id, 'start'))).toBe(0);
    expect(on(edge(still, id, 'end', 0.95))).toEqual([]);
    expect(on(edge(still, id, 'end', 0.05))).toHaveLength(1);
    const over = edge(edge(still, me(still).id, 'end', 0.05), me(still).id, 'end', 0.05);
    expect(on(over)).toEqual([]);
    const crushed = press(open(11), 'hold-mind', 0, 0.05).roster;
    expect(lost(edge(crushed, id, 'start'))).toBeGreaterThan(0);
    expect(on(press(open(3), 'hold-mind', 0, 0.95).roster)).toEqual([]);
    expect(deed(sized(open(3), 'Huge'), 'hold-mind')).toBeUndefined();
    expect(deed(spread(table('adept', 3), { x: 9, y: 5 }), 'hold-mind')).toBeUndefined();
  });

  it('buys a Reckoning back with hit points, never the last of them', () => {
    const start = call(table('reckoner', 5, 'ledger-of-blood', { currentHp: 20 }), 'reckoning');
    const ready = updatePlay(start, 'c0', { ...start.entries[0].play, turn: { ...start.entries[0].play.turn, bonusAction: false } });
    expect(deed(ready, 'blood-price')).toMatchObject({ bonus: true });
    const paid = press(ready, 'blood-price').roster;
    expect(hpOf(paid)).toBe(15);
    expect(left(paid, 'reckonings')).toBe(left(ready, 'reckonings') + 1);
    expect(paid.entries[0].play.turn.bonusAction).toBe(true);
    expect(deed(updatePlay(ready, 'c0', { ...ready.entries[0].play, currentHp: 5 }), 'blood-price')).toBeUndefined();
    expect(deed(table('reckoner', 5, 'ledger-of-blood'), 'blood-price')).toBeUndefined();
  });

  it('spreads a reckoning to whoever is within 10 feet, for a second one', () => {
    const start = spread(old('reckoner', 6, 'ledger-of-ash'), { x: 9, y: 5 }, { x: 11, y: 5 }, { x: 15, y: 5 });
    expect(deed(start, 'catch')).toBeUndefined();
    const named = call(start, 'reckoning');
    const caught = press(named, 'catch').roster;
    expect(activeEncounter(caught).called!.map((c) => c.on)).toEqual([foes(start)[0].id, foes(start)[1].id]);
    expect(left(caught, 'reckonings')).toBe(left(start, 'reckonings') - 2);
    expect(deed(caught, 'catch')).toBeUndefined();
    expect(deed(call(spread(old('reckoner', 5, 'ledger-of-ash'), { x: 9, y: 5 }, { x: 11, y: 5 }), 'reckoning'), 'catch')).toBeUndefined();
  });
});

/** §268: what a class does about somebody else's turn. */
describe('what somebody may step in with', () => {
  /** A swing or a Fireball with somebody to ask: `take` is what they say to, and the rolls go round the last one. */
  const asking = (take: string[], rolls: number[]) => {
    const asks: { who: string; label: string; choices: string[] }[] = [];
    let i = 0;
    return {
      asks,
      rng: () => rolls[Math.min(i++, rolls.length - 1)],
      react: (target: { id: string }, blow: { label: string }, choices: { id: string }[]) => {
        asks.push({ who: target.id, label: blow.label, choices: choices.map((c) => c.id) });
        return choices.find((c) => take.includes(c.id))?.id ?? null;
      },
    };
  };
  const against = (r: Roster, by: string, at: string, take: string[], { rolls = [0.5], more = {} }: { rolls?: number[]; more?: object } = {}) => {
    const { asks, rng, react } = asking(take, rolls);
    const roster = strikesInto(viewAt(r), { ...field, react }, r, { name: 'Ogre A', id: by },
      [{ label: 'Greatclub', toHit: 30, damage: [{ dice: '20', type: 'bludgeoning' }], range: { reach: 5 }, ...more }],
      activeEncounter(r).combatants.find((c) => c.id === at)!, undefined, rng);
    return { roster, asks };
  };
  const fire = (r: Roster, at: string, take: string[], rolls: number[], dc = 15) => {
    const { asks, rng, react } = asking(take, rolls);
    const roster = arrive(viewAt(r), r, {
      by: { name: 'Ogre A', id: foes(r)[0].id }, label: 'Fireball', spell: true,
      effect: { kind: 'save', ability: 'dex', dc, half: true, many: true, rolls: [{ dice: '20', type: 'fire' }] },
      asks: { react },
    }, [at], rng);
    return { roster, asks };
  };
  const palHp = (r: Roster) => r.entries[1].play.currentHp;
  const reaction = (r: Roster) => r.entries[0].play.turn.reaction;
  const palAt = (r: Roster, hp: number) => updatePlay(r, 'c1', { ...r.entries[1].play, currentHp: hp });
  const spentAlready = (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, reaction: true } });
  /** A good die and then a natural 1, which only matters to somebody with disadvantage. */
  const SPOILED = [0.9, 0.01, 0.9];

  it('puts a Warden in the way of their quarry before the die is thrown', () => {
    const r = withFriend(call(table('harrier', 3, 'discipline-of-the-warden'), 'quarry'), 5, 4);
    const [a, b] = foes(r);
    const { roster, asks } = against(r, a.id, pal(r).id, ['interpose'], { rolls: SPOILED });
    expect(asks).toEqual([{ who: me(r).id, label: 'Ogre A swings at Pal', choices: ['interpose'] }]);
    expect(palHp(roster)).toBeNull();
    expect(reaction(roster)).toBe(true);
    expect(log(roster)).toMatch(/gets in the way \(Interpose\)/);
    // It is only a 3rd-level Warden, so nothing goes back at the ogre.
    expect(lost(roster)).toBe(0);
    const let_ = against(r, a.id, pal(r).id, [], { rolls: SPOILED });
    expect(palHp(let_.roster)).toBe(24);
    expect(reaction(let_.roster)).toBe(false);
    // Not from one who is not the quarry, nor once the reaction has gone, nor from across the room.
    expect(against(r, b.id, pal(r).id, ['interpose']).asks).toEqual([]);
    expect(against(spentAlready(r), a.id, pal(r).id, ['interpose']).asks).toEqual([]);
    const far = withFriend(call(table('harrier', 3, 'discipline-of-the-warden'), 'quarry'), 5, 3);
    expect(against(far, a.id, pal(far).id, ['interpose']).asks).toEqual([]);
  });

  it('is not asked for a blow that has disadvantage already', () => {
    const r = withFriend(call(table('harrier', 3, 'discipline-of-the-warden'), 'quarry'), 5, 4);
    const { asks } = against(r, foes(r)[0].id, pal(r).id, ['interpose'], { more: { hampered: 'It' } });
    expect(asks).toEqual([]);
  });

  it('turns it back from 7th, when what they stepped into misses', () => {
    const r = withFriend(call(table('harrier', 7, 'discipline-of-the-warden'), 'quarry'), 5, 4);
    const id = foes(r)[0].id;
    const missed = against(r, id, pal(r).id, ['interpose'], { rolls: SPOILED }).roster;
    expect(lost(missed)).toBeGreaterThan(0);
    expect(log(missed)).toMatch(/turns it back on Ogre A/);
    expect(lost(against(r, id, pal(r).id, ['interpose'], { rolls: [0.9] }).roster)).toBe(0);
    expect(lost(against(r, id, pal(r).id, [], { rolls: [0.01, 0.9] }).roster)).toBe(0);
  });

  it('softens a blow with a psi die, their own or a friend within 30 feet', () => {
    const r = withFriend(table('adept', 3, 'discipline-of-the-still-mind'), 5, 11);
    const id = foes(r)[0].id;
    const friend = against(r, id, pal(r).id, ['still']);
    expect(friend.asks).toEqual([{ who: me(r).id, label: 'Ogre A hits Pal with Greatclub', choices: ['still'] }]);
    expect(palHp(friend.roster)).toBe(44 - (20 - 6));
    expect(left(friend.roster, 'psi-dice')).toBe(left(r, 'psi-dice') - 1);
    const max = viewAt(r).buildOf('c0')!.hp.total;
    const own = against(r, id, me(r).id, ['still']);
    expect(hpOf(own.roster)).toBe(max - 14);
    expect(own.asks).toHaveLength(1);
    expect(reaction(own.roster)).toBe(true);
    expect(against(psiSpent(r), id, pal(r).id, ['still']).asks).toEqual([]);
    expect(against(withFriend(table('adept', 3, 'discipline-of-the-still-mind'), 5, 12), id, pal(r).id, ['still']).asks).toEqual([]);
  });

  it('spends a Command to cover whoever is beside a Marshal', () => {
    const r = withFriend(table('marshal', 7, 'doctrine-of-the-shieldwall'), 5, 4);
    const id = foes(r)[0].id;
    const { roster, asks } = against(r, id, pal(r).id, ['cover-them']);
    expect(asks.map((a) => a.choices)).toEqual([['cover-them']]);
    expect(palHp(roster)).toBe(44 - (20 - 9));
    expect(left(roster, 'commands')).toBe(left(r, 'commands') - 1);
    expect(against(r, id, me(r).id, ['cover-them']).asks).toEqual([]);
    const far = withFriend(table('marshal', 7, 'doctrine-of-the-shieldwall'), 5, 3);
    expect(against(far, id, pal(far).id, ['cover-them']).asks).toEqual([]);
  });

  it('keeps a friend on 1, but not from what would kill them outright', () => {
    const r = palAt(withFriend(table('marshal', 15), 5, 9), 10);
    const id = foes(r)[0].id;
    const { roster, asks } = against(r, id, pal(r).id, ['nobody-falls']);
    expect(asks).toEqual([{ who: me(r).id, label: 'Pal is about to drop', choices: ['nobody-falls'] }]);
    expect(palHp(roster)).toBe(1);
    expect(left(roster, 'commands')).toBe(left(r, 'commands') - 1);
    expect(palHp(against(r, id, pal(r).id, []).roster)).toBe(0);
    expect(against(palAt(r, 30), id, pal(r).id, ['nobody-falls']).asks).toEqual([]);
    expect(against(r, id, pal(r).id, ['nobody-falls'], { more: { damage: [{ dice: '54', type: 'fire' }] } }).asks).toEqual([]);
    expect(palHp(against(r, id, pal(r).id, ['nobody-falls'], { more: { damage: [{ dice: '53', type: 'fire' }] } }).roster)).toBe(1);
  });

  it('leaves the concentration of somebody kept on 1 to a save, not to the floor', () => {
    let r = palAt(withFriend(table('marshal', 15), 5, 9), 10);
    r = updatePlay(r, 'c1', { ...r.entries[1].play, concentratingOn: 'bless' });
    const after = (take: string[]) => against(r, foes(r)[0].id, pal(r).id, take, { rolls: [0.99] }).roster;
    expect(after(['nobody-falls']).entries[1].play.concentratingOn).toBe('bless');
    expect(log(after(['nobody-falls']))).not.toMatch(/loses concentration/);
    expect(after([]).entries[1].play.concentratingOn).toBeFalsy();
  });

  it('halves one blow a fight from a creature with a reckoning on it, for no reaction', () => {
    const r = spentAlready(call(table('reckoner', 13), 'reckoning'));
    const id = foes(r)[0].id;
    const max = viewAt(r).buildOf('c0')!.hp.total;
    const once = against(r, id, me(r).id, ['nothing-is-free']);
    expect(once.asks.map((a) => a.choices)).toEqual([['nothing-is-free']]);
    expect(hpOf(once.roster)).toBe(max - 10);
    expect(against(once.roster, id, me(r).id, ['nothing-is-free']).asks).toEqual([]);
    expect(against(r, foes(r)[1].id, me(r).id, ['nothing-is-free']).asks).toEqual([]);
    expect(against(spentAlready(call(table('reckoner', 12), 'reckoning')), id, me(r).id, ['nothing-is-free']).asks).toEqual([]);
  });

  it('adds a psi die to a failed save, and only where the die could make it up', () => {
    const r = withFriend(table('adept', 7), 5, 11);
    // Dexterity +2: a 9 is 11, four short of 15.
    const { roster, asks } = fire(r, pal(r).id, ['second-thought'], [0.42, 0.99], 15);
    expect(asks).toEqual([{ who: me(r).id, label: 'Pal fails a DEX save against Fireball', choices: ['second-thought'] }]);
    expect(palHp(roster)).toBe(44 - 10);
    expect(left(roster, 'psi-dice')).toBe(left(r, 'psi-dice') - 1);
    expect(log(roster)).toMatch(/PASS \(Second Thought\)/);
    // Too low a die leaves it failed, and paid for.
    const short = fire(r, pal(r).id, ['second-thought'], [0.42, 0.01], 15).roster;
    expect(palHp(short)).toBe(24);
    expect(reaction(short)).toBe(true);
    expect(fire(r, pal(r).id, ['second-thought'], [0.42], 25).asks).toEqual([]);
    expect(fire(r, pal(r).id, ['second-thought'], [0.99], 15).asks).toEqual([]);
  });

  it('makes a still mind succeed outright, once a fight, for two dice', () => {
    const r = table('adept', 6, 'discipline-of-the-still-mind');
    const max = viewAt(r).buildOf('c0')!.hp.total;
    const { roster, asks } = fire(r, me(r).id, ['nothing-reaches'], [0.01], 30);
    expect(asks.map((a) => a.choices)).toEqual([['nothing-reaches']]);
    expect(hpOf(roster)).toBe(max - 10);
    expect(left(roster, 'psi-dice')).toBe(left(r, 'psi-dice') - 2);
    const again = updatePlay(roster, 'c0', { ...roster.entries[0].play, turn: { ...roster.entries[0].play.turn, reaction: false } });
    expect(fire(again, me(r).id, ['nothing-reaches'], [0.01], 30).asks).toEqual([]);
    // It is for their own saves: a friend's gets the die and no more.
    const mate = withFriend(table('adept', 7, 'discipline-of-the-still-mind'), 5, 4);
    expect(fire(mate, pal(mate).id, [], [0.42], 15).asks.map((a) => a.choices)).toEqual([['second-thought']]);
  });

  it('shoots on through a quarry it drops, at somebody within 10 feet', () => {
    const long = (level: number, ...foesAt: { x: number; y: number }[]) => {
      let r = old('harrier', level, 'discipline-of-the-long-shot');
      r = { ...r, entries: r.entries.map((e) => ({ ...e, build: { ...e.build, weapons: { mainHandId: 'longbow', magicBonus: {} } } })) };
      foesAt.forEach((at, i) => { r = updateEncounter(r, placeCombatant(activeEncounter(r), foes(r)[i].id, at)); });
      return setHp(call(r, 'quarry'), 1);
    };
    const spots = [{ x: 12, y: 5 }, { x: 14, y: 5 }, { x: 15, y: 5 }];
    const offers = (r: Roster) => turnFor(viewAt(r), field)!.deeds.find((d) => d.id === 'through');
    const shot = hit(long(11, ...spots));
    expect(foes(shot)[0].hp).toBe(0);
    expect(offers(shot)).toMatchObject({ label: 'Through and Through', targets: [foes(shot)[1].id] });
    const on_ = act(shot, { type: 'deed', deed: 'through', target: foes(shot)[1].id }).roster;
    expect(lost(on_, 1)).toBeGreaterThan(0);
    expect(offers(on_)).toBeUndefined();
    expect(offers(hit(long(10, ...spots)))).toBeUndefined();
    expect(offers(hit(setHp(long(11, ...spots), 300)))).toBeUndefined();
  });
});
