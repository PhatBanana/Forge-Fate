import { describe, expect, it } from 'vitest';
import { castingOf, payForCast, waysToPay } from './casting';
import { addCharacter, addMonster, emptyEncounter, hydrateAfflictions, nextTurn, placeCombatant } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { acOf, losesActionInZone } from './fightFacts';
import { fightOver, settleAfflictions, stateOf, turnEdge } from './fightAfflictions';
import { speedOf } from './fightMovement';
import { saveOddsFor } from './fightSaves';
import { arrive } from './fightSpells';
import { hasteOffers } from './haste';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { maySwing, newTurn, takeSwing } from './play';
import type { TurnState } from './play';
import { takeAct, turnFor } from './seatActs';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import { spellById } from './data/spells2024';
import type { Ruleset } from './types';

/** §251: Haste, what it gives and what it takes when it goes. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = {
  sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const,
  houseRules: DEFAULT_HOUSE_RULES, visible: null,
};
const half = () => 0.5;
const [MAGE, FIGHTER, OGRE] = [0, 1, 2];

/** The fighter is up. The mage casts from wherever they are in the order. */
function table(ruleset: Ruleset): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 5 });
  enc = addCharacter(enc, 'c1', { initiative: 30 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: half });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  return updateEncounter(rosterOf({ ...wizard(), ruleset }, { ...fighter(), ruleset }), nextTurn(enc).encounter);
}
const who = (r: Roster, i: number) => activeEncounter(r).combatants.find((c) => (i === OGRE ? c.kind === 'monster' : c.kind === 'character' && c.rosterId === `c${i}`))!;
const see = (r: Roster, e: Ruleset) => viewOf(r, e);
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const on = (r: Roster, i: number) => (activeEncounter(r).afflictions ?? []).filter((a) => a.on === who(r, i).id);
const speed = (r: Roster, e: Ruleset, i: number) => speedOf(see(r, e), who(r, i));
const turnOf = (r: Roster, i: number) => r.entries[i].play.turn;
const turning = (r: Roster, i: number, turn: Partial<TurnState>) => updatePlay(r, `c${i}`, { ...r.entries[i].play, turn: { ...r.entries[i].play.turn, ...turn } });

function cast(e: Ruleset, r: Roster, target: number): Roster {
  const spell = spellById('haste', e)!;
  const ctx = see(r, e).buildOf('c0')!;
  const { play } = r.entries[0];
  const casting = castingOf(ctx, play, spell, 3)!;
  if (casting.effect.kind !== 'save') throw new Error('expected a save');
  const paid = updatePlay(r, 'c0', payForCast(ctx, play, spell, waysToPay(ctx, play, spell).find((w) => w.kind === 'slot') ?? null).play);
  const out = arrive(see(paid, e), paid, { by: { id: who(r, MAGE).id, name: 'Mage' }, label: casting.label, effect: casting.effect, spell: true }, [who(r, target).id], half);
  return settleAfflictions(see(r, e), r, out, half);
}
const drop = (e: Ruleset, r: Roster) =>
  settleAfflictions(see(r, e), r, updatePlay(r, 'c0', { ...r.entries[0].play, concentratingOn: undefined }), half);
const deeds = (r: Roster, e: Ruleset) => turnFor(see(r, e), field)!.deeds.map((d) => d.id).filter((id) => id.startsWith('haste'));
const act = (r: Roster, e: Ruleset, id: 'haste-attack' | 'haste-dash' | 'haste-disengage' | 'haste-hide', rng = half) => {
  const out = takeAct(see(r, e), field, { rosterId: 'c1', act: { type: 'deed', deed: id } }, rng);
  if (!('roster' in out)) throw new Error(JSON.stringify(out));
  return out.roster;
};

describe.each<Ruleset>(['2014', '2024'])('§251: Haste, %s', (e) => {
  it('doubles their speed, adds 2 to AC, and helps a Dexterity save', () => {
    const start = table(e);
    const after = cast(e, start, FIGHTER);
    expect(log(after)).toMatch(/hasted \(.*speed doubled/);
    expect(speed(after, e, FIGHTER)).toBe(speed(start, e, FIGHTER) * 2);
    expect(acOf(see(after, e), who(after, FIGHTER))).toBe(acOf(see(start, e), who(start, FIGHTER))! + 2);
    const odds = (ability: 'dex' | 'con') => saveOddsFor(see(after, e), after, who(after, FIGHTER), ability, { spell: true })!.mode;
    expect(odds('dex')).toBe('advantage');
    expect(odds('con')).toBe('normal');
    expect(after.entries[0].play.concentratingOn).toBe('Haste');
  });

  it('gives a monster its speed, and Slow takes it back off', () => {
    const start = table(e);
    const after = cast(e, start, OGRE);
    expect(speed(after, e, OGRE)).toBe(speed(start, e, OGRE) * 2);
    const enc = activeEncounter(after);
    const slowed = updateEncounter(after, { ...enc, afflictions: [...enc.afflictions!, { ...enc.afflictions![0], id: 's', label: 'Slow', acBonus: undefined, hasted: undefined, halfSpeed: true }] });
    expect(speed(slowed, e, OGRE)).toBe(speed(start, e, OGRE));
  });

  it('gives one more action, once the first has gone and once a turn', () => {
    const after = cast(e, table(e), FIGHTER);
    expect(deeds(after, e)).toEqual([]);
    const swung = updatePlay(after, 'c1', takeSwing(after.entries[1].play, 1));
    expect(maySwing(turnOf(swung, FIGHTER))).toBe(false);
    expect(deeds(swung, e)).toContain('haste-attack');
    const again = act(turning(swung, FIGHTER, { shot: true }), e, 'haste-attack');
    expect(turnOf(again, FIGHTER)).toMatchObject({ action: true, swings: 1, hasted: true, shot: undefined });
    expect(turnFor(see(again, e), field)!.attacks.length).toBeGreaterThan(0);
    expect(deeds(again, e)).toEqual([]);
    // One swing, whatever Extra Attack says.
    expect(maySwing(takeSwing(again.entries[1].play, 2).turn)).toBe(false);
    expect(hasteOffers(see(swung, e), who(swung, MAGE))).toEqual([]);
    expect(newTurn(again.entries[1].play).turn.hasted).toBeUndefined();
  });

  it('dashes and disengages without the action', () => {
    const after = turning(cast(e, table(e), FIGHTER), FIGHTER, { action: true });
    expect(turnOf(act(after, e, 'haste-dash'), FIGHTER).dashes).toBe(1);
    expect(turnOf(act(after, e, 'haste-disengage'), FIGHTER).stance).toBe('disengage');
  });

  it('will not hide them from an ogre that is looking, and will from one that is blind', () => {
    const after = turning(cast(e, table(e), FIGHTER), FIGHTER, { action: true });
    expect(deeds(after, e)).not.toContain('haste-hide');
    const enc = activeEncounter(after);
    const blind = updateEncounter(after, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, conditions: ['blinded'] } : c)) });
    const hid = act(blind, e, 'haste-hide', () => 0.95);
    expect(who(hid, FIGHTER).hidden).toBeDefined();
    expect(turnOf(hid, FIGHTER).hasted).toBe(true);
  });

  it('leaves Slow its one attack a turn', () => {
    const after = cast(e, table(e), FIGHTER);
    const enc = activeEncounter(after);
    const slowed = updateEncounter(after, { ...enc, afflictions: [...enc.afflictions!, { ...enc.afflictions![0], id: 's', label: 'Slow', hasted: undefined, oneAttack: true }] });
    expect(deeds(turning(slowed, FIGHTER, { action: true }), e)).toContain('haste-attack');
    expect(deeds(turning(slowed, FIGHTER, { action: true, pressed: true }), e)).not.toContain('haste-attack');
  });

  it('takes the rest of this turn and all of the next when it goes on their own', () => {
    const gone = drop(e, cast(e, table(e), FIGHTER));
    expect(log(gone)).toMatch(/no longer hasted — Haste, concentration ended/);
    expect(log(gone)).toMatch(/is worn out/);
    expect(speed(gone, e, FIGHTER)).toBe(0);
    expect(turnOf(gone, FIGHTER)).toMatchObject({ action: true, bonusAction: true });
    const id = who(gone, FIGHTER).id;
    const over = turnEdge(see(gone, e), gone, id, 'end', half);
    const next = turnEdge(see(over, e), updatePlay(over, 'c1', newTurn(over.entries[1].play)), id, 'start', half);
    expect(turnOf(next, FIGHTER)).toMatchObject({ action: true, bonusAction: true });
    expect(speed(next, e, FIGHTER)).toBe(0);
    const free = turnEdge(see(next, e), next, id, 'end', half);
    expect(on(free, FIGHTER)).toEqual([]);
    expect(speed(free, e, FIGHTER)).toBe(30);
    expect(free.entries[1].play.conditions).toEqual([]);
  });

  it('takes only the next turn from an ogre whose turn it is not', () => {
    const gone = drop(e, cast(e, table(e), OGRE));
    const { id } = who(gone, OGRE);
    expect(speed(gone, e, OGRE)).toBe(0);
    const up = turnEdge(see(gone, e), gone, id, 'start', half);
    expect(who(up, OGRE)).toMatchObject({ actionSpent: true, bonusActionSpent: true });
    if (e === '2014') expect(losesActionInZone(see(up, e), id)).toBe('both');
    expect(on(turnEdge(see(up, e), up, id, 'end', half), OGRE)).toEqual([]);
  });

  it('is kept in a saved fight, on them and after', () => {
    const after = cast(e, table(e), FIGHTER);
    for (const r of [after, drop(e, after)]) {
      const enc = activeEncounter(r);
      const saved = JSON.parse(JSON.stringify(enc.afflictions));
      expect(hydrateAfflictions(saved, new Set(enc.combatants.map((c) => c.id)))).toEqual(saved);
    }
  });

  it('wears nobody out once the fight is over or they are dead', () => {
    const after = cast(e, table(e), OGRE);
    const enc = activeEncounter(after);
    const dead = updateEncounter(after, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 0 } : c)) });
    expect(on(drop(e, dead), OGRE)).toEqual([]);
    const calm = updateEncounter(after, { ...enc, round: 0, turn: null } as unknown as typeof enc);
    expect(on(drop(e, fightOver(see(calm, e), calm)), OGRE)).toEqual([]);
  });
});

it('§251: 2024 calls it incapacitated, and 2014 leaves them their reaction and concentration', () => {
  const end = (e: Ruleset) => {
    const start = cast(e, table(e), FIGHTER);
    return drop(e, updatePlay(start, 'c1', { ...start.entries[1].play, concentratingOn: 'Bless' }));
  };
  expect(end('2024').entries[1].play.conditions).toEqual(['incapacitated']);
  expect(end('2024').entries[1].play.concentratingOn).toBeUndefined();
  expect(end('2014').entries[1].play).toMatchObject({ conditions: [], concentratingOn: 'Bless' });
  expect(stateOf(on(end('2014'), FIGHTER)[0])).toBe('worn out');
});
