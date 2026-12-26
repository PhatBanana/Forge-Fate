import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { riderOf, saveRiderOf } from './engine/monsterHolds';
import { strikeOf } from './engine/strikes';
import { saveAttackOf } from './engine/saveAttack';
import { dayPasses, end, settleAfflictions, stateOf, turnEdge } from './fightAfflictions';
import { conditionsOf, hpNowOf, maxHpOf } from './fightFacts';
import { douse, firesBy, letGo } from './fightGrapple';
import { healFromZone } from './fightZones';
import { arrive } from './fightSpells';
import { strikesInto } from './fightStrike';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { heal, longRest, toggleCondition } from './play';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';

/** §210: harm that comes round, and wounds that will not close. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const newer = (fixture2024 as unknown as { records: Monster[] }).records;
const block = (id: string): Monster => newer.find((m) => m.id === id) ?? fixtureMonster(id);
const action = (id: string, name: string) => block(id).actions.find((a) => a.name === name)!;
const see = (r: Roster) => ({ ...viewOf(r), monsterById: block });
const face = (n: number) => () => (n - 0.5) / 20;
/** Hits without a crit against anything here, and fails a save. */
const hits = () => { let n = 0; return () => (n++ ? 0.01 : 0.92); };

/** The monster, a fighter and a wizard, side by side. */
const table = (monster: string): Roster => {
  let enc = addMonster(emptyEncounter(), block(monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  return updateEncounter(rosterOf(fighter(20), wizard()), nextTurn(enc).encounter);
};
const who = (r: Roster, i: number) => activeEncounter(r).combatants.filter((c) => (i ? c.kind === 'character' && c.rosterId === `c${i - 1}` : c.kind === 'monster'))[0];
const hp = (r: Roster, i = 1) => hpNowOf(see(r), who(r, i));
const log = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).join('\n');
const settle = (a: Roster, b: Roster) => settleAfflictions(see(a), a, b, face(1));
const struck = (monster: string, name: string, on = 1, start = table(monster)) =>
  settle(start, strikesInto(see(start), field, start, { name: 'It', id: who(start, 0).id }, [strikeOf(action(monster, name))!], who(start, on), undefined, hits()));
const poisoned = (r: Roster) => updatePlay(r, 'c0', toggleCondition(r.entries[0].play, 'poisoned'));
const edge = (r: Roster, at: 'start' | 'end', i = 1, rng = face(1)) => settle(r, turnEdge(see(r), r, who(r, i).id, at, rng));

describe('reading it', () => {
  it.each([
    ['pit-fiend', 'Bite', { harms: { dice: '6d6', type: 'poison', at: 'start' }, noHeal: true, repeat: 'end' }],
    ['2024:pit-fiend', 'Bite', { harms: { dice: '6d6', type: 'poison', at: 'start' }, noHeal: true, repeat: 'end', rounds: 10 }],
    ['chain-devil', 'Chain', { harms: { dice: '2d6', type: 'piercing', at: 'start' }, together: true }],
    ['fire-elemental', 'Touch', { conditions: [], harms: { dice: '1d10', type: 'fire', at: 'start' }, douse: 'anyone' }],
    ['magmin', 'Touch', { conditions: [], harms: { dice: '1d6', type: 'fire', at: 'end' }, douse: 'anyone' }],
    ['2024:fire-elemental', 'Burn', { conditions: [], harms: { dice: '1d4', type: 'fire', at: 'start' }, douse: 'prone' }],
    ['2024:magmin', 'Touch', { conditions: [], harms: { dice: '1d4', type: 'fire', at: 'start' }, douse: 'prone' }],
    ['bearded-devil', 'Beard', { conditions: ['poisoned'], noHeal: true }],
    ['2024:bearded-devil', 'Beard', { conditions: ['poisoned'], noHeal: true }],
    ['2024:bone-devil', 'Infernal Sting', { conditions: ['poisoned'], noHeal: true }],
    ['mummy', 'Rotting Fist', { conditions: [], noHeal: true }],
    ['2024:mummy', 'Rotting Fist', { conditions: [], noHeal: true }],
    ['mummy-lord', 'Rotting Fist', { conditions: [], noHeal: true }],
    ['2024:mummy-lord', 'Rotting Fist', { conditions: [], noHeal: true }],
  ])('%s, %s', (id, name, hold) => {
    expect(riderOf(action(id, name))!.hold).toMatchObject(hold);
  });

  it.each([['vrock', 'Spores', '1d10', 'poison'], ['2024:vrock', 'Spores', '1d10', 'poison'], ['2024:shambling-mound', 'Engulf', '3d6', 'lightning']])('%s, %s', (id, name, dice, type) => {
    expect(saveRiderOf(action(id, name))!.hold.harms).toEqual({ dice, type, at: 'start' });
  });

  it('does not set fire to somebody only their belongings would burn for', () => {
    expect(riderOf(action('2024:barbed-devil', 'Hurl Flame'))).toBeNull();
  });
});

describe('damage that comes round', () => {
  it('bites at its own edge of their turn and nobody else’s', () => {
    const r = struck('fire-elemental', 'Touch');
    expect(log(r)).toMatch(/Basher — burning\./);
    expect(hp(edge(r, 'end'))).toBe(hp(r));
    expect(hp(edge(r, 'start', 2))).toBe(hp(r));
    const out = edge(r, 'start');
    expect(hp(out)).toBe(hp(r) - 1);
    expect(log(out)).toMatch(/Basher — Touch deals 1 fire\./);
    const late = struck('magmin', 'Touch');
    expect(hp(edge(late, 'start'))).toBe(hp(late));
    expect(hp(edge(late, 'end'))).toBe(hp(late) - 1);
  });

  it('stops when the poison does', () => {
    const r = struck('pit-fiend', 'Bite');
    expect(conditionsOf(see(r), who(r, 1))).toContain('poisoned');
    expect(hp(edge(r, 'start'))).toBe(hp(r) - 6);
    const well = edge(r, 'end', 1, face(20));
    expect(conditionsOf(see(well), who(well, 1))).not.toContain('poisoned');
    expect(hp(edge(well, 'start'))).toBe(hp(well));
  });

  it('stops when the grip does', () => {
    const r = struck('chain-devil', 'Chain');
    expect(hp(edge(r, 'start'))).toBe(hp(r) - 2);
    const loose = settle(r, letGo(r, who(r, 1).id));
    expect(activeEncounter(loose).afflictions).toBeUndefined();
    expect(hp(edge(loose, 'start'))).toBe(hp(loose));
  });

  it('comes from a cloud as well', () => {
    const start = table('vrock');
    const { effect } = saveAttackOf(action('vrock', 'Spores'))!;
    const r = settle(start, arrive(see(start), start, { by: { id: who(start, 0).id, name: 'Vrock' }, label: 'Spores', effect, spell: false }, [who(start, 1).id], face(1)));
    expect(hp(edge(r, 'start'))).toBe(hp(r) - 1);
  });

  it('is one fire, however often it is lit, and a reload keeps it', () => {
    const r = struck('fire-elemental', 'Touch');
    const twice = struck('fire-elemental', 'Touch', 1, r);
    expect(activeEncounter(twice).afflictions).toHaveLength(1);
    expect(log(twice)).toMatch(/already burning/);
    expect(activeEncounter(hydrateRoster(r)!).afflictions).toEqual(activeEncounter(r).afflictions);
  });
});

describe('what the review of it found', () => {
  /** A second one of whatever is on them, from another of its kind. */
  const doubled = (r: Roster, dice: string): Roster => {
    const enc = activeEncounter(r);
    const [a] = enc.afflictions!;
    return updateEncounter(r, { ...enc, afflictions: [a, { ...a, id: 'other', harms: { ...a.harms!, dice } }] });
  };

  it('bites once for two of the same thing, and it is the worse of them', () => {
    const r = struck('pit-fiend', 'Bite');
    expect(hp(edge(doubled(r, '6d6'), 'start'))).toBe(hp(r) - 6);
    expect(hp(edge(doubled(r, '9d6'), 'start'))).toBe(hp(r) - 9);
    expect(activeEncounter(edge(doubled(r, '6d6'), 'start')).afflictions).toHaveLength(2);
  });

  it('hangs on a poison they had already, and goes when that does', () => {
    const r = struck('pit-fiend', 'Bite', 1, poisoned(table('pit-fiend')));
    const [a] = activeEncounter(r).afflictions!;
    expect(a).toMatchObject({ conditions: [], needs: ['poisoned'] });
    expect(stateOf(a)).toBe('poisoned');
    expect(activeEncounter(hydrateRoster(r)!).afflictions).toEqual([a]);
    expect(hp(edge(r, 'start'))).toBe(hp(r) - 6);
    expect(activeEncounter(settle(r, poisoned(r))).afflictions).toBeUndefined();
    // Shaken off, it takes with it only what it brought.
    const well = edge(r, 'end', 1, face(20));
    expect(activeEncounter(well).afflictions).toBeUndefined();
    expect(conditionsOf(see(well), who(well, 1))).toContain('poisoned');
    expect(log(well)).toMatch(/still poisoned/);
  });

  it('is not healed by the ground it stands on, even by a wound in the same write', () => {
    const r = struck('mummy', 'Rotting Fist');
    const out = healFromZone(see(r), r, who(r, 1).id, '1d8');
    expect(hp(out)).toBe(hp(r));
    expect(log(out)).toMatch(/Basher regains nothing — Rotting Fist\./);
  });

  it('burns the dying and leaves the dead alone', () => {
    const r = struck('fire-elemental', 'Touch');
    const at = (failures: number) => updatePlay(r, 'c0', { ...r.entries[0].play, currentHp: 0, deathSaves: { successes: 0, failures } });
    expect(edge(at(0), 'start').entries[0].play.deathSaves.failures).toBe(1);
    const dead = at(3);
    expect(edge(dead, 'start')).toBe(dead);
  });
});

describe('putting it out', () => {
  it('takes anybody’s action in 2014', () => {
    const r = struck('fire-elemental', 'Touch');
    const [mine] = firesBy(see(r), who(r, 1));
    const out = douse(see(r), r, who(r, 1), mine.fire);
    expect(activeEncounter(out).afflictions).toBeUndefined();
    expect(log(out)).toMatch(/Basher is no longer burning — Touch, put out\./);
    expect(out.entries[0].play).toMatchObject({ conditions: [], turn: { action: true } });
    const friend = firesBy(see(r), who(r, 2));
    expect(friend).toHaveLength(1);
    expect(douse(see(r), r, who(r, 2), friend[0].fire).entries[1].play.turn.action).toBe(true);
    // Not the monster's to see to.
    expect(firesBy(see(r), who(r, 0))).toEqual([]);
  });

  it('is their own roll on the ground in 2024', () => {
    const r = struck('2024:fire-elemental', 'Burn');
    expect(firesBy(see(r), who(r, 2))).toEqual([]);
    const out = douse(see(r), r, who(r, 1), firesBy(see(r), who(r, 1))[0].fire);
    expect(out.entries[0].play).toMatchObject({ conditions: ['prone'], turn: { action: true } });
    expect(activeEncounter(out).afflictions).toBeUndefined();
  });
});

describe('wounds that will not close', () => {
  const mend = (r: Roster, i = 1) => settle(r, updatePlay(r, `c${i - 1}`, heal(r.entries[i - 1].play, 5, 999)));

  it('gives nothing back while it lasts, and says so', () => {
    const r = struck('mummy', 'Rotting Fist');
    expect(log(r)).toMatch(/cursed \(a long rest takes 3d6 off/);
    const out = mend(r);
    expect(hp(out)).toBe(hp(r));
    expect(log(out)).toMatch(/Basher regains nothing — Rotting Fist\./);
  });

  it('leaves everybody else, and anybody over it, to be healed', () => {
    const r = struck('pit-fiend', 'Bite');
    const hurt = updatePlay(r, 'c1', { ...r.entries[1].play, currentHp: 3 });
    expect(hp(mend(hurt, 2), 2)).toBe(8);
    const well = edge(r, 'end', 1, face(20));
    expect(hp(mend(well))).toBe(hp(well) + 5);
  });

  it('still lets them be hurt, and does not get in the way of the blow that did it', () => {
    const r = struck('mummy', 'Rotting Fist');
    expect(hp(r)).toBeLessThan(hp(table('mummy')));
    const again = struck('mummy', 'Rotting Fist', 1, r);
    expect(hp(again)).toBeLessThan(hp(r));
    expect(log(again)).toMatch(/already cursed/);
  });
});

describe('§254: what a day costs', () => {
  const lost = (r: Roster) => r.entries[0].play.maxLost ?? 0;
  const full = (r: Roster) => maxHpOf(see(r))('c0');
  const sleep = (r: Roster, rng = face(1)) => {
    const rested = updatePlay(r, 'c0', longRest(r.entries[0].play, {}));
    return settle(r, dayPasses(see(r), rested, who(r, 1).id, rng));
  };
  const cure = (r: Roster) => end(see(r), r, activeEncounter(r).afflictions![0], 'cured');

  it('takes a mummy’s dice off the maximum with every long rest, and it stays off', () => {
    const r = struck('mummy', 'Rotting Fist');
    const one = sleep(r);
    expect(lost(one)).toBe(3);
    expect(log(one)).toMatch(/hit point maximum down by 3/);
    expect(hp(one)).toBeLessThanOrEqual(hp(r));
    expect(lost(sleep(one))).toBe(6);
    expect(activeEncounter(hydrateRoster(one)!).afflictions).toEqual(activeEncounter(one).afflictions);
    // 2014 says when the curse goes, and not that the hit points come back.
    expect(lost(cure(one))).toBe(3);
  });

  it('gives a 2024 mummy’s back at the first rest after the curse', () => {
    const well = cure(sleep(struck('2024:mummy', 'Rotting Fist')));
    expect(lost(well)).toBe(3);
    expect(lost(sleep(well))).toBe(0);
  });

  it.each(['otyugh', '2024:otyugh', '2024:death-dog'])('%s: a save each day, which is also the cure', (id) => {
    const r = struck(id, 'Bite');
    expect(conditionsOf(see(r), who(r, 1))).toContain('poisoned');
    const ill = sleep(r);
    expect(lost(ill)).toBe(1);
    const well = sleep(ill, face(20));
    expect(conditionsOf(see(well), who(well, 1))).not.toContain('poisoned');
    expect(activeEncounter(well).afflictions).toBeUndefined();
    expect(lost(id === '2024:death-dog' ? sleep(well) : well)).toBe(0);
  });

  it('gives it back however the poison went', () => {
    const ill = sleep(struck('otyugh', 'Bite'));
    expect(lost(settle(ill, poisoned(ill)))).toBe(0);
  });

  it('is only a day held off by a 2014 death dog’s save', () => {
    const r = sleep(struck('death-dog', 'Bite'), face(20));
    expect(lost(r)).toBe(0);
    expect(activeEncounter(r).afflictions).toHaveLength(1);
  });

  it('leaves a diseased rat’s victim to be mended by magic', () => {
    const r = struck('giant-rat-diseased', 'Bite');
    expect(log(r)).toMatch(/diseased \(a long rest takes 1d6 off their hit point maximum, only magic/);
    expect(lost(sleep(r))).toBe(1);
  });

  it('kills whoever has none left, and curing them is too late', () => {
    let r = struck('otyugh', 'Bite');
    r = updatePlay(r, 'c0', { ...r.entries[0].play, maxLost: full(r) - 1, maxLostKept: full(r) - 1 });
    const dead = sleep(r);
    expect(log(dead)).toMatch(/They are dead/);
    const buried = cure(dead);
    expect(buried.entries[0].play.deathSaves.failures).toBe(3);
    expect(lost(buried)).toBe(full(r));
  });
});
