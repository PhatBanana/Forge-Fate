import { appendLog, distanceBetween } from './encounter';
import type { Combatant } from './encounter';
import type { Rng } from './engine/dice';
import { deflectOf } from './engine/deflect';
import { handsFree, handsOf } from './engine/components';
import type { BuildContext } from './engine/character';
import { killsGiants } from './engine/blessedStrikes';
import { sizeRank } from './engine/shove';
import { lineOfSight } from './engine/sight';
import { asMelee, maxReach, singleStrikes } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { combatantName } from './hitPoints';
import { hpNowIn, rulesetOf, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { now } from './fightAfflictions';
import { mayReact } from './fightReact';
import type { Choice } from './fightReact';
import { arrive, knows } from './fightSpells';
import type { StrikeContext, strikesInto } from './fightStrike';
import { setTurnSlot, resourceLeft, spendResource } from './play';
import { strikeFor } from './rage';
import { resourcesOf } from './sheet';

/**
 * §247: what somebody does back, once a volley at them is over.
 *
 * Riposte and Giant Killer are the reaction spent on a swing. A monk who has
 * stopped a blow outright has spent it already, and throws what they caught
 * with a point of ki. A monster does its own without being asked, as it parries.
 *
 * `fightStrike` hands its own function in, since it is what calls this.
 */

/** What the volley left behind that can be answered, written as it is rolled. */
export interface Swung {
  /** Anything was rolled at them. */
  attacked?: true;
  /** §261: what each blow that landed was, for a monster that needs two. */
  landed?: string[];
  /** A melee attack missed. */
  missed?: true;
  /** A stat block's own Riposte turned one, and this is what it swings. */
  parried?: string;
  /** §268: who got in the way of a blow that then missed. */
  interposed?: string;
  /** §260: asked about an earlier blow of this volley, and let it go. */
  declined?: true;
  /** The last blow they brought down to nothing. */
  stopped?: { label: string; type: string; melee: boolean };
}

/** The reach of a throw, in feet: 5.1's is a thrown weapon and 5.2's is not an attack at all. */
const THROW = { normal: 20, long: 60 };
const MOST = 6;

const levelOf = (ctx: BuildContext, id: string) => ctx.slices.find(({ klass }) => klass.id === id)?.entry.level ?? 0;

/** The Martial Arts die, which 5.2 made one size bigger. */
const monkDie = (level: number, old: boolean) => (level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4) + (old ? 0 : 2);

/** 5.1 gives back only what fits in one hand. */
const TWO_HANDS = /\b(rock|boulder|ballista|mangonel|trebuchet|cannon)\b/i;

type Swing = typeof strikesInto;

interface Option extends Choice {
  go: (roster: Roster) => Roster;
}

/**
 * §260: whether a blow at them may be answered before the next one is rolled.
 * Only then is a volley taken a blow at a time and asked about in between.
 */
export function mayHitBack(view: FightView, roster: Roster, toId: string, field: StrikeContext): boolean {
  const live = now(view, roster);
  const c = live.encounter.combatants.find((one) => one.id === toId);
  const ctx = c?.kind === 'character' ? view.buildOf(c.rosterId) : undefined;
  return !!field.react && !!c && !!ctx && mayReact(live, roster, c) &&
    (ctx.build.classOptionIds.includes('riposte') || killsGiants(ctx));
}

export function replies(
  view: FightView,
  roster: Roster,
  swung: Swung,
  toId: string,
  byId: string | undefined,
  field: StrikeContext,
  swing: Swing,
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  if (!byId || !swung.attacked) return roster;
  const live = now(view, roster);
  const c = live.encounter.combatants.find((one) => one.id === toId);
  const foe = live.encounter.combatants.find((one) => one.id === byId);
  if (!c || !foe) return roster;
  const feet = c.at && foe.at ? distanceBetween(c.at, foe.at) : undefined;
  const name = combatantName(c, roster);
  const heard = (line: string) => {
    tell?.(line);
    field.reacted?.(line);
  };
  const say = (r: Roster, line: string) => updateEncounter(r, appendLog(activeEncounter(r), line));
  // Whatever comes of the swing is said once, through `heard`.
  const strike = (r: Roster, one: Strike, at: Combatant) =>
    swing(now(view, r), { ...field, reacted: undefined }, r, { name, id: c.id }, [one], at, { tell: heard }, rng);
  const push = (r: Roster, what: { label: string; dc: number; dice: string; type: string }, at: Combatant) => {
    const { label, dc, dice, type } = what;
    return arrive(now(view, r), r, {
      by: { name, id: c.id }, label, spell: false, tell: heard,
      effect: { kind: 'save', ability: 'dex', dc, half: false, rolls: [{ dice, type }], many: false },
      coverAt: (square) => (c.at ? lineOfSight(field.sight, c.at, square).cover : 'none'),
    }, [at.id], rng);
  };
  const standing = (one: Combatant) => hpNowIn(live, roster, one) > 0;

  if (c.kind === 'monster') {
    if (!standing(c)) return roster;
    const block = view.monsterById(c.monsterId);
    const back = swung.parried && block && singleStrikes(block).find((s) => s.label === swung.parried);
    if (back && standing(foe) && (feet === undefined || feet <= maxReach(back))) {
      const line = `${name} strikes back.`;
      heard(line);
      return strike(say(roster, line), back, foe);
    }
    const catches = swung.stopped && block?.reactions.map((r) => deflectOf(r.desc)).find(Boolean);
    if (catches && standing(foe) && (feet ?? 0) <= THROW.long && knows(view, roster, c, foe.id, field)) {
      const line = `${name} sends it back at ${combatantName(foe, roster)}.`;
      heard(line);
      return push(say(roster, line), { label: 'Deflect Missile', ...catches }, foe);
    }
    return roster;
  }

  const ctx = view.buildOf(c.rosterId);
  const play = roster.entries.find((e) => e.id === c.rosterId)?.play;
  if (!field.react || !ctx || !play) return roster;
  const change = (r: Roster, to: Parameters<typeof updatePlay>[2]) => updatePlay(r, c.rosterId, to);
  const playIn = (r: Roster) => r.entries.find((e) => e.id === c.rosterId)!.play;
  const at = combatantName(foe, roster);
  const seen = knows(view, roster, c, foe.id, field);
  const old = rulesetOf(live, c) === '2014';
  const pool = (id: string) => {
    const found = resourcesOf(ctx).find((r) => r.resource.id === id);
    return found && resourceLeft(play, found.key, found.max) > 0
      ? { ...found, left: resourceLeft(play, found.key, found.max), spend: (r: Roster) => change(r, spendResource(playIn(r), found.key, found.max)) }
      : null;
  };
  const options: Option[] = [];

  if (!swung.declined && mayReact(live, roster, c) && standing(foe)) {
    const lines = ctx.attacks.filter((a) => a.hand !== 'off').map((a) => strikeFor(ctx, play, a));
    const near = lines.flatMap((s) => asMelee(s) ?? []).find((s) => feet === undefined || feet <= maxReach(s));
    const spent = (r: Roster) => change(r, setTurnSlot(playIn(r), 'reaction', true));
    const dice = swung.missed && near && ctx.build.classOptionIds.includes('riposte') && pool('superiority-dice');
    if (dice) {
      const level = levelOf(ctx, 'fighter');
      const die = `1d${level >= 18 ? 12 : level >= 10 ? 10 : 8}`;
      options.push({
        id: 'riposte',
        label: `Riposte with ${near.label}, a superiority die (${dice.left} left)`,
        go: (r) => {
          const line = `${name} ripostes.`;
          heard(line);
          const [first, ...rest] = near.damage;
          return strike(say(spent(dice.spend(r)), line), { ...near, damage: [{ ...first, dice: `${first.dice}+${die}` }, ...rest] }, foe);
        },
      });
    }
    const weapon = near ?? lines[0];
    if (killsGiants(ctx) && weapon && seen && (feet ?? 0) <= 5 && sizeRank(sizeOf(live, foe)) >= sizeRank('Large')) {
      options.push({
        id: 'giant-killer',
        label: `Giant Killer with ${weapon.label}`,
        go: (r) => {
          const line = `${name} answers the giant (Giant Killer).`;
          heard(line);
          return strike(say(spent(r), line), weapon, foe);
        },
      });
    }
  }

  // The reaction went on the deflecting, so all this asks for is the ki.
  const { stopped } = swung;
  const monk = levelOf(ctx, 'monk');
  const ki = stopped && monk && standing(c) ? pool('ki') : null;
  if (stopped && ki && (!old || (handsFree(handsOf(ctx.build)) > 0 && !TWO_HANDS.test(stopped.label)))) {
    const reach = stopped.melee ? 5 : THROW.long;
    const away = (one: Combatant) => (c.at && one.at ? distanceBetween(c.at, one.at) : 0);
    const open = live.encounter.combatants
      .filter((one) =>
        one.kind !== c.kind && !(one.kind === 'monster' && one.dormant) && standing(one) && away(one) <= reach && knows(view, roster, c, one.id, field) &&
        (!c.at || !one.at || lineOfSight(field.sight, c.at, one.at).visible))
      .sort((a, b) => Number(b.id === foe.id) - Number(a.id === foe.id) || away(a) - away(b));
    const die = monkDie(monk, old);
    const mod = ctx.mods.dex;
    const plus = mod ? (mod > 0 ? `+${mod}` : `${mod}`) : '';
    for (const one of open) {
      const who = combatantName(one, roster);
      options.push({
        id: `throw-${one.id}`,
        label: `Send it at ${who}, 1 ${old ? 'ki point' : 'Focus Point'} (${ki.left} left)`,
        go: (r) => {
          const line = `${name} sends it at ${who}.`;
          heard(line);
          const paid = say(ki.spend(r), line);
          return old
            ? strike(paid, {
                label: `${stopped.label}, thrown back`, toHit: ctx.proficiency + mod, magical: monk >= 6,
                damage: [{ dice: `1d${die}${plus}`, type: stopped.type }], range: { ranged: THROW },
              }, one)
            : push(paid, { label: 'Deflect Attacks', dc: 8 + ctx.proficiency + ctx.mods.wis, dice: `2d${die}${plus}`, type: stopped.type }, one);
        },
      });
    }
  }

  const offered = options.slice(0, MOST);
  if (!offered.length) return roster;
  const said = field.react(
    c,
    { ...(seen ? { by: at } : {}), label: stopped?.label ?? 'an attack', then: stopped ? 'caught' : 'swung' },
    offered.map(({ id, label }) => ({ id, label })),
  );
  const chosen = offered.find((o) => o.id === said);
  if (!chosen && !stopped) swung.declined = true;
  return chosen?.go(roster) ?? roster;
}
