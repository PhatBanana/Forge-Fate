import { appendLog, distanceBetween, isRunning, placeCombatant, turnKeyOf } from './encounter';
import type { Affliction, Combatant, Square } from './encounter';
import { zoneConditionOf } from './data/zoneConditions';
import { defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import { clearLine, walkable } from './engine/sight';
import type { SightContext } from './engine/sight';
import { dropConcentration, now, ungrip } from './fightAfflictions';
import { conditionsOf, grapplerOf, heldBy } from './fightFacts';
import type { FightView } from './fightFacts';
import { snareOn, tearFree } from './fightGrapple';
import { crossSpellZones, sweepOver } from './fightSpellZones';
import type { Casting } from './fightSpells';
import { combatantName } from './hitPoints';
import { setMonsterTurnSlot } from './monsterInstance';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { inZone, zoneSquares } from './zones';
import type { Zone } from './zones';

/**
 * §270: a djinni's whirlwind, once it is up.
 *
 * It is ground like a web is (`fightSpellZones.ts`), and then it walks. Whoever
 * it holds is carried in the same place inside it, and whoever it rolls over
 * saves as if they had walked in.
 */

const ruleOf = (zone: Zone) => zone.condition && zoneConditionOf(zone.condition.id, zone.condition.ruleset);
const standing = (r: Roster, id: string) => activeEncounter(r).combatants.find((c) => c.id === id);
const say = (r: Roster, line: string) => updateEncounter(r, appendLog(activeEncounter(r), line));
const theirs = (r: Roster, by: string) => activeEncounter(r).zones?.find((z) => z.condition?.by === by && ruleOf(z)?.moves);

/** The one they have up and may still move, ready to be put in hand. */
export function whirlwindFor(view: FightView, c: Combatant): { label: string; hint: string; free?: true; casting: Casting } | null {
  const zone = theirs(view.roster, c.id);
  const moves = zone && ruleOf(zone)?.moves;
  if (!zone || !moves) return null;
  // 2024 moves it once, at the start of a turn, and not on the turn it was made.
  const { encounter } = view;
  if (!moves.action && isRunning(encounter) && zone.condition!.moved === turnKeyOf(encounter)) return null;
  return {
    label: `Move the ${zone.label}`,
    hint: `Up to ${moves.feet} ft, with whoever it has caught.${moves.action ? '' : ' At the start of the turn, and it costs no action'}`,
    ...(moves.action ? {} : { free: true as const }),
    casting: {
      label: zone.label,
      spell: false,
      effect: { kind: 'zone', lays: 'move-whirlwind', feet: zone.feet },
      area: { shape: zone.shape, feet: zone.feet, self: false, notYou: true, from: { at: zone.at, feet: moves.feet } },
    },
  };
}

/** Square by square to where it was sent, so nobody on the way is stepped over. */
export function moveWhirlwind(
  view: FightView, roster: Roster, by: string, to: Square, rng: Rng = defaultRng, sight?: SightContext,
): Roster {
  const start = theirs(roster, by);
  const moves = start && ruleOf(start)?.moves;
  if (!start || !moves) return roster;
  const feet = distanceBetween(start.at, to);
  // A wall stops it as it stops anything else.
  if (!feet || feet > moves.feet || (sight && !clearLine(sight, start.at, to))) return roster;

  let out = say(roster, `${start.label} moves ${feet} ft.`);
  const change = (more: Partial<Zone>) => {
    const enc = activeEncounter(out);
    out = updateEncounter(out, { ...enc, zones: enc.zones?.map((z) => (z.id === start.id ? { ...z, ...more } : z)) });
  };
  if (moves.action) out = updateEncounter(out, setMonsterTurnSlot(activeEncounter(out), by, 'actionSpent'));
  else if (isRunning(activeEncounter(out))) change({ condition: { ...start.condition!, moved: turnKeyOf(activeEncounter(out)) } });

  // Where each of them is inside it, from the moment it has them.
  const riding = new Map<string, Square>();
  const board = (at: Square) => {
    for (const a of activeEncounter(out).afflictions ?? []) {
      const c = a.zone?.id === start.id && !riding.has(a.on) ? standing(out, a.on) : undefined;
      if (c?.at) riding.set(c.id, { x: c.at.x - at.x, y: c.at.y - at.y });
    }
  };
  board(start.at);
  const steps = Math.max(Math.abs(to.x - start.at.x), Math.abs(to.y - start.at.y));
  let last: Zone = start;
  for (let i = 1; i <= steps; i++) {
    const at = {
      x: start.at.x + Math.round(((to.x - start.at.x) * i) / steps),
      y: start.at.y + Math.round(((to.y - start.at.y) * i) / steps),
    };
    change({ at });
    const zone = activeEncounter(out).zones?.find((z) => z.id === start.id);
    // A save it made somebody roll can end the whole thing.
    if (!zone) return out;
    for (const c of activeEncounter(out).combatants) {
      if (!c.at || riding.has(c.id) || !inZone(zone, c.at) || inZone(last, c.at)) continue;
      if (!sight || clearLine(sight, at, c.at)) out = sweepOver(view, out, c.id, zone, rng);
    }
    board(at);
    last = zone;
  }
  return carry(view, out, last, riding, sight);
}

/** Everybody it holds, set down where they were inside it, or as near as there is room. */
function carry(view: FightView, roster: Roster, zone: Zone, riding: Map<string, Square>, sight?: SightContext): Roster {
  let out = roster;
  const key = (s: Square) => `${s.x},${s.y}`;
  const taken = new Set(activeEncounter(roster).combatants.flatMap((c) => (c.at && !riding.has(c.id) ? [key(c.at)] : [])));
  const free = (s: Square) =>
    !taken.has(key(s)) && (!sight || (walkable(sight, s) && clearLine(sight, zone.at, s)));
  for (const [id, off] of riding) {
    const c = standing(out, id);
    if (!c?.at) continue;
    const want = { x: zone.at.x + off.x, y: zone.at.y + off.y };
    const to = nearest(want, zoneSquares(zone).filter(free));
    // No room in there at all, so it goes on without them.
    if (!to) continue;
    taken.add(key(to));
    out = shift(view, out, c, to, riding);
  }
  return out;
}

const nearest = (from: Square, all: Square[]): Square | undefined => {
  const far = (s: Square) => Math.hypot(s.x - from.x, s.y - from.y);
  return all.reduce<Square | undefined>((best, s) => (best && far(best) <= far(s) ? best : s), undefined);
};

/** Put somewhere else, and out of any hand that no longer reaches. */
function shift(view: FightView, roster: Roster, c: Combatant, to: Square, along?: Map<string, Square>): Roster {
  const live = now(view, roster);
  const gone = (other?: Combatant): other is Combatant =>
    !!other?.at && !along?.has(other.id) && distanceBetween(other.at, to) > Math.max(5, distanceBetween(other.at, c.at!));
  const holder = grapplerOf(live, c);
  const held = heldBy(live, c);
  let out = updateEncounter(roster, placeCombatant(activeEncounter(roster), c.id, to));
  if (gone(holder)) out = ungrip(view, out, c);
  if (gone(held)) out = ungrip(view, out, held);
  return out;
}

/** 2014: "The whirlwind ends if the djinni loses sight of it." */
export function loseSight(view: FightView, roster: Roster, sight: SightContext): Roster {
  let out = roster;
  for (const zone of activeEncounter(roster).zones ?? []) {
    const c = ruleOf(zone)?.watched && standing(out, zone.condition!.by);
    if (!c || !c.at) continue;
    const { at } = c;
    if (!conditionsOf(now(view, out), c).includes('blinded') && zoneSquares(zone).some((s) => clearLine(sight, at, s))) continue;
    out = say(out, `${combatantName(c, out)} loses sight of ${zone.label}.`);
    const enc = activeEncounter(out);
    out = dropConcentration(updateEncounter(out, { ...enc, zones: enc.zones?.filter((z) => z.id !== zone.id) }), c);
  }
  return out;
}

/** 2014 lets anybody spend an action on it: friends within reach who are caught. */
export const pullsFor = (view: FightView, c: Combatant): { held: Combatant; snare: Affliction }[] =>
  view.encounter.combatants.flatMap((held) => {
    if (held.id === c.id || held.kind !== c.kind || !held.at || !c.at || distanceBetween(c.at, held.at) > 5) return [];
    const snare = snareOn(view, held);
    return snare && spinning(view, snare) ? [{ held, snare }] : [];
  });

const spinning = (view: FightView, snare: Affliction): Zone | undefined =>
  view.encounter.zones?.find((z) => z.id === snare.zone?.id && ruleOf(z)?.moves);

/** `tearFree`, and out of the whirlwind, "to the nearest space outside" it. */
export function tearOut(
  view: FightView, roster: Roster, c: Combatant, held: Combatant = c, rng: Rng = defaultRng, sight?: SightContext,
): Roster {
  const snare = snareOn(view, held);
  const out = tearFree(view, roster, c, rng, held);
  const zone = snare && spinning(view, snare);
  if (!zone || !held.at || activeEncounter(out).afflictions?.some((a) => a.id === snare.id)) return out;
  const from = held.at;
  const { combatants } = activeEncounter(out);
  const ring = zoneSquares({ ...zone, feet: zone.feet + 10 }).filter((s) =>
    !inZone(zone, s) && !combatants.some((x) => x.at && x.at.x === s.x && x.at.y === s.y) &&
    (!sight || (walkable(sight, s) && clearLine(sight, from, s))));
  const to = nearest(from, ring);
  if (!to) return out;
  return crossSpellZones(view, shift(view, out, held, to), held.id, [from, to], rng).roster;
}
