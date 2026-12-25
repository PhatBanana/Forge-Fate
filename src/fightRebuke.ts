import { appendLog, distanceBetween } from './encounter';
import { blocksOn, castingOf, payForCast, spellsFor, wastedCast, waysToPay } from './casting';
import type { Rng } from './engine/dice';
import { CANNOT_REACT } from './engine/reactions';
import { lineOfSight } from './engine/sight';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowIn, noReactionYet, reactionSpentOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { silencedAt } from './fightSight';
import { now } from './fightAfflictions';
import { calledSlot, counters } from './fightCounter';
import { arrive, knows } from './fightSpells';
import type { StrikeContext } from './fightStrike';

/**
 * §214: Hellish Rebuke, the one reaction asked for once the damage is in.
 *
 * The SRD data has what it does, but not its casting time's "which you take
 * when damaged by a creature within 60 feet of you that you can see".
 */
const ID = 'hellish-rebuke';
const REACH = 60;

/** Whoever `byId` hurt between the two rosters is asked, one at a time. */
export function rebukes(
  view: FightView,
  before: Roster,
  after: Roster,
  byId: string | undefined,
  field: StrikeContext,
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  if (!field.react || !byId) return after;
  // The tally, not hit points: temporary ones soaking it up is still damage.
  const taken = (r: Roster, id: string) => activeEncounter(r).tally?.[id]?.taken ?? 0;
  return activeEncounter(after).combatants
    .filter((c) => c.id !== byId && taken(after, c.id) > taken(before, c.id))
    .reduce((out, c) => rebuke(view, out, c.id, byId, field, rng, tell), after);
}

function rebuke(
  view: FightView,
  roster: Roster,
  id: string,
  byId: string,
  field: StrikeContext,
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  const live = now(view, roster);
  const c = live.encounter.combatants.find((one) => one.id === id);
  const foe = live.encounter.combatants.find((one) => one.id === byId);
  if (c?.kind !== 'character' || !foe || (foe.kind === 'monster' && foe.hp <= 0)) return roster;
  if (noReactionYet(live, c) || reactionSpentOf(live, c) || hpNowIn(live, roster, c) <= 0) return roster;
  if (conditionsOf(live, c).some((one) => CANNOT_REACT.includes(one))) return roster;
  if (!knows(view, roster, c, byId, field)) return roster;
  if (c.at && foe.at && distanceBetween(c.at, foe.at) > REACH) return roster;
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  const ctx = view.buildOf(c.rosterId);
  const spell = ctx && spellsFor(ctx, 'reaction').find((s) => s.id === ID);
  if (!entry || !ctx || !spell) return roster;
  if (blocksOn(ctx, entry.play, spell, !!c.at && silencedAt(live.encounter, c.at)).length) return roster;
  // A bigger slot is more fire, so each one they have is a choice of its own.
  const ways = waysToPay(ctx, entry.play, spell)
    .slice(0, 6)
    .map((pay) => ({ ...pay, id: `${ID}-${pay.kind}-${pay.level}` }));
  if (!ways.length) return roster;
  const at = combatantName(foe, roster);
  const said = field.react?.(
    c,
    { by: at, label: spell.name, hurt: true },
    ways.map((way) => ({ id: way.id, label: `${spell.name}, ${calledSlot(way)}` })),
  );
  const way = ways.find((w) => w.id === said);
  if (!way) return roster;

  const name = combatantName(c, roster);
  const paid = payForCast(ctx, entry.play, spell, way);
  const heard = (line: string) => {
    tell?.(line);
    field.reacted?.(line);
  };
  let out = updatePlay(roster, entry.id, paid.play);
  out = updateEncounter(out, appendLog(activeEncounter(out), `${name} ${paid.log.slice(0, -1)} at ${at}.`));
  heard(`${name} casts ${spell.name} at ${at}.`);
  // It is a spell like any other, so it can be stopped like any other.
  const countered = counters(view, out, { caster: c, spell, level: way.level }, field, rng, tell);
  out = countered.roster;
  if (countered.stopped) {
    const { play } = out.entries.find((e) => e.id === entry.id)!;
    return updatePlay(out, entry.id, wastedCast(entry.play, paid.play, spell, countered.stopped === '2024', play));
  }
  const { effect } = castingOf(ctx, entry.play, spell, way.level)!;
  if (effect.kind !== 'save') return out;
  return arrive(now(view, out), out, {
    by: { name, id }, label: spell.name, effect, spell: true, tell: heard,
    coverAt: (square) => (c.at ? lineOfSight(field.sight, c.at, square).cover : 'none'),
  }, [byId], rng);
}
