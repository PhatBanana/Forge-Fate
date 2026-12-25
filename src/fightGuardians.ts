import { isRunning, turnKeyOf } from './encounter';
import type { Combatant, Square } from './encounter';
import { addZone, inZone } from './zones';
import type { Zone } from './zones';
import { guardsAgainst } from './guardianGround';
import { bitByAnother, strongestFirst } from './spellStack';
import { keyOf } from './terrain';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { biteZone } from './fightZones';
import { keepsSpell } from './fightMarks';
import { conditionsOf, heldBy, hpNowIn, sealedOff } from './fightFacts';
import type { FightView } from './fightFacts';
import { INCAPACITATING } from './data/conditions';
import type { Casting } from './fightSpells';
import { dropConcentration } from './fightAfflictions';
import type { Rng } from './engine/dice';
import { clearLine } from './engine/sight';
import { lightSees } from './fightSight';
import type { StrikeContext } from './fightStrike';

export function placeGuardians(
  roster: Roster, casterId: string, casting: Casting, spared: string[],
): Roster {
  const encounter = activeEncounter(roster);
  const caster = encounter.combatants.find((c) => c.id === casterId);
  const { effect, guardians, label } = casting;
  if (effect.kind !== 'save' || !guardians || !caster?.at || !keepsSpell(roster, caster, label)) return roster;
  const next = { ...encounter, zones: encounter.zones?.filter((zone) => zone.guardians?.by !== casterId) };
  return updateEncounter(roster, addZone(next, {
    label, shape: 'sphere', at: caster.at, feet: casting.area?.feet ?? 15, angle: 0, tint: 3, rounds: 100,
    effect: {
      spell: true, damage: effect.rolls[0],
      save: { ability: effect.ability, dc: effect.dc, half: effect.half },
    },
    guardians: { by: casterId, edition: guardians, spared },
  }));
}

/** Down or incapacitated, which costs them the concentration holding it up. */
const lostGrip = (view: FightView, roster: Roster, caster: Combatant): boolean => {
  const live = { ...view, roster, encounter: activeEncounter(roster) };
  return hpNowIn(live, roster, caster) <= 0 || conditionsOf(live, caster).some((id) => INCAPACITATING.includes(id));
};

/** §202: the moving spell expires with its own concentration. */
export function settleGuardians(view: FightView, roster: Roster): Roster {
  const encounter = activeEncounter(roster);
  const zones = encounter.zones;
  if (!zones?.some((zone) => zone.guardians)) return roster;
  let out = roster;
  const next = zones.flatMap((zone) => {
    if (!zone.guardians) return [zone];
    const caster = encounter.combatants.find((c) => c.id === zone.guardians!.by);
    if (!caster || !keepsSpell(out, caster, zone.label)) return [];
    if (lostGrip(view, out, caster)) {
      out = dropConcentration(out, caster);
      return [];
    }
    if (!caster.at) return [];
    return [keyOf(caster.at) === keyOf(zone.at) ? zone : { ...zone, at: caster.at }];
  });
  return next.length === zones.length && next.every((zone, i) => zone === zones[i])
    ? out
    : updateEncounter(out, { ...activeEncounter(out), zones: next });
}

function guardiansBite(
  view: FightView, roster: Roster, zone: Zone, target: Combatant,
  how: Parameters<typeof biteZone>[4], rng: Rng, field?: StrikeContext,
  origin = zone.at, targetAt = target.at,
  /* 2014 limits entering to "the first time on a turn"; starting there is
     its own trigger and uses none of that up. */
  counts = true,
): Roster {
  const encounter = activeEncounter(roster);
  const live = encounter.zones?.find((z) => z.id === zone.id);
  const guardians = live?.guardians;
  const caster = encounter.combatants.find((c) => c.id === guardians?.by);
  const turn = turnKeyOf(encounter);
  if (!live || !guardians || !caster || sealedOff({ encounter }, caster.id, target.id) || !keepsSpell(roster, caster, live.label) || lostGrip(view, roster, caster) ||
      !guardsAgainst(live, target.id) || guardians.hit?.[target.id] === turn ||
      bitByAnother(encounter.zones, live, target.id, turn) ||
      (target.kind === 'monster' && hpNowIn(view, roster, target) <= 0)) return roster;
  if (field && targetAt && !clearLine(field.sight, origin, targetAt)) return roster;
  if (live.label === 'Conjure Woodland Beings' && (caster.kind === target.kind || target.hidden ||
      (field && targetAt && !lightSees(view, { ...caster, at: origin }, targetAt, field.litAt)))) return roster;
  const hit = counts ? { ...guardians.hit, [target.id]: turn } : guardians.hit;
  const next = { ...encounter, zones: encounter.zones?.map((z) =>
    z === live ? { ...z, bit: { ...z.bit, [target.id]: turn }, guardians: { ...guardians, hit } } : z) };
  return biteZone({ ...view, encounter: next, roster }, updateEncounter(roster, next), target.id, live, how, rng);
}

export function guardiansOnWalk(
  view: FightView, roster: Roster, id: string, route: Square[], rng: Rng, field?: StrikeContext,
): Roster {
  const encounter = activeEncounter(roster);
  const mover = encounter.combatants.find((c) => c.id === id);
  if (!mover || route.length < 2) return roster;
  /* §212: whichever casting the route reaches first gets them; two reached on
     the same step go strongest first. */
  const reached = (zone: Zone) => {
    const step = route.findIndex((at, i) => i > 0 && !inZone(zone, route[i - 1]) && inZone(zone, at));
    return step < 0 ? route.length : step;
  };
  for (const zone of strongestFirst(encounter.zones ?? []).sort((a, b) => reached(a) - reached(b))) {
    if (!zone.guardians) continue;
    // Whoever the caster is dragging travels with the area, so never enters it.
    const owner = encounter.combatants.find((c) => c.id === zone.guardians!.by);
    const carried = owner && heldBy({ ...view, roster, encounter }, owner)?.id;
    if (zone.guardians.by === id) {
      if (zone.guardians.edition !== '2024') continue;
      for (const target of encounter.combatants) {
        const at = target.id !== carried && target.at && route.find((at, i) => i > 0 && !inZone({ ...zone, at: route[i - 1] }, target.at!) &&
          inZone({ ...zone, at }, target.at!));
        if (at) {
          roster = guardiansBite(view, roster, zone, target, 'is caught by', rng, field, at);
        }
      }
    } else if (id !== carried) {
      const entry = route.find((at, i) => i > 0 && !inZone(zone, route[i - 1]) && inZone(zone, at));
      if (entry) roster = guardiansBite(view, roster, zone, mover, 'walks into', rng, field, zone.at, entry);
    }
  }
  return settleGuardians(view, roster);
}

/** Forced movement and a DM dragging a token have endpoints but no walked route. */
export function guardiansOnPlacement(
  view: FightView, before: Roster, after: Roster, rng: Rng, field: StrikeContext,
): Roster {
  const previous = activeEncounter(before);
  const next = activeEncounter(after);
  // Before the fight, moving a token is setting the board.
  if (!isRunning(next) || !previous.zones?.some((zone) => zone.guardians)) return after;
  // A walk has already swept its own area along the full route and brought it
  // along. Asked before anything here moves one.
  const swept = new Set(next.zones?.flatMap((zone) => {
    const at = next.combatants.find((c) => c.id === zone.guardians?.by)?.at;
    return zone.guardians && at && keyOf(at) === keyOf(zone.at) ? [zone.guardians.by] : [];
  }));
  for (const mover of next.combatants) {
    const from = previous.combatants.find((c) => c.id === mover.id)?.at;
    if (from && mover.at && keyOf(from) !== keyOf(mover.at) && !swept.has(mover.id)) {
      after = guardiansOnWalk(view, after, mover.id, [from, mover.at], rng, field);
    }
  }
  return after;
}

export function guardiansAtEdge(
  view: FightView, roster: Roster, id: string, edge: 'start' | 'end', rng: Rng, field?: StrikeContext,
): Roster {
  const encounter = activeEncounter(roster);
  const target = encounter.combatants.find((c) => c.id === id);
  if (!target?.at) return roster;
  for (const zone of strongestFirst(encounter.zones ?? [])) {
    if (zone.guardians?.edition === (edge === 'start' ? '2014' : '2024') && inZone(zone, target.at)) {
      roster = guardiansBite(view, roster, zone, target, edge === 'start' ? 'starts their turn in' : 'ends their turn in', rng, field,
        zone.at, target.at, edge === 'end');
    }
  }
  return roster;
}
