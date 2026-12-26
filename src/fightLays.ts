import { doClass } from './classDeeds';
import { addLight } from './encounterLights';
import { appendLog, distanceBetween, placeCombatant } from './encounter';
import type { Combatant, Square } from './encounter';
import type { Placed } from './castGround';
import { mayPlace } from './castGround';
import { defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import { walkable } from './engine/sight';
import { end, now, settleSpellZones, ungrip } from './fightAfflictions';
import { conditionsOf, grapplerOf, heldBy, hpNowIn, swallowerOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { guardiansOnWalk } from './fightGuardians';
import { lightSees } from './fightSight';
import { crossSpellZones, placeSpellZone } from './fightSpellZones';
import type { ZoneCasting } from './fightSpells';
import type { StrikeContext } from './fightStrike';
import { moveWhirlwind } from './fightWhirlwind';
import { biteZone, dropZone } from './fightZones';
import { combatantName } from './hitPoints';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { hazardsCrossed, inZone, sideOf, zoneReaches } from './zones';

/**
 * §250: spells that are put on the map and ask nobody for a save.
 *
 * Darkness is a light that takes light away and Silence is a zone, both of
 * which the DM could already lay by hand (§64, `engine/light.ts`). Cast, they
 * also end with the concentration, through `held`. Misty Step moves the caster.
 */

const say = (r: Roster, line: string) => updateEncounter(r, appendLog(activeEncounter(r), line));
const same = (a: Square, b: Square) => a.x === b.x && a.y === b.y;

/** Why they cannot step there, or null. It never names who is in the way: a
    player may be told somebody is there, but not who. */
export function noStep(view: FightView, field: StrikeContext, me: Combatant, at: Square, feet = 30): string | null {
  if (!me.at || !walkable(field.sight, at)) return 'There is no room to stand there.';
  if (swallowerOf(view, me.id)) return 'You cannot see out of there.';
  if (!mayPlace(field.sight, { shape: 'sphere', feet: 0 }, me.at, feet, at)) return 'That is out of reach or out of sight.';
  if (conditionsOf(view, me).includes('blinded') || !lightSees(view, me, at, field.litAt)) return 'You cannot see that spot.';
  if (view.encounter.combatants.some((c) => c.at && same(c.at, at))) return 'Something is already there.';
  return null;
}

/** They were there and now they are here. Nothing between the two happens to them. */
function step(view: FightView, roster: Roster, by: string, label: string, to: Square, rng: Rng, field?: StrikeContext): Roster {
  const me = activeEncounter(roster).combatants.find((c) => c.id === by);
  if (!me?.at) return roster;
  const from = me.at;
  const live = now(view, roster);
  // A hand on them reaches no further than it did, and nor does theirs.
  const gone = (other: Combatant | undefined): other is Combatant =>
    !!other?.at && distanceBetween(other.at, to) > Math.max(5, distanceBetween(other.at, from));
  const holder = grapplerOf(live, me);
  const held = heldBy(live, me);
  let out = updateEncounter(roster, placeCombatant(activeEncounter(roster), by, to));
  if (gone(holder)) out = ungrip(view, out, me);
  if (gone(held)) out = ungrip(view, out, held);
  out = say(out, `${combatantName(me, roster)} vanishes and steps out ${distanceBetween(from, to)} ft away — ${label}.`);
  for (const a of activeEncounter(out).afflictions ?? []) {
    const zone = a.on === by && a.zone && activeEncounter(out).zones?.find((z) => z.id === a.zone!.id);
    if (zone && !inZone(zone, to)) out = end(view, out, a, 'left the area');
  }

  // Coming out in a fire is entering it.
  const route = [from, to];
  out = crossSpellZones(now(view, out), out, by, route, rng).roster;
  for (const zone of hazardsCrossed(activeEncounter(out).zones, route)) {
    if (inZone(zone, from) || !zoneReaches(zone, sideOf(me.kind))) continue;
    const c = activeEncounter(out).combatants.find((x) => x.id === by);
    if (!c || hpNowIn(now(view, out), out, c) <= 0) break;
    out = biteZone(now(view, out), out, by, zone, 'is caught by', rng);
  }
  return guardiansOnWalk(now(view, out), out, by, route, rng, field);
}

/** Put a placed spell on the map, whichever kind it is. */
export function layCast(
  view: FightView, roster: Roster, by: string, label: string, effect: ZoneCasting,
  placed: Placed, caught: string[], rng: Rng = defaultRng, tell?: (line: string, about?: string) => void, field?: StrikeContext,
): Roster {
  if (!('lays' in effect)) return placeSpellZone(view, roster, by, label, effect, placed, caught, rng, tell);
  if (effect.lays === 'sanctuary' || effect.lays === 'move-sanctuary') {
    const me = view.encounter.combatants.find((c) => c.id === by);
    if (me?.kind !== 'character' || !field) return roster;
    return doClass(view, { ...field, visible: null }, me, effect.lays, undefined, rng, placed.at)?.roster ?? roster;
  }
  if (effect.lays === 'move-whirlwind') return moveWhirlwind(view, roster, by, placed.at, rng, field?.sight);
  if (effect.lays === 'step') return step(view, roster, by, label, placed.at, rng, field);

  // A second casting takes the first one's place.
  const enc = activeEncounter(roster);
  let out = settleSpellZones(view, updateEncounter(roster, {
    ...enc,
    ...(enc.lights ? { lights: enc.lights.filter((l) => l.held !== by) } : {}),
    ...(enc.zones ? { zones: enc.zones.filter((z) => z.held !== by) } : {}),
  }));
  const { feet } = effect;
  if (effect.lays === 'darkness') {
    out = updateEncounter(out, addLight(activeEncounter(out), { label, at: placed.at, bright: 0, dim: 0, darkness: feet, held: by }));
    return say(out, `${label} fills ${feet} ft around a point.`);
  }
  const live = activeEncounter(out);
  out = dropZone(now(view, out), out, {
    id: `z${live.nextSeq}`, label, ...placed, shape: 'sphere', feet, rounds: 100,
    tint: (live.zones?.length ?? 0) % 4, effect: { silences: true, spell: true }, held: by,
  }, rng);
  return say(out, `${label} falls for ${feet} ft around a point.`);
}
