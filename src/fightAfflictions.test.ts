import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter } from './encounter';
import type { Affliction, EncounterState } from './encounter';
import { damageMonster, toggleMonsterCondition } from './monsterInstance';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { arrive, oddsAgainst } from './fightSpells';
import type { ArrivingEffect } from './fightSpells';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf } from './fightFacts';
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

describe('afflictions read back', () => {
  it('survive a save, and a broken one is dropped rather than believed', () => {
    const start = table();
    const caught = cast(start, 'hold-person', [foe(start).id]);
    const good = held(caught)[0];
    const back = (afflictions: unknown) =>
      held(hydrateRoster(JSON.parse(JSON.stringify(updateEncounter(caught, { ...activeEncounter(caught), afflictions: afflictions as Affliction[] }))))!);
    expect(back([good])).toEqual([good]);
    expect(back([null, 7, {}, { ...good, conditions: ['bored'] }, { ...good, on: 'nobody' }, { ...good, save: null }])).toEqual([]);
    expect(back('no')).toEqual([]);
  });
});
