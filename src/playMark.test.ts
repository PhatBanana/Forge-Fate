import { describe, expect, it } from 'vitest';
import { applyMark, isPlayMark, lateMark, markOf, markRoster } from './playMark';
import type { PlayMark } from './playMark';
import {
  addTimedCondition,
  dash,
  emptyPlay,
  emptyTurn,
  endRage,
  heal,
  hpNow,
  recordRoll,
  restoreSlot,
  setInspiration,
  setStance,
  setTurnSlot,
  spendResource,
  spendSlot,
  startConcentration,
  takeSwing,
  toggleCondition,
} from './play';
import type { PlayState } from './play';
import { payForCast } from './casting';

import { declareReckless, startRage } from './rage';
import { startInnate } from './innateSorcery';
import { sheetOf } from './sheet';
import { deriveBuild } from './engine/character';
import { addCharacter, emptyEncounter, nextTurn } from './encounter';
import { hostApply, isTableMessage } from './sync';
import { updateEncounter, updatePlay } from './storage';
import { buildOf, fighter, rosterOf, warlockSorcerer, wizard } from './test/factories';

const wiz = deriveBuild(wizard());
const barbarian = (ruleset: '2014' | '2024' = '2024') =>
  deriveBuild(buildOf({ ruleset, classes: [{ classId: 'barbarian', level: 5 }], defenses: { ...buildOf().defenses, armorId: 'none' } }));
const berserker = (ruleset: '2014' | '2024') =>
  deriveBuild(buildOf({ ruleset, classes: [{ classId: 'barbarian', level: 5, subclassId: 'berserker' }], defenses: { ...buildOf().defenses, armorId: 'none' } }));
const sorcerer = deriveBuild(buildOf({ ruleset: '2024', classes: [{ classId: 'sorcerer', level: 5 }] }));

/** What the host makes of what a phone did, given what each was looking at. */
const across = (ctx: typeof wiz, host: PlayState, seen: PlayState, next: PlayState, fighting = true) => {
  const mark = markOf(ctx, seen, next);
  if (!mark) throw new Error('nothing was said');
  // Through JSON, as the wire does it, and past the guard on the far side.
  const heard: unknown = JSON.parse(JSON.stringify(mark));
  if (!isPlayMark(heard)) throw new Error(`refused at the wire: ${JSON.stringify(mark)}`);
  return applyMark(ctx, host, heard, fighting);
};
const played = (made: ReturnType<typeof applyMark>) => {
  if ('why' in made) throw new Error(made.why);
  return made.play;
};

describe('§188: a mark', () => {
  it('leaves a wound the phone had not heard about', () => {
    const wounded = { ...emptyPlay(), currentHp: 11, conditions: ['prone'], slotsSpent: [2] };
    const after = played(across(wiz, wounded, emptyPlay(), spendSlot(emptyPlay(), 1, 4)));
    expect(after).toEqual({ ...wounded, slotsSpent: [3] });
  });

  it('is damage as typed, not what the phone thought was left', () => {
    const seen = { ...emptyPlay(), currentHp: 3 };
    const mark: PlayMark = { do: 'hurt', amount: 10 };
    expect(played(applyMark(wiz, { ...seen, currentHp: 30, tempHp: 4 }, mark, true))).toMatchObject({ currentHp: 24, tempHp: 0 });
  });

  it('says nothing when nothing was done', () => {
    expect(markOf(wiz, emptyPlay(), emptyPlay())).toBeNull();
  });

  /* Each is a thing a seat's controls write. A change that `markOf` cannot say
     would show on the phone and never reach the table. */
  const did: [string, typeof wiz, (play: PlayState) => PlayState][] = [
    ['a slot', wiz, (p) => spendSlot(p, 3, 3)],
    ['a condition', wiz, (p) => toggleCondition(p, 'prone')],
    ['a timed condition', wiz, (p) => addTimedCondition(p, 'poisoned', 3)],
    ['concentration', wiz, (p) => startConcentration(p, 'Bless').play],
    ['inspiration', wiz, (p) => setInspiration(p, true)],
    ['a reaction', wiz, (p) => setTurnSlot(p, 'reaction', true)],
    ['a Dash', wiz, (p) => setTurnSlot(dash(p), 'action', true)],
    ['a Dodge', wiz, (p) => setStance(setTurnSlot(p, 'action', true), 'dodge')],
    ['a potion', wiz, (p) => recordRoll(setTurnSlot(heal(p, 7, wiz.hp.total), 'bonusAction', true), { kind: 'check', label: 'Potion', total: 7, working: '7 healed' })],
    ['a swing', barbarian(), (p) => takeSwing(p, 2)],
    ['a resource', barbarian(), (p) => spendResource(p, sheetOf(barbarian(), p).resources[0].held.key, 3)],
    ['a rage', barbarian(), (p) => setTurnSlot(startRage(barbarian(), p), 'bonusAction', true)],
    ['a 2014 rage', barbarian('2014'), (p) => setTurnSlot(startRage(barbarian('2014'), p), 'bonusAction', true)],
    ['a frenzy', berserker('2014'), (p) => setTurnSlot(startRage(berserker('2014'), p, true), 'bonusAction', true)],
    ['a Reckless Attack', berserker('2024'), declareReckless],
    ['Innate Sorcery', sorcerer, (p) => setTurnSlot(startInnate(sorcerer, p), 'bonusAction', true)],
    ['a spell', wiz, (p) => payForCast(wiz, p, wiz.spellcasting.chosen.find((s) => s.id === 'fireball')!, { kind: 'slot', level: 3 } as never).play],
  ];
  it.each(did)('carries %s whole', (_what, ctx, act) => {
    const was = { ...emptyPlay(), currentHp: 5 };
    const next = act(was);
    // A hole in the slots is a nought, and a flag that is false is one not set.
    const turn = { ...next.turn, bonusSpellCast: next.turn.bonusSpellCast || undefined };
    expect(played(across(ctx, was, was, next))).toEqual({ ...next, turn, slotsSpent: Array.from(next.slotsSpent, (n) => n ?? 0) });
  });

  it('carries what ends as well as what starts', () => {
    const was: PlayState = { ...startConcentration(toggleCondition(emptyPlay(), 'prone'), 'Bless').play, inspiration: true };
    const next = setInspiration(toggleCondition(was, 'prone'), false);
    expect(played(across(wiz, was, was, { ...next, concentratingOn: undefined }))).toMatchObject({ conditions: [] });
    const raging = startRage(barbarian(), emptyPlay());
    expect(played(across(barbarian(), raging, raging, endRage(raging))).rage).toBeUndefined();
  });

  it('says why a Reckless Attack is too late', () => {
    const ctx = berserker('2024');
    const swung = { ...emptyPlay(), turn: { ...emptyPlay().turn, attacked: true as const } };
    expect(across(ctx, swung, emptyPlay(), declareReckless(emptyPlay()))).toHaveProperty('why');
  });

  it('pays for a rage once when both sides start it', () => {
    const ctx = barbarian();
    const host = startRage(ctx, emptyPlay());
    expect(played(across(ctx, host, emptyPlay(), startRage(ctx, emptyPlay())))).toEqual(host);
  });

  it('does not put a condition back that the DM has just taken off', () => {
    const seen = toggleCondition(emptyPlay(), 'prone');
    expect(played(across(wiz, emptyPlay(), seen, toggleCondition(seen, 'prone'))).conditions).toEqual([]);
  });

  it('spends one way in a fight, and both ways out of one', () => {
    const was = spendSlot(emptyPlay(), 1, 4);
    expect(across(wiz, was, was, restoreSlot(was, 1))).toEqual({ why: expect.stringMatching(/DM can give it back/) });
    expect(played(across(wiz, was, was, restoreSlot(was, 1), false)).slotsSpent[0]).toBe(0);
    const acted = { ...emptyPlay(), turn: { ...emptyTurn(), action: true } };
    expect(across(wiz, acted, acted, emptyPlay())).toHaveProperty('why');
    expect(played(across(wiz, acted, acted, emptyPlay(), false)).turn.action).toBe(false);
  });

  it('turns down what is not there to spend', () => {
    const empty = { ...emptyPlay(), slotsSpent: [4] };
    expect(across(wiz, empty, emptyPlay(), spendSlot(emptyPlay(), 1, 4))).toEqual({ why: 'No level 1 slot left.' });
    expect(applyMark(wiz, emptyPlay(), { do: 'change', pact: 1 }, true)).toHaveProperty('why');
    expect(applyMark(wiz, emptyPlay(), { do: 'change', resources: { nonsense: 1 } }, true)).toHaveProperty('why');
    expect(applyMark(wiz, emptyPlay(), { do: 'change', rage: true }, true)).toHaveProperty('why');
    expect(applyMark(wiz, emptyPlay(), { do: 'deathSave', total: 12, natural: null }, true)).toHaveProperty('why');
    const stable = { ...emptyPlay(), currentHp: 0, deathSaves: { successes: 3, failures: 1 } };
    expect(applyMark(wiz, stable, { do: 'deathSave', total: 2, natural: null }, true)).toEqual({ why: 'You are stable. There is no death save to make.' });
    const vex = deriveBuild(warlockSorcerer());
    expect(played(applyMark(vex, emptyPlay(), { do: 'change', pact: 1 }, true)).pactSpent).toBe(1);
  });

  it('sells an action once, and nothing for nothing', () => {
    const acted = setTurnSlot(emptyPlay(), 'action', true);
    expect(across(wiz, acted, emptyPlay(), setTurnSlot(dash(emptyPlay()), 'action', true))).toEqual({ why: 'Your action is already spent.' });
    expect(across(wiz, emptyPlay(), emptyPlay(), dash(emptyPlay()))).toHaveProperty('why');
    expect(across(wiz, emptyPlay(), emptyPlay(), { ...emptyPlay(), turn: { ...emptyTurn(), swings: 3 } })).toHaveProperty('why');
  });

  it('forgets the turn when it is said late', () => {
    expect(lateMark({ do: 'change', turn: { spend: ['action'] } })).toBeNull();
    expect(lateMark({ do: 'change', slots: { 1: 1 }, turn: { spend: ['action'] } })).toEqual({ do: 'change', slots: { 1: 1 } });
    expect(lateMark({ do: 'hurt', amount: 4 })).toEqual({ do: 'hurt', amount: 4 });
  });

  it('is not a stranger’s', () => {
    for (const bad of [
      null, [], { do: 'hurt' }, { do: 'hurt', amount: 1.5 }, { do: 'heal', amount: Infinity }, { do: 'win' },
      { do: 'change', healed: -4 }, { do: 'change', slots: { 12: 1 } }, { do: 'change', on: { immortal: 0 } },
      { do: 'change', on: { constructor: 0 } }, { do: 'change', spell: { toString: 1 } }, { do: 'change', rage: { rounds: 999 } },
      { do: 'change', turn: { spend: ['moved'] } }, { do: 'change', turn: { dashes: 9 } },
      { do: 'change', rolls: [{ kind: 'check', label: {}, total: 1, working: '' }] },
    ]) expect(isPlayMark(bad), JSON.stringify(bad)).toBe(false);
  });

  it('is in the log of a fight, and nowhere else', () => {
    const roster = rosterOf(fighter());
    const running = updateEncounter(roster, nextTurn(addCharacter(emptyEncounter(), 'c0', { initiative: 10 })).encounter);
    const says = (on: typeof roster, mark: PlayMark) => {
      const made = markRoster(on, 'c0', mark);
      return 'why' in made ? made.why : made.roster.encounter?.log?.[0]?.text;
    };
    expect(says(running, { do: 'hurt', amount: 5 })).toBe('Basher marks 5 damage.');
    expect(says(running, { do: 'change', on: { prone: 0 } })).toBe('Basher marks Prone.');
    expect(says(running, { do: 'change', off: ['prone'] })).toBe('Basher marks no longer Prone.');
    expect(says(roster, { do: 'hurt', amount: 5 })).toBeUndefined();
    expect(markRoster(roster, 'nobody', { do: 'hurt', amount: 5 })).toHaveProperty('why');
    const down = updatePlay(running, 'c0', { ...emptyPlay(), currentHp: 0 });
    expect(says(down, { do: 'deathSave', total: 20, natural: 20 })).toBe('Basher rolls a death save: 20.');
    const up = markRoster(down, 'c0', { do: 'deathSave', total: 20, natural: 20 });
    expect('roster' in up && hpNow(up.roster.entries[0].play, 40)).toBe(1);
  });
});

describe('§194: an item used from the seat card', () => {
  const potion = { itemId: 'potion-of-healing', attuned: false };
  const drink = { do: 'useItem', itemId: potion.itemId, amount: 7 } as const;
  const ready = (ruleset: '2014' | '2024') => {
    const roster = rosterOf({ ...fighter(), ruleset, items: [{ ...potion, quantity: 2 }] });
    const running = updateEncounter(roster, nextTurn(addCharacter(emptyEncounter(), 'c0', { initiative: 10 })).encounter);
    return updatePlay(running, 'c0', { ...emptyPlay(), currentHp: 1 });
  };

  it.each(['2014', '2024'] as const)('uses the host’s pack and HP, with the %s pip', (ruleset) => {
    const host = ready(ruleset);
    const message: unknown = JSON.parse(JSON.stringify({ kind: 'mark', rosterId: 'c0', mark: drink }));
    if (!isTableMessage(message)) throw new Error('refused at the wire');
    const made = hostApply(message, host, []);
    const next = made.roster!;
    const slot = ruleset === '2024' ? 'bonusAction' : 'action';
    expect(next.entries[0].build.items).toEqual([{ ...potion, quantity: 1 }]);
    expect(next.entries[0].play).toMatchObject({ currentHp: 8, turn: { [slot]: true } });
    expect(next.encounter?.log?.[0].text).toContain('Potion of Healing — 7 healed');
    expect(hostApply(message, next, [])).toEqual({
      why: `Your ${slot === 'bonusAction' ? 'bonus action' : 'action'} is already spent.`,
    });

    const fresh = updatePlay(next, 'c0', emptyPlay());
    const last = hostApply(message, fresh, []).roster!;
    expect(last.entries[0].build.items).toEqual([]);
    expect(hostApply(message, last, [])).toEqual({ why: 'No matching Potion of Healing left.' });
  });

  it('rejects malformed and impossible rolls and drops the whole use when late', () => {
    expect(isPlayMark({ ...drink, itemId: '' })).toBe(false);
    expect(isPlayMark({ ...drink, amount: 4.5 })).toBe(false);
    expect(isPlayMark({ ...drink, detail: 1 })).toBe(false);
    for (const amount of [3, 11]) {
      expect(markRoster(ready('2014'), 'c0', { ...drink, amount })).toHaveProperty('why', 'That is not a possible roll for Potion of Healing.');
    }
    expect(lateMark(drink)).toBeNull();
  });

  it('uses the scroll naming the chosen spell even when its pack position changed', () => {
    const scroll = { itemId: 'spell-scroll-3rd', attuned: false };
    const fireball = { ...scroll, detail: 'Fireball' };
    const fly = { ...scroll, detail: 'Fly' };
    const roster = rosterOf({ ...fighter(), items: [fly, fireball] });
    const mark = { do: 'useItem', itemId: scroll.itemId, detail: 'Fireball', amount: 0 } as const;
    const made = markRoster(roster, 'c0', mark);
    if ('why' in made) throw new Error(made.why);
    expect(made.roster.entries[0].build.items).toEqual([fly]);
    expect(made.roster.entries[0].play.rolls[0]).toMatchObject({ working: 'Fireball', total: 0 });
    expect(markRoster(roster, 'c0', { ...mark, amount: 7 })).toHaveProperty('why');
  });
});
