import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { shoveContest } from './engine/shove';
import { afflict, now, rageEdge } from './fightAfflictions';
import { landDamage } from './fightDamage';
import { defencesOf } from './fightFacts';
import { rollHide } from './fightGrapple';
import { saveOddsFor } from './fightSaves';
import { strikesInto } from './fightStrike';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { blocksOn } from './casting';
import { addTimedCondition, damage, emptyPlay, endRage, longRest, newTurn, pressOn, shortRest, tickConditions, toggleCondition } from './play';
import type { PlayState } from './play';
import { damageOf, isRaging, keepRage, rageAfterTurn, rageNote, rageOf, startRage, strikeFor } from './rage';
import { takeAct, turnFor } from './seatActs';
import { rollOptionsFor } from './seatRolls';
import { buildOf, ctxOf, rosterOf } from './test/factories';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import type { Build, Ruleset } from './types';

/** §183: Rage, applied. The wording is SRD 5.1's for 2014 and 5.2's for 2024. */
const wearing = (armorId: string) => ({ defenses: { ...buildOf().defenses, armorId } });
const barbarian = (level: number, ruleset: Ruleset, more: Partial<Build> = {}): Partial<Build> => ({
  ruleset,
  classes: [{ classId: 'barbarian', level }],
  baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
  weapons: { mainHandId: 'greataxe', magicBonus: {} } as Build['weapons'],
  ...wearing('none'),
  ...more,
});
const at = (level: number, ruleset: Ruleset, more?: Partial<Build>) => ctxOf(barbarian(level, ruleset, more));
const BOTH = ['2014', '2024'] as const;

describe('starting one', () => {
  it.each(BOTH)('spends a use and lets go of a held spell, %s', (ruleset) => {
    const ctx = at(3, ruleset);
    const play = startRage(ctx, { ...emptyPlay(), concentratingOn: 'Bless' });
    expect(play.resourcesSpent).toEqual({ 'barbarian:rage': 1 });
    expect(play.concentratingOn).toBeUndefined();
    expect(rageOf(ctx, play)).toMatchObject({ on: true, why: null });
    expect(startRage(ctx, play)).toBe(play);
  });

  it('is not for heavy armor, nor for somebody with none left', () => {
    const heavy = at(3, '2024', wearing('chain-mail'));
    expect(startRage(heavy, emptyPlay()).rage).toBeUndefined();
    expect(rageOf(heavy, emptyPlay())!.why).toBe('not in heavy armor');
    // Put on over one that is running, it stops that one too.
    expect(isRaging(heavy, { ...emptyPlay(), rage: { rounds: 5 } })).toBe(false);
    expect(rageOf(at(3, '2024'), { ...emptyPlay(), resourcesSpent: { 'barbarian:rage': 3 } })!.why).toBe('no rages left');
  });

  it('never runs out for a 2014 Barbarian of 20th', () => {
    const spent = { ...emptyPlay(), resourcesSpent: { 'barbarian:rage': 6 } };
    expect(startRage(at(20, '2014'), spent).rage).toBeDefined();
    expect(startRage(at(20, '2024'), spent).rage).toBeUndefined();
  });

  it('is nobody else’s', () => {
    expect(rageOf(ctxOf({ classes: [{ classId: 'fighter', level: 5 }] }), emptyPlay())).toBeNull();
  });
});

describe('what keeps it going', () => {
  const after = (level: number, ruleset: Ruleset, play: PlayState) => rageAfterTurn(at(level, ruleset), play);

  it('2014: an attack since the last turn, or being hurt', () => {
    const raging = startRage(at(3, '2014'), emptyPlay());
    expect(after(3, '2014', raging).ended).toBe(true);
    const hit = after(3, '2014', damage(raging, 3, 30));
    expect(hit.ended).toBe(false);
    // Each turn asks again.
    expect(after(3, '2014', newTurn(hit.play)).ended).toBe(true);
    // Struck on somebody else's turn: still "since your last turn".
    expect(after(3, '2014', newTurn(pressOn(hit.play))).ended).toBe(false);
  });

  it('2014: the blow that came before the rage counts', () => {
    expect(after(3, '2014', startRage(at(3, '2014'), damage(emptyPlay(), 3, 30))).ended).toBe(false);
  });

  it('2024: the turn it starts is free, then an attack or a bonus action on your own', () => {
    const ctx = at(3, '2024');
    const first = after(3, '2024', startRage(ctx, emptyPlay()));
    expect(first.ended).toBe(false);
    const next = newTurn(first.play);
    expect(rageOf(ctx, next)!.slipping).toBe(true);
    expect(after(3, '2024', next).ended).toBe(true);
    expect(after(3, '2024', damage(next, 3, 30)).ended).toBe(true);
    expect(after(3, '2024', pressOn(next)).ended).toBe(false);
    expect(rageOf(ctx, keepRage(next))!.slipping).toBe(false);
    expect(after(3, '2024', keepRage(next)).ended).toBe(false);
    // A swing on somebody else's turn does not carry into your own.
    expect(after(3, '2024', newTurn(pressOn(first.play))).ended).toBe(true);
  });

  it.each(BOTH)('Persistent Rage asks for nothing, %s', (ruleset) => {
    const quiet = { ...emptyPlay(), rage: { rounds: 5 } };
    expect(after(15, ruleset, quiet).ended).toBe(false);
    expect(after(14, ruleset, quiet).ended).toBe(true);
    expect(rageOf(at(15, ruleset), quiet)!.slipping).toBe(false);
  });

  it('is over in a minute, or in ten', () => {
    for (const [ruleset, rounds] of [['2014', 10], ['2024', 100]] as const) {
      let play = startRage(at(3, ruleset), emptyPlay());
      for (let i = 1; i < rounds; i += 1) play = tickConditions(play);
      expect(play.rage).toMatchObject({ rounds: 1 });
      expect(tickConditions(play).rage).toBeUndefined();
    }
  });

  it('ends with being stunned in 2024, and with being knocked out in either', () => {
    const start = (level: number, ruleset: Ruleset) => startRage(at(level, ruleset), emptyPlay());
    expect(toggleCondition(start(3, '2024'), 'stunned').rage).toBeUndefined();
    expect(addTimedCondition(start(3, '2024'), 'paralyzed', 2).rage).toBeUndefined();
    expect(toggleCondition(start(3, '2014'), 'stunned').rage).toBeDefined();
    expect(toggleCondition(start(15, '2024'), 'stunned').rage).toBeDefined();
    for (const ruleset of BOTH) {
      expect(toggleCondition(start(15, ruleset), 'unconscious').rage).toBeUndefined();
      expect(damage(start(3, ruleset), 30, 30).rage).toBeUndefined();
      expect(shortRest(start(3, ruleset)).rage).toBeUndefined();
      expect(longRest(start(3, ruleset), {}).rage).toBeUndefined();
    }
  });
});

describe('what it adds', () => {
  const raging: PlayState = { ...emptyPlay(), rage: { rounds: 5 } };

  it.each([[1, 2], [9, 3], [16, 4]])('to a Strength hit, at level %i: +%i', (level, extra) => {
    const ctx = at(level, '2014');
    const [axe] = ctx.attacks;
    expect(damageOf(ctx, raging, axe)).toBe(`1d12+${axe.damage.bonus + extra}`);
    expect(damageOf(ctx, emptyPlay(), axe)).toBe(`1d12+${axe.damage.bonus}`);
    expect(strikeFor(ctx, raging, axe).label).toBe(`Greataxe (Rage +${extra})`);
    expect(strikeFor(ctx, emptyPlay(), axe).label).toBe('Greataxe');
  });

  it('nothing to a bow, or to a rapier used with Dexterity', () => {
    for (const mainHandId of ['longbow', 'rapier']) {
      const ctx = at(5, '2024', {
        baseScores: { str: 8, dex: 15, con: 14, int: 8, wis: 8, cha: 8 },
        weapons: { mainHandId, magicBonus: {} } as Build['weapons'],
      });
      expect(damageOf(ctx, raging, ctx.attacks[0])).toBe(damageOf(ctx, emptyPlay(), ctx.attacks[0]));
    }
  });

  it('advantage to the player’s own Strength rolls', () => {
    const up = (play: PlayState) =>
      rollOptionsFor(at(5, '2014'), play).filter((o) => o.kind === 'd20' && o.up).map((o) => o.id);
    expect(up(raging)).toEqual(['save:str', 'skill:athletics', 'check:str']);
    expect(up(emptyPlay())).toEqual([]);
  });

  it('and takes the spells away', () => {
    const ctx = ctxOf({ classes: [{ classId: 'barbarian', level: 1 }, { classId: 'wizard', level: 4 }], spellIds: ['shield'], ...wearing('none'), weapons: { magicBonus: {} } });
    const spell = ctx.spellcasting.chosen[0];
    expect(blocksOn(ctx, raging, spell)[0].why).toMatch(/rage/);
    expect(blocksOn(ctx, emptyPlay(), spell)).toEqual([]);
  });

  it('is said on the sheet', () => {
    expect(rageNote(at(9, '2024'), raging)).toMatch(/^Raging: \+3 on Strength hits.*5 rounds at most\. An attack or a bonus action/);
    expect(rageNote(at(9, '2024'), emptyPlay())).toBeNull();
  });
});

const sight = { dungeon: generateDungeon('x', { rooms: 0, width: 10, height: 8 }), terrain: {}, elevation: {} };
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const flat = (value: number) => () => value;

/** A Barbarian beside a goblin. */
const table = (level: number, ruleset: Ruleset, play: Partial<PlayState> = {}, more?: Partial<Build>): Roster => {
  const roster = rosterOf(buildOf(barbarian(level, ruleset, more)));
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.5 });
  const [a, b] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, a.id, { x: 3, y: 3 }), b.id, { x: 4, y: 3 });
  return updatePlay(updateEncounter(roster, enc), 'c0', { ...emptyPlay(), ...play });
};
const RAGE = { rage: { rounds: 5 } };
const playOf = (roster: Roster) => roster.entries[0].play;
const logOf = (roster: Roster) => (activeEncounter(roster).log ?? []).map((l) => l.text).join('\n');

describe('in the fight', () => {
  it('halves a sword and not a fire', () => {
    const hurt = (play: Partial<PlayState>, type: string) => {
      const roster = table(5, '2014', play);
      const view = viewOf(roster);
      const out = strikesInto(view, field, roster, { name: 'Goblin', id: monsterOf(view).id },
        [{ label: 'Hit', toHit: 20, damage: [{ dice: '1d1+9', type }] }], charOf(view, 'c0'), {}, flat(0.6));
      return view.buildOf('c0')!.hp.total - playOf(out).currentHp!;
    };
    expect(hurt({}, 'Slashing')).toBe(10);
    expect(hurt(RAGE, 'Slashing')).toBe(5);
    expect(hurt(RAGE, 'Fire')).toBe(10);
  });

  it('gives advantage on a Strength save and on no other', () => {
    const view = viewOf(table(5, '2014', RAGE));
    const odds = (ability: 'str' | 'con') => saveOddsFor(view, view.roster, charOf(view, 'c0'), ability, { spell: false })!;
    expect(odds('str')).toMatchObject({ mode: 'advantage', notes: ['advantage: Rage'] });
    expect(odds('con').mode).toBe('normal');
    expect(defencesOf(view, monsterOf(view))).not.toEqual({ resist: ['bludgeoning', 'piercing', 'slashing'] });
  });

  it('counts a swing, whichever door it came by', () => {
    const roster = table(5, '2014', RAGE);
    const view = viewOf(roster);
    const me = charOf(view, 'c0');
    const out = strikesInto(view, field, roster, { name: 'Odo', id: me.id },
      [{ label: 'Axe', toHit: -20, damage: [{ dice: '1d12', type: 'Slashing' }] }], monsterOf(view), {}, flat(0.5));
    expect(logOf(rageEdge(now(view, out), out, me.id))).not.toMatch(/rage runs out/);
    const quiet = rageEdge(view, roster, me.id);
    expect(playOf(quiet).rage).toBeUndefined();
    expect(logOf(quiet)).toMatch(/rage runs out/);
  });

  it('rolls a contest twice and keeps the better, and leans on Strength for it', () => {
    const faces = [4, 18, 10];
    let i = 0;
    const next = () => faces[i++] / 20 - 0.04;
    expect(shoveContest(0, 0, 0, next, { shover: true })).toMatchObject({ shoverRoll: 18, targetRoll: 10, success: true });
    expect(shoveContest(0, 3, 5, flat(0.5), { str: true }).targetUsed).toBe('Athletics');
    expect(shoveContest(0, 3, 7, flat(0.5), { str: true }).targetUsed).toBe('Acrobatics');
  });

  it('hides with Strength when Primal Knowledge says so', () => {
    const rolls = (play: Partial<PlayState>, ruleset: Ruleset) => {
      const roster = table(3, ruleset, play);
      const view = viewOf(roster, ruleset);
      let n = 0;
      rollHide(view, roster, charOf(view, 'c0'), false, () => (n++, 0.9));
      return n;
    };
    expect(rolls(RAGE, '2024')).toBe(2);
    expect(rolls({}, '2024')).toBe(1);
    expect(rolls(RAGE, '2014')).toBe(1);
  });
});

describe('Relentless Rage', () => {
  const blow = (level: number, ruleset: Ruleset, play: Partial<PlayState>, amount: number, die: number) => {
    const roster = table(level, ruleset, play);
    const view = viewOf(roster, ruleset);
    return landDamage(view, roster, charOf(view, 'c0'), amount, undefined, flat(die));
  };

  it('stands them back up on one hit point, or on twice their level', () => {
    for (const [ruleset, hp] of [['2014', 1], ['2024', 22]] as const) {
      const out = blow(11, ruleset, { ...RAGE, currentHp: 5 }, 9, 0.9);
      expect(playOf(out)).toMatchObject({ currentHp: hp, rage: { rounds: 5 }, relentless: 1 });
      expect(logOf(out)).toMatch(/Relentless Rage, CON save \d+ vs DC 10: pass, still up on/);
      expect(Object.values(activeEncounter(out).tally ?? {}).some((t) => t.drops)).toBe(false);
    }
  });

  it('gets harder each time, and a rest puts it back', () => {
    const out = blow(11, '2014', { ...RAGE, currentHp: 5, relentless: 2 }, 9, 0.5);
    expect(logOf(out)).toMatch(/vs DC 20: FAIL/);
    expect(playOf(out)).toMatchObject({ currentHp: 0, relentless: 3 });
    expect(playOf(out).rage).toBeUndefined();
    expect(shortRest(playOf(out)).relentless).toBeUndefined();
  });

  it('is not for a blow that kills, one that does not drop them, or a calm one', () => {
    expect(logOf(blow(11, '2014', { ...RAGE, currentHp: 5 }, 900, 0.9))).not.toMatch(/Relentless/);
    expect(logOf(blow(11, '2014', { ...RAGE, currentHp: 50 }, 9, 0.9))).not.toMatch(/Relentless/);
    expect(logOf(blow(11, '2014', { currentHp: 5 }, 9, 0.9))).not.toMatch(/Relentless/);
    expect(logOf(blow(10, '2014', { ...RAGE, currentHp: 5 }, 9, 0.9))).not.toMatch(/Relentless/);
  });
});

describe('Mindless Rage', () => {
  const berserker = (ruleset: Ruleset) => barbarian(6, ruleset, { classes: [{ classId: 'barbarian', level: 6, subclassId: 'berserker' }] });

  it.each(BOTH)('clears fear and charm, and lets no more in, %s', (ruleset) => {
    const more = berserker(ruleset);
    const afraid = { ...emptyPlay(), conditions: ['frightened', 'poisoned'] };
    expect(startRage(ctxOf(more), afraid).conditions).toEqual(['poisoned']);
    expect(startRage(at(6, ruleset), afraid).conditions).toEqual(['frightened', 'poisoned']);

    const land = (play: Partial<PlayState>) => {
      const roster = table(6, ruleset, play, more);
      const view = viewOf(roster, ruleset);
      return afflict(view, roster, charOf(view, 'c0'), {
        by: monsterOf(view).id, label: 'Fear', dc: 15, spell: true, hold: { save: 'wis', conditions: ['frightened'], concentration: false },
      }).landed;
    };
    expect(land(RAGE)).toEqual([]);
    expect(land({})).toEqual(['frightened']);
  });
});

describe('Frenzy', () => {
  const berserker = { classes: [{ classId: 'barbarian', level: 5, subclassId: 'berserker' }] } satisfies Partial<Build>;
  const seatField = { ...field, visible: null };
  const started = (roster: Roster) => updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);

  it('2014 offers a melee bonus attack on later turns and charges exhaustion once', () => {
    const ctx = at(5, '2014', berserker);
    const fresh = startRage(ctx, emptyPlay(), true);
    const first = started(table(5, '2014', fresh, berserker));
    expect(turnFor(viewOf(first), seatField)!.attacks.some((a) => a.bonus)).toBe(false);

    const next = newTurn(rageAfterTurn(ctx, pressOn(fresh)).play);
    const roster = updatePlay(first, 'c0', next);
    const view = viewOf(roster);
    const attack = turnFor(view, seatField)!.attacks.find((a) => a.bonus)!;
    expect(attack).toMatchObject({ label: 'Greataxe (Frenzy)', targets: [monsterOf(view).id] });
    const result = takeAct(view, seatField, {
      rosterId: 'c0', act: { type: 'attack', attackId: attack.id, target: monsterOf(view).id },
    }, flat(0.9));
    if ('why' in result) throw new Error(result.why);
    expect(playOf(result.roster).turn).toMatchObject({ action: false, bonusAction: true });
    expect(endRage(endRage(next)).exhaustion).toBe(1);
    expect(shortRest(next).exhaustion).toBe(1);
    expect(longRest(next, { barbarian: 5 }).exhaustion).toBe(0);
  });

  it.each([['2014', false], ['2024', true]] as const)('Reckless Attack off their own turn, %s: %s', (ruleset, still) => {
    // §257: "during this turn" in 5.1, "until the start of your next turn" in 5.2.
    const ctx = at(5, ruleset);
    const mine = started(table(5, ruleset, { ...emptyPlay(), turn: { ...emptyPlay().turn, reckless: 'active', attacked: true } }));
    const said = (roster: Roster) => {
      const v = viewOf(roster);
      return logOf(strikesInto(v, field, roster, { name: 'Barbarian', id: charOf(v, 'c0').id },
        [strikeFor(ctx, playOf(roster), ctx.attacks[0])], monsterOf(v), {}, flat(0.5)));
    };
    expect(said(mine)).toContain('Reckless Attack');
    expect(said(started(mine)).includes('Reckless Attack')).toBe(still);
  });

  it('2024 spends Frenzy on the first Strength hit after a miss', () => {
    const ctx = at(5, '2024', berserker);
    const roster = started(table(5, '2024', startRage(ctx, emptyPlay()), berserker));
    const view = viewOf(roster);
    const declared = takeAct(view, seatField, { rosterId: 'c0', act: { type: 'deed', deed: 'reckless' } });
    if ('why' in declared) throw new Error(declared.why);
    const live = viewOf(declared.roster);
    const strike = { ...strikeFor(ctx, playOf(declared.roster), ctx.attacks[0]), damage: [{ dice: '1d1', type: 'slashing' }] };
    const swing = (roster: Roster, value: number) => strikesInto(
      now(live, roster), field, roster, { name: 'Barbarian', id: charOf(live, 'c0').id },
      [strike], monsterOf(live), {}, flat(value),
    );
    const missed = swing(declared.roster, 0);
    expect(playOf(missed).turn).toMatchObject({ reckless: 'active', attacked: true });
    expect(playOf(missed).turn.frenzyHit).toBeUndefined();
    const landed = swing(missed, 0.9);
    expect(logOf(landed)).toContain('Frenzy 2d6');
    const later = swing(landed, 0.9);
    expect(logOf(later).match(/Frenzy 2d6/g)).toHaveLength(1);
  });
});
