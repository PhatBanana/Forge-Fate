import { appendLog } from './encounter';
import type { Monster } from './data/monsters';
import { holdsNothing, pairOf, riderOf } from './engine/monsterHolds';
import type { Combatant } from './encounter';
import { applyDefences } from './engine/defences';
import type { Rider, SpellHold } from './engine/spellEffects';
import { asSwing } from './engine/swallow';
import { drain, landDamage, takenOf } from './fightDamage';
import { noteDice } from './fightDice';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import type { Strike } from './engine/strikes';
import { gripOf, wantsOf } from './engine/wants';
import { combatantName } from './hitPoints';
import { defencesOf, hpNowIn, sizeOf } from './fightFacts';
import { sizeRank } from './engine/shove';
import type { FightView } from './fightFacts';
import { afflict, afflictFor, clingsTo, heldBack, landedAs, listed, now, shakeOff, sparedBy } from './fightAfflictions';
import { rollSave, saveOddsFor } from './fightSaves';
import { pushAway } from './fightGrapple';
import type { SightContext } from './engine/sight';

/**
 * §200: a stat block's strike with the condition its own words give it.
 *
 * Attached at the swing and not in `strikeOf`, which a first visit downloads:
 * reading the blocks is the battle screen's business.
 */
export function withRider(monster: Monster, strike: Strike): Strike {
  if (strike.inflicts || strike.wants || strike.grip) return strike;
  const ability = monster.actions.find((a) => a.name === strike.label);
  // §258: who it may be used on, and what its own grip does for it.
  const wants = ability && wantsOf(ability.desc);
  const grip = ability && gripOf(monster, ability.desc);
  if (wants || grip) strike = { ...strike, ...(wants ? { wants } : {}), ...(grip ? { grip } : {}) };
  const inflicts = ability && riderOf(asSwing(monster, ability));
  if (!inflicts) return strike;
  // §230: a few blocks list the poison their save is for among the blow's own dice.
  const { bites } = inflicts;
  const own = bites
    ? strike.damage.filter((p) => p.dice.replace(/ /g, '') !== bites.dice || p.type.toLowerCase() !== bites.type)
    : strike.damage;
  return { ...strike, inflicts, ...(own.length ? { damage: own } : {}) };
}

/** §230: what the poison did, on top of the blow. */
function bitten(
  view: FightView, roster: Roster, target: Combatant, by: string, strike: Strike,
  bites: NonNullable<Rider['bites']>, share: number, rng: Rng,
): { dealt: number; type: string; notes: string[] } {
  const parsed = parseNotation(bites.dice);
  const rolled = parsed && rollNotation(parsed, rng);
  if (rolled) noteDice(by, `${strike.label} damage`, rolled);
  const { dealt, notes } = applyDefences(
    Math.floor(Math.max(0, rolled?.total ?? 0) * share),
    { type: bites.type, magical: strike.magical, spell: strike.spell },
    defencesOf(now(view, roster), target),
  );
  return { dealt, type: bites.type, notes };
}

/**
 * §200: what a hit does besides hurting - a ghoul's claws, a Ray of Sickness.
 *
 * Asked once the blow is written, so the save is rolled by somebody who has
 * already taken it. From there it is an affliction like any spell's: the same
 * repeat saves, clocks and ways of ending (§167).
 */
export function landRider(
  view: FightView,
  roster: Roster,
  targetId: string,
  by: string,
  strike: Strike,
  rng: Rng,
  /** Said for the players: whether they saved, not by how much or why not. */
  tell?: (line: string) => void,
  /** §238: what the blow did, by type, after what they shrug off. */
  took: Record<string, number> = {},
  /** §255: whether this blow is what took them to 0. */
  felled = false,
  /** §262: whether it was rolled at advantage. */
  keen = false,
  /** §265: the ground, for a hit that moves them over it. */
  sight?: SightContext,
): Roster {
  const seen = now(view, roster);
  const target = activeEncounter(roster).combatants.find((c) => c.id === targetId);
  const rider = strike.inflicts;
  const drained = rider?.drains && takenOf(rider.drains, took);
  // §238: what bit it feeds all the same.
  if (rider?.drains?.feeds && target?.kind === 'monster' && target.hp <= 0) return drain(view, roster, target, by, drained!, rider.drains, tell);
  // A corpse is not paralyzed.
  if (!rider || !target || (target.kind === 'monster' && hpNowIn(seen, roster, target) <= 0)) return roster;
  const { dc, bites } = rider;
  let { hold } = rider;
  if (hold.attached && clingsTo(seen, by) === targetId) return roster;
  const more = keen && hold.favoured;
  if (more && !(more.upTo && sizeRank(sizeOf(seen, target)) > sizeRank(more.upTo))) {
    hold = { ...hold, conditions: [...hold.conditions, ...more.conditions], also: more.also ?? hold.also };
  }
  const { label } = strike;
  const spell = !!strike.spell;
  const name = combatantName(target, roster);
  const say = (out: Roster, line: string) => updateEncounter(out, appendLog(activeEncounter(out), line));

  if (rider.fells && felled) return dropped(view, roster, target, by, label, 0, say);
  const empty = holdsNothing(hold);
  // Nothing was taken, so there is nothing to save against.
  if (drained === 0 && empty) return roster;
  // §265: too big for it is too big for all of it. On the floor already, or not
  // to be knocked there, and it still puts them somewhere else.
  const big = rider.moves && hold.upTo && sizeRank(sizeOf(seen, target)) > sizeRank(hold.upTo);
  const moves = big ? undefined : rider.moves;
  const no = big ? `too big to be ${rider.moves!.pull ? 'pulled' : 'pushed'}` : sparedBy(seen, target, hold) ?? (spell ? null : heldBack(seen, target, { by, label, hold }));
  // §239: a kraken's ordinary bite has nothing to say about somebody it is not
  // holding. A Swallow aimed at them does.
  if (no && hold.gripped && (strike.label !== 'Swallow' || no.startsWith('not grappled'))) {
    return strike.label === 'Swallow' ? say(roster, `${name} — ${no}, so not swallowed.`) : roster;
  }
  // §230: what cannot be poisoned can still be hurt by the poison, so it still saves.
  if (no && !bites && !moves) {
    tell?.(`${name} is unaffected.`);
    return say(roster, `${name} — ${no}.`);
  }
  const shift = (to: Roster): Roster => {
    const from = moves && activeEncounter(to).combatants.find((c) => c.id === by)?.at;
    const them = activeEncounter(to).combatants.find((c) => c.id === targetId);
    const put = from && sight && them ? pushAway(now(view, to), to, from, them, moves.feet / 5, sight, rng, moves.pull) : null;
    if (!put) return to;
    const went = `${moves?.pull ? `pulled ${put.feet} feet closer` : `pushed back ${put.feet} feet`}${put.drop > 0 ? `, off a ${put.drop} ft drop` : ''}`;
    tell?.(`${name} is ${went}.`);
    return put.then(say(to, `${name} is ${went}.`));
  };
  let out = roster;
  let verdict = '';
  let total: number | null = null;
  if (dc !== undefined) {
    const against = bites?.type === 'poison' && !hold.conditions.includes('poisoned') ? [...hold.conditions, 'poisoned'] : hold.conditions;
    const odds = saveOddsFor(seen, roster, target, hold.save, { spell, against: moves ? [...against, 'moved'] : against, by });
    if (!odds) return roster;
    const save = rollSave(odds, hold.save, dc, rng);
    total = save.total;
    const share = bites ? (save.pass ? (bites.half ? 0.5 : 0) : 1) : 0;
    if (bites && share) {
      const { dealt, type, notes } = bitten(seen, out, target, by, strike, bites, share, rng);
      const aside = notes.length ? ` (${notes.join('; ')})` : '';
      out = say(out, `${name} — ${save.text} against ${label}, ${dealt} ${type}${aside}.`);
      tell?.(`${name} ${save.pass ? 'saves' : 'fails the save'} against ${label}: ${dealt || 'no'} ${type} damage.`);
      const up = hpNowIn(seen, out, target) > 0;
      out = landDamage(now(view, out), out, target, dealt, by, rng);
      const current = activeEncounter(out).combatants.find(c => c.id === targetId);
      if (!current) return out;
      const fell = up && hpNowIn(now(view, out), out, current) <= 0;
      if (fell && bites.drops) out = dropped(view, out, target, by, label, dc, say);
      if (fell && target.kind === 'monster') return out;
    }
    if (save.pass) {
      if (!share) tell?.(`${name} saves against ${label}.`);
      if (hold.once) out = shakeOff(out, targetId, by, label);
      return share ? out : say(out, `${name} — ${save.text} against ${label}.`);
    }
    if (drained) {
      out = say(out, `${name} — ${save.text} against ${label}.`);
      out = drain(view, out, target, by, drained, rider.drains!, tell);
    }
    if (moves) {
      tell?.(`${name} fails the save against ${label}.`);
      out = shift(say(out, `${name} — ${save.text} against ${label}.`));
    }
    if (empty) return out;
    if (no) return say(out, `${name} — ${no}.`);
    if (!share && !moves) verdict = ` ${save.text},`;
  } else if (moves) {
    out = shift(out);
    if (no) return say(out, `${name} — ${no}.`);
  }
  if (drained && dc === undefined) out = drain(view, out, target, by, drained, rider.drains!, tell);
  if (empty) return out;
  const held = afflictFor(now(view, out), out, target, { by, label, dc: dc ?? 0, spell, hold }, total, rng);
  // §210: a fire or a curse is no condition, and has landed all the same.
  if (!held.landed.length && held.roster === out) return out;
  const does = landedAs(hold, held.landed);
  tell?.(`${name} — ${verdict ? 'fails the save, ' : ''}${does}.`);
  return say(held.roster, `${name} —${verdict} ${does}.`);
}

/** §261: a shambling mound's two slams, once both are in. */
export function landPair(
  view: FightView, roster: Roster, targetId: string, by: string | undefined, landed: readonly string[], rng: Rng,
  tell?: (line: string) => void,
): Roster {
  const fighters = activeEncounter(roster).combatants;
  const swinger = fighters.find((c) => c.id === by);
  const block = swinger?.kind === 'monster' ? view.monsterById(swinger.monsterId) : undefined;
  const pair = block ? pairOf(block) : null;
  if (!by || !pair || landed.filter((label) => label === pair.label).length < 2) return roster;
  let out = roster;
  // Somebody too big to pick up is not held, so the second says nothing of them.
  for (const { label, hold } of pair.holds) {
    out = landRider(view, out, targetId, by, { label, toHit: 0, damage: [], inflicts: { hold } }, rng, tell);
  }
  return out;
}

/**
 * §230: a spider's poison does not kill. Whoever it takes to 0 is stable, and
 * poisoned and paralyzed for an hour, on their feet or not. A monster at 0 is
 * dead here, so this is only ever a character.
 */
function dropped(
  view: FightView, roster: Roster, target: Combatant, by: string, label: string, dc: number,
  say: (out: Roster, line: string) => Roster,
): Roster {
  const entry = target.kind === 'character' ? roster.entries.find((e) => e.id === target.rosterId) : undefined;
  // Killed outright by it: there is nothing to steady.
  if (!entry || entry.play.deathSaves.failures >= 3) return roster;
  const out = updatePlay(roster, entry.id, { ...entry.play, deathSaves: { successes: 3, failures: 0 } });
  const hold: SpellHold = { conditions: ['poisoned', 'paralyzed'], together: true, rounds: 600, save: 'con', concentration: false };
  const held = afflict(now(view, out), out, target, { by, label, dc, spell: false, hold });
  const also = held.landed.length ? `, and ${listed(held.landed)} for an hour` : '';
  return say(held.roster, `${combatantName(target, roster)} is down but stable${also}.`);
}
