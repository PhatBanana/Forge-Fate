import { agonizingChoices } from './agonizingBlast';
import type { Build } from '../types';
import { CLASS_OPTIONS, kindIn, optionById, optionsFor } from '../data/classOptions';
import type { ClassOption } from '../data/classOptions';
import type { ClassOptionKind } from '../data/classFeatures';
import { OPTION_KINDS, optionSlots } from './features';
import type { BuildContext } from './character';
import { headlineOf, scoreRules } from './recommend';
import type { Reason } from './recommend';
import { hasPact } from './pactBlade';

/**
 * Scoring for the choices a class feature hands you.
 *
 * These reuse the feat machinery deliberately - `scoreRules` and `headlineOf`
 * are the same functions - so an invocation explains itself the way a feat
 * does, with every rule that fired and by how much.
 */

export interface OptionSuggestion {
  kind: 'class-option';
  id: string;
  option: ClassOption;
  score: number;
  reasons: Reason[];
  headline: string;
  eligible: boolean;
  blockedBy: string[];
  /** Already chosen; shown, but not offered again. */
  taken: boolean;
}

function checkOptionPrereq(option: ClassOption, ctx: BuildContext): string[] {
  const problems: string[] = [];
  const prereq = option.prereq;
  if (!prereq) return problems;

  // A Warlock's invocation level requirement is against Warlock levels, not
  // character level - a Fighter 10 / Warlock 2 does not get Thirsting Blade.
  if (prereq.minLevel !== undefined) {
    const classLevel = ctx.slices
      .filter((s) => s.klass.id === option.classId)
      .reduce((sum, s) => sum + s.entry.level, 0);
    if (classLevel < prereq.minLevel) {
      problems.push(
        `Requires ${option.classId} level ${prereq.minLevel}; this character has ${classLevel}.`,
      );
    }
  }

  if (prereq.pactBoon && !hasPact(ctx.build, prereq.pactBoon)) {
    const needed = optionById(prereq.pactBoon, ctx.build.ruleset);
    problems.push(`Requires ${needed?.name ?? prereq.pactBoon}.`);
  }

  if (prereq.option && !ctx.build.classOptionIds.includes(prereq.option)) {
    problems.push(`Requires ${optionById(prereq.option, ctx.build.ruleset)?.name ?? prereq.option}.`);
  }

  if (prereq.note) problems.push(prereq.note);
  return problems;
}

export function scoreOption(option: ClassOption, ctx: BuildContext): OptionSuggestion {
  const { score, reasons } = scoreRules(option.base, option.rules, ctx);
  const blockedBy = checkOptionPrereq(option, ctx);

  return {
    kind: 'class-option',
    id: option.id,
    option,
    score: Math.max(0, score),
    reasons: reasons.filter((r) => r.delta !== 0 || reasons.length === 1),
    headline: headlineOf(reasons, option.summary),
    eligible: blockedBy.length === 0,
    blockedBy,
    taken: ctx.build.classOptionIds.includes(option.id) || ctx.build.pactBoon === option.id,
  };
}

export interface OptionGroup {
  kind: ClassOptionKind;
  label: string;
  slots: number;
  /** Choices already made that belong to this kind. */
  chosen: string[];
  open: number;
  suggestions: OptionSuggestion[];
}

/** Plural and singular for each option kind, exported so the legality engine
    can name a budget without a second copy of the words. */
export const KIND_LABELS: Record<ClassOptionKind, { one: string; many: string }> = {
  'fighting-style': { one: 'fighting style', many: 'fighting styles' },
  'pact-boon': { one: 'Pact Boon', many: 'Pact Boons' },
  invocation: { one: 'Eldritch Invocation', many: 'Eldritch Invocations' },
  // Metamagic is its own plural.
  metamagic: { one: 'Metamagic option', many: 'Metamagic options' },
  maneuver: { one: 'maneuver', many: 'maneuvers' },
  'divine-order': { one: 'Divine Order', many: 'Divine Orders' },
  'primal-order': { one: 'Primal Order', many: 'Primal Orders' },
  'blessed-strikes': { one: 'Blessed Strike', many: 'Blessed Strikes' },
  'elemental-fury': { one: 'Elemental Fury', many: 'Elemental Furies' },
  'hunters-prey': { one: "Hunter's Prey", many: "Hunter's Prey" },
};

/** "3 maneuvers", "1 Eldritch Invocation". */
export function describeSlots(kind: ClassOptionKind, count: number): string {
  const label = KIND_LABELS[kind];
  return `${count} ${count === 1 ? label.one : label.many}`;
}

/**
 * Maneuvers come from the Battle Master subclass rather than the Fighter class,
 * and Hunter's Prey from the Hunter rather than the Ranger (§243), so their slots are counted here rather than declared on a class feature.
 */
function extraSlots(kind: ClassOptionKind, ctx: BuildContext): number {
  if (kind === 'hunters-prey') return ctx.slices.some((s) => s.subclass?.id === 'hunter' && s.entry.level >= 3) ? 1 : 0;
  if (kind !== 'maneuver') return 0;
  const battleMaster = ctx.slices.find((s) => s.subclass?.id === 'battle-master');
  if (!battleMaster) return 0;
  const level = battleMaster.entry.level;
  return [3, 7, 10, 15].filter((l) => level >= l).reduce((sum, l) => sum + (l === 3 ? 3 : 2), 0);
}

/** Feats that hand out a class option to someone who would not otherwise have one. */
const FEAT_SLOTS: Record<string, { kind: ClassOptionKind; count: number }> = {
  'eldritch-adept': { kind: 'invocation', count: 1 },
  'metamagic-adept': { kind: 'metamagic', count: 2 },
  'martial-adept': { kind: 'maneuver', count: 2 },
  'fighting-initiate': { kind: 'fighting-style', count: 1 },
};

export function slotsFor(kind: ClassOptionKind, ctx: BuildContext): number {
  let slots = optionSlots(ctx.features, kind) + extraSlots(kind, ctx);
  for (const featId of ctx.featIds) {
    const grant = FEAT_SLOTS[featId];
    if (grant?.kind === kind) slots += grant.count;
  }
  return slots;
}

/**
 * Every kind of choice this character has open, with the options ranked. Only
 * kinds they actually have slots in appear, so a Wizard is not shown an empty
 * invocation list.
 */
export function optionGroups(ctx: BuildContext): OptionGroup[] {
  const groups: OptionGroup[] = [];

  for (const kind of OPTION_KINDS) {
    const slots = slotsFor(kind, ctx);
    if (slots === 0) continue;

    // A Set, so a pact held in both places is one choice.
    const { ruleset, pactBoon, classOptionIds } = ctx.build;
    const chosen = [...new Set([...(pactBoon ? [pactBoon] : []), ...classOptionIds])].filter(
      (id) => {
        const option = optionById(id, ruleset);
        return option !== undefined && kindIn(option, ruleset) === kind;
      },
    );

    const suggestions = optionsFor(kind, ctx.build.ruleset)
      .map((option) => scoreOption(option, ctx))
      .sort(
        (a, b) =>
          Number(a.taken) - Number(b.taken) ||
          Number(b.eligible) - Number(a.eligible) ||
          b.score - a.score ||
          a.option.name.localeCompare(b.option.name),
      );

    const repeats = Math.max(0, agonizingChoices(ctx.build).length - 1);
    groups.push({
      kind,
      label: KIND_LABELS[kind].many,
      slots,
      chosen,
      open: Math.max(0, slots - chosen.length - (kind === 'invocation' ? repeats : 0)),
      suggestions,
    });
  }

  return groups;
}

const LATE_KINDS = new Set<ClassOptionKind>(['blessed-strikes', 'elemental-fury', 'hunters-prey']);

/**
 * Options that are no longer legal - a Pact of the Blade invocation kept after
 * switching to Tome, or a choice from a class this character no longer has.
 * Reported rather than silently dropped, the way skill picks are.
 */
export function reconcileClassOptions(build: Build, ctx: BuildContext): {
  build: Build;
  changes: string[];
} {
  const changes: string[] = [];
  const kept = build.classOptionIds.filter((id) => {
    const option = optionById(id, build.ruleset);
    if (!option) {
      changes.push('An option this character no longer has access to was removed.');
      return false;
    }
    if (!(option.rulesets ?? ['2014', '2024']).includes(build.ruleset)) {
      changes.push(`${option.name} is not in this ruleset, so it was dropped.`);
      return false;
    }
    // A pact kept from 2024, where it was an invocation.
    if (kindIn(option, build.ruleset) === 'pact-boon') {
      changes.push(`${option.name} is a Pact Boon in this ruleset, not an invocation, so it was dropped.`);
      return false;
    }
    if (
      (option.kind === 'divine-order' || option.kind === 'primal-order') &&
      !ctx.slices.some((s) => s.klass.id === option.classId)
    ) {
      changes.push(`${option.name} was dropped, since this character is no longer a ${option.classId}.`);
      return false;
    }
    // §243: these come at 3rd and 7th, so a level taken back takes them too.
    if (LATE_KINDS.has(option.kind) && !slotsFor(option.kind, ctx)) {
      changes.push(`${option.name} was dropped, since this character no longer has the feature it belongs to.`);
      return false;
    }
    const problems = checkOptionPrereq(option, ctx);
    if (problems.length) {
      changes.push(`${option.name} was dropped: ${problems[0].toLowerCase()}`);
      return false;
    }
    return true;
  });

  let pactBoon = build.pactBoon;
  if (pactBoon && !ctx.slices.some((s) => s.klass.id === 'warlock')) {
    changes.push('Your Pact Boon was cleared, since this character is no longer a Warlock.');
    pactBoon = undefined;
  }

  if (!changes.length) return { build, changes };
  // Dropping one can take the footing from another - Pact of the Blade, then
  // Thirsting Blade, then Devouring Blade - so look again until it settles.
  const next = { ...build, classOptionIds: kept, pactBoon };
  const settled = reconcileClassOptions(next, { ...ctx, build: next });
  return { build: settled.build, changes: [...changes, ...settled.changes] };
}

/** All options, for the data-integrity tests. */
export { CLASS_OPTIONS };
