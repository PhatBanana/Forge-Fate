import { describe, expect, it } from 'vitest';
import { castingOf, monsterCastingOf } from './casting';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { generateDungeon } from './engine/dungeon';
import { riderOf, saveRiderOf } from './engine/monsterHolds';
import { breathsOf, legendarySaveOf, saveAttackOf } from './engine/saveAttack';
import { routineOptions, strikeOf } from './engine/strikes';
import { hampersOf, releaseHeldBy, settleAfflictions, turnEdge } from './fightAfflictions';
import { acOf, noReactionYet, saveBonusFor } from './fightFacts';
import { speedOf } from './fightMovement';
import { shieldFrom } from './fightReact';
import { castersOf } from './monsterSpells';
import { arrive } from './fightSpells';
import type { ArrivingEffect } from './fightSpells';
import { strikesInto } from './fightStrike';
import { counters } from './fightCounter';
import { setMonsterTurnSlot } from './monsterInstance';
import { setTurnSlot, takeSwing } from './play';
import type { PlayState } from './play';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { turnFor } from './seatActs';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import { spellById } from './data/spells2024';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster, MonsterAbility } from './data/monsters';
import type { Ruleset } from './types';

/** §213: what a failed save takes away that is no condition. */
const EDITIONS: Ruleset[] = ['2014', '2024'];
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const block = (ruleset: Ruleset, id: string): Monster =>
  books[ruleset].find((m) => m.id === id || m.id === `${ruleset}:${id}`)!;
const ability = (ruleset: Ruleset, id: string, name: string): MonsterAbility => {
  const m = block(ruleset, id);
  return [...m.actions, ...(m.legendary ?? [])].flatMap(breathsOf).find((a) => a.name === name)!;
};

const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = {
  sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const,
  houseRules: DEFAULT_HOUSE_RULES, visible: new Set<string>(),
};
const see = (r: Roster, ruleset: Ruleset) => ({
  ...viewOf(r, ruleset), monsterById: (id: string) => books[ruleset].find((m) => m.id === id),
});
const low = () => 0.01;
const high = () => 0.999;

/** A monster, then a wizard with Shield and a fighter, side by side. */
const table = (ruleset: Ruleset, monster = 'ogre'): Roster => {
  let enc = addMonster(emptyEncounter(), block(ruleset, monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  // §213: Shield is somatic, so the wizard's hands are empty.
  const mage = { ...wizard(), preparedIds: ['shield'], weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false }, ruleset };
  return updateEncounter(rosterOf(mage, { ...fighter(), ruleset }), nextTurn(enc).encounter);
};
const who = (r: Roster, i: number) =>
  activeEncounter(r).combatants.filter((c) => (i ? c.kind === 'character' && c.rosterId === `c${i - 1}` : c.kind === 'monster'))[0];
const WIZARD = 1;
const FIGHTER = 2;
const speed = (r: Roster, e: Ruleset, i: number) => speedOf(see(r, e), who(r, i));
const ac = (r: Roster, e: Ruleset, i: number) => acOf(see(r, e), who(r, i))!;
const dex = (r: Roster, e: Ruleset, i: number) => saveBonusFor(see(r, e), who(r, i), 'dex')!;
const wis = (r: Roster, e: Ruleset, i: number) => saveBonusFor(see(r, e), who(r, i), 'wis');
const reacts = (r: Roster, e: Ruleset, i: number) => !noReactionYet(see(r, e), who(r, i));
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const settle = (e: Ruleset, a: Roster, b: Roster) => settleAfflictions(see(a, e), a, b, low);
const edge = (e: Ruleset, r: Roster, at: 'start' | 'end', i: number, rng = low) =>
  settle(e, r, turnEdge(see(r, e), r, who(r, i).id, at, rng));
const land = (e: Ruleset, r: Roster, label: string, effect: ArrivingEffect, on: number[], by = 0, spell = false) =>
  settle(e, r, arrive(see(r, e), r, { by: { id: who(r, by).id, name: 'It' }, label, effect, spell }, on.map((i) => who(r, i).id), low));

/** The wizard slows the fighter. */
const slowed = (e: Ruleset, on = [FIGHTER], start = table(e)) => {
  const spell = spellById('slow', e)!;
  const view = see(start, e);
  const { label, effect } = castingOf(view.buildOf('c0')!, start.entries[0].play, spell, spell.level)!;
  if (effect.kind !== 'save') throw new Error('expected a save');
  const held = updatePlay(start, 'c0', { ...start.entries[0].play, concentratingOn: label });
  return land(e, held, label, effect, on, WIZARD, true);
};
const breathe = (e: Ruleset, monster: string, name: string, start = table(e, monster), on = FIGHTER) =>
  land(e, start, name, saveAttackOf(ability(e, monster, name))!.effect, [on]);

describe('reading it off the stat blocks', () => {
  it.each(['copper-dragon-wyrmling', 'young-copper-dragon', 'adult-copper-dragon', 'ancient-copper-dragon'])(
    '%s breathes slowness in both editions',
    (id) => {
      expect(saveRiderOf(ability('2014', id, 'Slowing Breath'))!.hold).toMatchObject({
        conditions: [], halfSpeed: true, noReactions: true, repeat: 'end', rounds: 10,
      });
      const newer = saveRiderOf(ability('2024', id, 'Slowing Breath'))!.hold;
      expect(newer).toMatchObject({ conditions: [], halfSpeed: true, noReactions: true, theirs: true });
      expect(newer.repeat).toBeUndefined();
      expect(newer.acPenalty).toBeUndefined();
    },
  );

  it('reads the golem, who picks its targets and so lays no burst', () => {
    const slow = ability('2014', 'stone-golem', 'Slow');
    expect(saveRiderOf(slow)).toMatchObject({
      dc: 17, hold: { save: 'wis', halfSpeed: true, noReactions: true, repeat: 'end', rounds: 10 },
    });
    expect(saveAttackOf(slow)).toMatchObject({ effect: { many: true } });
    expect(saveAttackOf(slow)!.area).toBeUndefined();
  });

  it.each(['adult-green-dragon', 'ancient-green-dragon'])('takes AC in the %s’s legendary miasma', (id) => {
    const casting = legendarySaveOf(ability('2024', id, 'Noxious Miasma'))!;
    expect(casting.effect).toMatchObject({ kind: 'save', inflicts: { conditions: [], acPenalty: 2, theirs: true } });
    // Its AC only: no Dexterity save is mentioned.
    expect(casting.effect.kind === 'save' && casting.effect.inflicts?.dexPenalty).toBeFalsy();
  });

  it('reaches the 2024 golem, which casts the spell itself', () => {
    const golem = block('2024', 'stone-golem');
    const [list] = castersOf(golem, '2024');
    expect(monsterCastingOf(golem, list, list.spells[0], '2024')!.effect).toMatchObject({
      kind: 'save', dc: 17, inflicts: { halfSpeed: true, acPenalty: 2, dexPenalty: 2, noReactions: true },
    });
  });

  it('says what else a failed save stops', () => {
    expect(saveRiderOf(ability('2024', 'dretch', 'Fetid Cloud'))!.hold).toMatchObject({ conditions: ['poisoned'], noReactions: true });
    expect(saveRiderOf(ability('2024', 'adult-brass-dragon', 'Scorching Sands'))!.hold).toMatchObject({ halfSpeed: true, theirs: true });
    expect(riderOf(ability('2014', 'aboleth', 'Enslave')) ?? saveRiderOf(ability('2014', 'aboleth', 'Enslave')))
      .toMatchObject({ hold: { conditions: ['charmed'], noReactions: true } });
  });
});

describe.each(EDITIONS)('the Slow spell, %s', (e) => {
  it('halves speed, takes 2 from AC and Dexterity saves, and stops reactions', () => {
    const before = table(e);
    const r = slowed(e);
    expect(speed(r, e, FIGHTER)).toBe(Math.floor(speed(before, e, FIGHTER) / 2));
    expect(ac(r, e, FIGHTER)).toBe(ac(before, e, FIGHTER) - 2);
    expect(dex(r, e, FIGHTER)).toBe(dex(before, e, FIGHTER) - 2);
    expect(wis(r, e, FIGHTER)).toBe(wis(before, e, FIGHTER));
    expect(reacts(r, e, FIGHTER)).toBe(false);
    expect(speed(r, e, WIZARD)).toBe(speed(before, e, WIZARD));
    expect(log(r)).toMatch(/speed halved, −2 AC, −2 to Dexterity saves, no reactions/);
    expect(log(r)).not.toMatch(/unaffected/);
  });

  it('does the same to a monster', () => {
    const before = table(e);
    const r = slowed(e, [0]);
    expect(speed(r, e, 0)).toBe(Math.floor(speed(before, e, 0) / 2));
    expect(ac(r, e, 0)).toBe(ac(before, e, 0) - 2);
    expect(dex(r, e, 0)).toBe(dex(before, e, 0) - 2);
    expect(reacts(r, e, 0)).toBe(false);
  });

  it('is saved against again at the end of each of their turns', () => {
    const r = slowed(e);
    expect(activeEncounter(edge(e, r, 'end', FIGHTER)).afflictions).toHaveLength(1);
    expect(activeEncounter(edge(e, r, 'start', FIGHTER, high)).afflictions).toHaveLength(1);
    const free = edge(e, r, 'end', FIGHTER, high);
    expect(activeEncounter(free).afflictions).toBeUndefined();
    expect(speed(free, e, FIGHTER)).toBe(speed(table(e), e, FIGHTER));
  });

  it('goes with the caster’s concentration', () => {
    const r = slowed(e);
    const free = releaseHeldBy(see(r, e), r, who(r, WIZARD).id);
    expect(activeEncounter(free).afflictions).toBeUndefined();
    expect(ac(free, e, FIGHTER)).toBe(ac(table(e), e, FIGHTER));
  });

  it('keeps Shield from somebody who has it', () => {
    const asks = { react: () => 'shield' };
    const start = table(e);
    expect(shieldFrom(see(start, e), start, who(start, WIZARD), undefined, asks)).not.toBeNull();
    const r = slowed(e, [WIZARD]);
    expect(shieldFrom(see(r, e), r, who(r, WIZARD), undefined, asks)).toBeNull();
  });

  it('is told to the player in words', () => {
    const r = slowed(e);
    let enc = activeEncounter(r);
    while (currentCombatant(enc)?.id !== who(r, FIGHTER).id) enc = nextTurn(enc).encounter;
    const up = updateEncounter(r, enc);
    const why = turnFor(see(up, e), field)!.blocked!.find((b) => b.label === 'Slow')!.why;
    expect(why).toMatch(/speed halved, −2 AC, −2 to Dexterity saves, no reactions, an action or a [Bb]onus [Aa]ction, not both/);
  });

  it('survives a reload', () => {
    const r = slowed(e);
    expect(activeEncounter(hydrateRoster(r)!).afflictions).toEqual(activeEncounter(r).afflictions);
    expect(activeEncounter(r).afflictions![0]).toMatchObject({ halfSpeed: true, acPenalty: 2, dexPenalty: 2, noReactions: true });
  });
});

describe('two of them', () => {
  const tired = (r: Roster, exhaustion: number) => updatePlay(r, 'c1', { ...r.entries[1].play, exhaustion });

  it('do not halve speed twice', () => {
    const base = speed(table('2014'), '2014', FIGHTER);
    const r = slowed('2014', [FIGHTER], tired(table('2014'), 2));
    expect(speed(r, '2014', FIGHTER)).toBe(Math.floor(base / 2));
    const again = breathe('2014', 'young-copper-dragon', 'Slowing Breath', slowed('2014'), FIGHTER);
    expect(activeEncounter(again).afflictions).toHaveLength(2);
    expect(speed(again, '2014', FIGHTER)).toBe(Math.floor(base / 2));
  });

  it('halve what 2024 exhaustion has only shortened', () => {
    const base = speed(table('2024'), '2024', FIGHTER);
    const r = slowed('2024', [FIGHTER], tired(table('2024'), 1));
    expect(speed(r, '2024', FIGHTER)).toBe(Math.floor((base - 5) / 2));
  });

  it('take from AC once for each name', () => {
    const before = ac(table('2024'), '2024', FIGHTER);
    const miasma = legendarySaveOf(ability('2024', 'adult-green-dragon', 'Noxious Miasma'))!;
    const slow = slowed('2024');
    const both = land('2024', slow, miasma.label, miasma.effect as ArrivingEffect, [FIGHTER]);
    expect(ac(both, '2024', FIGHTER)).toBe(before - 4);
    const twice = land('2024', both, miasma.label, miasma.effect as ArrivingEffect, [FIGHTER]);
    expect(ac(twice, '2024', FIGHTER)).toBe(before - 4);
  });
});

describe('a monster’s slowness', () => {
  it('lasts until saved against in 2014, from breath and golem alike', () => {
    for (const [monster, name] of [['young-copper-dragon', 'Slowing Breath'], ['stone-golem', 'Slow']] as const) {
      const before = table('2014', monster);
      const r = breathe('2014', monster, name);
      expect(speed(r, '2014', FIGHTER)).toBe(Math.floor(speed(before, '2014', FIGHTER) / 2));
      expect(reacts(r, '2014', FIGHTER)).toBe(false);
      expect(ac(r, '2014', FIGHTER)).toBe(ac(before, '2014', FIGHTER));
      expect(activeEncounter(edge('2014', r, 'end', FIGHTER)).afflictions).toHaveLength(1);
      expect(activeEncounter(edge('2014', r, 'end', FIGHTER, high)).afflictions).toBeUndefined();
    }
  });

  it('wears off with their next turn in 2024', () => {
    const r = breathe('2024', 'young-copper-dragon', 'Slowing Breath');
    expect(reacts(r, '2024', FIGHTER)).toBe(false);
    const started = edge('2024', r, 'start', FIGHTER);
    expect(reacts(started, '2024', FIGHTER)).toBe(false);
    const done = edge('2024', started, 'end', FIGHTER);
    expect(activeEncounter(done).afflictions).toBeUndefined();
    expect(reacts(done, '2024', FIGHTER)).toBe(true);
  });

  it('reaches the blow that follows the miasma', () => {
    const miasma = legendarySaveOf(ability('2024', 'adult-green-dragon', 'Noxious Miasma'))!;
    const start = table('2024', 'ogre');
    const club = strikeOf(block('2024', 'ogre').actions.find((a) => a.name === 'Greatclub')!)!;
    // The die that falls one short of the fighter's AC.
    const short = ac(start, '2024', FIGHTER) - 1 - club.toHit;
    const rng = () => (short - 0.5) / 20;
    const swing = (r: Roster) =>
      strikesInto(see(r, '2024'), field, r, { name: 'It', id: who(r, 0).id }, [club], who(r, FIGHTER), undefined, rng);
    expect(log(swing(start))).toMatch(/miss/i);
    const after = swing(land('2024', start, miasma.label, miasma.effect as ArrivingEffect, [FIGHTER]));
    expect(log(after)).toMatch(/−2 AC/);
    expect(log(after)).not.toMatch(/miss/i);
  });

  it('has its words for the DM', () => {
    expect(hampersOf(saveRiderOf(ability('2014', 'stone-golem', 'Slow'))!.hold)).toEqual([
      'speed halved', 'no reactions', 'an action or a bonus action, not both', 'one attack a turn',
    ]);
  });
});

describe.each(EDITIONS)('§240: what a slowed turn has room for, %s', (e) => {
  /** The fighter does something, and the write is settled. */
  const does = (r: Roster, change: (play: PlayState) => PlayState) =>
    settle(e, r, updatePlay(r, 'c1', change(r.entries[1].play)));
  const turn = (r: Roster) => r.entries[1].play.turn;
  const slots = (r: Roster) => {
    const c = who(r, 0);
    return c.kind === 'monster' ? [!!c.actionSpent, !!c.bonusActionSpent] : [];
  };

  it('is an action or a bonus action', () => {
    expect(turn(does(slowed(e), (p) => setTurnSlot(p, 'action', true)))).toMatchObject({ action: true, bonusAction: true });
    expect(turn(does(slowed(e), (p) => setTurnSlot(p, 'bonusAction', true)))).toMatchObject({ action: true, bonusAction: true });
    expect(turn(does(table(e), (p) => setTurnSlot(p, 'action', true)))).toMatchObject({ action: true, bonusAction: false });
  });

  it('is one attack, with no second swing and no Nick', () => {
    expect(turn(does(table(e), (p) => takeSwing(p, 2)))).toMatchObject({ swings: 1 });
    expect(turn(does(slowed(e), (p) => takeSwing(p, 2)))).toMatchObject({ action: true, swings: 0, nicked: true });
  });

  it('leaves what the DM gives back', () => {
    const spent = does(slowed(e), (p) => takeSwing(p, 2));
    const back = does(spent, (p) => setTurnSlot(p, 'bonusAction', false));
    expect(turn(back)).toMatchObject({ action: true, bonusAction: false });
  });

  it('takes nothing from somebody slowed after they acted', () => {
    const acted = does(table(e), (p) => takeSwing(p, 2));
    expect(turn(slowed(e, [FIGHTER], acted))).toMatchObject({ action: true, bonusAction: false, swings: 1 });
  });

  it('holds a monster to the same, and takes its Multiattack', () => {
    const start = slowed(e, [0], table(e, 'young-copper-dragon'));
    const spend = (slot: 'actionSpent' | 'bonusActionSpent', from = start) =>
      settle(e, from, updateEncounter(from, setMonsterTurnSlot(activeEncounter(from), who(from, 0).id, slot)));
    expect(slots(spend('actionSpent'))).toEqual([true, true]);
    expect(slots(spend('bonusActionSpent'))).toEqual([true, true]);
    expect(slots(spend('actionSpent', table(e)))).toEqual([true, false]);
    const dragon = block(e, 'young-copper-dragon');
    expect(routineOptions(dragon)[0].length).toBeGreaterThan(1);
    expect(routineOptions(dragon, true).every((round) => round.length === 1)).toBe(true);
  });

  it('spoils gestures one time in four, in 2024 only', () => {
    const cast = (r: Roster, id: string, rng: () => number, unseen = false) => {
      const lines: string[] = [];
      const out = counters(see(r, e), r, { caster: who(r, WIZARD), spell: spellById(id, e)!, level: 0, unseen }, field, rng, (l) => lines.push(l));
      return { stopped: out.stopped, lines, log: log(out.roster) };
    };
    const r = slowed(e, [WIZARD]);
    const spoiled = cast(r, 'fire-bolt', () => 0.24);
    // The slot is not given back: that is Counterspell's kindness.
    expect(spoiled.stopped).toBe(e === '2024' ? '2014' : undefined);
    if (e === '2024') {
      expect(spoiled.lines).toEqual([expect.stringMatching(/fumbles the gestures under Slow, and Fire Bolt fails/)]);
      expect(spoiled.log).toContain(spoiled.lines[0]);
    }
    expect(cast(r, 'fire-bolt', () => 0.25).stopped).toBeUndefined();
    expect(cast(r, 'fire-bolt', () => 0, true).stopped).toBeUndefined();
    // Words only.
    expect(cast(r, 'healing-word', () => 0).stopped).toBe(spellById('healing-word', e)!.components!.s && e === '2024' ? '2014' : undefined);
    expect(cast(table(e), 'fire-bolt', () => 0).stopped).toBeUndefined();
  });
});

it('§240: the balor’s blade stops reactions until its next turn', () => {
  const blade = ability('2024', 'balor', 'Lightning Blade');
  expect(riderOf(blade)!.hold).toMatchObject({ noReactions: true, lasts: 'your next turn starts' });
});
