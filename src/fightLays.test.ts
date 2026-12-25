import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { Combatant, Square } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { settleAfflictions } from './fightAfflictions';
import { silencedAt } from './fightSight';
import { lightAt, placeLights } from './engine/light';
import { layCast, noStep } from './fightLays';
import { hpNowIn } from './fightFacts';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { takeAct, turnFor } from './seatActs';
import { isActAsk } from './seatTurn';
import { emptyPlay } from './play';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Ruleset } from './types';
import type { Zone } from './zones';

/** §250: Darkness, Silence and Misty Step, put on the map. */
const EDITIONS: Ruleset[] = ['2014', '2024'];
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = {
  sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const,
  houseRules: DEFAULT_HOUSE_RULES, visible: null,
};
const half = () => 0.5;
const SPELLS = ['darkness', 'silence', 'misty-step', 'web'];

/** A wizard whose turn it is at (5,8), a fighter behind them, an ogre in front. */
function table(ruleset: Ruleset): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 30 });
  enc = addCharacter(enc, 'c1', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: half });
  const spots = { c0: { x: 5, y: 8 }, c1: { x: 4, y: 8 }, ogre: { x: 6, y: 8 } };
  for (const c of enc.combatants) enc = placeCombatant(enc, c.id, spots[c.kind === 'character' ? (c.rosterId as 'c0' | 'c1') : 'ogre']);
  const mage = { ...wizard(), ruleset, spellIds: SPELLS, preparedIds: SPELLS, weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, armorId: 'none' as const, shield: false } };
  return updateEncounter(rosterOf(mage, { ...fighter(), ruleset }), nextTurn(enc).encounter);
}
const mage = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === 'c0')!;
const ogre = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'monster')!;
/** Put a condition on somebody by hand, from somebody. */
const put = (r: Roster, on: Combatant, id: string, by: string): Roster => {
  const change = { conditions: [id], conditionSources: { [id]: by } };
  const enc = activeEncounter(r);
  return on.kind === 'character'
    ? updatePlay(r, on.rosterId, { ...r.entries.find((x) => x.id === on.rosterId)!.play, ...change })
    : updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.id === on.id ? { ...c, ...change } : c)) as Combatant[] });
};
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const slots = (r: Roster) => r.entries[0].play.slotsSpent[1] ?? 0;

const place = (e: Ruleset, r: Roster, spellId: string, at: Square, over = {}) => {
  const view = viewOf(r, e);
  const act = { type: 'place' as const, spellId, slot: 2, at };
  expect(isActAsk({ rosterId: 'c0', id: 'a', turn: 'k', act })).toBe(true);
  return takeAct(view, { ...field, ...over }, { rosterId: 'c0', act }, half);
};
const done = (e: Ruleset, r: Roster, spellId: string, at: Square) => {
  const out = place(e, r, spellId, at);
  if ('why' in out) throw new Error(out.why);
  return { ...out, roster: settleAfflictions(viewOf(r, e), r, out.roster, half) };
};
const levelAt = (r: Roster, at: Square) => {
  const enc = activeEncounter(r);
  return lightAt(placeLights(enc.lights ?? [], (id) => enc.combatants.find((c) => c.id === id)?.at), at);
};

describe.each(EDITIONS)('in %s', (e) => {
  it('offers all three as ground to put down', () => {
    const { spells } = turnFor(viewOf(table(e), e), field)!;
    const of = (id: string) => spells.find((s) => s.id === id)!;
    expect(of('darkness').area).toMatchObject({ feet: 15, range: 60, self: false });
    expect(of('silence').area).toMatchObject({ feet: 20, range: 120, self: false });
    expect(of('misty-step')).toMatchObject({ bonus: true, area: { feet: 0, range: 30, empty: true } });
    for (const id of ['darkness', 'silence', 'misty-step']) expect(of(id).told).toBeUndefined();
  });

  it('puts the lights out where Darkness lands, and back on when the concentration goes', () => {
    const out = done(e, table(e), 'darkness', { x: 12, y: 8 });
    expect(out.lines).toEqual([expect.stringMatching(/casts Darkness\.$/)]);
    expect(levelAt(out.roster, { x: 14, y: 8 })).toBe('magical-dark');
    expect(levelAt(out.roster, { x: 17, y: 8 })).toBe('bright');
    const let_go = updatePlay(out.roster, 'c0', { ...out.roster.entries[0].play, concentratingOn: undefined });
    const after = settleAfflictions(viewOf(out.roster, e), out.roster, let_go, half);
    expect(levelAt(after, { x: 14, y: 8 })).toBe('bright');
  });

  it('moves the Darkness when it is cast again, and leaves a torch alone', () => {
    let r = table(e);
    const enc = activeEncounter(r);
    r = updateEncounter(r, { ...enc, lights: [{ id: 'torch', label: 'Torch', at: { x: 1, y: 1 }, bright: 20, dim: 20 }] });
    r = done(e, r, 'darkness', { x: 12, y: 8 }).roster;
    r = updatePlay(r, 'c0', { ...r.entries[0].play, turn: emptyPlay().turn });
    r = done(e, r, 'darkness', { x: 9, y: 3 }).roster;
    expect(activeEncounter(r).lights!.map((l) => l.label)).toEqual(['Torch', 'Darkness']);
    expect(activeEncounter(r).lights![1].at).toEqual({ x: 9, y: 3 });
  });

  it('silences the ground until another held spell takes over', () => {
    let r = done(e, table(e), 'silence', { x: 12, y: 8 }).roster;
    expect(silencedAt(activeEncounter(r), { x: 9, y: 8 })).toBe(true);
    expect(silencedAt(activeEncounter(r), { x: 7, y: 8 })).toBe(false);
    r = updatePlay(r, 'c0', { ...r.entries[0].play, turn: emptyPlay().turn });
    r = done(e, r, 'darkness', { x: 12, y: 8 }).roster;
    expect(silencedAt(activeEncounter(r), { x: 9, y: 8 })).toBe(false);
    expect(activeEncounter(r).lights).toHaveLength(1);
  });

  it('steps through the mist for a bonus action, a slot and no movement', () => {
    const r = table(e);
    const out = done(e, r, 'misty-step', { x: 11, y: 8 }).roster;
    expect(mage(out).at).toEqual({ x: 11, y: 8 });
    expect(out.entries[0].play.turn).toMatchObject({ bonusAction: true });
    expect(out.entries[0].play.turn.action).toBeFalsy();
    expect(turnFor(viewOf(out, e), field)!.feet).toBe(turnFor(viewOf(r, e), field)!.feet);
    expect(slots(out)).toBe(slots(r) + 1);
    expect(log(out)).toMatch(/vanishes and steps out 30 ft away — Misty Step/);
    expect(ogre(out)).toEqual(ogre(r));
  });

  it('refuses a square too far off, taken, or not seen, and takes nothing for it', () => {
    const r = table(e);
    expect(place(e, r, 'misty-step', { x: 12, y: 8 })).toEqual({ why: expect.stringMatching(/cannot be put there/) });
    expect(place(e, r, 'misty-step', { x: 6, y: 8 })).toEqual({ why: 'Something is already there.' });
    expect(place(e, r, 'misty-step', { x: 8, y: 8 }, { litAt: () => 'magical-dark' })).toEqual({ why: 'You cannot see that spot.' });
    const blind = put(r, mage(r), 'blinded', ogre(r).id);
    expect(noStep(viewOf(blind, e), field, mage(blind), { x: 8, y: 8 })).toBe('You cannot see that spot.');
  });

  it('gets out of a grip, and drops whoever they were holding', () => {
    let r = table(e);
    r = put(r, mage(r), 'grappled', ogre(r).id);
    r = done(e, r, 'misty-step', { x: 5, y: 3 }).roster;
    expect(r.entries[0].play.conditions).not.toContain('grappled');
    let s = table(e);
    s = put(s, ogre(s), 'grappled', mage(s).id);
    // One square along is still within a hand's reach.
    expect(ogre(done(e, s, 'misty-step', { x: 5, y: 7 }).roster)).toMatchObject({ conditions: ['grappled'] });
    expect(ogre(done(e, s, 'misty-step', { x: 5, y: 3 }).roster)).toMatchObject({ conditions: [] });
  });

  it('burns whoever steps out into a fire, and not whoever only passes over one', () => {
    const fire: Zone = {
      id: 'f', label: 'Wall of Fire', shape: 'sphere', at: { x: 8, y: 8 }, feet: 5, angle: 0, tint: 0,
      effect: { damage: { dice: '1d4', type: 'fire' }, onEnter: true },
    };
    const r = updateEncounter(table(e), { ...activeEncounter(table(e)), zones: [fire] });
    const hp = (x: Roster) => hpNowIn(viewOf(x, e), x, mage(x));
    expect(hp(done(e, r, 'misty-step', { x: 11, y: 8 }).roster)).toBe(hp(r));
    expect(hp(done(e, r, 'misty-step', { x: 8, y: 8 }).roster)).toBeLessThan(hp(r));
  });

  it('works for a monster, whose concentration the app may not know of', () => {
    const r = table(e);
    const { id } = ogre(r);
    const out = layCast(viewOf(r, e), r, id, 'Darkness', { kind: 'zone', lays: 'darkness', feet: 15 }, { at: { x: 6, y: 8 }, angle: 0 }, [], half);
    expect(activeEncounter(settleAfflictions(viewOf(r, e), r, out, half)).lights).toHaveLength(1);
    const stepped = layCast(viewOf(r, e), r, id, 'Misty Step', { kind: 'zone', lays: 'step', feet: 30 }, { at: { x: 10, y: 8 }, angle: 0 }, [], half);
    expect(ogre(stepped).at).toEqual({ x: 10, y: 8 });
  });
});
