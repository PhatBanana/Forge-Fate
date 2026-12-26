import { noteDice } from './fightDice';
import { appendLog, currentCombatant, distanceBetween, isRunning, placeCombatant } from './encounter';
import type { Affliction, Combatant, HeldSpell, Square, TallyEntry } from './encounter';
import { setConditionSource, setMonsterTurnSlot, toggleMonsterCondition } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { hasFeature, wornDown } from './callFacts';
import { resourcesOf } from './sheet';
import { easeMax, resourceLeft, restoreResource, setPlayConditionSource, setTurnSlot, toggleCondition } from './play';
import { expectedTotal, parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import type { Strike } from './engine/strikes';
import { applyDefences } from './engine/defences';
import type { SpellHold } from './engine/spellEffects';
import type { Wants } from './engine/wants';
import type { Hampers, Harm } from './data/spellConditions';
import { CONDITIONS_BY_ID, INCAPACITATING } from './data/conditions';
import { sizeRank } from './engine/shove';
import { combatantName } from './hitPoints';
import { conditionsOf, defencesOf, hasNaturesWard, hpIn, hpNowIn, maxHpOf, ragingAs, rulesetOf, sizeOf, sourcesOf } from './fightFacts';
import { isMindless, rageAfterTurn } from './rage';
import type { FightView } from './fightFacts';
import { drain, landDamage } from './fightDamage';
import { rollSave, saveOddsFor } from './fightSaves';
import { canSeeFrom } from './fightSight';
import type { SightContext } from './engine/sight';
import { inZone } from './zones';
import { ABILITY_NAMES } from './types';
import { zoneConditionOf } from './data/zoneConditions';

/**
 * §167: a condition a spell put on somebody, and everything that takes it off.
 *
 * The condition itself goes where conditions have always lived, so every rule
 * that reads one already works. What is new is the *reason* for it, kept on
 * the fight: whose spell, against what DC, when they save again and what ends
 * it early. Without that, Hold Person was a tag somebody had to remember to
 * remove.
 *
 * Three things can end one. A turn's edge (`turnEdge`): a clock runs out or a
 * save is made. And after any write at all (`settleAfflictions`): the caster
 * stopped concentrating, or the creature was hurt. The second compares the
 * roster before with the roster after instead of asking every door that deals
 * damage to report in, so a hit point typed by hand counts too. It counts hits
 * from the tally, because hit points alone cannot see two blows in one write,
 * or a blow and the healing that covered it.
 *
 * Removing the condition by hand is always allowed, and forgets the reason.
 */

const says = (id: string) => (CONDITIONS_BY_ID[id]?.name ?? id).toLowerCase();
export const listed = (ids: string[]) => ids.map(says).join(' and ');
/** §213: what it costs them besides conditions, one phrase each. */
export const hampersOf = (a: Hampers): string[] => [
  ...(a.halfSpeed ? ['speed halved'] : []),
  ...(a.acPenalty ? [`−${a.acPenalty} AC`] : []),
  ...(a.dexPenalty ? [`−${a.dexPenalty} to Dexterity saves`] : []),
  ...(a.noReactions ? ['no reactions'] : []),
  ...(a.badSaves ? [`disadvantage on ${a.badSaves.map((x) => ABILITY_NAMES[x]).join(' and ')} saves`] : []),
  ...(a.badChecks ? [`disadvantage on ${a.badChecks === 'all' ? 'ability' : a.badChecks.map((x) => ABILITY_NAMES[x]).join(' and ')} checks`] : []),
  ...(a.slower ? [`speed −${a.slower} ft`] : []),
  ...(a.sapped ? ['disadvantage on the next attack roll'] : []),
  ...(a.exposed ? ['the next attack roll at them by the same attacker has advantage'] : []),
  ...(a.oneKind ? ['an action or a bonus action, not both'] : []),
  ...(a.oneThing ? ['a move, an action or a bonus action, and only one of them'] : []),
  ...(a.oneAttack ? ['one attack a turn'] : []),
  ...(a.fumbles ? ['a spell with gestures fails 1 time in 4'] : []),
  ...(a.delays ? ['a spell of 1 action waits a turn on a d20 of 11 or more'] : []),
  ...(a.hasted === true ? ['speed doubled', 'advantage on Dexterity saves', 'one more action for an attack, a Dash, a Disengage or a Hide'] : []),
  ...(a.hasted === 'over' ? ['cannot move or act until their next turn ends'] : []),
  ...(a.d4 ? [`${a.d4 > 0 ? '+' : '−'}1d4 on attack rolls and saves`] : []),
  ...(a.acBonus ? [`+${a.acBonus} AC`] : []),
  ...(a.acBase ? [`AC ${a.acBase} + Dexterity without armor`] : []),
  ...(a.lit ? ['attacks at them have advantage, and being invisible does not help'] : []),
  ...(a.fleeting ? ['ends if they attack or cast a spell'] : []),
  ...(a.daily ? [`a long rest ${a.daily.noRest ? 'does them no good, and ' : ''}takes ${a.daily.dice} off their hit point maximum${a.daily.save ? ' on a failed save' : ''}`] : []),
  ...(a.also ? [a.also] : []),
];
/** §210: what to call it, when it is no condition anybody has a name for. */
export const stateOf = (a: Hampers & Pick<Affliction, 'conditions' | 'douse' | 'needs' | 'noHeal' | 'within' | 'attached'>): string =>
  a.attached ? ['clung to', ...a.conditions].join(', ') :
  a.within ? `${a.within.cube ? 'engulfed' : 'swallowed'}${a.conditions.length ? `, ${listed(a.conditions)}` : ''}` : a.conditions.length ? listed(a.conditions) : a.needs ? listed(a.needs) : a.douse ? 'burning' : a.noHeal || a.badSaves || a.badChecks ? 'cursed' : a.daily ? 'diseased'
    : a.halfSpeed || a.slower ? 'slowed' : a.sapped ? 'sapped' : a.exposed ? 'vexed' : a.oneThing ? 'dazed' : a.noReactions ? 'unable to react' : a.acPenalty ? `at −${a.acPenalty} AC`
      : a.hasted ? (a.hasted === true ? 'hasted' : 'worn out') : a.d4 ? (a.d4 > 0 ? 'blessed' : 'baned') : a.lit ? 'outlined in light' : a.acBonus ? 'shielded' : a.acBase ? 'in magical armor' : '';

const say = (roster: Roster, line: string): Roster =>
  updateEncounter(roster, appendLog(activeEncounter(roster), line));

/** The view with its two stores moved on to the roster being built. */
export const now = (view: FightView, roster: Roster): FightView => ({
  ...view,
  roster,
  encounter: activeEncounter(roster),
});

const find = (roster: Roster, id: string) =>
  activeEncounter(roster).combatants.find((c) => c.id === id);

const withAfflictions = (roster: Roster, next: Affliction[]): Roster =>
  updateEncounter(roster, { ...activeEncounter(roster), afflictions: next.length ? next : undefined });

const afflictionsIn = (roster: Roster): Affliction[] => activeEncounter(roster).afflictions ?? [];

/** On or off, in whichever store owns it, with who caused it. */
function setCondition(view: FightView, roster: Roster, c: Combatant, id: string, by: string | undefined): Roster {
  const on = by !== undefined;
  const has = conditionsOf(now(view, roster), c).includes(id);
  if (c.kind === 'monster') {
    const enc = activeEncounter(roster);
    return updateEncounter(
      roster,
      setConditionSource(has === on ? enc : toggleMonsterCondition(enc, c.id, id), c.id, id, by),
    );
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!entry) return roster;
  return updatePlay(
    roster,
    entry.id,
    setPlayConditionSource(has === on ? entry.play : toggleCondition(entry.play, id), id, by),
  );
}

/** Why a spell does nothing to this one, before any die is rolled. */
export function sparedBy(view: FightView, c: Combatant, hold: SpellHold): string | null {
  // §210: nothing to be immune to but the harm itself.
  if (!hold.conditions.length && hold.harms && defencesOf(view, c).immune?.includes(hold.harms.type)) return `immune to ${hold.harms.type}`;
  if (hold.upTo && sizeRank(sizeOf(view, c)) > sizeRank(hold.upTo)) return `too big to be ${hold.attached ? 'clung to' : hold.within ? (hold.within.cube ? 'engulfed' : 'swallowed') : listed(hold.conditions)}`;
  // §262: it holds on to what cannot be blinded all the same.
  if (hold.attached) return null;
  if (c.kind === 'character') {
    if (hold.only && !hold.only.includes('humanoid')) return `not a ${hold.only}`;
    // Every species in either edition is a humanoid.
    const race = view.buildOf(c.rosterId)?.race;
    const elf = /^elf\b/.test(race?.id ?? '');
    if (elf && hold.spares?.includes('elf')) return 'elves are unaffected';
    const awake = elf || race?.traits.some((t) => /immune to magical sleep|no need to [^.]*sleep/.test(t.text));
    if (hold.sleepless && awake) return 'does not sleep';
    return !hold.conditions.length || landing(view, c, hold).length ? null : `immune to being ${listed(hold.conditions.slice(0, 1))}`;
  }
  const monster = view.monsterById(c.monsterId);
  if (!monster) return null;
  const type = monster.type.toLowerCase();
  if (hold.only && !hold.only.split(' or ').some((one) => type.includes(one))) return `not a ${hold.only}`;
  const spared = hold.spares?.find((t) => `${type} ${monster.subtype ?? ''}`.toLowerCase().includes(t));
  if (spared) return `${spared === 'undead' ? spared : spared === 'elf' ? 'elves' : `${spared}s`} are unaffected`;
  // §200: the 2024 blocks do not say which fiends are demons.
  if (hold.spares?.includes('demon') && type.includes('fiend') && !monster.subtype) {
    return 'a demon is unaffected, and whether this is one is yours to say';
  }
  if (hold.mindless !== undefined && monster.scores.int <= hold.mindless) return 'too mindless';
  if (hold.clever !== undefined && monster.scores.int >= hold.clever) return 'too clever';
  const awake =
    monster.conditionImmunities.includes('exhaustion') ||
    monster.traits.some((t) => /magic can['’]t put .* to sleep/i.test(t.desc));
  if (hold.sleepless && awake) return 'does not sleep';
  return !hold.conditions.length || landing(view, c, hold).length ? null : `immune to being ${listed(hold.conditions.slice(0, 1))}`;
}

/** Which of its conditions can land on this one at all. */
export function landing(view: FightView, c: Combatant, hold: Pick<SpellHold, 'conditions' | 'together' | 'leans'>): string[] {
  const { leans } = hold;
  if (leans) {
    // §258: nobody who cannot be frightened is paralyzed with fear.
    const ids = landing(view, c, { conditions: hold.conditions });
    return ids.includes(leans.on) ? ids : ids.filter((id) => !leans.ids.includes(id));
  }
  if (c.kind !== 'monster') {
    const ctx = ragingAs(view, c);
    const play = view.roster.entries.find((e) => e.id === c.rosterId)?.play;
    const immune = new Set<string>();
    // §183: neither edition's Mindless Rage lets these two in.
    if (ctx && play && isMindless(ctx, play)) {
      immune.add('charmed');
      immune.add('frightened');
    }
    if (hasNaturesWard(view, c) || hasFeature(view, c, 'Immune')) immune.add('poisoned');
    if (hold.together && immune.has(hold.conditions[0])) return [];
    return hold.conditions.filter((id) => !immune.has(id));
  }
  const immune = view.monsterById(c.monsterId)?.conditionImmunities ?? [];
  if (hold.together && immune.includes(hold.conditions[0])) return [];
  return hold.conditions.filter((id) => !immune.includes(id));
}

const shakenKey = (on: string, by: string, label: string) => `${on}:${by}:${label}`;

/** §200: they have got over this one, for good. */
export function shakeOff(roster: Roster, on: string, by: string, label: string): Roster {
  const enc = activeEncounter(roster);
  const key = shakenKey(on, by, label);
  return enc.shaken?.includes(key) ? roster : updateEncounter(roster, { ...enc, shaken: [...(enc.shaken ?? []), key] });
}

/** Whether they are done with this one for the day, and with its dice too (§207). */
export const isShaken = (view: FightView, on: string, by: string, label: string, hold: SpellHold | undefined): boolean =>
  !!hold?.once && !!view.encounter.shaken?.includes(shakenKey(on, by, label));

/**
 * §258: why this one cannot be the target yet, or null when it can. A creature
 * may always let a vampire or an incubus have its way, so nobody is refused
 * for that, but `planning` does not count on it.
 */
export function lacks(view: FightView, target: Combatant, by: string | undefined, wants: Wants | undefined, planning = false): string | null {
  if (!wants) return null;
  const has = conditionsOf(view, target);
  const down = target.kind === 'character' && hpNowIn(view, view.roster, target) <= 0;
  const is = (id: string) =>
    has.includes(id) || (id === 'incapacitated' && (down || has.some((one) => INCAPACITATING.includes(one)))) ||
    (id === 'prone' && (down || has.includes('unconscious')));
  if (wants.any.some(is)) return null;
  const from = sourcesOf(view, target);
  if (wants.mine.some((id) => has.includes(id) && (!from[id] || from[id] === by))) return null;
  if (wants.willing && !planning) return null;
  const holder = by ? find(view.roster, by) : undefined;
  const mine = wants.mine.length ? `${wants.mine.join(' or ')} by ${holder ? combatantName(holder, view.roster) : 'it'}` : '';
  return `not ${[wants.any.join(' or '), mine].filter(Boolean).join(', or ')}`;
}

/** §262: whoever this monster is attached to. */
export const clingsTo = (view: Pick<FightView, 'encounter'>, by: string): string | undefined =>
  view.encounter.afflictions?.find((a) => a.attached && a.by === by)?.on;

const grips = (view: FightView, by: string): boolean =>
  view.encounter.combatants.some((c) => conditionsOf(view, c).includes('grappled') && sourcesOf(view, c).grappled === by);

/** §262: whether it stays where it is, having somebody it will not let go of. */
export const staysOn = (view: FightView, by: string, strikes: readonly Strike[]): boolean =>
  clingsTo(view, by) !== undefined || (strikes.some((s) => s.inflicts?.hold.alone) && grips(view, by));

/** §262: why this strike cannot be aimed at them: what it wants of them
    (`lacks`), or that whoever swings has its arms full. */
export function refusal(view: FightView, target: Combatant, by: string | undefined, strike: Strike, planning = false): string | null {
  const unmet = lacks(view, target, by, strike.wants, planning);
  const hold = strike.inflicts?.hold;
  if (unmet || !by || !hold) return unmet;
  const on = hold.attached && clingsTo(view, by);
  if (on && on !== target.id) return 'not who it is attached to';
  return hold.alone && grips(view, by) ? 'out of reach of it while it is smothering somebody' : null;
}

/** §200: why a monster's condition has nothing to add to what has already happened. */
export function heldBack(
  view: FightView,
  c: Combatant,
  { by, label, hold }: { by: string; label: string; hold: SpellHold },
): string | null {
  if (isShaken(view, c.id, by, label, hold)) return `has shaken off ${label}`;
  const has = conditionsOf(view, c);
  const own = view.encounter.afflictions?.find((a) => a.on === c.id && a.by === by && a.label === label);
  // §255: poisoned, and a second arrow may still put them to sleep. Asleep, and
  // the arrow itself wakes them, so what it carries is asked for again.
  const deeper = hold.badly && (hold.badly.onDamage === 'ends' || !hold.badly.conditions.every((id) => has.includes(id)));
  if (own && !deeper) return `already ${stateOf(own)}`;
  if (hold.attached) return (clingsTo(view, by) ?? c.id) === c.id ? null : 'not who it is attached to';
  // Whoever lit it, it is one fire.
  if (hold.douse && view.encounter.afflictions?.some((a) => a.on === c.id && a.douse)) return 'already burning';
  if (hold.conditions.length && hold.conditions.every((id) => id === 'prone' && has.includes(id))) return 'already prone';
  // §239: what it does to somebody already in its grip, and how many it has room for.
  // §258: a grapple put on by hand says nobody's name, and will do, as in `lacks`.
  if (hold.gripped && !(has.includes('grappled') && (sourcesOf(view, c).grappled ?? by) === by)) {
    const holder = find(view.roster, by);
    return `not grappled by ${holder ? combatantName(holder, view.roster) : 'it'}`;
  }
  if (hold.gripped || hold.within) {
    const inside = view.encounter.afflictions?.filter((a) => a.by === by && a.label === label).length ?? 0;
    return hold.holds !== undefined && inside >= hold.holds ? 'there is no room for another' : null;
  }
  if (hold.conditions[0] !== 'grappled') return null;
  if (has.includes('grappled')) return 'already grappled';
  // Off the map the screen lets go of a grapple as fast as it is made.
  if (!c.at || !find(view.roster, by)?.at) return 'off the map, so the grapple is yours to keep';
  const holding = view.encounter.combatants.filter(
    (x) => conditionsOf(view, x).includes('grappled') && sourcesOf(view, x).grappled === by,
  ).length;
  return hold.holds !== undefined && holding >= hold.holds ? 'there is no grip free to grapple with' : null;
}

/** `grappled and restrained (escape DC 14)`, `slowed (speed halved, no reactions)`. */
export const landedAs = (hold: SpellHold, landed: string[]) => {
  const hampers = hampersOf(hold);
  return `${stateOf({ ...hold, conditions: landed })}${hold.escape && landed.includes('grappled') ? ` (escape DC ${hold.escape})` : ''}${
    hampers.length ? ` (${hampers.join(', ')})` : ''}`;
};

/** Whether a creature type has a harder time of it: undead, against sunlight. */
export function weakTo(view: FightView, c: Combatant, hold: SpellHold | undefined): boolean {
  const type = c.kind === 'monster' ? view.monsterById(c.monsterId)?.type.toLowerCase() : undefined;
  return !!type && !!hold?.weak?.some((t) => type.includes(t));
}

/** §258: a monster's own ability can be concentrated on, as a harpy's song is.
    A spell's caster has begun already, by the time it lands. */
export function concentrateOn(roster: Roster, id: string, label: string): Roster {
  const caster = find(roster, id);
  if (caster?.kind !== 'monster' || caster.concentratingOn === label) return roster;
  const out = caster.concentratingOn ? dropConcentration(roster, caster) : roster;
  const enc = activeEncounter(out);
  return updateEncounter(out, {
    ...enc, combatants: enc.combatants.map((c) => (c.id === id && c.kind === 'monster' ? { ...c, concentratingOn: label } : c)),
  });
}

/** Whatever they were concentrating on, gone and said so. */
export function dropConcentration(roster: Roster, c: Combatant): Roster {
  if (c.kind === 'monster') {
    const enc = activeEncounter(roster);
    const held = enc.combatants.find((one) => one.id === c.id);
    if (held?.kind !== 'monster' || !held.concentratingOn) return roster;
    const combatants = enc.combatants.map((one) => (one === held ? { ...held, concentratingOn: '' } : one));
    return say(updateEncounter(roster, { ...enc, combatants }), `${held.label} loses concentration on ${held.concentratingOn}.`);
  }
  const entry = c.kind === 'character' ? roster.entries.find((e) => e.id === c.rosterId) : undefined;
  const lost = entry?.play.concentratingOn;
  if (!entry || !lost) return roster;
  return say(
    updatePlay(roster, entry.id, { ...entry.play, concentratingOn: undefined }),
    `${combatantName(c, roster)} loses concentration on ${lost}.`,
  );
}

/** Put them on, and whatever being incapacitated costs a caster. */
function applyConditions(view: FightView, roster: Roster, c: Combatant, ids: string[], by: string): Roster {
  const out = ids.reduce((r, id) => setCondition(view, r, c, id, by), roster);
  return ids.some((id) => INCAPACITATING.includes(id)) ? dropConcentration(out, c) : out;
}

/**
 * A save has been failed: the conditions go on, and the reason is written down.
 *
 * Prone is put on and let go of. Nothing about a spell ending stands anybody
 * up, so there is nothing to keep.
 */
export function afflict(
  view: FightView,
  roster: Roster,
  target: Combatant,
  { by, label, dc, spell, hold, zone, noAction, untilTurnEnd, hangsOn }: {
    by: string; label: string; dc: number; spell: boolean; hold: SpellHold;
    zone?: Affliction['zone']; noAction?: Affliction['noAction']; untilTurnEnd?: true;
    /** §255: conditions this goes with, though it has some of its own. */
    hangsOn?: string[];
  },
): { roster: Roster; landed: string[] } {
  const landed = landing(view, target, hold);
  const goesOn = hold.harms || hold.noHeal || hold.halfSpeed || hold.acPenalty || hold.dexPenalty || hold.noReactions ||
    hold.badSaves || hold.badChecks || hold.slower || hold.sapped || hold.exposed || hold.oneKind || hold.oneThing || hold.oneAttack || hold.fumbles || hold.delays ||
    hold.d4 || hold.acBonus || hold.acBase || hold.lit || hold.hasted || hold.daily || hold.attached;
  const onlyRider = hold.attached || (!hold.conditions.length && (hold.rooted || noAction || goesOn));
  if (!landed.length && !onlyRider) return { roster, landed };
  const had = conditionsOf(now(view, roster), target);
  let out = applyConditions(view, roster, target, landed, by);
  // What they already had from something else is not this spell's to take off.
  // Unless another spell is what put it there: then both hold it, and it goes
  // when the last of them does.
  const spells = afflictionsIn(roster).filter((a) => a.on === target.id).flatMap((a) => a.conditions);
  // §239: a grip it had already is part of this now.
  const mine = landed.filter((id) => id !== 'prone' && (!had.includes(id) || spells.includes(id) || (hold.gripped && id === 'grappled')));
  // A timed rider can still apply when the condition was already present.
  if (!mine.length && !onlyRider && !noAction && !goesOn) return { roster: out, landed };
  const needs = hangsOn ?? (goesOn && !hold.attached && !mine.length ? landed.filter((id) => id !== 'prone') : []);

  const enc = activeEncounter(out);
  const casterUp = currentCombatant(enc)?.id === by;
  const clock = hold.theirs === 'start'
    ? { at: 'start' as const, left: 1, theirs: true as const }
    : hold.theirs
    ? { at: 'end' as const, left: currentCombatant(enc)?.id === target.id ? 2 : 1, theirs: true as const }
    : hold.lasts === 'your next turn starts'
      ? { at: 'start' as const, left: 1 }
      : hold.lasts === 'your next turn ends'
        ? { at: 'end' as const, left: casterUp ? 2 : 1 }
        : hold.rounds
          ? { at: 'start' as const, left: hold.rounds }
          : undefined;
  const made: Affliction = {
    id: `aff${enc.nextSeq}`,
    on: target.id,
    by,
    label,
    conditions: mine,
    save: { ability: hold.save, dc: hold.tearDc ?? dc, spell },
    passes: 0,
    fails: 0,
    ...(hold.repeat && (!hold.leans || landed.includes(hold.leans.on)) ? { repeat: hold.repeat } : {}),
    ...(hold.repeatOutOfSight ? { repeatOutOfSight: true as const } : {}),
    ...(hold.repeatInSight ? { repeatInSight: true as const } : {}),
    ...(hold.sticky ? { sticky: true as const } : {}),
    ...(zone ? { zone } : {}),
    ...(noAction ? { noAction } : {}),
    ...(hold.hurts ? { hurts: { dice: hold.hurts.dice, type: hold.hurts.type } } : {}),
    ...(hold.need ? { need: hold.need } : {}),
    ...(hold.worsens ? { worsens: hold.worsens } : {}),
    ...(hold.onDamage ? { onDamage: hold.onDamage } : {}),
    ...(hold.together ? { together: true as const } : {}),
    ...(hold.rooted ? { rooted: true as const } : {}),
    ...(hold.brittle ? { brittle: true as const } : {}),
    ...(hold.tear ? { tear: hold.tear } : {}),
    ...(hold.web ? { web: hold.web } : {}),
    ...(hold.harms ? { harms: hold.harms } : {}),
    ...(hold.within ? { within: hold.within } : {}),
    ...(hold.noHeal ? { noHeal: true as const } : {}),
    ...(needs.length ? { needs } : {}),
    ...(hold.halfSpeed ? { halfSpeed: true as const } : {}),
    ...(hold.acPenalty ? { acPenalty: hold.acPenalty } : {}),
    ...(hold.dexPenalty ? { dexPenalty: hold.dexPenalty } : {}),
    ...(hold.noReactions ? { noReactions: true as const } : {}),
    ...(hold.badSaves ? { badSaves: hold.badSaves } : {}),
    ...(hold.badChecks ? { badChecks: hold.badChecks } : {}),
    ...(hold.slower ? { slower: hold.slower } : {}),
    ...(hold.sapped ? { sapped: true as const } : {}),
    ...(hold.exposed ? { exposed: true as const } : {}),
    ...(hold.oneKind ? { oneKind: true as const } : {}),
    ...(hold.oneThing ? { oneThing: true as const } : {}),
    ...(hold.oneAttack ? { oneAttack: true as const } : {}),
    ...(hold.fumbles ? { fumbles: true as const } : {}),
    ...(hold.delays ? { delays: true as const } : {}),
    ...(hold.d4 ? { d4: hold.d4 } : {}),
    ...(hold.acBonus ? { acBonus: hold.acBonus } : {}),
    ...(hold.acBase ? { acBase: hold.acBase } : {}),
    ...(hold.hasted ? { hasted: hold.hasted } : {}),
    ...(hold.lit ? { lit: true as const } : {}),
    ...(hold.fleeting ? { fleeting: true as const } : {}),
    ...(hold.daily ? { daily: hold.daily } : {}),
    ...(hold.also ? { also: hold.also } : {}),
    ...(hold.douse ? { douse: hold.douse } : {}),
    ...(hold.lasting ? { lasting: true as const } : {}),
    ...(hold.concentration ? { concentration: true as const } : {}),
    ...(untilTurnEnd ? { clock: { at: 'end' as const, left: 1 } } : clock ? { clock } : {}),
    ...(hold.escape ? { escape: hold.escape } : {}),
    ...(hold.after ? { after: hold.after } : {}),
    ...(hold.once === 'over' ? { once: true as const } : {}),
    ...(hold.notOwn ? { notOwn: true as const } : {}),
    ...(hold.day ? { day: true as const } : {}),
    ...(hold.holder ? { holder: hold.holder } : {}),
    ...(hold.leans && landed.includes(hold.leans.on) ? { leans: hold.leans } : {}),
    ...(hold.attached ? { attached: true as const } : {}),
  };
  out = updateEncounter(out, { ...enc, nextSeq: enc.nextSeq + 1 });
  // §249: nobody concentrates on Mage Armor, so a second one takes the first one's place here.
  const kept = afflictionsIn(out).filter((a) => !(hold.boon && !hold.concentration && a.on === target.id && a.label === label));
  out = withAfflictions(out, [...kept, made]);
  return { roster: hold.within ? ungrip(view, out, target) : out, landed };
}

/**
 * §255: a save failed, and maybe failed badly.
 *
 * What failing by five brings is an affliction of its own beside the first. So
 * a blow can wake somebody and leave them poisoned, and whoever cures the
 * poison has woken them too. `total` is null where nothing was rolled.
 */
export function afflictFor(
  view: FightView, roster: Roster, target: Combatant,
  how: { by: string; label: string; dc: number; spell: boolean; hold: SpellHold },
  total: number | null, rng: Rng,
): { roster: Roster; landed: string[] } {
  const { by, label, dc, spell, hold } = how;
  const { badly } = hold;
  if (!badly) return afflict(view, roster, target, how);
  const bad = total !== null && (badly.under !== undefined ? total <= badly.under : dc - total >= (badly.by ?? 5));
  const minutes = bad && badly.minutes ? parseNotation(badly.minutes) : null;
  const longer = minutes ? rollNotation(minutes, rng).total * 10 : badly.rounds;
  const runs = bad && longer ? { rounds: longer, lasts: undefined, theirs: undefined } : {};
  const before = afflictionsIn(roster).filter((a) => a.on === target.id && a.by === by && a.label === label);
  const first = afflict(view, roster, target, { ...how, hold: { ...hold, ...runs } });
  let out = first.roster;
  let landed = first.landed;
  if (bad && (landed.length || badly.alone)) {
    const { rounds, lasts, theirs, save } = { ...hold, ...runs };
    const worse = afflict(now(view, out), out, target, {
      by, label, dc, spell,
      hold: { conditions: badly.conditions, save, concentration: false, rounds, lasts, theirs, onDamage: badly.onDamage },
      ...(badly.alone ? {} : { hangsOn: hold.conditions }),
    });
    out = worse.roster;
    landed = [...landed, ...worse.landed];
  }
  // A second dose is one poison still, and runs for the longer of the two.
  const old = new Set(before.map((a) => a.id));
  const fresh = afflictionsIn(out).filter((a) => a.on === target.id && a.by === by && a.label === label && !old.has(a.id));
  if (!before.length || !fresh.length) return { roster: out, landed };
  const left = (all: Affliction[]) => Math.max(...all.map((a) => a.clock?.left ?? Infinity));
  // A sleep it does not bring this time is not taken over. The blow may wake
  // them from it, and that is settled with the damage.
  const mild = new Set(fresh.flatMap((a) => a.conditions));
  const replaced = before.filter((a) => bad || a.conditions.every((id) => mild.has(id)));
  const drop = new Set((bad || left(fresh) >= left(replaced) ? replaced : fresh).map((a) => a.id));
  return { roster: withAfflictions(out, afflictionsIn(out).filter((a) => !drop.has(a.id))), landed };
}

/** §239: swallowed, so nobody has hold of them any more. §250: or gone from
    between the hands. */
export function ungrip(view: FightView, roster: Roster, c: Combatant): Roster {
  const grips = afflictionsIn(roster).filter((a) => a.on === c.id && a.conditions.includes('grappled'));
  const rest = afflictionsIn(roster).filter((a) => !grips.includes(a));
  const off = new Set(['grappled', ...grips.flatMap((a) => a.conditions)]);
  let out = withAfflictions(roster, rest);
  for (const id of off) {
    const other = rest.find((a) => a.on === c.id && a.conditions.includes(id));
    if (other || conditionsOf(now(view, out), c).includes(id)) out = setCondition(view, out, c, id, other?.by);
  }
  return out;
}

/** §251: worn out, so there is no action in this turn, and no swing left of one. */
function spendTurn(roster: Roster, id: string): Roster {
  const c = find(roster, id);
  if (c?.kind === 'monster') {
    return updateEncounter(roster, setMonsterTurnSlot(setMonsterTurnSlot(activeEncounter(roster), id, 'actionSpent'), id, 'bonusActionSpent'));
  }
  const entry = c?.kind === 'character' && roster.entries.find((e) => e.id === c.rosterId);
  if (!entry) return roster;
  const { turn } = entry.play;
  return updatePlay(roster, entry.id, { ...entry.play, turn: { ...turn, action: true, bonusAction: true, swings: 0, nicked: true } });
}

/** §251: Haste leaves, and takes their next turn with it. 2024 calls that
    incapacitated. 2014 only says they cannot move or act, so a reaction and
    their concentration are still theirs. */
function wearOut(view: FightView, roster: Roster, a: Affliction): Roster {
  const c = find(roster, a.on);
  const enc = activeEncounter(roster);
  if (!c || !isRunning(enc) || isDead(view, roster, c) || enc.afflictions?.some((x) => x.on === a.on && x.hasted)) return roster;
  const old = rulesetOf(view, c) === '2014';
  const out = afflict(view, roster, c, {
    by: c.id, label: a.label, dc: 0, spell: true, ...(old ? { noAction: 'both' as const } : {}),
    hold: { save: a.save.ability, conditions: old ? [] : ['incapacitated'], concentration: false, rooted: true, hasted: 'over', theirs: true },
  }).roster;
  const then = say(out, `${combatantName(c, out)} is worn out, and cannot move or act until their next turn ends.`);
  return currentCombatant(enc)?.id === c.id ? spendTurn(then, c.id) : then;
}

/** It ends: off come the conditions, unless another spell is holding them on. */
export function end(view: FightView, roster: Roster, a: Affliction, why: string): Roster {
  const out = lift(view, roster, a, why);
  return a.hasted === true ? wearOut(view, out, a) : out;
}

/** §254: what a disease took off their maximum, once they are rid of it. */
function easeOff(view: FightView, roster: Roster, a: Affliction): Roster {
  const { took, back } = a.daily ?? {};
  const c = took && back ? find(roster, a.on) : undefined;
  const entry = c?.kind === 'character' ? roster.entries.find((e) => e.id === c.rosterId) : undefined;
  // Nobody comes back from the dead by being cured.
  if (!took || !back || !c || !entry || entry.play.deathSaves.failures >= 3) return roster;
  const out = updatePlay(roster, entry.id, easeMax(entry.play, took, maxHpOf(view)(entry.id), back));
  return back === 'over' ? say(out, `${combatantName(c, out)} — ${took} back on their hit point maximum.`) : out;
}

/**
 * §254: a day gone by, which here is a long rest: every curse and disease on
 * them has its due. It is asked after the rest, so what it takes stays taken.
 */
export function dayPasses(view: FightView, roster: Roster, on: string, rng: Rng): Roster {
  // §258: and what was only ever for a day is over.
  const rested = afflictionsIn(roster).filter((a) => a.on === on && a.day).reduce((out, a) => end(view, out, a, 'a day has gone by'), roster);
  return afflictionsIn(rested).filter((a) => a.on === on && a.daily).reduce((out, a) => {
    const c = find(out, on);
    const { dice, save } = a.daily!;
    if (c?.kind !== 'character') return out;
    const lost = () => out.entries.find((e) => e.id === c.rosterId)?.play.maxLost ?? 0;
    if (save) {
      const odds = saveOddsFor(now(view, out), out, c, save.ability, { spell: false, against: a.conditions, by: a.by });
      if (!odds) return out;
      const rolled = rollSave(odds, save.ability, save.dc, rng);
      out = say(out, `${combatantName(c, out)} — ${rolled.text} against ${a.label}.`);
      if (rolled.pass) return save.cures ? end(view, out, a, 'the save is made') : out;
    }
    const parsed = parseNotation(dice);
    if (!parsed) return out;
    const roll = rollNotation(parsed, rng);
    const before = lost();
    out = drain(now(view, out), out, c, a.by, roll.total, { lasting: true });
    const took = (a.daily!.took ?? 0) + lost() - before;
    return withAfflictions(out, afflictionsIn(out).map((x) => (x.id === a.id ? { ...x, daily: { ...a.daily!, took } } : x)));
  }, rested);
}

function lift(view: FightView, roster: Roster, a: Affliction, why: string): Roster {
  const rest = afflictionsIn(roster).filter((x) => x.id !== a.id);
  let out = easeOff(view, withAfflictions(roster, rest), a);
  if (a.once) out = shakeOff(out, a.on, a.by, a.label);
  const c = find(out, a.on);
  if (!c) return out;
  const off: string[] = [];
  for (const id of a.conditions) {
    const other = rest.find((x) => x.on === a.on && x.conditions.includes(id));
    out = setCondition(view, out, c, id, other?.by);
    if (!other) off.push(id);
  }
  const name = combatantName(c, out);
  if (a.within) {
    // §239: back out where the monster is, and on the ground.
    if (!a.within.cube) out = applyConditions(view, out, c, landing(now(view, out), c, { conditions: ['prone'] }), a.by);
    const holder = find(out, a.by);
    return say(out, `${name} is out of ${holder ? combatantName(holder, out) : 'it'}${a.within.cube ? '' : ', prone'} — ${why}.`);
  }
  if (a.attached) {
    const holder = find(out, a.by);
    return say(out, `${holder ? combatantName(holder, out) : a.label} is off ${name}${off.length ? `, who is no longer ${listed(off)}` : ''} — ${why}.`);
  }
  if (a.needs && !a.conditions.length) return say(out, `${a.label} lets go of ${name}, still ${listed(a.needs)} — ${why}.`);
  if (!a.conditions.length && stateOf(a)) return say(out, `${name} is no longer ${stateOf(a)} — ${a.label}, ${why}.`);
  if (!a.conditions.length) return say(out, `${a.label} lets go of ${name} — ${why}.`);
  return say(
    out,
    off.length
      ? `${name} is no longer ${listed(off)} — ${a.label}, ${why}.`
      : `${a.label} lets go of ${name}, still ${listed(a.conditions)} — ${why}.`,
  );
}

export const waitingOn = (roster: Roster, c: Combatant): HeldSpell | undefined =>
  c.kind === 'monster' ? c.held : roster.entries.find((e) => e.id === c.rosterId)?.play.held;

/** §245: the spell a 2014 Slow has put off, or none. */
export function setHeld(roster: Roster, id: string, held: HeldSpell | undefined): Roster {
  const c = find(roster, id);
  if (!c || waitingOn(roster, c) === held) return roster;
  if (c.kind === 'character') return updatePlay(roster, c.rosterId, { ...roster.entries.find((e) => e.id === c.rosterId)!.play, held });
  const enc = activeEncounter(roster);
  return updateEncounter(roster, { ...enc, combatants: enc.combatants.map((one) => (one === c ? { ...c, held } : one)) });
}

/** Their turn has come, so it can be finished. Or gone, so it cannot. */
function heldAtEdge(roster: Roster, id: string, edge: 'start' | 'end'): Roster {
  const c = find(roster, id);
  const held = c && waitingOn(roster, c);
  if (!held) return roster;
  if (edge === 'start') return setHeld(roster, id, { ...held, ready: true });
  if (!held.ready) return roster;
  return say(setHeld(roster, id, undefined), `${combatantName(c, roster)} never finished ${held.name}, and it is lost.`);
}

/**
 * §214: the clocks stop with the rounds, so what had a minute or less to run is
 * over with the fight, or it would be waiting at the start of the next one.
 * Concentration is the caster's to drop, and what turns to stone stays the DM's.
 */
export const fightOver = (view: FightView, roster: Roster): Roster =>
  activeEncounter(roster).combatants.reduce((out, c) => setHeld(out, c.id, undefined), afflictionsIn(roster)
    .filter((a) => a.clock && a.clock.left <= 10 && !a.concentration && !a.lasting)
    .reduce((out, a) => end(view, out, a, 'the fight is over'), roster));

/** §253: a Poisoner of 7th's, on somebody below half. */
function deepens(view: FightView, roster: Roster, a: Affliction, c: Combatant): boolean {
  const by = a.label === 'Coat the Blade' && find(roster, a.by);
  const hp = by && hasFeature(view, by, 'Deepening') && hpIn(now(view, roster), roster, c);
  return !!hp && hp.now * 2 < hp.max;
}

/** §253: an Adept of 18th with no psi dice at all has half of them back as their turn starts. */
function bottomless(view: FightView, roster: Roster, id: string): Roster {
  const c = find(roster, id);
  if (c?.kind !== 'character' || !hasFeature(view, c, 'Bottomless') || hpNowIn(view, roster, c) <= 0) return roster;
  const play = roster.entries.find((e) => e.id === c.rosterId)?.play;
  const pool = resourcesOf(view.buildOf(c.rosterId)!).find((r) => r.resource.id === 'psi-dice');
  if (!play || !pool || resourceLeft(play, pool.key, pool.max) > 0) return roster;
  const back = Math.ceil(pool.max / 2);
  return say(updatePlay(roster, c.rosterId, restoreResource(play, pool.key, back)), `${combatantName(c, roster)} — Bottomless: ${back} psi dice back.`);
}

/** Another save against it, and whatever that settles. */
function saveAgain(view: FightView, roster: Roster, a: Affliction, rng: Rng, advantage = false, down?: string): Roster {
  const c = find(roster, a.on);
  const odds =
    c &&
    saveOddsFor(now(view, roster), roster, c, a.save.ability, {
      spell: a.save.spell,
      against: a.conditions,
      ...(advantage ? { up: 'just hurt' } : {}),
      ...(deepens(view, roster, a, c) ? { down: 'Deepening' } : down ? { down } : {}),
      by: a.by,
    });
  if (!c || !odds) return roster;
  const save = rollSave(odds, a.save.ability, a.save.dc, rng);
  let out = say(roster, `${combatantName(c, roster)} — ${save.text} against ${a.label}.`);
  const next = { ...a, passes: a.passes + (save.pass ? 1 : 0), fails: a.fails + (save.pass ? 0 : 1) };
  const need = a.need ?? 1;
  if (next.passes >= need) return end(view, out, a, 'the save is made');

  const put = (made: Affliction) =>
    withAfflictions(out, afflictionsIn(out).map((x) => (x.id === a.id ? made : x)));
  if (a.need && next.fails >= need) {
    // Settled the other way: no more saves, and it may have got worse.
    const { repeat: _repeat, worsens, after, ...settled } = next;
    if (!worsens) return put(settled);
    const worse = landing(view, c, { conditions: worsens });
    if (!worse.length) return end(view, out, a, `immune to being ${listed(worsens)}`);
    for (const id of a.conditions) out = setCondition(view, out, c, id, undefined);
    out = applyConditions(view, out, c, worse, a.by);
    // §200: a breath that goes on asking once it has worsened, or runs a new clock.
    const then: Affliction = {
      ...settled,
      conditions: worse,
      ...(after?.repeat ? { repeat: after.repeat, need: undefined, passes: 0, fails: 0 } : {}),
      ...(after?.rounds ? { clock: { at: 'start', left: after.rounds } } : {}),
      ...(after?.onDamage ? { onDamage: after.onDamage } : {}),
    };
    return say(put(then), `${combatantName(c, roster)} is ${listed(worse)}.`);
  }
  out = put(next);
  if (!save.pass && a.hurts) out = hurtBy(view, out, a, c, [a.hurts], rng);
  return out;
}

/** What it does to them now, on top of holding them. */
function hurtBy(view: FightView, roster: Roster, a: Affliction, c: Combatant, parts: { dice: string; type: string }[], rng: Rng, line = a.label): Roster {
  const felt = parts.map(({ dice, type }) => {
    const parsed = parseNotation(dice);
    const rolled = parsed && rollNotation(parsed, rng);
    if (rolled) noteDice(a.by, `${a.label} damage`, rolled);
    const through = applyDefences(
      rolled?.total ?? 0,
      { type: type.toLowerCase(), magical: a.save.spell, spell: a.save.spell },
      defencesOf(now(view, roster), c),
    );
    const aside = through.notes.length ? ` (${through.notes.join('; ')})` : '';
    return { dealt: through.dealt, text: `${through.dealt} ${type}${aside}` };
  });
  const out = say(roster, `${line} deals ${felt.map((x) => x.text).join(' + ')}.`);
  return landDamage(now(view, out), out, c, felt.reduce((sum, x) => sum + x.dealt, 0), a.by, rng);
}

/** Every kind of damage one harm deals. */
const partsOf = (harm: Harm) => [{ dice: harm.dice, type: harm.type }, ...(harm.plus ? [harm.plus] : [])];

/** §239: hurt enough from inside in one turn, and it may not keep them down. */
function bringUp(view: FightView, roster: Roster, rng: Rng): Roster {
  const all = afflictionsIn(roster);
  if (!all.some((a) => a.within?.spit?.dealt)) return roster;
  let out = withAfflictions(roster, all.map((a) =>
    (a.within?.spit?.dealt ? { ...a, within: { spit: { at: a.within.spit.at, dc: a.within.spit.dc } } } : a)));
  const asked = new Set<string>();
  for (const { by, within } of all) {
    if (!within?.spit || (within.spit.dealt ?? 0) < within.spit.at || asked.has(by)) continue;
    asked.add(by);
    const holder = find(out, by);
    const odds = holder && hpNowIn(now(view, out), out, holder) > 0 &&
      saveOddsFor(now(view, out), out, holder, 'con', { spell: false, against: [] });
    if (!holder || !odds) continue;
    const save = rollSave(odds, 'con', within.spit.dc, rng);
    out = say(out, `${combatantName(holder, out)} — ${save.text} to keep down what it swallowed.`);
    if (save.pass) continue;
    for (const a of afflictionsIn(out).filter((x) => x.by === by && x.within)) out = end(view, out, a, 'brought back up');
  }
  return out;
}

/** §183: a turn has ended, and a rage nothing kept going ends with it. */
export function rageEdge(view: FightView, roster: Roster, id: string): Roster {
  const c = find(roster, id);
  const entry = c?.kind === 'character' ? roster.entries.find((e) => e.id === c.rosterId) : undefined;
  const ctx = entry && view.buildOf(entry.id);
  if (!c || !entry || !ctx) return roster;
  const { play, ended } = rageAfterTurn(ctx, entry.play);
  const out = play === entry.play ? roster : updatePlay(roster, entry.id, play);
  return ended ? say(out, `${combatantName(c, out)}'s rage runs out: nothing kept it going.`) : out;
}

/** Dead, and not only down: somebody dying at 0 still burns, and still saves. */
const isDead = (view: FightView, roster: Roster, c: Combatant): boolean =>
  c.kind === 'character'
    ? (roster.entries.find((e) => e.id === c.rosterId)?.play.deathSaves.failures ?? 0) >= 3
    : hpNowIn(now(view, roster), roster, c) <= 0;

const typically = (a: Affliction): number => {
  const parts = a.harms ? partsOf(a.harms).map((x) => parseNotation(x.dice)) : [];
  return parts.reduce((sum, x) => sum + (x ? expectedTotal(x) : 0), 0);
};

/** One combatant's turn starts or ends: their saves, and the clocks on it. */
export function turnEdge(
  view: FightView,
  roster: Roster,
  id: string,
  edge: 'start' | 'end',
  rng: Rng,
  sight?: SightContext,
): Roster {
  let out = heldAtEdge(roster, id, edge);
  if (edge === 'start') out = bottomless(view, out, id);
  if (edge === 'start' && afflictionsIn(out).some((a) => a.on === id && a.hasted === 'over')) out = spendTurn(out, id);
  const enc = activeEncounter(out);
  if (edge === 'start' && enc.zones?.some((z) => z.condition?.by === id && z.rounds !== undefined)) {
    const zones = enc.zones.flatMap((z) =>
      z.condition?.by !== id || z.rounds === undefined ? [z] : z.rounds > 1 ? [{ ...z, rounds: z.rounds - 1 }] : [],
    );
    out = updateEncounter(out, { ...enc, zones: zones.length ? zones : undefined });
  }
  const bitten = new Set<string>();
  for (const { id: which } of afflictionsIn(roster)) {
    const a = afflictionsIn(out).find((x) => x.id === which);
    if (!a) continue;
    // Whoever cast it keeps its time. When they have left the fight, the
    // creature it is on does, or a minute would never be up.
    if ((a.noAction || a.clock?.theirs || !find(out, a.by) ? a.on : a.by) === id && a.clock?.at === edge) {
      if (a.clock.left <= 1) {
        const c = find(out, a.on);
        if (a.lasting && !a.repeat && c) {
          // Held all the way: it is stone now, and nobody has to hold it.
          out = withAfflictions(out, afflictionsIn(out).filter((x) => x.id !== which));
          out = say(out, `${combatantName(c, out)} is ${listed(a.conditions)} for good — ${a.label}.`);
          continue;
        }
        if (a.harms?.last && c && !isDead(view, out, c)) {
          out = hurtBy(view, out, a, c, partsOf(a.harms), rng, `${combatantName(c, out)} — ${a.label}`);
        }
        out = end(view, out, a, a.within ? 'let go' : 'it has run its course');
        continue;
      }
      const ticked = { ...a, clock: { ...a.clock, left: a.clock.left - 1 } };
      out = withAfflictions(out, afflictionsIn(out).map((x) => (x.id === which ? ticked : x)));
    }
    const fresh = afflictionsIn(out).find((x) => x.id === which)!;
    const c = find(out, fresh.on);
    // §210: before the save at this same edge, which is about what comes after.
    // Two of the same thing do not add up: the worst of them bites, and once.
    // §239: some of it comes round on the monster's turn instead of theirs.
    const harm = fresh.harms;
    const kind = `${fresh.on} ${fresh.label} ${harm?.type}`;
    if (c && harm?.at === edge && !harm.last && (harm.mine ? fresh.by : fresh.on) === id && !bitten.has(kind) && !isDead(view, out, c)) {
      bitten.add(kind);
      const worst = afflictionsIn(out)
        .filter((x) => x.on === fresh.on && x.label === fresh.label && x.harms?.at === edge && x.harms.type === harm.type)
        .reduce((most, x) => (typically(x) > typically(most) ? x : most), fresh);
      const { save } = worst.harms!;
      const odds = save && saveOddsFor(now(view, out), out, c, save.ability, { spell: false, against: [] });
      const saved = save && odds ? rollSave(odds, save.ability, save.dc, rng) : undefined;
      if (saved) out = say(out, `${combatantName(c, out)} — ${saved.text} against ${fresh.label}.`);
      if (!saved?.pass) out = hurtBy(view, out, worst, c, partsOf(worst.harms!), rng, `${combatantName(c, out)} — ${fresh.label}`);
    }
    if (fresh.on !== id) continue;
    const caster = fresh.repeatOutOfSight ? find(out, fresh.by) : undefined;
    const outOfSight = edge === 'end' && sight && c?.at && caster?.at &&
      !canSeeFrom(now(view, out), sight, c)(caster.id);
    // §255: with no map to say otherwise, whoever frightened them is in sight.
    const dread = fresh.repeatInSight ? find(out, fresh.by) : undefined;
    const looming = !!dread && !!c && !isDead(view, out, dread) &&
      !(sight && c.at && dread.at && !canSeeFrom(now(view, out), sight, c)(dread.id));
    if (fresh.repeat === edge || outOfSight) {
      // Nobody rolls for a corpse.
      if (c && !isDead(view, out, c)) {
        out = saveAgain(view, out, fresh, rng, false, looming ? `${combatantName(dread, out)} is in sight` : undefined);
      }
    }
  }
  return edge === 'end' ? bringUp(view, out, rng) : out;
}

const hpAt = (view: FightView, roster: Roster, id: string): number | null => {
  const c = find(roster, id);
  if (!c) return null;
  // Temporary hit points are lost to damage as well.
  const temp = c.kind === 'character' ? (roster.entries.find((e) => e.id === c.rosterId)?.play.tempHp ?? 0) : 0;
  return hpNowIn(now(view, roster), roster, c) + temp;
};

/** How many separate times they were hurt between the two. §258: leaving out
    the blows of `notBy`, where those do not count. */
function timesHurt(view: FightView, before: Roster, after: Roster, id: string, notBy?: string): number {
  const since = (count: (t: TallyEntry | undefined) => number | undefined) =>
    (count(activeEncounter(after).tally?.[id]) ?? 0) - (count(activeEncounter(before).tally?.[id]) ?? 0);
  const hits = since((t) => t?.hits);
  if (hits > 0) return Math.max(0, hits - (notBy ? since((t) => t?.from?.[notBy]) : 0));
  const [was, is] = [hpAt(view, before, id), hpAt(view, after, id)];
  return was !== null && is !== null && is < was ? 1 : 0;
}

/**
 * A character out of the fight takes nothing of it with them. Their conditions
 * live on the sheet, which outlasts the battle that would have ended them.
 */
function freeTheGone(view: FightView, before: Roster, after: Roster): Roster {
  let out = after;
  for (const c of activeEncounter(before).combatants) {
    if (c.kind !== 'character' || !waitingOn(after, c)) continue;
    if (activeEncounter(after).combatants.some((x) => x.kind === 'character' && x.rosterId === c.rosterId)) continue;
    const entry = after.entries.find((e) => e.id === c.rosterId)!;
    out = updatePlay(out, entry.id, { ...entry.play, held: undefined });
  }
  for (const a of afflictionsIn(before)) {
    const c = find(before, a.on);
    if (c?.kind !== 'character') continue;
    if (activeEncounter(after).combatants.some((x) => x.kind === 'character' && x.rosterId === c.rosterId)) continue;
    for (const id of a.conditions) out = setCondition(view, out, c, id, undefined);
  }
  return out;
}

/** Whether whoever cast it is still in any state to hold it. */
function isHeld(view: FightView, roster: Roster, a: Pick<Affliction, 'by' | 'label'>): boolean {
  const caster = find(roster, a.by);
  if (!caster || hpNowIn(now(view, roster), roster, caster) <= 0) return false;
  if (conditionsOf(now(view, roster), caster).some((id) => INCAPACITATING.includes(id))) return false;
  return (
    caster.kind === 'monster'
      ? caster.concentratingOn === undefined || caster.concentratingOn === a.label
      : roster.entries.find((e) => e.id === caster.rosterId)?.play.concentratingOn === a.label
  );
}

/** A concentration lost before another zone's bite cannot give it one last turn. */
export function settleSpellZones(view: FightView, roster: Roster): Roster {
  const enc = activeEncounter(roster);
  // §269: no concentration, but it goes when the druid cannot act.
  const able = (by: string) => {
    const druid = find(roster, by);
    const live = now(view, roster);
    return !!druid && hpNowIn(live, roster, druid) > 0 && !conditionsOf(live, druid).some((id) => INCAPACITATING.includes(id));
  };
  const kept = ({ held, label, sanctuary }: { held?: string; label: string; sanctuary?: { by: string } }) =>
    (!held || isHeld(view, roster, { by: held, label })) && (!sanctuary || able(sanctuary.by));
  const zones = enc.zones?.filter((z) => kept(z) && (!z.condition ||
    !zoneConditionOf(z.condition.id, z.condition.ruleset)?.concentration ||
    isHeld(view, roster, { by: z.condition.by, label: z.label })),
  );
  const lights = enc.lights?.filter(kept);
  if (zones?.length === enc.zones?.length && lights?.length === enc.lights?.length) return roster;
  return updateEncounter(roster, { ...enc, lights, zones: zones?.length ? zones : undefined });
}

/** §210: "can't regain hit points", so what they had is what they have. */
function unmend(view: FightView, before: Roster, roster: Roster, a: Pick<Affliction, 'label'>, c: Combatant): Roster {
  const was = find(before, c.id);
  if (!was) return roster;
  const had = hpNowIn(now(view, before), before, was);
  if (hpNowIn(now(view, roster), roster, c) <= had) return roster;
  const line = `${combatantName(c, roster)} regains nothing — ${a.label}.`;
  if (c.kind === 'monster') {
    const enc = activeEncounter(roster);
    return say(updateEncounter(roster, {
      ...enc, combatants: enc.combatants.map((x) => (x.id === c.id && x.kind === 'monster' ? { ...x, hp: had } : x)),
    }), line);
  }
  const old = before.entries.find((e) => e.id === c.rosterId);
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!old || !entry) return roster;
  const { deathSaves } = had > 0 ? entry.play : old.play;
  return say(updatePlay(roster, entry.id, { ...entry.play, currentHp: had, deathSaves }), line);
}

/**
 * §240: slowed, they have just spent one of their two, so the other goes with
 * it. An Attack action owes them no second swing either, nor Nick's.
 *
 * §242: dazed, a step is one of the things, and it takes both of the others.
 *
 * Only as it is spent. "Give back" on either is the DM's word, and stands.
 */
function slowTurn(before: Roster, after: Roster, old: Set<string>): Roster {
  const slowed = afflictionsIn(after).filter((a) => old.has(a.id) && (a.oneKind || a.oneThing || a.oneAttack));
  return [...new Set(slowed.map((a) => a.on))].reduce((out, on) => {
    const oneThing = slowed.some((a) => a.on === on && a.oneThing);
    const oneKind = oneThing || slowed.some((a) => a.on === on && a.oneKind);
    const oneAttack = slowed.some((a) => a.on === on && a.oneAttack);
    const was = find(before, on);
    const is = find(out, on);
    if (was?.kind === 'monster' && is?.kind === 'monster') {
      const acted = is.actionSpent && !was.actionSpent;
      const bonus = is.bonusActionSpent && !was.bonusActionSpent;
      if (oneThing && (is.moved ?? 0) > (was.moved ?? 0)) {
        const enc = setMonsterTurnSlot(activeEncounter(out), on, 'actionSpent');
        return updateEncounter(out, setMonsterTurnSlot(enc, on, 'bonusActionSpent'));
      }
      if (!oneKind || !(acted || bonus) || (is.actionSpent && is.bonusActionSpent)) return out;
      return updateEncounter(out, setMonsterTurnSlot(activeEncounter(out), on, acted ? 'bonusActionSpent' : 'actionSpent'));
    }
    if (is?.kind !== 'character') return out;
    const then = before.entries.find((e) => e.id === is.rosterId)?.play;
    const play = out.entries.find((e) => e.id === is.rosterId)?.play;
    if (!then || !play) return out;
    const acted = play.turn.action && !then.turn.action;
    const bonus = play.turn.bonusAction && !then.turn.bonusAction;
    let next = play;
    if (oneThing && play.turn.moved > then.turn.moved) next = setTurnSlot(setTurnSlot(next, 'action', true), 'bonusAction', true);
    if (oneKind && acted) next = setTurnSlot(next, 'bonusAction', true);
    if (oneKind && bonus) next = setTurnSlot(next, 'action', true);
    if (oneAttack && acted && next.turn.swings !== undefined && (next.turn.swings || !next.turn.nicked)) {
      next = { ...next, turn: { ...next.turn, swings: 0, nicked: true } };
    }
    return next === play ? out : updatePlay(out, is.rosterId, next);
  }, after);
}

/** §242: whether they have only one thing to do with a turn. */
export const dazed = (view: FightView, id: string): boolean =>
  !!view.encounter.afflictions?.some((a) => a.on === id && a.oneThing);

/** §240: whether they are down to one attack a turn. */
export const oneAttackOn = (view: FightView, id: string): boolean =>
  !!view.encounter.afflictions?.some((a) => a.on === id && a.oneAttack);

/** §262: a free square next to them, as near as can be to the way they came. */
function besideOf(roster: Roster, at: Square, from: Square): Square {
  const taken = activeEncounter(roster).combatants.flatMap((c) => (c.at ? [`${c.at.x},${c.at.y}`] : []));
  const off = (s: Square) => Math.hypot(s.x - from.x, s.y - from.y);
  return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ x: at.x + dx, y: at.y + dy })))
    .filter((s) => s.x >= 0 && s.y >= 0 && !taken.includes(`${s.x},${s.y}`))
    .sort((a, b) => off(a) - off(b))[0] ?? at;
}

/** After any write: what the change has ended. */
export function settleAfflictions(view: FightView, before: Roster, after: Roster, rng: Rng): Roster {
  const old = new Set(afflictionsIn(before).map((a) => a.id));
  let out = settleSpellZones(view, freeTheGone(view, before, slowTurn(before, after, old)));
  for (const { id } of afflictionsIn(after)) {
    const a = afflictionsIn(out).find((x) => x.id === id);
    if (!a) continue;
    const c = find(out, a.on);
    // The creature left, or somebody took the condition off by hand.
    const still = c ? conditionsOf(now(view, out), c).filter((x) => a.conditions.includes(x)) : [];
    const cured = a.needs && c && !conditionsOf(now(view, out), c).some((x) => a.needs!.includes(x));
    // §255: awake because the poison is gone, and not only no longer kept asleep.
    if (c && cured && still.length) {
      out = end(view, out, { ...a, conditions: still }, `no longer ${listed(a.needs!)}`);
      continue;
    }
    if (!c || cured || (a.conditions.length > 0 && !still.length)) {
      out = easeOff(view, withAfflictions(out, afflictionsIn(out).filter((x) => x.id !== id)), a);
      continue;
    }
    if (a.within || a.holder) {
      const holder = find(out, a.by);
      if (!holder || hpNowIn(now(view, out), out, holder) <= 0) {
        out = end(view, out, a, holder ? 'it is dead' : 'it is gone');
        continue;
      }
      if (a.holder === 'acts' && conditionsOf(now(view, out), holder).some((x) => INCAPACITATING.includes(x))) {
        out = end(view, out, a, `${combatantName(holder, out)} cannot keep it up`);
        continue;
      }
    }
    if (a.attached) {
      const holder = find(out, a.by)!;
      const from = find(before, a.on)?.at;
      if (c.at && holder.at && distanceBetween(c.at, holder.at) > 5) {
        // Whoever moved says which it was: carried along, or letting go.
        if (from && (from.x !== c.at.x || from.y !== c.at.y)) {
          out = updateEncounter(out, placeCombatant(activeEncounter(out), holder.id, besideOf(out, c.at, from)));
        } else out = end(view, out, a, 'it lets go');
        continue;
      }
    }
    // §258: no longer frightened, and so no longer paralyzed. The rest stays.
    if (a.leans && !conditionsOf(now(view, out), c).includes(a.leans.on)) {
      const { leans, repeat: _repeat, ...rest } = a;
      const left = still.filter((x) => !leans.ids.includes(x));
      const gone = still.filter((x) => leans.ids.includes(x));
      if (gone.length) out = lift(view, out, { ...a, conditions: gone, once: undefined }, `no longer ${says(leans.on)}`);
      const others = afflictionsIn(out).filter((x) => x.id !== id);
      out = withAfflictions(out, left.length ? [...others, { ...rest, conditions: left }] : others);
      continue;
    }
    if (a.together && !still.includes(a.conditions[0])) {
      out = end(view, out, { ...a, conditions: still }, `no longer ${says(a.conditions[0])}`);
      continue;
    }
    if (a.zone) {
      const zone = activeEncounter(out).zones?.find((z) => z.id === a.zone?.id);
      if (!zone || (a.zone.whileInside && (!c?.at || !inZone(zone, c.at)))) {
        out = end(view, out, a, zone ? 'left the area' : 'the area is gone');
        continue;
      }
    }
    if (a.concentration && !isHeld(view, out, a)) {
      out = end(view, out, a, 'concentration ended');
      const caster = find(out, a.by);
      const play = caster?.kind === 'character' && out.entries.find((e) => e.id === caster.rosterId)?.play;
      if (caster && play && play.concentratingOn === a.label) out = dropConcentration(out, caster);
      continue;
    }
    if (a.fleeting && old.has(id) && castSince(before, after, c)) {
      out = letGo(view, out, a, 'they cast a spell');
      continue;
    }
    // §210: whichever door the healing came by.
    if (a.noHeal && old.has(id)) out = unmend(view, before, out, a, c);
    if (a.onDamage && old.has(id)) {
      const hurt = timesHurt(view, before, after, a.on, a.notOwn ? a.by : undefined);
      if (hurt && a.onDamage === 'ends') out = end(view, out, a, 'they were hurt');
      else {
        for (let i = 0; i < hurt; i++) {
          const fresh = afflictionsIn(out).find((x) => x.id === id);
          if (fresh) out = saveAgain(view, out, fresh, rng, a.onDamage === 'saves with advantage');
        }
      }
    }
  }
  // §266: nobody put this on them. It is who is looking.
  for (const id of new Set(activeEncounter(before).called?.map((one) => one.on))) {
    const c = find(out, id);
    if (c && wornDown(now(view, before), c)) out = unmend(view, before, out, { label: 'Wear Them Down' }, c);
  }
  // One ending can bring on another - a caster turned to stone lets go - so it
  // is asked again until nothing changes. Only the first pass counts the hits.
  return out === after ? after : settleAfflictions(view, out, out, rng);
}

/** §249: whether a character cast something between the two. A monster's goes through `arrive`. */
function castSince(before: Roster, after: Roster, c: Combatant): boolean {
  if (c.kind !== 'character') return false;
  const rolls = (r: Roster) => r.entries.find((e) => e.id === c.rosterId)?.play.rolls ?? [];
  const old = new Set(rolls(before).map((r) => r.id));
  return rolls(after).some((r) => r.label.startsWith('Cast ') && !old.has(r.id));
}

/** §249: Invisibility, once whoever has it does something that gives them away. */
export function endFleeting(view: FightView, roster: Roster, on: string | undefined, why: string): Roster {
  return afflictionsIn(roster)
    .filter((a) => a.on === on && a.fleeting)
    .reduce((out, a) => letGo(view, out, a, why), roster);
}

/** End it, and the concentration with it once nobody is left under the spell. */
function letGo(view: FightView, roster: Roster, a: Affliction, why: string): Roster {
  const out = end(view, roster, a, why);
  const caster = find(out, a.by);
  if (!caster || !a.concentration) return out;
  if (afflictionsIn(out).some((x) => x.by === a.by && x.label === a.label)) return out;
  const holding = caster.kind === 'monster'
    ? caster.concentratingOn
    : out.entries.find((e) => e.id === caster.rosterId)?.play.concentratingOn;
  return holding === a.label ? dropConcentration(out, caster) : out;
}

/** Another spell is aimed at them, which some spells do not survive. */
export function shatter(view: FightView, roster: Roster, on: string): Roster {
  return afflictionsIn(roster)
    .filter((a) => a.on === on && a.brittle)
    .reduce((out, a) => end(view, out, a, 'another spell found them'), roster);
}

/** A new casting of a held spell lets go of whoever the last one held. */
export function releaseHeldBy(view: FightView, roster: Roster, by: string): Roster {
  return afflictionsIn(roster)
    .filter((a) => a.by === by && a.concentration)
    .reduce((out, a) => end(view, out, a, 'cast again'), roster);
}
