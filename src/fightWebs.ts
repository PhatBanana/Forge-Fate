import { noteDice } from './fightDice';
import { appendLog, distanceBetween } from './encounter';
import type { Affliction, Combatant } from './encounter';
import { setHidden, setMonsterTurnSlot } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { maySpend, maySwing, takeSwing } from './play';
import { blocksOn, castingOf, payForCast, spellsFor } from './casting';
import type { Spell } from './data/spells';
import { defaultRng, parseNotation, rollD20, rollDamage } from './engine/dice';
import type { Rng } from './engine/dice';
import { cannotAct, describeOdds, oddsFor } from './engine/advantage';
import { applyDefences } from './engine/defences';
import { exhaustionEffect } from './engine/exhaustion';
import { attacksPerAction } from './engine/features';
import { expectedDamage } from './engine/enemyTurn';
import { asMelee, preferredReach, singleStrikes } from './engine/strikes';
import type { Strike } from './engine/strikes';
import type { Web } from './engine/webs';
import { end, now } from './fightAfflictions';
import { conditionsOf, exhaustionOf, hpNowIn, rulesetOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { crowding, lightSees, silencedAt } from './fightSight';
import type { StrikeContext } from './fightStrike';
import { clearLine } from './engine/sight';
import { reachOf } from './engine/spellEffects';
import { combatantName } from './hitPoints';
import { canDeclareReckless, strikeFor } from './rage';

/**
 * §209: cutting somebody out of a web.
 *
 * A web has an armour class and hit points of its own, and in 2024 destroying
 * it is the only way out. So whoever is in it, or a friend beside them, swings
 * at the web and not at anybody. It takes one swing of an Attack action, or a
 * monster's action. §232: or a cantrip that can be aimed at a thing,
 * from as far as it reaches, for whatever it costs to cast.
 */

export interface Cut {
  web: Affliction & { web: Web };
  held: Combatant;
  strike: Strike;
  /** §232: the cantrip this is, and every beam of it. */
  spell?: { spell: Spell; beams: Strike[] };
}

type Field = Pick<StrikeContext, 'sight' | 'litAt'>;

/** What a swing would do to it on average, its defences and all. */
const worth = (strike: Strike, web: Web): number =>
  strike.damage.reduce((sum, part) => {
    const type = part.type.toLowerCase();
    if (web.immune.includes(type)) return sum;
    return sum + expectedDamage([{ ...strike, damage: [part] }], web.ac) * (web.vulnerable.includes(type) ? 2 : 1);
  }, 0);

const meleeOf = (view: FightView, c: Combatant): Strike[] => {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    return monster ? singleStrikes(monster).flatMap((s) => asMelee(s) ?? []) : [];
  }
  const ctx = view.buildOf(c.rosterId);
  const play = view.roster.entries.find((e) => e.id === c.rosterId)?.play;
  if (!ctx || !play) return [];
  return ctx.attacks.flatMap((line) => (line.hand === 'off' ? [] : asMelee(strikeFor(ctx, play, line)) ?? []));
};

/** The ones whose own words let them be aimed at an object. In 2014 that is one. */
const AT_OBJECTS = { '2014': ['fire-bolt'], '2024': ['fire-bolt', 'eldritch-blast', 'sorcerous-burst', 'starry-wisp'] };

const boltsOf = (view: FightView, c: Combatant): NonNullable<Cut['spell']>[] => {
  if (c.kind !== 'character') return [];
  const ctx = view.buildOf(c.rosterId);
  const play = view.roster.entries.find((e) => e.id === c.rosterId)?.play;
  if (!ctx || !play || play.turn.action) return [];
  const silenced = !!c.at && silencedAt(view.encounter, c.at);
  return spellsFor(ctx, 'action').flatMap((spell) => {
    if (!AT_OBJECTS[ctx.build.ruleset].includes(spell.id) || !maySpend(play, spell, ctx.build.ruleset) || blocksOn(ctx, play, spell, silenced).length) return [];
    const effect = castingOf(ctx, play, spell, 0)?.effect;
    return effect?.kind === 'strikes' ? [{ spell, beams: effect.strikes }] : [];
  });
};

/** §232: every web a cantrip would reach, with the one that does most to it. */
export function burnsFor(view: FightView, c: Combatant, { sight }: Pick<Field, 'sight'>): Cut[] {
  if (!c.at || cannotAct(conditionsOf(view, c)) || hpNowIn(view, view.roster, c) <= 0) return [];
  const bolts = boltsOf(view, c);
  if (!bolts.length) return [];
  const { at } = c;
  return view.encounter.combatants.flatMap((held): Cut[] => {
    const web = held.kind === c.kind && held.at ? view.encounter.afflictions?.find((a) => a.on === held.id && a.web) : undefined;
    if (!web?.web || (held.id !== c.id && !clearLine(sight, at, held.at!))) return [];
    const feet = distanceBetween(at, held.at!);
    const [best] = bolts
      .filter(({ spell }) => (reachOf(spell.range)?.ranged?.normal ?? 0) >= feet)
      .map((spell) => ({ spell, does: spell.beams.reduce((sum, beam) => sum + worth(beam, web.web!), 0) }))
      .sort((a, b) => b.does - a.does);
    return best?.does > 0 ? [{ web: web as Cut['web'], held, strike: best.spell.beams[0], spell: best.spell }] : [];
  });
}

const mayCut = (view: FightView, c: Combatant): boolean => {
  if (cannotAct(conditionsOf(view, c)) || hpNowIn(view, view.roster, c) <= 0) return false;
  if (c.kind === 'monster') return !c.actionSpent;
  const play = view.roster.entries.find((e) => e.id === c.rosterId)?.play;
  return !!play && maySwing(play.turn);
};

/** Every web they could swing at from here, one to a creature, with the weapon
    that does most to it. `useless` is the ones nothing they carry would mark. */
export function cutsFor(view: FightView, c: Combatant, { sight }: Pick<Field, 'sight'>): { cuts: Cut[]; useless: Combatant[] } {
  const cuts: Cut[] = [];
  const useless: Combatant[] = [];
  if (!mayCut(view, c)) return { cuts, useless };
  const mine = meleeOf(view, c);
  for (const held of view.encounter.combatants) {
    // A friend's web, or their own. Nobody frees the other side.
    const web = held.kind === c.kind ? view.encounter.afflictions?.find((a) => a.on === held.id && a.web) : undefined;
    if (!web?.web) continue;
    const self = held.id === c.id;
    const feet = self ? 0 : c.at && held.at ? distanceBetween(c.at, held.at) : Infinity;
    if (!self && (feet === Infinity || !clearLine(sight, c.at!, held.at!))) continue;
    const near = mine.filter((s) => preferredReach(s) >= feet);
    const [best] = near.map((strike) => ({ strike, does: worth(strike, web.web!) })).sort((a, b) => b.does - a.does);
    if (best?.does > 0) cuts.push({ web: web as Cut['web'], held, strike: best.strike });
    else if (feet <= 5) useless.push(held);
  }
  return { cuts, useless };
}

/** One swing at it. Off it comes at no hit points, and until then it remembers. */
export function cutWeb(view: FightView, roster: Roster, c: Combatant, { web: a, held, strike, spell }: Cut, { sight, litAt }: Field, rng: Rng = defaultRng): Roster {
  const { web } = a;
  const name = combatantName(c, roster);
  const whose = held.id === c.id ? '' : ` holding ${combatantName(held, roster)}`;
  const ruleset = rulesetOf(view, c);
  const ctx = c.kind === 'character' ? view.buildOf(c.rosterId) : undefined;
  const mine = c.kind === 'character' ? roster.entries.find((e) => e.id === c.rosterId)?.play : undefined;
  const declared = mine?.turn.reckless === 'armed' && !mine.turn.attacked;
  let left = web.hp;
  const crowded = !!spell && !strike.closeOk && crowding(view, { sight, litAt }, c).length > 0;
  const swings = (spell?.beams ?? [strike]).flatMap((one, i) => {
    // The rest of the beams have nothing left to hit.
    if (i && !left) return [];
    const odds = oddsFor({
      // It is an attack roll like any other, and Strength is what this one is for.
      reckless: (declared || mine?.turn.reckless === 'active') && one.strength,
      favoured: one.favoured,
      attacker: { conditions: conditionsOf(view, c), exhaustion: exhaustionOf(view, c) },
      // A web does not dodge, and has no eyes to be hidden from.
      target: { conditions: [] },
      ruleset,
      adjacent: true,
      crowded,
      ...(held.id !== c.id && held.at ? { attackerSeesTarget: lightSees(view, c, held.at, litAt) } : {}),
    });
    const said = describeOdds(odds);
    const d20 = rollD20(one.toHit - exhaustionEffect(exhaustionOf(view, c), ruleset).d20Penalty, odds.mode, rng);
    noteDice(c.id, `${one.label} to hit`, d20);
    const hit = d20.natural !== 1 && (d20.natural === 20 || d20.total >= web.ac);
    const crit = hit && d20.kept >= (one.critOn ?? 20);
    let dealt = 0;
    if (hit) {
      for (const [n, part] of one.damage.entries()) {
        const parsed = parseNotation(part.dice);
        if (!parsed) continue;
        const rolled = rollDamage(parsed, crit, rng);
        noteDice(c.id, `${one.label} damage`, rolled, n > 0);
        dealt += applyDefences(
          Math.max(0, rolled.total),
          { type: part.type.toLowerCase(), magical: one.magical, spell: one.spell },
          web,
        ).dealt;
      }
    }
    left = Math.max(0, left - dealt);
    return [`${name} — ${one.label} ${d20.total} vs AC ${web.ac}${said ? ` (${said})` : ''} at the ${a.label}${whose}: ${
      hit ? `${crit ? 'CRIT, ' : 'hit, '}${dealt} damage, ${left ? `${left} hit points left` : 'destroyed'}` : 'miss'
    }.`];
  });
  let out = roster;
  for (const line of swings) out = updateEncounter(out, appendLog(activeEncounter(out), line));
  // Attacking gives you away, whatever it was aimed at.
  if (c.hidden !== undefined) {
    out = updateEncounter(out, appendLog(setHidden(activeEncounter(out), c.id, undefined), `${name} attacks from hiding and is revealed.`));
  }
  const freed = `${spell ? 'blasted' : 'cut'} free`;
  if (!left) out = end(now(view, out), out, a, held.id === c.id ? freed : `${freed} by ${name}`);
  else if (left < web.hp) {
    const enc = activeEncounter(out);
    out = updateEncounter(out, {
      ...enc, afflictions: enc.afflictions?.map((x) => (x.id === a.id ? { ...x, web: { ...web, hp: left } } : x)),
    });
  }
  if (c.kind === 'monster') return updateEncounter(out, setMonsterTurnSlot(activeEncounter(out), c.id, 'actionSpent'));
  const entry = out.entries.find((e) => e.id === c.rosterId);
  if (!entry) return out;
  const { play } = entry;
  if (spell) return ctx ? updatePlay(out, entry.id, payForCast(ctx, play, spell.spell, null).play) : out;
  const swung = takeSwing(play, attacksPerAction(ctx?.features ?? []));
  return updatePlay(out, entry.id, {
    ...swung,
    // A web is no enemy, so hacking at one does not keep a rage going.
    roused: play.roused,
    turn: {
      ...swung.turn,
      pressed: play.turn.pressed,
      ...(declared || (ctx && canDeclareReckless(ctx, play)) ? { attacked: true as const } : {}),
      ...(declared ? { reckless: 'active' as const } : {}),
    },
  });
}

/** `AC 10, 5 hit points, immune to bludgeoning`, for the DM's own panel. */
export const webNote = ({ ac, hp, immune }: Web): string =>
  `AC ${ac}, ${hp} hit points${immune.length ? `, immune to ${immune.join(', ')}` : ''}`;
