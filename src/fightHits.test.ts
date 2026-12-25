import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, startEncounter } from './encounter';
import type { Affliction } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { arrive } from './fightSpells';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { escapeGrapple, letGo, rollHide } from './fightGrapple';
import { conditionsOf, hpNowIn } from './fightFacts';
import { saveOddsFor } from './fightSaves';
import { strikeOf } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { saveAttackOf } from './engine/saveAttack';
import { bareStrikeOf, riderOf } from './engine/monsterHolds';
import { withRider } from './fightHits';
import { castingOf } from './casting';
import { deriveBuild } from './engine/character';
import { emptyPlay } from './play';
import { spellById } from './data/spells2024';
import m2024 from './data/srd/srd-2024-monsters.json';
import type { Monster, MonsterAbility } from './data/monsters';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';

/** §200: the condition a hit or a monster's save attack brings, played out. */

const dungeon = generateDungeon('x', { rooms: 0, width: 10, height: 8 });
const ctx: StrikeContext = {
  sight: { dungeon, terrain: {}, elevation: {} },
  litAt: () => 'bright',
  houseRules: DEFAULT_HOUSE_RULES,
};

/** Feeds these in turn, then repeats the last. 0.9 is a 19; 0 is a 1. */
const faces = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
/** The d20 to hit comes up 19; everything after it reads 1. */
const hitThenFail = () => faces(0.9, 0);
/** Every die reads high: it hits, and whoever is hit saves. */
const HIGH = () => 0.9;
const LOW = () => 0;

/** c0 is a human wizard, up first; c1 an elf beside them. */
const table = (monster = 'ghoul', onMap = true) => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 10 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  if (onMap) {
    const at = [{ x: 3, y: 3 }, { x: 4, y: 4 }, { x: 4, y: 3 }];
    enc = enc.combatants.reduce((e, c, i) => placeCombatant(e, c.id, at[i]), enc);
  }
  return updateEncounter(rosterOf(wizard(), { ...fighter(), raceId: 'elf-high' }), startEncounter(enc));
};

const foe = (r: Roster) => monsterOf(viewOf(r));
const pc = (r: Roster, id = 'c0') => charOf(viewOf(r), id);
const on = (r: Roster, id = 'c0') => conditionsOf(viewOf(r), pc(r, id));
const held = (r: Roster): Affliction[] => activeEncounter(r).afflictions ?? [];
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const edge = (r: Roster, id: string, at: 'start' | 'end', rng = LOW) => turnEdge(viewOf(r), r, id, at, rng);

const attack = (monster: string, name: string): Strike =>
  strikeOf(fixtureMonster(monster).actions.find((a) => a.name === name)!)!;
const newer = (monster: string, name: string) =>
  (m2024 as unknown as { records: Monster[] }).records
    .find((m) => m.name === monster)!
    .actions.find((a) => a.name === name)!;

/** The monster on the board swings at one of the characters. */
const swing = (r: Roster, strikes: Strike[], rng: () => number, at = 'c0') =>
  strikesInto(viewOf(r), ctx, r, { name: 'It', id: foe(r).id }, strikes, pc(r, at), undefined, rng);

describe('a hit that brings a condition', () => {
  it('asks for the save, and a failure paralyzes until a later one is made', () => {
    const caught = swing(table(), [attack('ghoul', 'Claws')], hitThenFail());
    expect(on(caught)).toEqual(['paralyzed']);
    expect(log(caught)).toMatch(/CON save -?\d+ vs DC 10: FAIL, paralyzed\./);
    expect(held(caught)).toMatchObject([
      { label: 'Claws', repeat: 'end', save: { ability: 'con', dc: 10, spell: false }, clock: { left: 10 } },
    ]);

    const free = edge(caught, pc(caught).id, 'end', HIGH);
    expect(on(free)).toEqual([]);
    expect(held(free)).toEqual([]);
  });

  it('does nothing on a pass or a miss', () => {
    const passed = swing(table(), [attack('ghoul', 'Claws')], HIGH);
    expect(on(passed)).toEqual([]);
    expect(log(passed)).toMatch(/CON save \d+ vs DC 10: pass against Claws\./);
    const missed = swing(table(), [attack('ghoul', 'Claws')], LOW);
    expect(log(missed)).not.toMatch(/save/);
  });

  it('leaves an elf alone, and whatever is immune', () => {
    const elf = swing(table(), [attack('ghoul', 'Claws')], hitThenFail(), 'c1');
    expect(on(elf, 'c1')).toEqual([]);
    expect(log(elf)).toMatch(/elves are unaffected/);

    let golem = table('iron-golem');
    golem = updateEncounter(golem, addMonster(activeEncounter(golem), fixtureMonster('ghoul'), { rng: () => 0.5 }));
    const [iron, ghoul] = activeEncounter(golem).combatants.filter((c) => c.kind === 'monster');
    const after = strikesInto(
      viewOf(golem), ctx, golem, { name: 'Ghoul', id: ghoul.id }, [attack('ghoul', 'Claws')], iron, undefined, HIGH,
    );
    expect(held(after)).toEqual([]);
    expect(log(after)).toMatch(/immune to being paralyzed/);
  });

  it('meets the next blow of the same attack with the condition already on', () => {
    const claws = attack('ghoul', 'Claws');
    // Hit on a 19, two damage dice, a failed save, and then 19s.
    const caught = swing(table(), [claws, claws], faces(0.9, 0, 0, 0, 0.9));
    expect(held(caught)).toHaveLength(1);
    expect(log(caught)).toMatch(/already paralyzed/);
  });

  it('runs the 2024 ghoul’s clock to the end of the target’s next turn', () => {
    const claw = newer('Ghoul', 'Claw');
    // The board's ghoul is 2014's, so the 2024 words are handed over here.
    const caught = swing(table(), [{ ...strikeOf(claw)!, inflicts: riderOf(claw)! }], hitThenFail());
    expect(on(caught)).toEqual(['paralyzed']);
    // Hit on the wizard's own turn, so this turn's end is not the one.
    const still = edge(caught, pc(caught).id, 'end');
    expect(on(still)).toEqual(['paralyzed']);
    expect(on(edge(still, pc(still).id, 'end'))).toEqual([]);
  });
});

describe('a grapple off a stat block', () => {
  it('prints its escape DC, is checked against it, and takes the restraint with it', () => {
    const caught = swing(table('crocodile'), [attack('crocodile', 'Bite')], HIGH);
    expect(on(caught)).toEqual(['grappled', 'restrained']);
    expect(log(caught)).toMatch(/grappled and restrained \(escape DC 12\)\./);

    const out = escapeGrapple(viewOf(caught), caught, pc(caught), HIGH);
    expect(log(out)).toMatch(/vs DC 12\b/);
    expect(on(settleAfflictions(viewOf(out), caught, out, LOW))).toEqual([]);

    const freed = letGo(caught, pc(caught).id);
    expect(on(settleAfflictions(viewOf(freed), caught, freed, LOW))).toEqual([]);
  });

  it('is left to the DM off the map, where nothing could hold it', () => {
    const caught = swing(table('crocodile', false), [attack('crocodile', 'Bite')], HIGH);
    expect(on(caught)).toEqual([]);
    expect(log(caught)).toMatch(/off the map, so the grapple is yours to keep/);
  });
});

describe('a spell that hits', () => {
  it('poisons with no save, until the end of the caster’s next turn', () => {
    const build = { ...wizard(), ruleset: '2024' as const, spellIds: ['ray-of-sickness'] };
    const casting = castingOf(deriveBuild(build), emptyPlay(), spellById('ray-of-sickness', '2024')!, 1)!;
    expect(casting.effect.kind).toBe('strikes');
    const strikes = casting.effect.kind === 'strikes' ? casting.effect.strikes : [];

    const start = table('ogre');
    const caught = strikesInto(
      viewOf(start, '2024'), ctx, start, { name: 'Wren', id: pc(start).id }, strikes, foe(start), undefined, HIGH,
    );
    const theirs = (r: Roster) => conditionsOf(viewOf(r), foe(r));
    expect(theirs(caught)).toEqual(['poisoned']);
    expect(log(caught)).not.toMatch(/save/);

    const still = edge(caught, pc(caught).id, 'end');
    expect(theirs(still)).toEqual(['poisoned']);
    expect(theirs(edge(still, pc(still).id, 'end'))).toEqual([]);
  });
});

describe('a monster’s own save attack', () => {
  const breathe = (r: Roster, ability: MonsterAbility) => {
    const { effect } = saveAttackOf(ability)!;
    const by = { name: 'It', id: foe(r).id };
    return arrive(viewOf(r), r, { by, label: ability.name, effect, spell: false }, [pc(r).id], LOW);
  };
  const presence = fixtureMonster('adult-red-dragon').actions.find((a) => a.name === 'Frightful Presence')!;

  it('frightens, and leaves alone whoever has shaken it off', () => {
    const caught = breathe(table('adult-red-dragon'), presence);
    expect(on(caught)).toEqual(['frightened']);
    expect(log(caught)).toMatch(/WIS save -?\d+ vs DC 19: FAIL, frightened\./);

    const free = edge(caught, pc(caught).id, 'end', HIGH);
    expect(on(free)).toEqual([]);
    const again = breathe(free, presence);
    expect(on(again)).toEqual([]);
    expect(log(again)).toMatch(/has shaken off Frightful Presence\./);
  });

  it('worsens on a second failure and runs on from there', () => {
    const caught = breathe(table('ogre'), newer('Adult Silver Dragon', 'Paralyzing Breath'));
    expect(on(caught)).toEqual(['incapacitated']);
    const worse = edge(caught, pc(caught).id, 'end');
    expect(on(worse)).toEqual(['paralyzed']);
    expect(held(worse)).toMatchObject([{ repeat: 'end', clock: { at: 'start', left: 10 } }]);
    expect(on(edge(worse, pc(worse).id, 'end', HIGH))).toEqual([]);
  });

  it('keeps Mindless Rage’s rule, as a spell would', () => {
    // A fighter's chain mail would stop the rage doing anything.
    const plain = fighter();
    const rager = {
      ...plain,
      classes: [{ classId: 'barbarian' as const, level: 6, subclassId: 'berserker' }],
      defenses: { ...plain.defenses, armorId: 'none' },
    };
    let r = table('adult-red-dragon');
    const entry = r.entries.find((e) => e.id === 'c0')!;
    r = { ...r, entries: r.entries.map((e) => (e.id === 'c0' ? { ...e, build: rager } : e)) };
    r = updatePlay(r, 'c0', { ...entry.play, rage: { rounds: 10 } });
    expect(on(breathe(r, presence))).toEqual([]);
  });
});

describe('a bite that brings poison (§230)', () => {
  const lost = (before: Roster, after: Roster, id = 'c0') =>
    hpNowIn(viewOf(before), before, pc(before, id)) - hpNowIn(viewOf(after), after, pc(after, id));
  /** Sturdy enough to tell the damage by. */
  const hale = (monster: string) => {
    const r = table(monster);
    return updatePlay(r, 'c0', { ...r.entries[0].play, tempHp: 200 });
  };
  const temp = (r: Roster) => r.entries[0].play.tempHp;

  it('adds the poison on a failed save and half of it on a pass', () => {
    const bite = attack('wyvern', 'Stinger');
    // A 19, two piercing dice of 1, a 1 to save, then sixes.
    const fail = swing(hale('wyvern'), [bite], faces(0.9, 0, 0, 0, 0.99));
    expect(log(fail)).toMatch(/CON save -?\d+ vs DC 15: FAIL against Stinger, 42 poison/);
    const pass = swing(hale('wyvern'), [bite], faces(0.9, 0, 0, 0.99));
    expect(log(pass)).toMatch(/CON save \d+ vs DC 15: pass against Stinger, 21 poison/);
    expect(temp(pass) - temp(fail)).toBe(21);
  });

  it('counts the assassin’s poison once', () => {
    const plain = attack('assassin', 'Shortsword');
    const strike = withRider(fixtureMonster('assassin'), plain);
    expect(strike.damage).toHaveLength(1);
    expect(strike.inflicts!.bites).toMatchObject({ dice: '7d6', type: 'poison', half: true });
  });

  it('hurts nobody who is immune to poison, or already dead', () => {
    const start = table('iron-golem');
    const bite = withRider(fixtureMonster('wyvern'), attack('wyvern', 'Stinger'));
    const golem = strikesInto(viewOf(start), ctx, start, { name: 'It', id: 'x' }, [bite], foe(start), undefined, faces(0.95, 0));
    expect(log(golem)).toMatch(/0 poison/);
    const rat = table('rat');
    const dead = strikesInto(viewOf(rat), ctx, rat, { name: 'It', id: 'x' }, [bite], foe(rat), undefined, hitThenFail());
    expect(log(dead)).not.toMatch(/poison/);
  });

  it('leaves whoever a giant spider drops stable, poisoned and paralyzed', () => {
    const start = table('giant-spider');
    const frail = updatePlay(start, 'c0', { ...start.entries[0].play, currentHp: 6 });
    // One piercing die of 1 and 3 more leaves 2; the poison takes the rest.
    const down = swing(frail, [attack('giant-spider', 'Bite')], hitThenFail());
    expect(lost(frail, down)).toBe(6);
    expect(down.entries[0].play.deathSaves).toEqual({ successes: 3, failures: 0 });
    expect(on(down)).toEqual(expect.arrayContaining(['poisoned', 'paralyzed']));
    expect(log(down)).toMatch(/down but stable, and poisoned and paralyzed for an hour/);
  });
});

describe('a touch that does no damage (§230)', () => {
  const touch = (monster: string, name: string) =>
    bareStrikeOf(fixtureMonster(monster).actions.find((a) => a.name === name)!)!;

  it('is still a swing, when it is an attack at all', () => {
    expect(touch('lamia', 'Intoxicating Touch').toHit).toBe(5);
    expect(touch('roper', 'Tendril').toHit).toBe(7);
    expect(bareStrikeOf({ name: 'Shove', desc: 'It shoves.' } as MonsterAbility)).toBeNull();
  });

  it('curses with disadvantage on Wisdom saves and every check, and survives a reload', () => {
    const cursed = swing(table('lamia'), [touch('lamia', 'Intoxicating Touch')], HIGH);
    const mode = (ability: 'wis' | 'con') =>
      saveOddsFor(viewOf(cursed), cursed, pc(cursed), ability, { spell: false, against: [] })!.mode;
    expect(mode('wis')).toBe('disadvantage');
    expect(mode('con')).toBe('normal');
    expect(held(cursed)).toMatchObject([{ badSaves: ['wis'], badChecks: 'all' }]);
    expect(activeEncounter(hydrateRoster(cursed)!).afflictions).toEqual(held(cursed));
    // The second die is the lower, so a hider under the curse takes it.
    const hide = (r: Roster) => log(rollHide(viewOf(r), r, pc(r), false, faces(0.9, 0)));
    expect(hide(cursed)).not.toBe(hide(table('lamia')));
  });

  it('holds a roper’s catch, who strains at disadvantage', () => {
    const caught = swing(table('roper'), [touch('roper', 'Tendril')], HIGH);
    expect(on(caught)).toEqual(expect.arrayContaining(['grappled', 'restrained']));
    expect(saveOddsFor(viewOf(caught), caught, pc(caught), 'str', { spell: false, against: [] })!.mode).toBe('disadvantage');
  });

  it('smothers at the start of each of the target’s turns', () => {
    const caught = swing(table('rug-of-smothering'), [touch('rug-of-smothering', 'Smother')], HIGH);
    expect(on(caught)).toEqual(expect.arrayContaining(['grappled', 'restrained', 'blinded']));
    expect(log(edge(caught, pc(caught).id, 'start'))).toMatch(/5 bludgeoning/);
  });
});
