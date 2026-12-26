import type { Square } from '../encounter';
import { keyOf } from '../terrain';
import { expectedTotal, parseNotation } from './dice';
import { hitChance } from './dpr';
import { isShot } from './aim';
import { routineReach } from './strikes';
import type { Strike } from './strikes';

/**
 * What a monster does on its turn, decided rather than driven.
 *
 * Every monster turn in this app has been hand-driven: the DM picks the
 * token, arms Move, clicks a square, opens the menu, picks the attack, clicks
 * the target. That is fine for one ogre and miserable for eight goblins, and
 * it is the single biggest reason the battle screen is slower to run than a
 * sheet of paper.
 *
 * So this decides, and hands the decision back with its reasoning attached.
 * It does **not** act: the caller shows the plan, the DM approves it, and
 * only then does anything move. An AI that acted on its own would be a worse
 * tool, because the DM is the one who knows that these particular goblins are
 * cowards.
 *
 * ## What it is, and is not
 *
 * Pure, deterministic, and free of the roster and the encounter model - it
 * takes a flat view of who is standing where, and a function that prices a
 * square. That is what lets it be tested against a hand-drawn battlefield
 * rather than a mocked React tree, and what keeps the fog, the hazards and
 * the walk rules in the caller where they already live and are already
 * tested: the price it is handed is the price the DM's own click would pay,
 * hazard-avoiding route and all.
 *
 * It rolls no dice. The odds it weighs are expectations - `hitChance` against
 * the target's AC, average damage off the same notation the dice use - so the
 * plan does not change when you look at it twice.
 */

/** One combatant, flattened to the fields a decision actually turns on. */
export interface Actor {
  id: string;
  name: string;
  /** Which side. Nothing ever plans an attack on its own side. */
  side: 'party' | 'foe';
  at?: Square;
  hp: number;
  ac: number;
  /** §233: standing there and no trouble to an archer: paralyzed, stunned and so on. */
  harmless?: boolean;
  /** Out of the fight - dropped, or not yet woken. Neither target nor threat. */
  out?: boolean;
}

export interface PlannedMove {
  to: Square;
  /** Feet, priced by the caller's own walk. */
  cost: number;
  /** True when this took the Dash, which is why no attack came with it. */
  dash: boolean;
}

/** Somewhere it could stand, and the feet to get there. */
export interface Spot {
  at: Square;
  cost: number;
}

/** §206: a spell it would cast, or since §207 a breath, from where, and what is expected of it. */
export interface CastPlan extends Spot {
  /** The ability that lists it, and the spell. */
  ability: string;
  /** Absent for a breath or a burst, which is the ability itself (§207). */
  spellId?: string;
  label: string;
  /** Absent for a cantrip. */
  level?: number;
  /** Absent for what it can cast all day. */
  left?: number;
  /** "Recharge 5-6", for one that has to come back. */
  recharge?: string;
  /** Where its ground lies, for one that has some. */
  placed?: { at: Square; angle: number };
  targetIds: string[];
  /** Who else is in it, that it does not know of: down, or hidden. */
  also?: string[];
  /** Damage expected of it, by whom it is expected to hurt. */
  expected: Record<string, number>;
  /** §246: it leaves them held, so it comes before the swings it goes with. */
  holds?: true;
  /** §258: only for somebody the round's own blows have got hold of first. */
  after?: true;
  /** §252: what it is worth besides its damage, in the same points: the damage
      somebody held will not do, or the hit points somebody hurt gets back. */
  held?: Record<string, number>;
  /** §252: the conditions that worth is for. Absent for a healing. */
  leaves?: string[];
  /** §252: done with its bonus action. */
  bonus?: true;
  /** How many of them that would drop, and all of it added up, none of it
      counted past the hit points there are to take. */
  kills: number;
  dealt: number;
}

export interface TurnPlan {
  /** Absent when it is already standing where it wants to be. */
  move?: PlannedMove;
  /** Absent when the whole plan is to walk, or to do nothing. */
  targetId?: string;
  /** The round it means to throw. Empty when it is not attacking. */
  strikes: Strike[];
  /** §233: the damage expected of that round, from where it means to stand. */
  expected?: number;
  /** §206: or the spell it casts instead. §246: or as well, where its
      Multiattack allows one, and then `strikes` is what is left of the round. */
  cast?: CastPlan;
  /** §208: or it spends the action getting out of what holds it. */
  tear?: true;
  /** §252: and with its bonus action, once it has walked. */
  extra?: CastPlan;
  /** One sentence for the DM, saying why. This is what makes overriding it
      a judgement rather than a guess. */
  reason: string;
}

export interface Alongside {
  cast: CastPlan;
  drop: number;
  /** Which attacks it may cost, where the block says. */
  from?: string[];
}

/** The round, less the attacks worth least of those it may give up. */
export type Left = (drop: number, from?: readonly string[]) => Strike[];

export interface TurnInput {
  self: Actor;
  /** Everyone on the field, `self` included or not - it is filtered out. */
  actors: Actor[];
  /**
   * The rounds it could throw, each entire. `routineOptions` builds these:
   * one entry for a Multiattack, or one per single attack.
   */
  options: Strike[][];
  /** Feet of ordinary movement left, and what a Dash would raise it to. */
  budget: { base: number; dash: number };
  /**
   * What it costs to stand on a square, in feet, or null for nowhere it can
   * get to. The caller's Dijkstra, hazards and all - so a plan never routes
   * through a wall of fire that the DM's own click would have gone around.
   */
  priceOf: (at: Square) => number | null;
  /** Every square the walk can reach, which is the search space. */
  candidates: Square[];
  /**
   * How far a square is from the nearest enemy **by walking**, or null when
   * there is no route at all.
   *
   * Only used to decide which way to run when nothing can be attacked, and it
   * has to be a walk rather than a straight line. A goblin standing against
   * the west wall of its room, with the party a long way west, is exactly the
   * same crow-flies distance from them wherever inside the room it steps - so
   * a planner measuring in straight lines concludes it cannot get closer and
   * stands there for the whole fight. The door is the way out and only a walk
   * knows that. `walkMap` takes several sources at once for precisely this.
   *
   * Absent falls back to the straight line, which is right for open ground and
   * is what the tests on open ground assume.
   */
  approach?: (at: Square) => number | null;
  /** §219: whether an attack from one square can get to another at all. Absent,
      nothing is ever in the way. */
  clear?: (from: Square, to: Square) => boolean;
  /**
   * §147: this creature has broken and wants out.
   *
   * The whole plan inverts: it stops looking for somebody to hit and looks
   * for the square furthest from the party it can reach. Everything else -
   * what the ground costs, who is standing where, whether a Dash is
   * affordable - is the same question asked the other way round, which is
   * why this is a flag rather than a second planner.
   */
  fleeing?: boolean;
  /** §206: the best spell it could cast from one of these squares. The caller's,
      because what a spell does and who is in it are the battle's to know. */
  castFrom?: (spots: Spot[]) => CastPlan | null;
  /** §252: what it could do with its bonus action from where it ends up. */
  bonusFrom?: (spot: Spot) => CastPlan | null;
  /** §246: what its Multiattack would let it use from this square, and the
      attacks each one costs. §258: with whom the rest of the round is for, and
      what is left of it once so many are given up. */
  alongside?: (spot: Spot, foeId: string, left: Left) => Alongside[];
  /** §246: what a hit's poison is worth against one of them, saved against and all. */
  bites?: (strike: Strike, foeId: string) => number;
  /** §258: whether an attack may be used on them, `before` it being what the
      same round will already have done. */
  may?: (strike: Strike, foeId: string, before: Strike[]) => boolean;
  /** §258: what a run at them adds, going to this square to throw this round. */
  chargeOn?: (routine: Strike[], foeId: string, spot: Spot) => { worth: number; name: string } | null;
  /** §209: somebody it could web from one of these squares, for when there is nobody to hurt. */
  webFrom?: (spots: Spot[]) => CastPlan | null;
  /** §242: dazed. It steps or it acts, so whatever it does it does from here. */
  oneThing?: boolean;
  /** §208: the web or vines it could spend its action tearing out of. */
  snare?: string;
}

/** Feet between two squares, on the one rule every distance here runs on:
    a diagonal costs the same as a step, so it is Chebyshev times five. */
export const feetBetween = (a: Square, b: Square): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;

/** What a round is worth against a given AC, before any dice are rolled.
    §233: `hindered` picks out the ones at disadvantage. §246: `more` is what a
    hit brings besides its own dice. */
export function expectedDamage(
  strikes: Strike[], ac: number, hindered?: (strike: Strike) => boolean, more?: (strike: Strike) => number,
): number {
  let total = 0;
  for (const strike of strikes) {
    const chance = hitChance(strike.toHit, ac) ** (hindered?.(strike) ? 2 : 1);
    for (const part of strike.damage) {
      const parsed = parseNotation(part.dice);
      if (parsed) total += chance * expectedTotal(parsed);
    }
    if (more) total += chance * more(strike);
  }
  return total;
}

const alive = (a: Actor): boolean => !a.out && a.hp > 0 && a.at !== undefined;

/**
 * A plan, scored so the best one wins by comparison rather than by a magic
 * number. Read in order: something it can drop this turn beats everything;
 * then the most damage it can expect to do; then the least walking to do it.
 * The last two entries are ids, so a tie never depends on iteration order.
 */
type Score = [lethal: number, expected: number, closeness: number, foe: string, square: string];

const better = (a: Score, b: Score): boolean => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    // Ids sort ascending; everything before them sorts descending.
    if (i >= 3) return String(a[i]) < String(b[i]);
    return (a[i] as number) > (b[i] as number);
  }
  return false;
};

/**
 * Decide the turn.
 *
 * ## The rules, in the order they apply
 *
 * 1. **Attack if you can.** Every round it could throw, against every living
 *    enemy, from every square it can afford to stand on - the best of those
 *    wins. A kill beats more damage, more damage beats a shorter walk.
 *    §206: a spell is weighed the same way, and wins when it does more.
 *    §246: so is a spell in place of one of the attacks.
 * 2. **Do not Dash into an attack.** Dashing *is* the action, so a square
 *    only reachable by Dashing is a square you arrive at with nothing left to
 *    do. Attack plans are priced against ordinary movement only.
 * 3. §209: **Otherwise web somebody**, when it has one ready and nobody in reach.
 * 4. **Otherwise close.** Nothing in reach means walking at whatever the
 *    nearest enemy is, as far as the budget allows, Dash included - because
 *    a monster that cannot reach anybody should be running, not standing.
 * 5. **Otherwise hold**, and say so.
 *
 * §252: and whatever it does, a bonus action goes with it when there is one
 * worth using from where it ends up.
 */
export function planTurn(input: TurnInput): TurnPlan {
  const plan = decide(input);
  const { self, actors, bonusFrom } = input;
  const acts = plan.strikes.length || plan.cast || plan.tear;
  // Dazed, it has one thing to do. Broken, it is only leaving.
  if (!bonusFrom || !self.at || input.fleeing || (input.oneThing && (acts || plan.move))) return plan;
  const extra = bonusFrom({ at: plan.move?.to ?? self.at, cost: 0 });
  if (!extra) return plan;
  return { ...plan, extra, reason: `${plan.reason} As a bonus action it ${using(extra, actors)}.${leaving(extra)}${caughtToo(extra, actors)}` };
}

const named = (ids: string[], actors: Actor[]) => ids.map((id) => actors.find((f) => f.id === id)?.name ?? id);
const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]);
const using = (cast: CastPlan, actors: Actor[]) => {
  const cost = [cast.level ? `level ${cast.level}` : '', cast.left === undefined ? '' : `${cast.left} left`, cast.recharge?.toLowerCase() ?? ''].filter(Boolean).join(', ');
  return `${cast.spellId ? 'casts' : 'uses'} ${cast.label} on ${listed(named(cast.targetIds, actors))}${cost ? ` (${cost})` : ''}`;
};
const caughtToo = (cast: CastPlan, actors: Actor[]) =>
  (cast.also ? ` ${listed(named(cast.also, actors))}, down or hidden, would be caught in it too.` : '');
/** §252: why something that does little damage, or none, was worth doing. */
const leaving = (cast: CastPlan) =>
  (cast.leaves?.length ? ` A failed save leaves ${cast.targetIds.length > 1 ? 'each of them' : 'them'} ${listed(cast.leaves)}.` : '');

function decide(input: TurnInput): TurnPlan {
  const { self, actors, options, budget, priceOf, candidates } = input;

  const foes = actors.filter((a) => a.id !== self.id && a.side !== self.side && alive(a));
  if (!self.at) {
    return { strikes: [], reason: `${self.name} is not on the map.` };
  }
  if (foes.length === 0) {
    return { strikes: [], reason: `${self.name} has nothing left to fight.` };
  }

  /*
    Somebody is standing there.

    The walk the caller hands in prices occupied squares like any other - it
    is a map of the ground, not of the crowd - so the crowd is subtracted
    here. Everyone with a square counts, dropped included, because that is
    exactly the rule the DM's own click obeys: a plan that cannot be run when
    the DM presses the button is worse than no plan.
  */
  const taken = new Set(
    actors.filter((a) => a.id !== self.id && a.at).map((a) => keyOf(a.at!)),
  );

  // The square it is already on is always a candidate, and costs nothing.
  const here = self.at;
  const spots: Spot[] = [{ at: here, cost: 0 }];
  for (const at of candidates) {
    if (at.x === here.x && at.y === here.y) continue;
    if (taken.has(keyOf(at))) continue;
    const cost = priceOf(at);
    if (cost === null || cost > budget.dash) continue;
    spots.push({ at, cost });
  }

  /*
    §147: broken, and running. Answered before any routine is scored,
    because a creature that has broken is not choosing between attacks - it
    is choosing a direction. The Dash is always allowed: there is no attack
    to protect, which is the same reason Rule 4 allows it.
  */
  const tear: TurnPlan | null = input.snare
    ? { strikes: [], tear: true, reason: `${self.name} is held by ${input.snare} and tries to break free.` }
    : null;
  if (input.fleeing) {
    if (tear) return tear;
    const awayFrom = (at: Square): number =>
      input.approach
        ? (input.approach(at) ?? Infinity)
        : Math.min(...foes.map((f) => feetBetween(at, f.at!)));

    let furthest: { at: Square; cost: number; gap: number } | null = null;
    for (const spot of spots) {
      const gap = awayFrom(spot.at);
      // Infinity means no route from the party at all, which for a fleeing
      // creature is the best possible square rather than a disqualifying one.
      if (!furthest || gap > furthest.gap || (gap === furthest.gap && spot.cost < furthest.cost)) {
        furthest = { at: spot.at, cost: spot.cost, gap };
      }
    }
    const standingGap = awayFrom(here);
    if (!furthest || furthest.cost === 0 || furthest.gap <= standingGap) {
      /*
        Cornered. There is nowhere better to be, so it turns and fights -
        which is the DMG's own rule and the reason morale makes a fight
        end sooner rather than makes it a chase: a creature with its back
        to a wall is a creature that has stopped fleeing.
      */
      return { strikes: [], reason: `${self.name} is cornered and turns to fight.` };
    }
    return {
      move: { to: furthest.at, cost: furthest.cost, dash: furthest.cost > budget.base },
      strikes: [],
      reason: `${self.name} has broken and runs.`,
    };
  }

  /*
    §233: a shot with somebody at its elbow is at disadvantage. Stepping away
    first would cost it a swing from whoever it left, so somebody beside it now
    counts wherever it goes. That is what makes a goblin draw its scimitar.
  */
  const pressed = (at: Square) => foes.some((f) => !f.harmless && feetBetween(at, f.at!) <= 5 && (input.clear?.(at, f.at!) ?? true));
  const pressedHere = pressed(here);
  const elbow = new Map<string, boolean>();
  const atElbow = (at: Square) => {
    const key = keyOf(at);
    if (!elbow.has(key)) elbow.set(key, pressedHere || pressed(at));
    return elbow.get(key)!;
  };

  // §242: how far it can walk and still act.
  const near = input.oneThing ? 0 : budget.base;
  let best: { score: Score; plan: TurnPlan; foe: Actor; spot: Spot } | null = null;
  const bites = (foe: Actor) => input.bites && ((s: Strike) => input.bites!(s, foe.id));
  /** What a round is worth on this one from here. */
  const worthAt = (routine: Strike[], foe: Actor, at: Square): number => {
    const gap = feetBetween(at, foe.at!);
    return expectedDamage(routine, foe.ac, atElbow(at) ? (s) => !s.closeOk && isShot(s, gap) : undefined, bites(foe));
  };
  const said = (routine: Strike[], foe: Actor, cost: number, drops: boolean) => {
    const label = routine.length > 1 ? `${routine.length} attacks` : routine[0].label;
    if (drops) return `${foe.name} is within one round of dropping — ${label}${cost > 0 ? `, after ${cost} ft` : ''}`;
    return cost > 0 ? `Closes ${cost} ft on ${foe.name} and attacks — ${label}` : `${foe.name} is already in reach — ${label}`;
  };

  for (const whole of options) {
    for (const foe of foes) {
      const routine = input.may ? whole.filter((s, i) => input.may!(s, foe.id, whole.slice(0, i))) : whole;
      if (!routine.length) continue;
      const reach = routineReach(routine);
      const shoots = routine.some((s) => s.range?.ranged && !s.closeOk);
      const free = expectedDamage(routine, foe.ac, undefined, bites(foe));
      for (const spot of spots) {
        // Rule 2: an attack has to be affordable without the Dash.
        if (spot.cost > near) continue;
        const gap = feetBetween(spot.at, foe.at!);
        if (gap > reach) continue;
        const run = input.chargeOn?.(routine, foe.id, spot);
        const expected = (shoots && atElbow(spot.at) ? worthAt(routine, foe, spot.at) : free) + (run?.worth ?? 0);

        const score: Score = [
          expected >= foe.hp ? 1 : 0,
          expected,
          -spot.cost,
          foe.id,
          keyOf(spot.at),
        ];
        if (best && !better(score, best.score)) continue;
        // Asked last because a line of sight is the dearest question here.
        if (input.clear && !input.clear(spot.at, foe.at!)) continue;

        best = {
          score, foe, spot,
          plan: {
            ...(spot.cost > 0 ? { move: { to: spot.at, cost: spot.cost, dash: false } } : {}),
            targetId: foe.id,
            strikes: routine,
            expected,
            reason: `${said(routine, foe, spot.cost, expected >= foe.hp)}${run ? `, with ${run.name}` : ''}.`,
          },
        };
      }
    }
  }

  /*
    §206: a spell or a swing. A tie is the swing's, which costs it nothing.
    Neither is counted past what is left to take, so a goblin on its last hit
    point is not worth a Cone of Cold.
  */
  type Worth = [kills: number, dealt: number];
  const more = (a: Worth, b: Worth) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1] + 1e-9);
  let mostly: Worth = best ? [best.score[0], Math.min(best.score[1], best.foe.hp)] : [0, 0];
  let chosen = best?.plan;

  /*
    §246: a round with something else in it. From where the round would be
    thrown, and from right beside them, since a constrictor bites from further
    off than it squeezes. The swings it gives up are the ones worth least.
  */
  if (best && input.alongside) {
    const { foe, spot, plan: { strikes: whole } } = best;
    const beside = spots
      .filter((s) => s.cost <= near && feetBetween(s.at, foe.at!) <= 5 && (input.clear?.(s.at, foe.at!) ?? true))
      .reduce<Spot | null>((a, s) => (a && a.cost <= s.cost ? a : s), null);
    for (const at of beside && keyOf(beside.at) !== keyOf(spot.at) ? [spot, beside] : [spot]) {
      const each = (s: Strike) => worthAt([s], foe, at.at);
      const left: Left = (drop, from) => {
        const least = whole.map((s, i) => ({ s, i })).filter(({ s }) => !from || from.includes(s.label))
          .sort((a, b) => each(a.s) - each(b.s)).slice(0, drop).map(({ i }) => i);
        return least.length < drop ? [] : whole.filter((_, i) => !least.includes(i));
      };
      for (const { cast, drop, from } of input.alongside(at, foe.id, left)) {
        const strikes = left(drop, from);
        if (!strikes.length) continue;
        const swung = worthAt(strikes, foe, at.at);
        const worth: Worth = [0, 0];
        for (const id of new Set([foe.id, ...cast.targetIds])) {
          const hp = foes.find((f) => f.id === id)?.hp;
          const does = (cast.expected[id] ?? 0) + (id === foe.id ? swung : 0);
          const drops = hp !== undefined && does >= hp;
          worth[0] += drops ? 1 : 0;
          worth[1] += drops ? hp : does + (cast.held?.[id] ?? 0);
        }
        if (!more(worth, mostly)) continue;
        mostly = worth;
        chosen = {
          ...(at.cost > 0 ? { move: { to: at.at, cost: at.cost, dash: false } } : {}),
          targetId: foe.id,
          strikes,
          expected: swung,
          cast,
          reason: `${said(strikes, foe, at.cost, swung + (cast.expected[foe.id] ?? 0) >= foe.hp)}, and ${using(cast, actors)}.${leaving(cast)}${caughtToo(cast, actors)}`,
        };
      }
    }
  }

  const cast = input.castFrom?.(spots.filter((s) => s.cost <= near));
  if (cast && more([cast.kills, cast.dealt], mostly)) {
    const does = using(cast, actors);
    const all = cast.targetIds.length;
    return {
      ...(cast.cost > 0 ? { move: { to: cast.at, cost: cast.cost, dash: false } } : {}),
      strikes: [],
      cast,
      reason: `${cast.cost > 0 ? `Moves ${cast.cost} ft and ${does}` : `${does[0].toUpperCase()}${does.slice(1)}`}${
        cast.kills ? `, which should drop ${cast.kills === all ? (all > 1 ? 'them all' : 'them') : cast.kills === 1 ? 'one of them' : `${cast.kills} of them`}` : ''
      }.${leaving(cast)}${caughtToo(cast, actors)}`,
    };
  }

  if (chosen) return chosen;
  // Nobody to hit from here, and it is not going anywhere until it is out.
  if (tear) return tear;

  // §209: hold somebody still for the next turn. It is no substitute for a
  // bite, so it waits until there is nobody to bite.
  const web = input.webFrom?.(spots.filter((s) => s.cost <= near));
  if (web) {
    const on = actors.find((f) => f.id === web.targetIds[0])?.name ?? web.targetIds[0];
    return {
      ...(web.cost > 0 ? { move: { to: web.at, cost: web.cost, dash: false } } : {}),
      strikes: [],
      cast: web,
      reason: `Nobody to hit from here. ${web.cost > 0 ? `Moves ${web.cost} ft and uses` : 'Uses'} ${web.label} on ${on}${web.recharge ? ` (${web.recharge.toLowerCase()})` : ''}.`,
    };
  }

  /*
    Rule 4. Nothing can be attacked from anywhere it can afford to stand, so
    the turn is a walk: whichever reachable square leaves it closest to the
    nearest enemy. The Dash is allowed here precisely because there is no
    attack to protect.

    "Closest" is measured by walking when the caller can say - see `approach`.
    The straight line is only the fallback, and only right on open ground.
  */
  const distanceFromNearest = (at: Square): number => {
    if (input.approach) {
      const walked = input.approach(at);
      // No route at all is infinitely far, not zero: a square the party
      // cannot be reached from must never look like the best place to stand.
      return walked === null ? Infinity : walked;
    }
    return Math.min(...foes.map((f) => feetBetween(at, f.at!)));
  };

  let closest: { at: Square; cost: number; gap: number } | null = null;
  for (const spot of spots) {
    const gap = distanceFromNearest(spot.at);
    if (
      !closest ||
      gap < closest.gap ||
      // Same distance for less walking is the same result for less risk.
      (gap === closest.gap && spot.cost < closest.cost)
    ) {
      closest = { at: spot.at, cost: spot.cost, gap };
    }
  }

  const standing = distanceFromNearest(here);
  if (!closest || closest.cost === 0 || closest.gap >= standing) {
    return {
      strikes: [],
      reason: `${self.name} can reach nobody and get no closer — holds.`,
    };
  }

  const nearest = foes.reduce((a, b) =>
    feetBetween(closest!.at, a.at!) <= feetBetween(closest!.at, b.at!) ? a : b,
  );
  const dash = closest.cost > budget.base;
  return {
    move: { to: closest.at, cost: closest.cost, dash },
    strikes: [],
    reason: `Nothing in reach — ${dash ? 'Dashes' : 'moves'} ${closest.cost} ft toward ${nearest.name}.`,
  };
}
