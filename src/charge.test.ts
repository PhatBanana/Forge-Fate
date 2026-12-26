import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { EncounterState, MonsterCombatant, Square } from './encounter';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { chargedDice, chargeOf, ranAt } from './engine/charge';
import { strikeOf } from './engine/strikes';
import { conditionsOf } from './fightFacts';
import { strikesInto } from './fightStrike';
import { hydrateMonsterTurn, recordRun, spendMonsterMovement } from './monsterInstance';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Ruleset } from './types';

/** §256: charges, in both editions. */
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const block = (e: Ruleset, name: string) => books[e].find((m) => m.name === name)!;
const every = (e: Ruleset) => books[e].flatMap((m) => m.actions.flatMap((a) => {
  const charge = chargeOf(m, a.name);
  return charge ? [{ who: m.name, label: a.name, charge }] : [];
}));
const row = (e: Ruleset) => every(e).map(({ who, label, charge: c }) =>
  [`${who} | ${label}`, `${c.feet} ft`, c.extra && `+${c.extra.dice} ${c.extra.type ?? 'the same'}`, c.instead && `${c.instead.dice} instead`,
    c.dc && `DC ${c.dc}`, c.push && `back ${c.push}`, c.prone && 'prone', c.upTo, c.more].filter(Boolean).join(', '));

describe('reading a charge', () => {
  it('reads every one of them, in both books', () => {
    expect({ 2014: row('2014'), 2024: row('2024') }).toMatchSnapshot();
  });

  it('misses none whose words are about running at somebody and hitting them', () => {
    for (const e of ['2014', '2024'] as const) {
      const words = e === '2014' ? /straight toward an? (target|creature) and then hits/ : /straight toward (it|the target) immediately before the hit/;
      const named = books[e].filter((m) => [...m.traits, ...m.actions].some((a) => words.test((a.desc ?? '').replace(/\s+/g, ' ')))).map((m) => m.name);
      expect(named.filter((name) => !every(e).some((one) => one.who === name))).toEqual([]);
    }
  });

  it('belongs to the one attack it names', () => {
    expect(chargeOf(block('2014', 'Minotaur'), 'Greataxe')).toBeNull();
    expect(chargeOf(block('2014', 'Lion'), 'Bite')).toBeNull();
    expect(chargeOf(block('2014', 'Wolf'), 'Bite')).toBeNull();
  });

  it('adds to the dice of its own type, and only stands in for them where the book says so', () => {
    const gore = [{ dice: '2d6+4', type: 'bludgeoning' }, { dice: '2d4', type: 'radiant' }];
    expect(chargedDice(gore, { name: 'Charge', feet: 20, extra: { dice: '2d4', type: 'bludgeoning' } }).damage[0].dice).toBe('2d6+4+2d4');
    expect(chargedDice(gore, { name: 'Charge', feet: 20, extra: { dice: '2d6' } }).damage[0].dice).toBe('2d6+4+2d6');
    expect(chargedDice(gore, { name: 'Charge', feet: 20, extra: { dice: '1d6', type: 'fire' } })).toMatchObject({ at: 2, damage: [{}, {}, { dice: '1d6', type: 'fire' }] });
    expect(chargedDice(gore, { name: 'Charge', feet: 20, instead: { dice: '1d4', type: 'bludgeoning' } }).damage).toEqual([{ dice: '1d4', type: 'bludgeoning' }, gore[1]]);
  });
});

describe('running straight at somebody', () => {
  const line = (...xs: number[]) => xs.map((x) => ({ x, y: 5 }));
  const target = { x: 9, y: 5 };
  it('counts the end of the walk', () => {
    expect(ranAt(line(4, 5, 6, 7, 8), target, 20)).toBe(true);
    expect(ranAt(line(5, 6, 7, 8), target, 20)).toBe(false);
    // Back a step first, and then the run.
    expect(ranAt(line(5, 4, 5, 6, 7, 8), target, 20)).toBe(true);
  });
  it('lets the path take its diagonals first', () => {
    expect(ranAt([{ x: 3, y: 2 }, { x: 4, y: 3 }, { x: 5, y: 4 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }], target, 20)).toBe(true);
  });
  it('is not walking round them, or off to one side', () => {
    expect(ranAt([{ x: 9, y: 9 }, { x: 8, y: 8 }, { x: 7, y: 7 }, { x: 7, y: 6 }, { x: 8, y: 5 }], target, 20)).toBe(false);
    expect(ranAt([{ x: 1, y: 5 }, { x: 2, y: 4 }, { x: 3, y: 3 }, { x: 4, y: 2 }, { x: 5, y: 1 }], target, 20)).toBe(false);
    expect(ranAt([], target, 0)).toBe(false);
  });
});

const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const see = (r: Roster, e: Ruleset) => ({ ...viewOf(r, e), monsterById: (id: string) => books[e].find((m) => m.id === id) });
const walk = (from: number, to: number): Square[] => Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: 8 }));
const beast = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster')!;
const bo = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c0')!;
const change = (r: Roster, by: (enc: EncounterState) => EncounterState) => updateEncounter(r, by(activeEncounter(r)));
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');

/** It has just run from `from` to stand beside Bo, who is at 9. */
const ranFrom = (e: Ruleset, name: string, from = 2, stop = 8): Roster => {
  let enc = addMonster(emptyEncounter(), block(e, name), { rng: () => 0.5 });
  enc = addCharacter(addCharacter(enc, 'c0', { initiative: 5 }), 'c1', { initiative: 4 });
  const [who, one, two] = [...enc.combatants].sort((a, b) => Number(a.kind === 'character') - Number(b.kind === 'character'));
  enc = placeCombatant(placeCombatant(placeCombatant(enc, who.id, { x: from, y: 8 }), one.id, { x: 9, y: 8 }), two.id, { x: 20, y: 2 });
  // The beast goes first, whatever it rolled.
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.id === who.id ? { ...c, initiative: 30 } : c)) };
  enc = nextTurn(enc).encounter;
  enc = placeCombatant(recordRun(spendMonsterMovement(enc, who.id, (stop - from) * 5), who.id, { x: from, y: 8 }, walk(from, stop)), who.id, { x: stop, y: 8 }, true);
  return updateEncounter(rosterOf({ ...fighter(20), ruleset: e }, { ...wizard(), ruleset: e }), enc);
};
/** To hit on this face, damage dice at their lowest, and then the save. */
const hits = (e: Ruleset, r: Roster, labels: string[], { hit = 19, save = 1, tell }: { hit?: number; save?: number; tell?: (l: string) => void } = {}) => {
  const strikes = labels.map((label) => strikeOf(block(e, beast(r).label.replace(/ \d+$/, '')).actions.find((a) => a.name === label)!)!);
  const dice = strikes.length === 1 ? strikes[0].damage.reduce((n, d) => n + Number(/^(\d+)d/.exec(d.dice)?.[1] ?? 0), 0) + Number(/^(\d+)/.exec(chargeOf(block(e, beast(r).label.replace(/ \d+$/, '')), labels[0])?.extra?.dice ?? '0')![1]) : 0;
  let n = 0;
  const rng = () => { n += 1; return strikes.length > 1 ? 0.92 : n === 1 ? (hit - 0.5) / 20 : n <= 1 + dice ? 0.01 : (save - 0.5) / 20; };
  return strikesInto(see(r, e), field, r, { name: 'It', id: beast(r).id }, strikes, bo(r), tell ? { tell } : undefined, rng);
};
const has = (e: Ruleset, r: Roster) => conditionsOf(see(r, e), bo(r));

describe('a charge that lands', () => {
  it('hurts more and knocks them down, unless they save', () => {
    const start = ranFrom('2014', 'Boar');
    const down = hits('2014', start, ['Tusk']);
    expect(log(down)).toMatch(/Charge 1d6/);
    expect(has('2014', down)).toContain('prone');
    const up = hits('2014', start, ['Tusk'], { save: 20 });
    expect(log(up)).toMatch(/Charge 1d6/);
    expect(has('2014', up)).not.toContain('prone');
  });

  it('is nothing without the run', () => {
    for (const start of [
      ranFrom('2014', 'Boar', 5),
      change(ranFrom('2014', 'Boar'), (enc) => ({ ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, ran: undefined } : c)) })),
    ]) {
      const out = hits('2014', start, ['Tusk']);
      expect(log(out)).toMatch(/hit, /);
      expect(log(out)).not.toMatch(/Charge/);
      expect(has('2014', out)).not.toContain('prone');
    }
  });

  it('does not count a token somebody dragged there', () => {
    const start = change(ranFrom('2014', 'Boar'), (enc) => placeCombatant(enc, enc.combatants.find((c) => c.kind === 'monster')!.id, { x: 8, y: 9 }));
    expect(log(hits('2014', start, ['Tusk']))).not.toMatch(/Charge/);
  });

  it('cannot recover a run by dragging back to its endpoint', () => {
    const r = ranFrom('2014', 'Boar');
    const id = beast(r).id;
    const back = change(r, enc => placeCombatant(placeCombatant(enc, id, { x: 8, y: 9 }), id, { x: 8, y: 8 }));
    expect(log(hits('2014', back, ['Tusk']))).not.toMatch(/Charge/);
  });

  it('is over with the turn', () => {
    const start = change(ranFrom('2014', 'Boar'), (enc) => nextTurn(enc).encounter);
    expect(log(hits('2014', start, ['Tusk']))).not.toMatch(/Charge/);
    const round = change(change(start, (enc) => nextTurn(enc).encounter), (enc) => nextTurn(enc).encounter);
    expect(beast(round).ran).toBeUndefined();
  });

  it('is kept by a miss and used up by a hit', () => {
    const start = ranFrom('2014', 'Boar');
    const missed = hits('2014', start, ['Tusk'], { hit: 1 });
    expect(log(missed)).not.toMatch(/Charge/);
    expect(beast(missed).ran).toBeTruthy();
    const both = hits('2014', start, ['Tusk', 'Tusk']);
    expect(log(both).match(/Charge 1d6/g)).toHaveLength(1);
    expect(beast(both).ran).toBeUndefined();
  });

  it('sends whoever a minotaur gores back ten feet', () => {
    const said: string[] = [];
    const out = hits('2014', ranFrom('2014', 'Minotaur', 6), ['Gore'], { tell: (l) => said.push(l) });
    expect(bo(out).at).toEqual({ x: 11, y: 8 });
    expect(has('2014', out)).toContain('prone');
    expect(said.join('\n')).toMatch(/pushed back 10 feet/);
    expect(said.join('\n')).not.toMatch(/DC/);
  });

  it('says what else it may do to somebody on the ground', () => {
    expect(log(hits('2014', ranFrom('2014', 'Lion'), ['Claw']))).toMatch(/Lion.* can make one bite attack against .* as a bonus action\./);
    expect(log(hits('2014', ranFrom('2014', 'Lion'), ['Claw'], { save: 20 }))).not.toMatch(/can make/);
  });

  it('asks for no save in 2024, and does nothing to somebody too big', () => {
    const out = hits('2024', ranFrom('2024', 'Boar'), ['Gore'], { save: 20 });
    expect(log(out)).toMatch(/Charge 1d6/);
    expect(log(out)).not.toMatch(/save/);
    expect(has('2024', out)).toContain('prone');
    const boar = block('2024', 'Boar');
    const start = ranFrom('2024', 'Boar');
    const small = { ...see(start, '2024'), monsterById: () => ({ ...boar, actions: boar.actions.map((a) => ({ ...a, desc: a.desc.replace('Medium or smaller', 'Tiny or smaller') })) }) };
    const spared = strikesInto(small, field, start, { name: 'It', id: beast(start).id }, [strikeOf(boar.actions[0])!], bo(start), undefined, () => 0.92);
    expect(log(spared)).not.toMatch(/Charge/);
    expect(has('2024', spared)).not.toContain('prone');
  });

  it('swaps the dice of a 2024 goat', () => {
    const out = hits('2024', ranFrom('2024', 'Giant Seahorse'), ['Ram']);
    expect(log(out)).toMatch(/bludgeoning \(Charge\)/);
    expect(has('2024', out)).not.toContain('prone');
  });
});

it('keeps a run through a save, and drops one that makes no sense', () => {
  const c = beast(ranFrom('2014', 'Boar'));
  expect(hydrateMonsterTurn(c).ran).toHaveLength(7);
  expect(hydrateMonsterTurn({ ...c, ran: [{ x: 'a' }] as unknown as Square[] }).ran).toBeUndefined();
});
