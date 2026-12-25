import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { PlayState } from './play';
import type { Build, Ruleset } from './types';
import type { Rng } from './engine/dice';
import { dungeonFrom } from './engine/dungeon';
import { emptyBuild } from './engine/character';
import { lightingOf } from './fightSight';
import { loadHouseRules } from './houseRules';
import { strikesInto } from './fightStrike';
import { divineSmite, smiteOffers } from './divineSmite';
import type { SmiteDeed } from './smiteCost';
import { strikeFor } from './rage';
import { rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';

type Spot = { x: number; y: number };
interface Setup { monster?: string; play?: Partial<PlayState>; ally?: Spot; foe?: Spot; second?: Spot; change?: Partial<MonsterCombatant> }

/** One character on 5,5 whose turn it is, a monster beside them, and an optional friend and second monster. */
function duel(build: Partial<Build>, { monster = 'ogre', play = {}, ally, foe = { x: 6, y: 5 }, second, change = {} }: Setup = {}): Roster {
  const full = {
    ...emptyBuild(), ruleset: '2014' as Ruleset,
    baseScores: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 14 },
    weapons: { mainHandId: 'longsword', magicBonus: {} }, ...build,
  };
  const roster = rosterOf(full, emptyBuild());
  let enc = addCharacter(emptyEncounter(), roster.entries[0].id, { initiative: 30 });
  enc = placeCombatant(enc, enc.combatants[0].id, { x: 5, y: 5 });
  const put = (at: Spot, add: typeof enc) => {
    const id = add.combatants.find((c) => !enc.combatants.some((o) => o.id === c.id))!.id;
    enc = placeCombatant(add, id, at);
  };
  put(foe, addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 }));
  if (second) put(second, addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.1 }));
  if (ally) put(ally, addCharacter(enc, roster.entries[1].id, { initiative: 1 }));
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' && c.monsterId === monster ? { ...c, hp: 300, maxHp: 300, ...change } : c)) };
  const entry = roster.entries[0];
  return updatePlay(updateEncounter(roster, enc), entry.id, { ...entry.play, ...play });
}

const foeOf = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.maxHp === 300)!;
const meOf = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === r.entries[0].id) as { kind: 'character'; rosterId: string } & ReturnType<typeof activeEncounter>['combatants'][number];
const lost = (r: Roster) => 300 - foeOf(r).hp;
const playOf = (r: Roster) => r.entries[0].play;
const logOf = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).join('\n');
const next = (r: Roster) => updateEncounter(r, nextTurn(activeEncounter(r)).encounter);

function swing(roster: Roster, rng: Rng, told: string[] = []): Roster {
  const view = viewOf(roster, roster.entries[0].build.ruleset);
  const dungeon = dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] });
  const field = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: lightingOf(view.encounter, dungeon).litAt, houseRules: loadHouseRules() };
  const me = meOf(roster);
  const ctx = view.buildOf(me.rosterId)!;
  return strikesInto(view, field, roster, { name: 'Vex', id: me.id }, [strikeFor(ctx, playOf(roster), ctx.attacks[0])], foeOf(roster), { tell: (l) => void told.push(l) }, rng);
}
const viewAt = (r: Roster) => viewOf(r, r.entries[0].build.ruleset);
const offers = (r: Roster) => smiteOffers(viewAt(r), meOf(r));
const smite = (r: Roster, id: SmiteDeed, rng: Rng) => divineSmite(viewAt(r), meOf(r), id, rng);

/** 0.7 hits an ogre and does not crit; 0.99 crits; 0 misses. */
const HIT = () => 0.7;
const CRIT = () => 0.99;

const rogue = (level = 5, more: Partial<Build> = {}): Partial<Build> => ({
  classes: [{ classId: 'rogue', level }], weapons: { mainHandId: 'rapier', magicBonus: {} }, ...more,
});
const paladin = (level = 5, ruleset: Ruleset = '2014'): Partial<Build> => ({ ruleset, classes: [{ classId: 'paladin', level }] });
const BESIDE = { x: 7, y: 5 };

describe('Sneak Attack', () => {
  it('goes in with a friend beside the target, once a turn, in the weapon\'s own type', () => {
    const told: string[] = [];
    const once = swing(duel(rogue(), { ally: BESIDE }), HIT, told);
    // 1d8 -> 6, +3 Dexterity, 3d6 -> 5 each.
    expect(lost(once)).toBe(24);
    expect(told[0]).toContain('24 piercing (Sneak Attack 3d6)');
    expect(lost(swing(once, HIT)) - lost(once)).toBe(9);
  });

  it('is there again on somebody else\'s turn', () => {
    const once = swing(duel(rogue(), { ally: BESIDE }), HIT);
    expect(lost(swing(next(once), HIT)) - lost(once)).toBe(24);
  });

  it('doubles on a crit', () => {
    // 2d8 -> 16, +3, 6d6 -> 36.
    expect(lost(swing(duel(rogue(), { ally: BESIDE }), CRIT))).toBe(55);
  });

  it('wants a friend or advantage, and is not used up by a hit without either', () => {
    const alone = swing(duel(rogue()), HIT);
    expect(lost(alone)).toBe(9);
    expect(playOf(alone).turn.onceUsed?.['Sneak Attack']).toBeUndefined();
    expect(lost(swing(duel(rogue(), { ally: { x: 9, y: 5 } }), HIT))).toBe(9);
    expect(lost(swing(duel(rogue(), { change: { conditions: ['restrained'] } }), HIT))).toBe(24);
  });

  it('is lost to disadvantage even with a friend there', () => {
    expect(lost(swing(duel(rogue(), { ally: BESIDE, play: { conditions: ['poisoned'] } }), HIT))).toBe(9);
  });

  it('does not count a friend who is down', () => {
    const r = duel(rogue(), { ally: BESIDE });
    expect(lost(swing(updatePlay(r, r.entries[1].id, { ...r.entries[1].play, currentHp: 0 }), HIT))).toBe(9);
  });

  it('wants a finesse or ranged weapon', () => {
    const club = rogue(5, { weapons: { mainHandId: 'mace', magicBonus: {} } });
    expect(logOf(swing(duel(club, { ally: BESIDE }), HIT))).not.toContain('Sneak');
    const bow = rogue(5, { weapons: { mainHandId: 'shortbow', magicBonus: {} } });
    expect(logOf(swing(duel(bow, { ally: { x: 9, y: 5 }, foe: { x: 10, y: 5 } }), HIT))).toContain('Sneak Attack 3d6');
  });

  it('comes to a Swashbuckler alone with the target, and not in a crowd', () => {
    const swash = { ...rogue(), classes: [{ classId: 'rogue' as const, level: 5, subclassId: 'swashbuckler' }] };
    expect(lost(swing(duel(swash), HIT))).toBe(24);
    expect(lost(swing(duel(swash, { second: { x: 5, y: 6 } }), HIT))).toBe(9);
  });
});

describe('Divine Strike', () => {
  const cleric = (subclassId: string, level = 8): Partial<Build> => ({
    classes: [{ classId: 'cleric', level, subclassId }], weapons: { mainHandId: 'mace', magicBonus: {} },
  });

  it('adds its own type on their own turns, and grows at 14', () => {
    const once = swing(duel(cleric('life')), HIT);
    expect(logOf(once)).toContain('6 radiant (Divine Strike 1d8)');
    expect(logOf(swing(duel(cleric('life', 14)), HIT))).toContain('12 radiant (Divine Strike 2d8)');
    const later = swing(next(duel(cleric('life'))), HIT);
    expect(logOf(later)).not.toContain('Divine Strike');
  });

  it('is the weapon\'s type for War', () => {
    expect(logOf(swing(duel(cleric('war')), HIT))).toMatch(/bludgeoning \(Divine Strike 1d8\)/);
  });
});

describe('what a class lets them pick (§243)', () => {
  const pick = (classId: 'cleric' | 'druid' | 'ranger', level: number, id: string, more: Partial<Build> = {}): Partial<Build> => ({
    ruleset: '2024', classes: [{ classId, level, ...(classId === 'ranger' ? { subclassId: 'hunter' } : {}) }],
    weapons: { mainHandId: 'mace', magicBonus: {} }, classOptionIds: [id], ...more,
  });

  it('gives a 2024 Cleric Divine Strike from 7th, only when picked', () => {
    expect(logOf(swing(duel(pick('cleric', 7, 'divine-strike')), HIT))).toContain('6 radiant (Divine Strike 1d8)');
    expect(logOf(swing(duel(pick('cleric', 14, 'divine-strike')), HIT))).toContain('Divine Strike 2d8');
    expect(logOf(swing(duel(pick('cleric', 6, 'divine-strike')), HIT))).not.toContain('Divine Strike');
    expect(logOf(swing(duel(pick('cleric', 7, 'potent-spellcasting')), HIT))).not.toContain('Divine Strike');
  });

  it('and nothing from an older domain once they have', () => {
    const forge = (ids: string[]) => pick('cleric', 8, '', { classes: [{ classId: 'cleric', level: 8, subclassId: 'forge' }], classOptionIds: ids });
    expect(logOf(swing(duel(forge([])), HIT))).toContain('Divine Strike');
    expect(logOf(swing(duel(forge(['potent-spellcasting'])), HIT))).not.toContain('Divine Strike');
    expect(logOf(swing(duel(forge(['divine-strike'])), HIT)).match(/Divine Strike 1d8/g)).toHaveLength(1);
  });

  it('gives a Druid Primal Strike, on their own turns, growing at 15', () => {
    expect(logOf(swing(duel(pick('druid', 7, 'primal-strike')), HIT))).toContain('6 fire (Primal Strike 1d8)');
    expect(logOf(swing(duel(pick('druid', 15, 'primal-strike')), HIT))).toContain('Primal Strike 2d8');
    expect(logOf(swing(next(duel(pick('druid', 7, 'primal-strike'))), HIT))).not.toContain('Primal');
  });

  it('gives a Hunter Colossus Slayer on somebody hurt, once a turn, on anybody\'s turn', () => {
    const r = duel(pick('ranger', 3, 'colossus-slayer'));
    const first = swing(r, HIT);
    expect(logOf(first)).not.toContain('Colossus');
    expect(playOf(first).turn.onceUsed?.['Colossus Slayer']).toBeUndefined();
    const second = swing(first, HIT);
    expect(logOf(second)).toContain('bludgeoning (Colossus Slayer 1d8)');
    expect(lost(second) - lost(first)).toBe(lost(first) + 6);
    expect(lost(swing(second, HIT)) - lost(second)).toBe(lost(first));
    expect(logOf(swing(next(first), HIT))).toContain('Colossus');
  });
});

describe('the Paladin of 11', () => {
  it.each(['2014', '2024'] as const)('has a d8 of radiant on every melee hit in %s', (ruleset) => {
    const once = swing(duel(paladin(11, ruleset)), HIT);
    expect(logOf(once)).toContain('6 radiant');
    expect(lost(swing(once, HIT))).toBe(2 * lost(once));
    expect(logOf(swing(duel(paladin(10, ruleset)), HIT))).not.toContain('radiant');
  });
});

describe('Divine Smite in 2014', () => {
  it('is offered on a hit and not on a miss, one to each', () => {
    expect(offers(duel(paladin()))).toEqual([]);
    expect(offers(swing(duel(paladin()), () => 0))).toEqual([]);
    const hit = swing(duel(paladin()), HIT);
    expect(offers(hit)).toEqual([
      { id: 'divine-1', label: 'Divine Smite 2d8', cost: 'takes a level 1 slot' },
      { id: 'divine-2', label: 'Divine Smite 3d8', cost: 'takes a level 2 slot' },
    ]);
    const { roster, line } = smite(hit, 'divine-2', HIT)!;
    expect(line).toMatch(/Divine Smite: 18 radiant to Ogre/);
    expect(lost(roster) - lost(hit)).toBe(18);
    expect(playOf(roster).slotsSpent[1]).toBe(1);
    expect(playOf(roster).turn.bonusAction).toBe(false);
    expect(offers(roster)).toEqual([]);
    expect(smite(roster, 'divine-1', HIT)).toBeNull();
    expect(offers(swing(roster, HIT))).toHaveLength(2);
  });

  it('doubles on a crit, stops at 5d8, and has one more for the undead', () => {
    const crit = swing(duel(paladin()), CRIT);
    expect(smite(crit, 'divine-1', () => 0.99)!.line).toMatch(/CRIT: 32 radiant/);
    const high = offers(swing(duel(paladin(17)), HIT)).map((o) => o.label.slice(-3));
    expect(high).toEqual(['2d8', '3d8', '4d8', '5d8', '5d8']);
    expect(offers(swing(duel(paladin(), { monster: 'zombie' }), HIT))[0].label).toBe('Divine Smite 3d8');
  });

  it('goes with the turn, and not with a bow', () => {
    expect(offers(next(swing(duel(paladin()), HIT)))).toEqual([]);
    const bow = { ...paladin(), weapons: { mainHandId: 'longbow', magicBonus: {} } };
    expect(offers(swing(duel(bow, { foe: { x: 9, y: 5 } }), HIT))).toEqual([]);
  });
});

describe('Divine Smite in 2024', () => {
  it('takes the bonus action, and one slot a turn is all there is', () => {
    const hit = swing(duel(paladin(5, '2024')), HIT);
    expect(offers(hit).map((o) => o.id)).toEqual(['divine-free', 'divine-1', 'divine-2']);
    expect(offers(hit)[1]).toMatchObject({ bonus: true, cost: 'takes a level 1 slot and the bonus action' });
    const { roster } = smite(hit, 'divine-1', HIT)!;
    expect(playOf(roster).turn).toMatchObject({ bonusAction: true, slotCast: true });
    expect(offers(swing(roster, HIT))).toEqual([]);
  });

  it('has one free use, which is no slot', () => {
    const { roster } = smite(swing(duel(paladin(5, '2024')), HIT), 'divine-free', HIT)!;
    expect(playOf(roster).slotsSpent.every((n) => !n)).toBe(true);
    expect(playOf(roster).turn.slotCast).toBeUndefined();
    const later = next(roster);
    expect(offers(swing(updatePlay(later, later.entries[0].id, { ...playOf(later), turn: { ...playOf(later).turn, bonusAction: false } }), HIT)).map((o) => o.id)).not.toContain('divine-free');
  });

  it('leaves only the free one after a slot has gone', () => {
    const turn = { ...playOf(duel(paladin(5, '2024'))).turn, slotCast: true as const };
    expect(offers(swing(duel(paladin(5, '2024'), { play: { turn } }), HIT)).map((o) => o.id)).toEqual(['divine-free']);
  });

  it('cannot be spoken in a Silence, where the 2014 one needs no words', () => {
    const quiet = (r: Roster) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, { ...enc, zones: [{ id: 'z', label: 'Silence', shape: 'sphere', at: { x: 5, y: 5 }, feet: 20, angle: 0, tint: 0, effect: { silences: true } }] });
    };
    expect(offers(quiet(swing(duel(paladin(5, '2024')), HIT)))).toEqual([]);
    expect(offers(quiet(swing(duel(paladin()), HIT)))).toHaveLength(2);
  });
});
