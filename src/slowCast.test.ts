import { describe, expect, it } from 'vitest';
import type { Affliction } from './encounter';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant, setInitiative } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { fightOver, hampersOf, settleAfflictions, turnEdge } from './fightAfflictions';
import { bestCast, payMonsterCast } from './fightMonsterCast';
import type { StrikeContext } from './fightStrike';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import type { MonsterCombatant } from './encounter';
import { castersOf } from './monsterSpells';
import { emptyTurn } from './play';
import { takeAct, turnFor } from './seatActs';
import { readTurn } from './seatTurn';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { rosterOf, wizard } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';

/** §245: 2014's Slow puts a spell off to the caster's next turn. */
const field: StrikeContext & { visible: null } = {
  sight: { dungeon: generateDungeon('x', { rooms: 0, width: 30, height: 16 }), terrain: {}, elevation: {} },
  litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES, visible: null,
};
const see = (r: Roster) => viewOf(r, '2014');
const high = () => 0.92;
const low = () => 0.2;

/** A wizard and a mage thirty feet apart, both slowed, and whose turn it is. */
const table = (first: 'wizard' | 'mage' = 'wizard'): Roster => {
  let enc = addMonster(emptyEncounter(), fixtureMonster('mage'), { rng: () => 0.5 });
  enc = addCharacter(enc, 'c0', { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + 6 * i, y: 8 });
  });
  enc = setInitiative(enc, enc.combatants.find((c) => c.kind === 'monster')!.id, first === 'mage' ? 20 : 1);
  const afflictions = enc.combatants.map((c): Affliction => ({
    id: `slow-${c.kind}`, label: 'Slow', on: c.id, by: c.id, conditions: [], delays: true,
    save: { ability: 'wis', dc: 15, spell: true }, passes: 0, fails: 0,
  }));
  const mage = wizard();
  return updateEncounter(
    rosterOf({ ...mage, ruleset: '2014', preparedIds: ['fireball', 'shield'], weapons: { magicBonus: {} }, defenses: { ...mage.defenses, shield: false } }),
    { ...nextTurn(enc).encounter, afflictions },
  );
};
const who = (r: Roster, kind: 'character' | 'monster') => activeEncounter(r).combatants.find((c) => c.kind === kind)!;
const mageIn = (r: Roster) => who(r, 'monster') as MonsterCombatant;
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const play = (r: Roster) => r.entries[0].play;
const edge = (r: Roster, kind: 'character' | 'monster', at: 'start' | 'end') => turnEdge(see(r), r, who(r, kind).id, at, low);
/** Round to the start of the wizard's next turn. */
const round = (r: Roster) => {
  const ended = edge(r, 'character', 'end');
  return edge(updatePlay(ended, 'c0', { ...play(ended), turn: emptyTurn() }), 'character', 'start');
};
const offered = (r: Roster, id: string) => turnFor(see(r), field)!.spells.find((s) => s.id === id);
const cast = (r: Roster, id: string, rng: () => number, at = offered(r, id)!.ways[0].slot) => {
  const out = takeAct(see(r), field, { rosterId: 'c0', act: { type: 'cast', spellId: id, slot: at, targets: [mageIn(r).id] } }, rng);
  if ('why' in out) throw new Error(out.why);
  return out;
};
const fireball = (r: Roster, rng: () => number, slot: number) => {
  const out = takeAct(see(r), field, { rosterId: 'c0', act: { type: 'place', spellId: 'fireball', slot, at: mageIn(r).at! } }, rng);
  if ('why' in out) throw new Error(out.why);
  return out;
};

describe('a seat', () => {
  it('has a cantrip put off on 11 or more, and finishes it next turn', () => {
    const start = table();
    const put = cast(start, 'fire-bolt', high);
    expect(put.lines.join(' ')).toMatch(/Slow holds up .*Fire Bolt has to be finished with an action next turn/);
    // The number rolled is the DM's.
    expect(put.lines.join(' ')).not.toMatch(/d20/);
    expect(log(put.roster)).toContain('The d20 was 19.');
    expect(play(put.roster)).toMatchObject({ held: { id: 'fire-bolt', level: 0 }, turn: { action: true } });
    expect(mageIn(put.roster).hp).toBe(mageIn(start).hp);

    const next = round(put.roster);
    expect(play(next).held).toMatchObject({ ready: true });
    expect(offered(next, 'fire-bolt')).toMatchObject({ finish: true });
    const done = cast(next, 'fire-bolt', high);
    expect(play(done.roster)).toMatchObject({ held: undefined, turn: { action: true } });
    expect(mageIn(done.roster).hp).toBeLessThan(mageIn(start).hp);
    expect(log(done.roster).match(/The d20 was/g)).toHaveLength(1);
  });

  it('pays the slot once, at the level it was cast at', () => {
    const put = fireball(table(), high, 4).roster;
    expect(play(put).slotsSpent[3]).toBe(1);
    const next = round(put);
    expect(offered(next, 'fireball')).toMatchObject({ finish: true, ways: [{ slot: 0, level: 4 }] });
    expect(readTurn(JSON.parse(JSON.stringify(turnFor(see(next), field))))!.spells.some((s) => s.finish)).toBe(true);
    const done = fireball(next, high, 0).roster;
    expect(play(done).slotsSpent).toEqual(play(put).slotsSpent);
    // Nine sixes for a level 4 slot, halved by the save: 27 off 40. Eight would leave 16.
    expect(mageIn(done).hp).toBe(13);
    expect(play(done).held).toBeUndefined();
  });

  it('is not held up on 10 or less', () => {
    const start = table();
    const out = fireball(start, low, 3).roster;
    expect(log(out)).toMatch(/rolls 5 under Slow, and Fireball is not held up/);
    expect(play(out).held).toBeUndefined();
    expect(mageIn(out).hp).toBeLessThan(mageIn(start).hp);
  });

  it('loses it when the turn goes on something else, and not before', () => {
    const put = fireball(table(), high, 3).roster;
    const next = round(put);
    expect(play(next).held).toBeDefined();
    const over = edge(next, 'character', 'end');
    expect(play(over).held).toBeUndefined();
    expect(log(over)).toMatch(/never finished Fireball, and it is lost/);
    expect(play(over).slotsSpent[2]).toBe(1);
  });

  it('outlasts the Slow that held it up', () => {
    const put = cast(table(), 'fire-bolt', high).roster;
    const freed = updateEncounter(put, { ...activeEncounter(put), afflictions: undefined });
    expect(offered(round(freed), 'fire-bolt')).toMatchObject({ finish: true });
  });

  it('goes with the fight, or with whoever leaves it', () => {
    const put = cast(table(), 'fire-bolt', high).roster;
    expect(play(fightOver(see(put), put)).held).toBeUndefined();
    const enc = activeEncounter(put);
    const left = updateEncounter(put, { ...enc, combatants: enc.combatants.filter((c) => c.kind === 'monster') });
    expect(play(settleAfflictions(see(put), put, left, low)).held).toBeUndefined();
  });

  it('comes back off the disk', () => {
    const put = cast(table(), 'fire-bolt', high).roster;
    const back = hydrateRoster(JSON.parse(JSON.stringify(put)))!;
    expect(play(back).held).toEqual(play(put).held);
    expect(activeEncounter(back).afflictions).toHaveLength(2);
    expect(hampersOf(activeEncounter(back).afflictions![0])).toEqual([expect.stringMatching(/waits a turn on a d20 of 11/)]);
  });
});

describe('a monster', () => {
  const ability = castersOf(fixtureMonster('mage'), '2014')[0].ability.name;
  const pays = (r: Roster, spellId: string, rng: () => number) =>
    payMonsterCast(see(r), r, { id: mageIn(r).id, ability, spellId, slot: 'actionSpent' }, field, rng)!;

  it('spends its slot once too', () => {
    const put = pays(table('mage'), 'cone-of-cold', high);
    expect(put).toMatchObject({ stopped: true, casting: null });
    expect(mageIn(put.roster).held).toMatchObject({ id: 'cone-of-cold', ability, level: 5 });
    // The only one it has is gone, and this is still the one it can cast.
    const next = edge(put.roster, 'monster', 'start');
    const done = pays(next, 'cone-of-cold', high);
    expect(done.casting).toMatchObject({ label: 'Cone of Cold' });
    expect(mageIn(done.roster).held).toBeUndefined();
    expect(mageIn(done.roster).usesSpent).toEqual(mageIn(put.roster).usesSpent);
    expect(log(done.roster)).toMatch(/finishes casting Cone of Cold/);
    expect(pays(put.roster, 'cone-of-cold', high)).toBeNull();
  });

  it('run by the app, finishes what it began', () => {
    const put = pays(table('mage'), 'fire-bolt', high).roster;
    const best = (r: Roster) => {
      const m = mageIn(r);
      return bestCast(see(r), field.sight, m, [who(r, 'character').id], [{ at: m.at!, cost: 0 }]);
    };
    expect(best(put)?.spellId).not.toBe('fire-bolt');
    expect(best(edge(put, 'monster', 'start'))?.spellId).toBe('fire-bolt');
  });
});
