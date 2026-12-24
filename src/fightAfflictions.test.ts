import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, removeCombatant } from './encounter';
import type { Affliction, EncounterState } from './encounter';
import { damageMonster, toggleMonsterCondition } from './monsterInstance';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { arrive, oddsAgainst } from './fightSpells';
import type { ArrivingEffect } from './fightSpells';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf } from './fightFacts';
import { saveOddsFor } from './fightSaves';
import { landDamage } from './fightDamage';
import { speedOf } from './fightMovement';
import { effectOf } from './engine/spellEffects';
import { inflictsOf } from './data/spellConditions';
import { spellById } from './data/spells2024';
import { charOf, fixtureMonster, monsterOf, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Ruleset } from './types';

/** §167: conditions that go on with a failed save and come off by the rules. */

/** Feeds the dice faces of a d20 in turn, then repeats the last. */
const d20s = (...faces: number[]) => {
  let i = 0;
  return () => (faces[Math.min(i++, faces.length - 1)] - 0.5) / 20;
};
const LOW = d20s(1);
const HIGH = d20s(20);

const table = (monster = 'bandit', more = (e: EncounterState) => e): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 10 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  return updateEncounter(rosterOf(wizard(), fighter()), more(enc));
};

const effect = (id: string, ruleset: Ruleset = '2014', slotLevel?: number) => {
  const spell = spellById(id, ruleset)!;
  return effectOf(spell, {
    slotLevel: slotLevel ?? spell.level, characterLevel: 9, castingMod: 4, toHit: 8, saveDc: 16,
    inflicts: inflictsOf(spell, ruleset),
  }) as Extract<ArrivingEffect, { kind: 'save' }>;
};

/** The wizard casts it at them, concentrating on it where it asks for that. */
const cast = (start: Roster, id: string, targets: string[], rng = LOW, ruleset: Ruleset = '2014') => {
  const spell = spellById(id, ruleset)!;
  const entry = start.entries.find((e) => e.id === 'c0')!;
  const roster = spell.concentration
    ? updatePlay(start, 'c0', { ...entry.play, concentratingOn: spell.name })
    : start;
  const by = { name: 'Wren', id: charOf(viewOf(roster), 'c0').id };
  return arrive(viewOf(roster), roster, { by, label: spell.name, effect: effect(id, ruleset), spell: true }, targets, rng);
};
const foe = (r: Roster) => monsterOf(viewOf(r));
const wizardId = (r: Roster) => charOf(viewOf(r), 'c0').id;
const on = (r: Roster, c = foe(r)) => conditionsOf(viewOf(r), c);
const held = (r: Roster): Affliction[] => activeEncounter(r).afflictions ?? [];
const said = (r: Roster) => (activeEncounter(r).log ?? [])[0].text;
const edge = (r: Roster, id: string, at: 'start' | 'end', rng = LOW) => turnEdge(viewOf(r), r, id, at, rng);
const settle = (before: Roster, after: Roster, rng = LOW) => settleAfflictions(viewOf(after), before, after, rng);
const hurt = (r: Roster, amount = 1) => updateEncounter(r, damageMonster(activeEncounter(r), foe(r).id, amount));

describe('a spell with a condition and no damage', () => {
  it('calls for a save, which it used not to', () => {
    expect(effect('hold-person')).toMatchObject({
      kind: 'save', ability: 'wis', dc: 16, rolls: [], limit: 1, inflicts: { conditions: ['paralyzed'], rounds: 10 },
    });
    expect(effect('hold-person', '2014', 4).limit).toBe(3);
  });

  it('puts it on whoever fails and spares whoever passes', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    expect(on(caught)).toEqual(['paralyzed']);
    expect(said(caught)).toMatch(/WIS save \d+ vs DC 16: FAIL, paralyzed\.$/);
    const missed = cast(start, 'hold-person', [foe(start).id], HIGH);
    expect(on(missed)).toEqual([]);
    expect(held(missed)).toEqual([]);
    expect(said(missed)).toMatch(/pass, unaffected\.$/);
  });

  it('asks nothing of a creature it cannot touch', () => {
    const ogre = table('ogre');
    expect(said(cast(ogre, 'hold-person', [foe(ogre).id]))).toMatch(/not a humanoid/);
    const zombie = table('zombie');
    expect(said(cast(zombie, 'hold-monster', [foe(zombie).id]))).toMatch(/undead are unaffected/);
    // Immune to being charmed, so not incapacitated either: it hangs on the charm.
    const elemental = table('fire-elemental');
    const golem = table('iron-golem');
    expect(on(cast(golem, 'hypnotic-pattern', [foe(golem).id]))).toEqual([]);
    expect(on(cast(elemental, 'hypnotic-pattern', [foe(elemental).id]))).toEqual(['charmed', 'incapacitated']);
  });

  it('gives advantage to whoever is steady against it, or already fighting', () => {
    const odds = (monster: string, id: string) => {
      const r = table(monster);
      const o = oddsAgainst(viewOf(r), r, foe(r), { effect: effect(id), spell: true, foe: true });
      if (!o || typeof o === 'string') throw new Error(String(o));
      return o.notes;
    };
    expect(odds('drow', 'hypnotic-pattern')).toEqual(['advantage: Fey Ancestry']);
    expect(odds('drow', 'fear')).toEqual([]);
    expect(odds('bandit', 'charm-person')).toEqual(['advantage: fighting you']);
  });
});

describe('what ends it', () => {
  it('a save at the end of their turn', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const still = edge(caught, foe(caught).id, 'end');
    expect(on(still)).toEqual(['paralyzed']);
    const free = edge(still, foe(still).id, 'end', HIGH);
    expect(on(free)).toEqual([]);
    expect(held(free)).toEqual([]);
    expect(said(free)).toMatch(/no longer paralyzed — Hold Person, the save is made\.$/);
  });

  it('the caster letting go of it', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const entry = caught.entries.find((e) => e.id === 'c0')!;
    expect(settle(caught, caught)).toBe(caught);
    const dropped = updatePlay(caught, 'c0', { ...entry.play, concentratingOn: undefined });
    expect(on(settle(caught, dropped))).toEqual([]);
  });

  it('a minute', () => {
    const start = table();
    let r = cast(start, 'blindness-deafness', [foe(start).id]);
    for (let i = 0; i < 9; i++) r = edge(r, wizardId(r), 'start');
    expect(on(r)).toEqual(['blinded']);
    expect(on(edge(r, wizardId(r), 'start'))).toEqual([]);
  });

  it('damage, for the spells that say so, and not the blow that came with it', () => {
    const start = table();
    const caught = cast(start, 'hypnotic-pattern', [foe(start).id]);
    expect(on(settle(caught, hurt(caught)))).toEqual([]);
    const paralyzed = cast(start, 'hold-person', [foe(start).id]);
    expect(on(settle(paralyzed, hurt(paralyzed)))).toEqual(['paralyzed']);
    // Newly held in this very write: what came before is not held against it.
    expect(on(settle(start, hurt(caught)))).toEqual(['charmed', 'incapacitated']);
  });

  it('another save when they are hurt, with advantage from laughter', () => {
    const start = table();
    const caught = cast(start, 'tashas-hideous-laughter', [foe(start).id]);
    expect(on(caught)).toEqual(['prone', 'incapacitated']);
    const free = settle(caught, hurt(caught), d20s(1, 20));
    // On their feet is another matter: the laughter ending stands nobody up.
    expect(on(free)).toEqual(['prone']);
  });

  it('a hand that takes the condition off, without a word', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const off = updateEncounter(caught, toggleMonsterCondition(activeEncounter(caught), foe(caught).id, 'paralyzed'));
    expect(held(settle(caught, off))).toEqual([]);
  });

  it('leaves on what something else put there', () => {
    const start = table('bandit', (e) => toggleMonsterCondition(e, e.combatants.at(-1)!.id, 'blinded'));
    const caught = cast(start, 'blindness-deafness', [foe(start).id]);
    expect(held(caught)).toEqual([]);
    expect(on(edge(caught, foe(caught).id, 'end', HIGH))).toEqual(['blinded']);
  });
});

describe('the ones that take their time', () => {
  it('turns three failures to stone and stops asking', () => {
    const start = table();
    let r = cast(start, 'flesh-to-stone', [foe(start).id]);
    r = edge(r, foe(r).id, 'end');
    r = edge(r, foe(r).id, 'end');
    expect(on(r)).toEqual(['restrained']);
    r = edge(r, foe(r).id, 'end');
    expect(on(r)).toEqual(['petrified']);
    expect(on(edge(r, foe(r).id, 'end', HIGH))).toEqual(['petrified']);
  });

  it('takes three passes to shake off', () => {
    const start = table();
    let r = cast(start, 'flesh-to-stone', [foe(start).id]);
    r = edge(edge(r, foe(r).id, 'end', HIGH), foe(r).id, 'end', HIGH);
    expect(on(r)).toEqual(['restrained']);
    expect(on(edge(r, foe(r).id, 'end', HIGH))).toEqual([]);
  });

  it('puts them to sleep on the second failure in 2024, and wakes them when hurt', () => {
    const start = table();
    let r = cast(start, 'sleep', [foe(start).id], LOW, '2024');
    expect(on(r)).toEqual(['incapacitated']);
    r = edge(r, foe(r).id, 'end');
    expect(on(r)).toEqual(['unconscious']);
    expect(on(settle(r, hurt(r)))).toEqual([]);
  });

  it('hurts them for failing again, where the nightmare does', () => {
    const start = table('ogre');
    const caught = cast(start, 'phantasmal-killer', [foe(start).id]);
    const hp = (r: Roster) => (foe(r) as { hp: number }).hp;
    expect(hp(caught)).toBe(hp(start));
    expect(hp(edge(caught, foe(caught).id, 'start'))).toBeLessThan(hp(caught));
  });
});

describe('a character on the wrong end', () => {
  it('loses concentration to being incapacitated', () => {
    let r = table();
    const c = charOf(viewOf(r), 'c1');
    r = updatePlay(r, 'c1', { ...r.entries.find((e) => e.id === 'c1')!.play, concentratingOn: 'Bless' });
    const caught = cast(r, 'hold-person', [c.id]);
    const play = caught.entries.find((e) => e.id === 'c1')!.play;
    expect(play.conditions).toEqual(['paralyzed']);
    expect(play.concentratingOn).toBeUndefined();
  });
});

/** Reproductions from the review of the first draft: each of these was wrong. */
describe('who is hard to catch', () => {
  /** A race's own traits, on whoever stands in for them. */
  const as = (traits: { name: string; text: string }[], features: string[] = [], ruleset: Ruleset = '2014', conditions: string[] = []) => {
    let r = table();
    r = updatePlay(r, 'c1', { ...r.entries.find((e) => e.id === 'c1')!.play, conditions });
    r = { ...r, entries: r.entries.map((e) => ({ ...e, build: { ...e.build, ruleset } })) };
    const view = viewOf(r, ruleset);
    const buildOf: typeof view.buildOf = (id) => {
      const built = view.buildOf(id);
      return built && {
        ...built, race: { ...built.race, traits },
        features: features.map((name) => ({ ...built.features[0], name })),
      };
    };
    return (ability: 'dex' | 'wis' | 'con', against: string[]) =>
      saveOddsFor({ ...view, buildOf }, r, charOf(view, 'c1'), ability, { spell: true, against })!;
  };

  it('reads the short wording the 2014 species use', () => {
    const elf = as([{ name: 'Fey Ancestry', text: 'Advantage vs charm, immune to magical sleep.' }]);
    expect(elf('wis', ['charmed']).mode).toBe('advantage');
    expect(elf('wis', ['frightened']).mode).toBe('normal');
    expect(as([{ name: 'Brave', text: 'Advantage on saves vs frightened.' }])('wis', ['frightened']).mode).toBe('advantage');
    expect(as([{ name: 'Dwarven Resilience', text: 'Advantage on saves vs poison, resistance to poison damage.' }])('con', ['poisoned']).mode).toBe('advantage');
  });

  it('lets a 2014 Rogue evade while incapacitated, and not a 2024 one', () => {
    expect(as([], ['Evasion'], '2014', ['incapacitated'])('dex', []).evasion).toBe(true);
    expect(as([], ['Evasion'], '2024', ['incapacitated'])('dex', []).evasion).toBe(false);
    expect(as([], ['Evasion'], '2024')('dex', []).evasion).toBe(true);
  });
});

describe('the order things happen in', () => {
  const play = (r: Roster, id: string) => r.entries.find((e) => e.id === id)!.play;
  const fighterOf = (r: Roster) => charOf(viewOf(r), 'c1');

  it('holds them again when the same spell is cast on them again', () => {
    const start = table();
    const once = cast(start, 'hold-person', [foe(start).id]);
    const twice = cast(once, 'hold-person', [foe(once).id]);
    expect(on(twice)).toEqual(['paralyzed']);
    expect(held(twice)).toHaveLength(1);
  });

  it('keeps a condition two casters are holding until both let go', () => {
    const start = table('bandit', (e) => addMonster(e, fixtureMonster('mage'), { rng: () => 0.5 }));
    const once = cast(start, 'hold-person', [foe(start).id]);
    const mage = activeEncounter(once).combatants.at(-1)!;
    const by = { name: 'Mage', id: mage.id };
    const both = arrive(viewOf(once), once, { by, label: 'Hold Person', effect: effect('hold-person'), spell: true }, [foe(once).id], LOW);
    expect(held(both)).toHaveLength(2);
    const dropped = settle(both, updatePlay(both, 'c0', { ...play(both, 'c0'), concentratingOn: undefined }));
    expect(on(dropped)).toEqual(['paralyzed']);
    expect(said(dropped)).toMatch(/still paralyzed/);
    const slain = updateEncounter(dropped, damageMonster(activeEncounter(dropped), mage.id, 999));
    expect(on(settle(dropped, slain))).toEqual([]);
  });

  it('is let go of by a caster at nought', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const down = landDamage(viewOf(caught), caught, charOf(viewOf(caught), 'c0'), 999, undefined, HIGH);
    expect(play(down, 'c0').concentratingOn).toBeUndefined();
    expect(said(down)).toMatch(/loses concentration on Hold Person/);
    expect(on(settle(caught, down))).toEqual([]);
  });

  it('asks once for each time they were hurt, healed or not', () => {
    const start = table('ogre');
    const caught = cast(start, 'dominate-monster', [foe(start).id]);
    const hit = (r: Roster) => landDamage(viewOf(r), r, foe(r), 3, undefined, LOW);
    const saves = (r: Roster) => activeEncounter(r).log!.filter((l) => /against Dominate Monster/.test(l.text)).length;
    expect(saves(settle(caught, hit(hit(caught))))).toBe(2);
    const healed = updateEncounter(hit(caught), damageMonster(activeEncounter(hit(caught)), foe(caught).id, -3));
    expect(saves(settle(caught, healed))).toBe(1);
  });

  it('comes off a character who leaves the fight, and off everyone when it is cleared', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [fighterOf(start).id]);
    expect(play(caught, 'c1').conditions).toEqual(['paralyzed']);
    const left = updateEncounter(caught, removeCombatant(activeEncounter(caught), fighterOf(caught).id));
    expect(play(settle(caught, left), 'c1').conditions).toEqual([]);
    expect(play(settle(caught, updateEncounter(caught, emptyEncounter())), 'c1').conditions).toEqual([]);
  });

  it('still runs out when whoever cast it has gone', () => {
    const start = table();
    const caught = cast(start, 'blindness-deafness', [foe(start).id]);
    let r = updateEncounter(caught, removeCombatant(activeEncounter(caught), wizardId(caught)));
    for (let i = 0; i < 10; i++) r = edge(r, foe(r).id, 'start');
    expect(on(r)).toEqual([]);
  });

  it('halves the nightmare for whoever resists it, and spares whoever cannot feel it', () => {
    const start = table('ogre');
    const caught = cast(start, 'phantasmal-killer', [foe(start).id]);
    const view = viewOf(caught);
    const immune = { ...view, monsterById: (id: string) => ({ ...view.monsterById(id)!, immune: ['psychic'] }) };
    const after = turnEdge(immune, caught, foe(caught).id, 'start', LOW);
    expect((foe(after) as { hp: number }).hp).toBe((foe(caught) as { hp: number }).hp);
  });

  it('is one thing where the rest hangs on the charm, and holds them still', () => {
    const start = table();
    const caught = cast(start, 'hypnotic-pattern', [foe(start).id]);
    expect(speedOf(viewOf(caught), foe(caught))).toBe(0);
    const off = updateEncounter(caught, toggleMonsterCondition(activeEncounter(caught), foe(caught).id, 'charmed'));
    const free = settle(caught, off);
    expect(on(free)).toEqual([]);
    expect(speedOf(viewOf(free), foe(free))).toBe(30);
  });

  it('leaves a statue behind when it is held for the whole minute', () => {
    const start = table();
    let r = cast(start, 'flesh-to-stone', [foe(start).id]);
    for (let i = 0; i < 10; i++) r = edge(edge(r, foe(r).id, 'end'), wizardId(r), 'start');
    expect(held(r)).toEqual([]);
    expect(on(r)).toEqual(['petrified']);
    const dropped = updatePlay(r, 'c0', { ...play(r, 'c0'), concentratingOn: undefined });
    expect(on(settle(r, dropped))).toEqual(['petrified']);
  });

  it('shatters a memory being rewritten when another spell finds them', () => {
    const start = table();
    const caught = cast(start, 'modify-memory', [foe(start).id]);
    expect(on(caught)).toEqual(['charmed', 'incapacitated']);
    expect(on(cast(caught, 'grease', [foe(caught).id], HIGH))).toEqual([]);
  });

  it('shakes concentration loose in an earthquake, each edition its own way', () => {
    const start = table();
    const ready = updatePlay(start, 'c1', { ...play(start, 'c1'), concentratingOn: 'Bless' });
    const quake = (ruleset: Ruleset, ...faces: number[]) =>
      play(cast(ready, 'earthquake', [fighterOf(ready).id], d20s(...faces), ruleset), 'c1').concentratingOn;
    expect(quake('2024', 1)).toBeUndefined();
    expect(quake('2024', 20)).toBe('Bless');
    // On their feet, and still shaken out of it.
    expect(quake('2014', 20, 1)).toBeUndefined();
    expect(quake('2014', 1, 20)).toBe('Bless');
  });

  it('passes over whoever it cannot catch', () => {
    // An ape is a beast, and too clever by half.
    const ape = table('ape');
    expect(said(cast(ape, 'animal-friendship', [foe(ape).id]))).toMatch(/too clever/);
    expect(on(cast(ape, 'animal-friendship', [foe(ape).id], LOW, '2024'))).toEqual(['charmed']);
    const drow = table('drow');
    expect(said(cast(drow, 'sleep', [foe(drow).id], LOW, '2024'))).toMatch(/does not sleep/);
  });

  it('runs past the minute from a high enough slot', () => {
    const rounds = (id: string, slot: number, ruleset: Ruleset = '2014') => effect(id, ruleset, slot).inflicts!.rounds;
    expect([5, 6].map((s) => rounds('dominate-person', s))).toEqual([10, undefined]);
    expect([4, 5].map((s) => rounds('dominate-beast', s, '2024'))).toEqual([10, undefined]);
  });
});

describe('afflictions read back', () => {
  it('survive a save, and a broken one is dropped rather than believed', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const good = held(caught)[0];
    const back = (afflictions: unknown) =>
      held(hydrateRoster(JSON.parse(JSON.stringify(updateEncounter(caught, { ...activeEncounter(caught), afflictions: afflictions as Affliction[] }))))!);
    expect(back([good])).toEqual([good]);
    expect(back([null, 7, {}, { ...good, conditions: ['bored'] }, { ...good, on: 'nobody' }, { ...good, save: null }])).toEqual([]);
    expect(back([
      { ...good, repeat: 'sometimes' }, { ...good, need: 'three' }, { ...good, onDamage: 7 }, { ...good, concentration: 'yes' },
      { ...good, clock: { at: 'noon', left: 2 } }, { ...good, clock: null }, { ...good, hurts: null }, { ...good, worsens: 'petrified' },
    ])).toEqual([]);
    expect(back('no')).toEqual([]);
  });
});
