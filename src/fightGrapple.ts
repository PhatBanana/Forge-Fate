import { noteDice } from './fightDice';
import { appendLog, distanceBetween, placeCombatant } from './encounter';
import { setHidden, toggleMonsterCondition, setConditionSource, setMonsterTurnSlot } from './monsterInstance';
import type { Affliction, Combatant, EncounterState, Square } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { moveBy, setPlayConditionSource, setTurnSlot, takeSwing, toggleCondition } from './play';
import { defaultRng, rollD20 } from './engine/dice';
import type { D20Mode, Rng } from './engine/dice';
import { GRAPPLED, canGrapple, escapeCheck, escapeContest } from './engine/grapple';
import type { GrabMode } from './engine/grapple';
import {
  canShove,
  fallDamage,
  fallFeet,
  grabDc,
  modeOf,
  picksDex,
  pushedTo,
  saveAgainstGrab,
  shoveContest,
} from './engine/shove';
import type { Lean } from './engine/shove';
import { mayStep } from './engine/path';
import type { SightContext } from './engine/sight';
import { elevationAt } from './terrain';
import { combatantName } from './hitPoints';
import { conditionsOf, exhaustionOf, grapplerOf, heldBy, ragingAs, rulesetOf, saveBonusFor, sizeOf, skillFor } from './fightFacts';
import { end, listed, stateOf } from './fightAfflictions';
import { marksOn } from './fightMarks';
import type { Ability } from './types';
import { exhaustionEffect } from './engine/exhaustion';
import { attacksPerAction } from './engine/features';
import { halfProficiencyFor } from './engine/proficiency';
import { monsterMod } from './data/monsters';
import type { FightView } from './fightFacts';
import { badSaveOn } from './fightSaves';
import { movementLeftFor, speedOf, standUpCostFor, zoneOverlays } from './fightMovement';
import { crossSpellZones } from './fightSpellZones';
import { biteZone } from './fightZones';
import { nothingHappened } from './fightEvents';
import type { Resolution } from './fightEvents';

/**
 * §114: hands on somebody - the grapple, the shove, the trip, the
 * escape, getting up off the floor, and hiding (§26.2, §39, §65).
 *
 * The fifth step of ROADMAP §9, and the one the `Resolution` shape was
 * designed for: a shove that pushes somebody off a ledge has to *say* so
 * as well as write it, because the sprite slides. The rules here return
 * the new truth and a list of what happened; the screen plays the list.
 *
 * **Everything composes into one write.** The contest, the move, the
 * fall, the damage, the condition and the log all thread one roster
 * through - a push that damaged somebody across two writes would have
 * the second build from a roster the first had already replaced. That
 * rule is older than this module and is the reason it can exist at all.
 */

/** Prone, added rather than toggled: shoving somebody already down must
    not stand them back up. */
export function knockProne(roster: Roster, id: string): Roster {
  const encNow = activeEncounter(roster);
  const c = encNow.combatants.find((x) => x.id === id);
  if (!c) return roster;
  if (c.kind === 'monster') {
    if (c.conditions.includes('prone')) return roster;
    return updateEncounter(roster, toggleMonsterCondition(encNow, id, 'prone'));
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!entry || entry.play.conditions.includes('prone')) return roster;
  return updatePlay(roster, entry.id, toggleCondition(entry.play, 'prone'));
}

/**
 * The hold applied, and the hold released - one writer for both, since
 * they are the same four moves with the direction flipped.
 *
 * Both write the condition AND the source, in one composed roster,
 * because a `grappled` with nobody named on it is a condition nothing
 * can ever end: the escape has no-one to roll against and the sweep has
 * no-one to check.
 */
function setHeld(roster: Roster, id: string, byWhom: string | undefined): Roster {
  const want = byWhom !== undefined;
  const encNow = activeEncounter(roster);
  const c = encNow.combatants.find((x) => x.id === id);
  if (!c) return roster;
  if (c.kind === 'monster') {
    const enc =
      c.conditions.includes(GRAPPLED) === want ? encNow : toggleMonsterCondition(encNow, id, GRAPPLED);
    return updateEncounter(roster, setConditionSource(enc, id, GRAPPLED, byWhom));
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!entry) return roster;
  const play =
    entry.play.conditions.includes(GRAPPLED) === want
      ? entry.play
      : toggleCondition(entry.play, GRAPPLED);
  return updatePlay(roster, entry.id, setPlayConditionSource(play, GRAPPLED, byWhom));
}

const holdOn = (roster: Roster, id: string, byWhom: string): Roster =>
  setHeld(roster, id, byWhom);

/**
 * §152: the 2024 grab DC - 8 + the grabber's Strength modifier + their
 * Proficiency Bonus, from whichever side owns the numbers. A stat block
 * without a printed proficiency bonus reads +2, the floor every creature
 * has.
 */
function grabDcFor(view: FightView, c: Combatant): number {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    if (!monster) return grabDc(0, 2);
    return grabDc(monsterMod(monster.scores.str), monster.proficiencyBonus ?? 2);
  }
  const ctx = view.buildOf(c.rosterId);
  return ctx ? grabDc(ctx.mods.str, ctx.proficiency) : grabDc(0, 2);
}

/** §230: what is against them on a check: poison, a curse, and in 2014 tiredness. §241: and Hex. */
export const badCheckOn = (view: FightView, c: Combatant, ability: Ability): boolean =>
  conditionsOf(view, c).includes('poisoned') ||
  (rulesetOf(view, c) === '2014' && exhaustionOf(view, c) > 0) ||
  !!view.encounter.afflictions?.some((a) => a.on === c.id && (a.badChecks === 'all' || a.badChecks?.includes(ability))) ||
  marksOn(view.roster, c.id).some((mark) => mark.ability === ability);

export const leaning = (up: boolean, down: boolean): Lean => (up && down ? false : down ? 'down' : up);

const skillRoll = (view: FightView, c: Combatant, skill: 'athletics' | 'acrobatics', ability: 'str' | 'dex') => {
  const { bonus, up } = skillFor(view, c, skill, ability);
  return { bonus, up: leaning(!!up, badCheckOn(view, c, ability)) };
};

/** The two skills a hold is resisted with. */
const eitherOf = (view: FightView, c: Combatant) =>
  [skillRoll(view, c, 'athletics', 'str'), skillRoll(view, c, 'acrobatics', 'dex')] as const;

/** Let go: the condition off and the source cleared, so nothing is left
    pointing at a grappler who is no longer holding anybody. */
export const letGo = (roster: Roster, id: string): Roster => setHeld(roster, id, undefined);

/**
 * A shove, a trip or a grapple: one contested roll, and whatever
 * follows.
 *
 * All three modes share this function because they share the contest,
 * the reach, the size rule and the cost. Only the last step differs.
 *
 * The attempt costs the same whether it worked - it replaces one attack
 * of the Attack action, so a swing is spent on the *try*, and Extra Attack
 * leaves the rest of them (§180). The three
 * refusals above the contest are mis-clicks rather than attempts, and
 * spend nothing.
 */
export function resolveGrab(
  view: FightView,
  roster: Roster,
  shoverId: string,
  targetId: string,
  mode: GrabMode,
  sight: SightContext,
  rng: Rng = defaultRng,
): Resolution {
  const encounter = view.encounter;
  const shover = encounter.combatants.find((c) => c.id === shoverId);
  const target = encounter.combatants.find((c) => c.id === targetId);
  if (!shover?.at || !target?.at || shover.id === target.id) return nothingHappened(roster);

  const name = combatantName(shover, roster);
  const them = combatantName(target, roster);
  /** What the attempt is called, for the lines that have to name it. */
  const verb = mode === 'grapple' ? 'grapple' : 'shove';

  /** A refusal: said out loud, nothing spent, because nothing was tried. */
  const misclick = (line: string): Resolution => ({
    roster: updateEncounter(roster, appendLog(encounter, line)),
    events: [],
  });

  /** Every ending that *was* an attempt: the pip is spent on the try. */
  const finish = (
    said: string,
    enc: EncounterState,
    then?: (r: Roster) => Roster,
    events: Resolution['events'] = [],
  ): Resolution => {
    let updated = updateEncounter(roster, enc);
    if (then) updated = then(updated);
    if (shover.kind === 'character') {
      const entry = updated.entries.find((e) => e.id === shover.rosterId);
      const each = attacksPerAction(view.buildOf(shover.rosterId)?.features ?? []);
      if (entry) updated = updatePlay(updated, entry.id, takeSwing(entry.play, each));
    } else {
      updated = updateEncounter(updated, setMonsterTurnSlot(activeEncounter(updated), shover.id, 'actionSpent'));
    }
    return { roster: updated, events, said: `${name} ${said}` };
  };

  if (Math.max(Math.abs(shover.at.x - target.at.x), Math.abs(shover.at.y - target.at.y)) > 1) {
    return misclick(`${name} is not close enough to ${verb} ${them}.`);
  }
  // One size rule, applied to both: the SRD states it once.
  if (!(mode === 'grapple' ? canGrapple : canShove)(sizeOf(view, shover), sizeOf(view, target))) {
    return misclick(`${them} is too big for ${name} to ${verb} — more than one size larger.`);
  }
  // Two hands, one hold: somebody already holding a creature has to let go
  // before grabbing another, which is the honest reading of a rule that
  // costs a free hand.
  const already = mode === 'grapple' ? heldBy(view, shover) : undefined;
  if (already) {
    return misclick(
      `${name} already has hold of ${combatantName(already, roster)} — let go first.`,
    );
  }

  /*
    §152: which mechanic resolves the try is the attacker's edition - the
    same per-combatant answer exhaustion reads, because it is their Unarmed
    Strike option (2024) or their contest (2014) being taken. 2014 rolls
    Athletics against the defender's better skill; 2024 rolls nothing and
    the target saves against a DC.
  */
  let success: boolean;
  let roll: string;
  if (rulesetOf(view, shover) === '2024') {
    const dc = grabDcFor(view, shover);
    const save = saveAgainstGrab(
      dc,
      saveBonusFor(view, target, 'str') ?? 0,
      saveBonusFor(view, target, 'dex') ?? 0,
      rng,
      {
        str: leaning(!!ragingAs(view, target), !!badSaveOn(roster, target, 'str')),
        dex: leaning(false, conditionsOf(view, target).includes('restrained') || !!badSaveOn(roster, target, 'dex')),
      },
    );
    success = !save.success;
    roll = `${save.used} ${save.roll} vs DC ${dc}`;
  } else {
    const mine = skillRoll(view, shover, 'athletics', 'str');
    const [str, dex] = eitherOf(view, target);
    const contest = shoveContest(mine.bonus, str.bonus, dex.bonus, rng, { shover: mine.up, str: str.up, dex: dex.up });
    success = contest.success;
    roll = `Athletics ${contest.shoverRoll} vs ${contest.targetUsed} ${contest.targetRoll}`;
  }

  if (!success) {
    return finish(
      mode === 'grapple' ? `grabs at ${them}, who twists away.` : `shoves ${them}, who holds firm.`,
      appendLog(
        encounter,
        mode === 'grapple'
          ? `${name} grabs at ${them} — ${roll}: they twist away.`
          : `${name} shoves ${them} — ${roll}: holds firm.`,
      ),
    );
  }

  if (mode === 'grapple') {
    return finish(
      `has hold of ${them}.`,
      appendLog(encounter, `${name} has hold of ${them} — ${roll}: grappled, speed 0.`),
      (r) => holdOn(r, target.id, shover.id),
    );
  }

  if (mode === 'prone') {
    return finish(`knocks ${them} down.`, appendLog(encounter, `${name} trips ${them} — ${roll}: down they go.`), (r) =>
      knockProne(r, target.id),
    );
  }

  // Pushed five feet directly away. Somewhere solid to land, or they simply
  // stay where they are - a shove into a wall is a shove that went nowhere.
  const pushed = pushAway(view, updateEncounter(roster, encounter), shover.at, target, 1, sight, rng);
  if (!pushed) {
    return finish(
      `shoves ${them}, who has nowhere to go.`,
      appendLog(encounter, `${name} shoves ${them} — ${roll}: nowhere to go, they stay put.`),
    );
  }
  return finish(
    `shoves ${them} back five feet${pushed.drop > 0 ? `, off a ${pushed.drop} ft drop` : ''}.`,
    appendLog(encounter, `${name} shoves ${them} five feet back — ${roll}.`),
    pushed.then,
    pushed.events,
  );
}

/**
 * Shoved or knocked back this many squares, straight away from `from`, as far
 * as there is room. Null when there is none at all.
 *
 * `then` does it, so that whoever asked can put their own line in the log
 * first: the ground they cross and the drop at the end have lines of their own.
 */
export function pushAway(
  view: FightView,
  roster: Roster,
  from: Square,
  target: Combatant,
  squares: number,
  sight: SightContext,
  rng: Rng,
  /** §258: hauled in instead, until they are beside it. */
  pull = false,
): { feet: number; drop: number; then: (r: Roster) => Roster; events: Resolution['events'] } | null {
  const encounter = activeEncounter(roster);
  if (!target.at) return null;
  const { blocked } = zoneOverlays(encounter.zones);
  const height = (at: Square) => elevationAt(encounter.elevation ?? {}, at);
  const route = [target.at];
  /*
    The drop, if there was one. The feet are said out loud because
    `terrain.ts` keeps height in abstract steps on purpose - a table that
    calls a step five feet rather than ten can halve this, and can only do
    that if it can see the number.
  */
  let drop = 0;
  for (let i = 0; i < squares; i += 1) {
    const last = route[route.length - 1];
    const away = pushedTo(from, last);
    const to = pull ? { x: 2 * last.x - away.x, y: 2 * last.y - away.y } : away;
    if (
      (pull && distanceBetween(from, last) <= 5) ||
      !mayStep(sight, last, to, blocked) ||
      encounter.combatants.some((c) => c.id !== target.id && c.at && c.at.x === to.x && c.at.y === to.y)
    ) break;
    drop = Math.max(drop, fallFeet(height(last), height(to)));
    route.push(to);
  }
  if (route.length < 2) return null;
  const to = route[route.length - 1];
  const dice = fallDamage(drop);
  return {
    feet: (route.length - 1) * 5,
    drop,
    // §69: shoved bodies slide - forced movement glides flat, no walking hop.
    events: [{ kind: 'walk', id: target.id, route, slide: true }],
    then: (r) => {
      const moved = updateEncounter(r, placeCombatant(activeEncounter(r), target.id, to));
      const crossed = crossSpellZones(view, moved, target.id, route, rng).roster;
      if (!dice) return crossed;
      const out = biteZone(
        view,
        crossed,
        target.id,
        {
          id: `fall-${target.id}`,
          label: `the ${drop} ft drop`,
          shape: 'sphere',
          at: to,
          feet: 5,
          angle: 0,
          tint: 0,
          effect: { damage: { dice, type: 'bludgeoning' } },
        },
        'is caught by',
        rng,
      );
      // The SRD lands a falling creature prone, and it is the part everyone
      // forgets - which is exactly the kind of thing a tool should remember.
      return knockProne(out, target.id);
    },
  };
}

/**
 * The Escape action: their better of Athletics and Acrobatics against
 * the grappler's Athletics.
 *
 * The action is spent either way, because *trying* is what costs - and a
 * table that could re-roll a failed escape for free would never fail
 * one.
 */
export function escapeGrapple(
  view: FightView,
  roster: Roster,
  c: Combatant,
  rng: Rng = defaultRng,
): Roster {
  const grappler = grapplerOf(view, c);
  if (!grappler) return roster;
  /*
    §152: the escape is measured the way the hold was made - the grappler's
    edition set the mechanic going in, so it sets the way out. 2024 is a
    check against the grapple DC, nobody re-rolls the grip; 2014 is a fresh
    contest with ties to the grappler.
  */
  let success: boolean;
  let roll: string;
  const [str, dex] = eitherOf(view, c);
  // §200: a stat block prints its own DC, and both editions check against it.
  const grip = view.encounter.afflictions?.find(
    (a) => a.on === c.id && a.by === grappler.id && a.conditions[0] === GRAPPLED,
  );
  const printed = grip?.escape;
  // §255: stuck to a mimic. Whatever helps them only makes up for that.
  const stuck = (up?: Lean): Lean | undefined => (!grip?.sticky ? up : up === true ? undefined : 'down');
  if (printed !== undefined || rulesetOf(view, grappler) === '2024') {
    const dc = printed ?? grabDcFor(view, grappler);
    const lean = { str: stuck(str.up), dex: stuck(dex.up) };
    const out = escapeCheck(dc, str.bonus, dex.bonus, rng, lean);
    const down = lean[out.escapeeUsed === 'Acrobatics' ? 'dex' : 'str'] === 'down';
    success = out.success;
    roll = `${out.escapeeUsed} ${out.roll} vs DC ${dc}${down ? ' at disadvantage' : ''}`;
  } else {
    const grip = skillRoll(view, grappler, 'athletics', 'str');
    const out = escapeContest(str.bonus, dex.bonus, grip.bonus, rng, { grappler: grip.up, str: str.up, dex: dex.up });
    success = out.success;
    roll = `${out.escapeeUsed} ${out.escapeeRoll} vs Athletics ${out.grapplerRoll}`;
  }
  let updated = success ? letGo(roster, c.id) : roster;
  updated = updateEncounter(
    updated,
    appendLog(
      activeEncounter(updated),
      success
        ? `${combatantName(c, roster)} breaks out of ${combatantName(grappler, roster)}'s grip — ${roll}.`
        : `${combatantName(c, roster)} struggles against ${combatantName(grappler, roster)} — ${roll}: still held.`,
    ),
  );
  if (c.kind === 'monster') {
    return updateEncounter(updated, setMonsterTurnSlot(activeEncounter(updated), c.id, 'actionSpent'));
  }
  const entry = updated.entries.find((e) => e.id === c.rosterId);
  return entry ? updatePlay(updated, entry.id, setTurnSlot(entry.play, 'action', true)) : updated;
}

/** §208: a web, vines or tentacles that have hold of them, and can be torn out of. */
export const snareOn = (view: FightView, c: Combatant): Affliction | undefined =>
  view.encounter.afflictions?.find((a) => a.on === c.id && a.tear);

/** An ability check with no skill in it, which is what 2014 asks for. */
function bareCheck(view: FightView, c: Combatant, ability: 'str' | 'dex'): { bonus: number; up: boolean } {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    return { bonus: monster ? monsterMod(monster.scores[ability]) : 0, up: false };
  }
  const ctx = view.buildOf(c.rosterId);
  if (!ctx) return { bonus: 0, up: false };
  // "Any ability check you make that doesn't already include your proficiency bonus."
  // 2024's is for a skill they lack, and there is no skill in this.
  const half = ctx.build.ruleset === '2014' ? halfProficiencyFor(ctx.features, ability, ctx.proficiency) : null;
  return {
    bonus: ctx.mods[ability] + (half?.bonus ?? 0),
    up: ability === 'str' && !!ragingAs(view, c),
  };
}

/**
 * §208: an action, and a check against the spell's save DC.
 *
 * Spent on the try, as the grapple's is. Whoever is still standing in a web
 * when their next turn starts saves against it again, so the way out is to walk.
 * §270: `held` is a friend they are pulling out of one.
 */
export function tearFree(view: FightView, roster: Roster, c: Combatant, rng: Rng = defaultRng, held: Combatant = c): Roster {
  const snare = snareOn(view, held);
  if (!snare) return roster;
  const athletics = snare.tear === 'athletics';
  const str = athletics ? skillFor(view, c, 'athletics', 'str') : bareCheck(view, c, 'str');
  const dex = snare.tear === 'either' ? bareCheck(view, c, 'dex') : null;
  const nimble = !!dex && picksDex(str.bonus, dex.bonus, {
    str: leaning(!!str.up, badCheckOn(view, c, 'str')), dex: leaning(!!dex.up, badCheckOn(view, c, 'dex')),
  });
  const { bonus, up } = nimble ? dex : str;
  const tired = exhaustionEffect(exhaustionOf(view, c), rulesetOf(view, c));
  const mode: D20Mode = modeOf(leaning(!!up, badCheckOn(view, c, nimble ? 'dex' : 'str')));
  const d20 = rollD20(bonus - tired.d20Penalty, mode, rng);
  noteDice(c.id, `${athletics ? 'Athletics' : nimble ? 'Dexterity' : 'Strength'} check`, d20);
  const { total } = d20;
  const { dc } = snare.save;
  const check = `${athletics ? 'Athletics' : nimble ? 'Dexterity' : 'Strength'} ${total} vs DC ${dc}${mode === 'normal' ? '' : ` (${mode})`}`;
  const updated = total >= dc
    ? end(view, roster, snare, held.id === c.id ? `broke free, ${check}` : `pulled out by ${combatantName(c, roster)}, ${check}`)
    : updateEncounter(roster, appendLog(
      activeEncounter(roster), `${combatantName(c, roster)} strains against ${snare.label} — ${check}: ${held.id === c.id ? '' : `${combatantName(held, roster)} is `}still ${snare.attached ? stateOf(snare) : listed(snare.conditions)}.`,
    ));
  if (c.kind === 'monster') {
    return updateEncounter(updated, setMonsterTurnSlot(activeEncounter(updated), c.id, 'actionSpent'));
  }
  const entry = updated.entries.find((e) => e.id === c.rosterId);
  return entry ? updatePlay(updated, entry.id, setTurnSlot(entry.play, 'action', true)) : updated;
}

/** §210: the fires they could put out from here: their own, and in 2014 a neighbour's. */
export const firesBy = (view: FightView, c: Combatant): { held: Combatant; fire: Affliction }[] =>
  view.encounter.combatants.flatMap((held) => {
    const fire = held.kind === c.kind && view.encounter.afflictions?.find((a) => a.on === held.id && a.douse);
    if (!fire) return [];
    const beside = c.at && held.at && fire.douse === 'anyone' && distanceBetween(c.at, held.at) <= 5;
    return held.id === c.id || beside ? [{ held, fire }] : [];
  });

/** An action, and no roll. 2024's is a roll of another kind, on the ground. */
export function douse(view: FightView, roster: Roster, c: Combatant, fire: Affliction): Roster {
  const down = fire.douse === 'prone' ? knockProne(roster, c.id) : roster;
  const updated = end(view, down, fire, fire.on === c.id ? 'put out' : `put out by ${combatantName(c, roster)}`);
  if (c.kind === 'monster') return updateEncounter(updated, setMonsterTurnSlot(activeEncounter(updated), c.id, 'actionSpent'));
  const entry = updated.entries.find((e) => e.id === c.rosterId);
  return entry ? updatePlay(updated, entry.id, setTurnSlot(entry.play, 'action', true)) : updated;
}

/**
 * Getting up off the floor, which costs feet rather than an action
 * (§65). "Standing up costs an amount of movement equal to half your
 * speed… You can't stand up if you don't have enough movement left or if
 * your speed is 0."
 *
 * Both halves are enforced: the cost is charged against the same budget
 * a step is, and **null** comes back when the budget will not cover it -
 * which is what makes a Trip worth an action, since before this a prone
 * character stood up for free.
 *
 * Monsters pay it too, from the `moved` on their combatant, because a
 * stat block has a speed and the rule is about speed rather than about
 * being a character.
 */
export function standUpFrom(view: FightView, roster: Roster, c: Combatant): Roster | null {
  const speed = speedOf(view, c);
  const cost = standUpCostFor(view, c);
  if (speed === 0 || cost > movementLeftFor(view, c)) return null;

  const encounter = view.encounter;
  let updated = roster;
  if (c.kind === 'monster') {
    const spent = {
      ...encounter,
      combatants: encounter.combatants.map((x) =>
        x.id === c.id && x.kind === 'monster' ? { ...x, moved: (x.moved ?? 0) + cost } : x,
      ),
    };
    updated = updateEncounter(updated, toggleMonsterCondition(spent, c.id, 'prone'));
  } else {
    const entry = roster.entries.find((e) => e.id === c.rosterId);
    if (!entry) return null;
    const play = moveBy(toggleCondition(entry.play, 'prone'), cost, speed);
    updated = updatePlay(updated, entry.id, play);
  }
  return updateEncounter(
    updated,
    appendLog(
      activeEncounter(updated),
      `${combatantName(c, roster)} stands up — ${cost} ft. of movement.`,
    ),
  );
}

/** Letting go, which the SRD makes free: no roll, no action, no
    argument. Null when they are not holding anybody. */
export function releaseGrapple(view: FightView, roster: Roster, c: Combatant): Roster | null {
  const held = heldBy(view, c);
  if (!held) return null;
  const updated = letGo(roster, held.id);
  return updateEncounter(
    updated,
    appendLog(
      activeEncounter(updated),
      `${combatantName(c, roster)} lets go of ${combatantName(held, roster)}.`,
    ),
  );
}

/**
 * Roll Stealth and hide, from either home: the row's Hide button or the
 * command menu's Hide entry. The real bonus from whichever side owns it
 * - the stat block's Stealth skill, or the sheet's.
 *
 * The menu's Hide is the Hide *action* - the roll, the hidden state, the
 * log line and the spent pip all in one write. The row's Hide stays free
 * of the pip: out-of-turn hiding is the DM's business.
 */
export function rollHide(
  view: FightView,
  roster: Roster,
  c: Combatant,
  spendAction = false,
  rng: Rng = defaultRng,
): Roster {
  /*
    Moved verbatim rather than folded into `skillBonusFor`, which looks
    like the same question and is not: that one falls back to the raw
    ability modifier where this one falls back to nothing. Swapping them
    would quietly give every non-proficient character their DEX on a
    hide - defensible as a rule, but a rules change, and this was a move.
  */
  // §183: Primal Knowledge, for a Barbarian who hides raging.
  const raging = ragingAs(view, c) ? skillFor(view, c, 'stealth', 'dex') : null;
  const bonus = raging
    ? raging.bonus
    : c.kind === 'monster'
      ? (view.monsterById(c.monsterId)?.skills?.stealth ??
        monsterMod(view.monsterById(c.monsterId)?.scores.dex ?? 10))
      : (view.buildOf(c.rosterId)?.proficiencies.skills.find((s) => s.skill === 'stealth')
          ?.modifier ?? 0);
  const d20 = rollD20(bonus, modeOf(leaning(!!raging?.up, badCheckOn(view, c, 'dex'))), rng);
  noteDice(c.id, 'Stealth', d20);
  const roll = d20.total;
  // §176: 2024 asks for a 15 before anybody's Perception comes into it.
  const fails = rulesetOf(view, c) === '2024' && roll < 15;
  let updated = updateEncounter(
    roster,
    fails
      ? appendLog(view.encounter, `${combatantName(c, roster)} fails to hide — Stealth ${roll} against DC 15.`)
      : appendLog(
          setHidden(view.encounter, c.id, roll),
          `${combatantName(c, roster)} hides — Stealth ${roll}.`,
        ),
  );
  if (spendAction && c.kind === 'character') {
    const entry = updated.entries.find((e) => e.id === c.rosterId);
    if (entry) updated = updatePlay(updated, entry.id, setTurnSlot(entry.play, 'action', true));
  }
  return updated;
}
