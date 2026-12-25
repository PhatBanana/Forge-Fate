import { appendLog, currentCombatant, distanceBetween, isRunning, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { conditionsOf, hpNowIn, rulesetOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { settleCalls } from './settleCalls';
import { cannotAct } from './engine/advantage';
import { setTurnSlot } from './play';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { combatantName } from './hitPoints';
import { ABILITIES, ABILITY_NAMES } from './types';
import type { Ability } from './types';

export type MarkSpell = 'Hex' | "Hunter's Mark";
export interface Mark {
  by: string;
  on: string;
  spell: MarkSpell;
  dropped?: string;
  /** §241: Hex's, the one its caster picked. */
  ability?: Ability;
}

export function keepsSpell(roster: Roster, caster: Combatant | undefined, spell: string): boolean {
  if (caster?.kind === 'monster') return caster.concentratingOn === spell;
  return caster?.kind === 'character' &&
    roster.entries.find((entry) => entry.id === caster.rosterId)?.play.concentratingOn === spell;
}

export function markOf(roster: Roster, caster: Combatant): Mark | undefined {
  return activeEncounter(roster).marks?.find((mark) => mark.by === caster.id && keepsSpell(roster, caster, mark.spell));
}

/** The marks still working on somebody. */
export const marksOn = (roster: Roster, id: string): Mark[] => {
  const { marks, combatants } = activeEncounter(roster);
  return (marks ?? []).filter((mark) =>
    mark.on === id && !mark.dropped && keepsSpell(roster, combatants.find((c) => c.id === mark.by), mark.spell));
};

/** What Hex does to them, for a line that has just named it. */
export const hexes = (ability?: Ability): string =>
  ability ? `disadvantage on ${ABILITY_NAMES[ability]} checks` : '';

export function movingMark(view: FightView, roster: Roster, caster: Combatant): Mark | undefined {
  const encounter = activeEncounter(roster);
  if (!isRunning(encounter) || currentCombatant(encounter)?.id !== caster.id || caster.kind !== 'character') return;
  const play = roster.entries.find((entry) => entry.id === caster.rosterId)?.play;
  if (!play || play.turn.bonusAction || cannotAct(conditionsOf({ ...view, roster, encounter }, caster))) return;
  const mark = markOf(roster, caster);
  if (!mark?.dropped) return;
  if (mark.dropped === turnKeyOf(encounter) && (mark.spell === 'Hex' || rulesetOf(view, caster) === '2014')) return;
  return mark;
}

/** A fight with nobody placed has no distances to hold it to. */
export const inMarkRange = (caster: Combatant, target: Combatant): boolean =>
  !caster.at || !target.at || distanceBetween(caster.at, target.at) <= 90;

export function setMark(
  view: FightView, roster: Roster, by: string, on: string, spell: MarkSpell, move: boolean, ability?: Ability,
): Roster {
  const encounter = activeEncounter(roster);
  const caster = encounter.combatants.find((c) => c.id === by);
  const target = encounter.combatants.find((c) => c.id === on);
  if (caster?.kind !== 'character' || !target || target.id === by || !keepsSpell(roster, caster, spell) ||
      hpNowIn(view, roster, target) <= 0) return roster;
  if (move) {
    const old = movingMark(view, roster, caster);
    if (old?.spell !== spell || !inMarkRange(caster, target)) return roster;
    // The ability was picked when it was cast.
    ability = old.ability;
    const entry = roster.entries.find((e) => e.id === caster.rosterId)!;
    roster = updatePlay(roster, entry.id, setTurnSlot(entry.play, 'bonusAction', true));
  }
  return updateEncounter(roster, appendLog({
    ...encounter,
    marks: [...(encounter.marks ?? []).filter((mark) => mark.by !== by), { by, on, spell, ...(ability ? { ability } : {}) }],
  }, `${combatantName(caster, roster)} ${move ? 'moves' : 'places'} ${spell} on ${combatantName(target, roster)}${ability ? `: ${hexes(ability)}` : ''}.`));
}

export function settleMarks(view: FightView, before: Roster): Roster {
  const roster = settleCalls(view, before);
  const encounter = activeEncounter(roster);
  const marks = encounter.marks;
  if (!marks?.length) return roster;
  const next = marks.flatMap((mark) => {
    const caster = encounter.combatants.find((c) => c.id === mark.by);
    if (!keepsSpell(roster, caster, mark.spell)) return [];
    if (mark.dropped) return [mark];
    const target = encounter.combatants.find((c) => c.id === mark.on);
    return [target && hpNowIn(view, roster, target) <= 0 ? { ...mark, dropped: turnKeyOf(encounter) } : mark];
  });
  return next.length === marks.length && next.every((mark, i) => mark === marks[i])
    ? roster
    : updateEncounter(roster, { ...encounter, marks: next });
}

export function hydrateMarks(raw: unknown): Mark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((mark): mark is Mark =>
    mark && typeof mark.by === 'string' && typeof mark.on === 'string' &&
    (mark.spell === 'Hex' || mark.spell === "Hunter's Mark") &&
    (mark.dropped === undefined || typeof mark.dropped === 'string') &&
    (mark.ability === undefined || ABILITIES.includes(mark.ability)),
  );
}
