import { distanceBetween } from './encounter';
import type { Combatant, EncounterState } from './encounter';
import type { CallKind } from './engine/forgeDice';
import { conditionsOf, hpNowOf } from './fightFacts';
import type { FightView } from './fightFacts';

/**
 * §253: who has named whom, and what of theirs answers it.
 *
 * Apart from `fightCalls.ts` so that a speed, a save or a set of defences can
 * ask without loading the rules that spend anything.
 */

type On = Pick<EncounterState, 'called'>;

export const hasCalled = (encounter: On, by: string, on: string, kind: CallKind): boolean =>
  !!encounter.called?.some((c) => c.by === by && c.on === on && c.kind === kind && !c.dropped);

/** A feature by name, for a character. A stat block never has one of these. */
export const hasFeature = (view: FightView, c: Combatant, name: string): boolean =>
  c.kind === 'character' && !!view.buildOf(c.rosterId)?.features.some((f) => f.name === name);

/** Whether this one has the feature, and has named that one the way it asks. */
export const answers = (view: FightView, by: Combatant | undefined, on: string, kind: CallKind, name: string): boolean =>
  !!by && hasCalled(view.encounter, by.id, on, kind) && hasFeature(view, by, name);

/** Everybody still up who has named this one and has the feature. */
export const namersOf = (view: FightView, on: string, kind: CallKind, name: string): Combatant[] =>
  view.encounter.called?.some((c) => c.on === on && c.kind === kind && !c.dropped)
    ? view.encounter.combatants.filter((c) => answers(view, c, on, kind, name) && hpNowOf(view, c) > 0 &&
        !conditionsOf(view, c).includes('unconscious'))
    : [];

/** §266: the other characters this near who are awake and have the feature. */
export const besides = (view: FightView, c: Combatant, feature: string, feet: number) =>
  view.encounter.combatants.filter((o): o is Combatant & { kind: 'character' } =>
    o.kind === 'character' && o.id !== c.id && hasFeature(view, o, feature) && !!o.at && !!c.at && distanceBetween(o.at, c.at) <= feet &&
    hpNowOf(view, o) > 0 && !conditionsOf(view, o).includes('unconscious'));

/** §266: a Cold Trail of 11th's quarry mends nothing while it can see them. */
export const wornDown = (view: FightView, c: Combatant): boolean =>
  !!view.encounter.called?.length && !conditionsOf(view, c).includes('blinded') &&
  namersOf(view, c.id, 'quarry', 'Wear Them Down').some((h) => h.hidden === undefined && !conditionsOf(view, h).includes('invisible'));

/** §266: what a Marshal adds to initiative, theirs and their neighbours', and the features by name. */
export function initiativeAid(view: FightView, c: Combatant): { bonus: number; from: string[] } {
  if (c.kind !== 'character') return { bonus: 0, from: [] };
  const best = (feature: string, own: boolean, worth: (cha: number) => number) => Math.max(0,
    ...[...(own && hasFeature(view, c, feature) ? [c] : []), ...besides(view, c, feature, 30)].map((m) => worth(view.buildOf(m.rosterId)!.mods.cha)));
  const all = [
    ['Battlefield Sense', best('Battlefield Sense', true, (cha) => cha)],
    ['First Word', best('First Word', false, (cha) => Math.ceil(cha / 2))],
  ] as const;
  return { bonus: all.reduce((n, [, x]) => n + x, 0), from: all.filter(([, x]) => x > 0).map(([name, x]) => `${name} +${x}`) };
}

/** A quarry with a Harrier of 11th after it cannot slip away, whatever it did with its action. */
export const cornered = (view: FightView, c: Combatant): boolean => namersOf(view, c.id, 'quarry', 'Cornered').length > 0;

/** What makes a swing at somebody walking off a poor one, by name. */
export const slippery = (view: FightView, walker: Combatant, swinger: string): string | undefined =>
  hasFeature(view, walker, 'No Grip') ? 'No Grip'
  : hasFeature(view, walker, 'Run Them Down') && view.encounter.called?.some((c) => c.by === walker.id && c.kind === 'quarry' && !c.dropped) &&
    !hasCalled(view.encounter, walker.id, swinger, 'quarry') ? 'Run Them Down' : undefined;
