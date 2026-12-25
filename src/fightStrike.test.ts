import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, placeCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import { generateDungeon } from './engine/dungeon';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { landDamage } from './fightDamage';
import { spendReactionOf, strikesInto } from './fightStrike';
import { hitPointsOf } from './hitPoints';
import { maxHpOf } from './fightFacts';
import type { StrikeContext } from './fightStrike';
import { reactionSpentOf } from './fightFacts';
import type { FightView } from './fightFacts';
import type { Strike } from './engine/strikes';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import { buildOf, fighter, rosterOf, wizard } from './test/factories';

/**
 * §115. The swing, asked directly. Every one of these was previously
 * reachable only by mounting a battle screen and clicking a token.
 */

const dungeon = generateDungeon('x', { rooms: 0, width: 10, height: 8 });

/** Every die reads its maximum: a natural 20, top damage. */
const alwaysHigh = () => 0.999999;
/** Every die reads 1: a natural 1, which misses whatever the bonus. */
const alwaysLow = () => 0;

const ctx = (over: Partial<StrikeContext> = {}): StrikeContext => ({
  sight: { dungeon, terrain: {}, elevation: {} },
  litAt: () => 'bright',
  houseRules: DEFAULT_HOUSE_RULES,
  ...over,
});

const table = () => {
  const roster = rosterOf(fighter(), wizard());
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 10 });
  enc = addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.5 });
  const [a, b] = enc.combatants.filter((c) => c.kind === 'character');
  const gob = enc.combatants.find((c) => c.kind === 'monster')!;
  enc = placeCombatant(enc, a.id, { x: 3, y: 3 });
  enc = placeCombatant(enc, b.id, { x: 6, y: 6 });
  enc = placeCombatant(enc, gob.id, { x: 4, y: 3 });
  return updateEncounter(roster, enc);
};



/** A plain, predictable swing: +5 to hit, 1d6 slashing. */
const sword = (): Strike[] => [
  { label: 'Longsword', toHit: 5, damage: [{ dice: '1d6', type: 'slashing' }] } as Strike,
];

const hpOfMonster = (roster: ReturnType<typeof table>) => {
  const gob = monsterOf(viewOf(roster));
  return gob.kind === 'monster' ? gob.hp : 0;
};

describe('a swing that lands', () => {
  it('rolls, hits, and takes the damage off the monster', () => {
    const roster = table();
    const v = viewOf(roster);
    const before = hpOfMonster(roster);

    const after = strikesInto(
      v,
      ctx(),
      roster,
      { name: 'Basher', id: charOf(v, 'c0').id },
      sword(),
      monsterOf(v),
      undefined,
      alwaysHigh,
    );
    expect(hpOfMonster(after)).toBeLessThan(before);
    expect(activeEncounter(after).log?.[0]?.text).toMatch(/Basher/);
  });

  it('a natural 1 misses however good the bonus, and takes nothing off', () => {
    const roster = table();
    const v = viewOf(roster);
    const before = hpOfMonster(roster);

    const after = strikesInto(
      v,
      ctx(),
      roster,
      { name: 'Basher', id: charOf(v, 'c0').id },
      [{ label: 'Sure thing', toHit: 99, damage: [{ dice: '1d6', type: 'slashing' }] } as Strike],
      monsterOf(v),
      undefined,
      alwaysLow,
    );
    expect(hpOfMonster(after)).toBe(before);
  });

  it('spends the action only when the caller says the swing was the Attack action', () => {
    const roster = table();
    const v = viewOf(roster);
    const me = charOf(v, 'c0');

    const free = strikesInto(v, ctx(), roster, { name: 'Basher', id: me.id }, sword(), monsterOf(v), undefined, alwaysHigh);
    expect(free.entries[0].play.turn.action).toBeFalsy();

    const spent = strikesInto(v, ctx(), roster, { name: 'Basher', id: me.id }, sword(), monsterOf(v), { spendAction: true }, alwaysHigh);
    expect(spent.entries[0].play.turn.action).toBe(true);
  });

  it('tallies the damage against the dealer as well as the target', () => {
    const roster = table();
    const v = viewOf(roster);
    const me = charOf(v, 'c0');
    const gob = monsterOf(v);

    const after = strikesInto(v, ctx(), roster, { name: 'Basher', id: me.id }, sword(), gob, undefined, alwaysHigh);
    const tally = activeEncounter(after).tally;
    expect(tally?.[gob.id]?.taken).toBeGreaterThan(0);
    expect(tally?.[me.id]?.dealt).toBeGreaterThan(0);
  });
});

describe('what the swing asks before the die', () => {
  it('says the odds in the log - the advantage is rolled, not just announced', () => {
    let roster = table();
    // Prone in reach: the SRD gives the attacker advantage.
    const play = roster.entries[0].play;
    roster = updatePlay(roster, 'c0', { ...play, conditions: [] });
    const v = viewOf(roster);
    const gob = monsterOf(v);
    const proneGoblin = updateEncounter(roster, {
      ...activeEncounter(roster),
      combatants: activeEncounter(roster).combatants.map((c) =>
        c.id === gob.id && c.kind === 'monster' ? { ...c, conditions: ['prone'] } : c,
      ),
    });
    const v2 = viewOf(proneGoblin);

    const after = strikesInto(
      v2,
      ctx(),
      proneGoblin,
      { name: 'Basher', id: charOf(v2, 'c0').id },
      sword(),
      monsterOf(v2),
      undefined,
      alwaysHigh,
    );
    expect(activeEncounter(after).log?.[0]?.text).toMatch(/advantage/i);
  });

  it('leaves a target with no armour to speak of alone rather than guessing', () => {
    const roster = table();
    const v: FightView = { ...viewOf(roster), monsterById: () => undefined };
    const before = hpOfMonster(roster);
    // No stat block means no AC, and an attack with no AC to beat is not
    // resolved at all - the roster comes back untouched.
    const after = strikesInto(v, ctx(), roster, { name: 'Basher' }, sword(), monsterOf(viewOf(roster)), undefined, alwaysHigh);
    expect(after).toBe(roster);
    expect(hpOfMonster(after)).toBe(before);
  });

  it('breaks concentration on a caster it hurts badly enough', () => {
    let roster = table();
    const play = roster.entries[1].play;
    roster = updatePlay(roster, 'c1', { ...play, concentratingOn: 'Bless' });
    const v = viewOf(roster);

    const after = strikesInto(
      v,
      ctx(),
      roster,
      { name: 'Goblin', id: monsterOf(v).id },
      [{ label: 'Maul', toHit: 20, damage: [{ dice: '20d12', type: 'bludgeoning' }] } as Strike],
      charOf(v, 'c1'),
      undefined,
      // High damage, then a failed save: the DC scales with the damage.
      (() => {
        let n = 0;
        return () => (n++ < 25 ? 0.999999 : 0);
      })(),
    );
    expect(after.entries[1].play.concentratingOn).toBeUndefined();
  });
});

describe('concentration advantage', () => {
  it.each(['eldritch-mind', 'war-caster'])('works after strikes and other damage with %s', (id) => {
    const base = table();
    const build = buildOf({
      ruleset: '2024', classes: [{ classId: 'warlock', level: 4 }],
      classOptionIds: id === 'eldritch-mind' ? [id] : [],
      featIds: id === 'war-caster' ? [id] : [],
    });
    const roster = {
      ...base,
      entries: base.entries.map((entry) => entry.id === 'c1'
        ? { ...entry, build, play: { ...entry.play, concentratingOn: 'Hex' } }
        : entry),
    };
    const view = viewOf(roster);
    const goblin = monsterOf(view);
    const target = charOf(view, 'c1');
    const rolls = [0.8, 0, 0, 0.9];
    const strike = strikesInto(view, ctx(), roster, { name: 'Goblin', id: goblin.id },
      sword(), target, undefined, () => rolls.shift() ?? 0);
    expect(strike.entries[1].play.concentratingOn).toBe('Hex');
    const saves = [0, 0.9];
    const other = landDamage(view, roster, target, 1, goblin.id, () => saves.shift() ?? 0);
    expect(other.entries[1].play.concentratingOn).toBe('Hex');
  });
});

describe('the reaction', () => {
  it('is spent onto the roster rather than written, so it lands in one write', () => {
    const roster = table();
    const v = viewOf(roster);
    const me = charOf(v, 'c0');
    expect(reactionSpentOf(v, me)).toBe(false);

    const after = spendReactionOf(roster, me);
    expect(reactionSpentOf(viewOf(after), charOf(viewOf(after), 'c0'))).toBe(true);
    // A monster's rides the combatant instead, and works the same way.
    const gobSpent = spendReactionOf(roster, monsterOf(v));
    expect(reactionSpentOf(viewOf(gobSpent), monsterOf(viewOf(gobSpent)))).toBe(true);
  });
});

describe('the roster it reads from, which is the one it writes to', () => {
  /*
    §132. A scripted move got this scope wrong once (§115), it was put back
    (§116) because a refactor is not where a rule gets decided, and it is
    decided now: hit points come off the roster the composed write is
    building, the same one the combatants are re-read from.

    A monster's hit points ride the combatant itself, so the roster argument
    never reaches them - which is why the first draft of this test proved
    nothing. It has to be a character.
  */
  it("caps a character's tally against what the threaded roster leaves them", () => {
    const roster = table();
    const v = viewOf(roster);
    const gob = monsterOf(v);
    // Fresh play state leaves currentHp undefined, meaning full - so ask.
    const full = hitPointsOf(charOf(v, 'c1'), roster, maxHpOf(v))!.now;
    expect(full).toBeGreaterThan(1);

    // The wizard is already at 1hp in the roster threaded in - the sort of
    // thing a walk through a wall of fire composes just before a swing.
    const wounded = updatePlay(roster, 'c1', { ...roster.entries[1].play, currentHp: 1 });

    const after = strikesInto(
      v,
      ctx(),
      wounded,
      { name: 'Goblin', id: gob.id },
      [{ label: 'Maul', toHit: 20, damage: [{ dice: '4d6', type: 'bludgeoning' }] } as Strike],
      charOf(v, 'c1'),
      undefined,
      alwaysHigh,
    );
    const entry = activeEncounter(after).tally?.[charOf(v, 'c1').id];
    // One hit point was there to take, so one is what the debrief records -
    // a maul that lands on somebody at 1 did not deal them fourteen.
    expect(entry?.taken).toBe(1);
    // And it dropped them, which the render's roster would have missed:
    // from full, a maul does not reach zero and nothing is a knockdown.
    expect(entry?.drops).toBe(1);
  });
});

/*
  §145. The DMG's optional flanking rule, applied rather than only noticed.

  The geometry was already detected and written into the log; what it never
  did was change the die. These pin both halves, and the half that matters
  most is the one with the rule *off* - a table that has not opted in must
  still be told what the rule would have done, which is how a DM decides
  whether to opt in.
*/
describe('flanking', () => {
  /** The fighter at 3,3 and the wizard at 5,3, with the goblin between. */
  const pincer = () => {
    const roster = table();
    const enc = activeEncounter(roster);
    const wizard = enc.combatants.filter((c) => c.kind === 'character')[1];
    return updateEncounter(roster, placeCombatant(enc, wizard.id, { x: 5, y: 3 }));
  };

  const swing = (rules: StrikeContext['houseRules']) => {
    const roster = pincer();
    const v = viewOf(roster);
    const me = charOf(v, 'c0');
    const after = strikesInto(
      v,
      ctx({ houseRules: rules }),
      roster,
      { name: 'Basher', id: me.id },
      sword(),
      monsterOf(v),
      undefined,
      alwaysHigh,
    );
    return activeEncounter(after).log?.[0]?.text ?? '';
  };

  it('says the word even when the table does not play the rule', () => {
    const line = swing(DEFAULT_HOUSE_RULES);
    expect(line).toContain('flanked');
    // Noticed, not applied: no advantage was taken.
    expect(line).not.toContain('advantage');
  });

  it('takes the advantage when the table plays it', () => {
    const line = swing({ ...DEFAULT_HOUSE_RULES, flanking: true });
    expect(line).toContain('flanked');
    expect(line).toContain('advantage');
  });

  it('says nothing about flanking when nobody is opposite', () => {
    // The stock table has the wizard at 6,6 - in the fight, not in position.
    const roster = table();
    const v = viewOf(roster);
    const after = strikesInto(
      v,
      ctx({ houseRules: { ...DEFAULT_HOUSE_RULES, flanking: true } }),
      roster,
      { name: 'Basher', id: charOf(v, 'c0').id },
      sword(),
      monsterOf(v),
      undefined,
      alwaysHigh,
    );
    expect(activeEncounter(after).log?.[0]?.text ?? '').not.toContain('flanked');
  });
});

/*
  §165. `strikesInto` found the counting die with `rolls[kept]`, and `kept` is a
  face rather than a position - so under advantage it read whichever die came
  first. The tests above never saw it: with every die equal, any die is right.
*/
describe('two dice, and only one of them counts', () => {
  /** The faces given, in order, on whatever die is rolled next. */
  const faces = (...values: [face: number, die: number][]) => {
    let i = 0;
    return () => {
      const [face, die] = values[i++ % values.length];
      return (face - 0.5) / die;
    };
  };

  const swing = (condition: { on: 'attacker' | 'target' }, rng: () => number) => {
    const roster = table();
    const v = viewOf(roster);
    const attacker = charOf(v, 'c0');
    const goblin = monsterOf(v);
    const poisoned = updateEncounter(roster, {
      ...activeEncounter(roster),
      combatants: activeEncounter(roster).combatants.map((c) =>
        condition.on === 'target' && c.id === goblin.id && c.kind === 'monster'
          ? { ...c, conditions: ['restrained'] }
          : c,
      ),
    });
    const start =
      condition.on === 'attacker'
        ? updatePlay(poisoned, 'c0', { ...poisoned.entries[0].play, conditions: ['poisoned'] })
        : poisoned;
    const after = strikesInto(
      viewOf(start), ctx(), start, { name: 'Basher', id: attacker.id }, sword(), goblin, undefined, rng,
    );
    return activeEncounter(after).log?.map((line) => line.text).join(' ') ?? '';
  };

  it('does not turn a dropped 1 into a miss under advantage', () => {
    const log = swing({ on: 'target' }, faces([1, 20], [19, 20], [3, 6]));
    expect(log).toMatch(/advantage/);
    expect(log).toMatch(/hit, 3 slashing/);
  });

  it('does not turn a dropped 20 into a crit under disadvantage', () => {
    const log = swing({ on: 'attacker' }, faces([20, 20], [15, 20], [3, 6]));
    expect(log).toMatch(/disadvantage/);
    expect(log).toMatch(/hit, 3 slashing/);
    expect(log).not.toMatch(/CRIT/);
  });
});

describe('a spell that rolls to hit', () => {
  const bolt = (over: Partial<Strike> = {}): Strike => ({
    label: 'Acid Arrow', toHit: 5, damage: [{ dice: '2d6', type: 'acid' }], magical: true, spell: true, ...over,
  });

  it('splashes for half on a miss, and only when it says so', () => {
    const roster = table();
    const v = viewOf(roster);
    // A 2 to hit, then sixes on the damage.
    const script = () => {
      let i = 0;
      return () => (i++ === 0 ? 1.5 / 20 : 0.999999);
    };
    const fire = (strike: Strike) =>
      strikesInto(v, ctx(), roster, { name: 'Wren', id: charOf(v, 'c0').id }, [strike], monsterOf(v), undefined, script());
    const before = hpOfMonster(roster);
    expect(hpOfMonster(fire(bolt()))).toBe(before);
    const splashed = fire(bolt({ halfOnMiss: true }));
    expect(hpOfMonster(splashed)).toBe(before - 6);
    expect(activeEncounter(splashed).log?.[0].text).toMatch(/miss, but still 6 acid/);
  });
});

describe('§233: the rules of shooting', () => {
  const bow = (over: Partial<Strike> = {}): Strike => ({
    label: 'Longbow', toHit: 5, damage: [{ dice: '1d8', type: 'piercing' }], range: { ranged: { normal: 30, long: 120 } }, ...over,
  });
  const face = (n: number) => () => (n - 0.5) / 20;
  type Change = (enc: ReturnType<typeof activeEncounter>, ids: { me: string; gob: string }) => ReturnType<typeof activeEncounter>;
  /** The fighter at 3,3 lets fly at the goblin beside them, unless moved. */
  const shot = (strike: Strike, rng = face(12), change: Change = (e) => e, over: Partial<StrikeContext> = {}) => {
    const first = table();
    const at = viewOf(first);
    const ids = { me: charOf(at, 'c0').id, gob: monsterOf(at).id };
    const roster = updateEncounter(first, change(activeEncounter(first), ids));
    const v = viewOf(roster);
    const after = strikesInto(v, ctx(over), roster, { name: 'Basher', id: ids.me }, [strike], monsterOf(v), undefined, rng);
    return activeEncounter(after).log![0].text;
  };
  const away = (feet: number): Change => (enc, { gob }) => placeCombatant(enc, gob, { x: 3 + feet / 5, y: 3 });
  const on = (id: 'me' | 'gob', ...conditions: string[]): Change => (enc, ids) => ({
    ...enc,
    combatants: enc.combatants.map((c) => (c.id === ids[id] && c.kind === 'monster' ? { ...c, conditions } : c)),
  });

  it('a long shot is at disadvantage, unless a feat says not', () => {
    expect(shot(bow(), face(12), away(30))).not.toMatch(/long range/);
    expect(shot(bow(), face(12), away(35))).toMatch(/disadvantage: long range/);
    expect(shot(bow({ farOk: true }), face(12), away(35))).not.toMatch(/long range/);
  });

  it('and so is one with an enemy beside them who could do something about it', () => {
    expect(shot(bow())).toMatch(/disadvantage: an enemy within 5 feet/);
    expect(shot(bow({ closeOk: true }))).not.toMatch(/within 5 feet/);
    expect(shot(bow(), face(12), on('gob', 'incapacitated'))).not.toMatch(/within 5 feet/);
    // A sword does not care who is close.
    expect(shot(sword()[0])).not.toMatch(/within 5 feet/);
  });

  it('a hit on somebody helpless from within 5 feet is a critical one', () => {
    expect(shot(sword()[0], face(12), on('gob', 'paralyzed'))).toMatch(/CRIT/i);
    expect(shot(sword()[0], face(12), on('gob', 'stunned'))).not.toMatch(/CRIT/i);
    expect(shot(sword()[0], face(2), on('gob', 'paralyzed'))).toMatch(/miss/);
    const far: Change = (enc, ids) => away(20)(on('gob', 'paralyzed')(enc, ids), ids);
    expect(shot(bow(), face(12), far)).not.toMatch(/CRIT/i);
  });

  it('a wider range crits on a 19, and a 20 is still a 20', () => {
    const keen = { ...sword()[0], critOn: 19 };
    expect(shot(keen, face(19))).toMatch(/CRIT/i);
    expect(shot(keen, face(18))).not.toMatch(/CRIT/i);
    expect(shot(sword()[0], face(19))).not.toMatch(/CRIT/i);
    // It crits what it hits, and hits nothing it would have missed.
    expect(shot({ ...keen, toHit: -10 }, face(19))).toMatch(/miss/);
  });

  it('invisible is worth a die to whoever is', () => {
    expect(shot(sword()[0], face(12), on('gob', 'invisible'))).toMatch(/disadvantage/);
  });
});
