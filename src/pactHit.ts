import { noteDice } from './fightDice';
import { appendLog, turnKeyOf } from './encounter';
import type { Combatant, EncounterState } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { heal, spendHitDie, spendPact } from './play';
import type { PlayState } from './play';
import { sheetOf } from './sheet';
import type { BuildContext } from './engine/character';
import { applyDefences } from './engine/defences';
import type { DamageOutcome } from './engine/defences';
import { rollDamage, rollDie } from './engine/dice';
import type { Rng } from './engine/dice';
import { sizeRank } from './engine/shove';
import { defencesOf, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { landDamage } from './fightDamage';
import { knockProne } from './fightGrapple';
import { combatantName } from './hitPoints';
import { signed } from './format';

/**
 * §185: what a Warlock may add once the pact weapon has hit, SRD 5.2.
 *
 * Both are "once per turn when you hit", so both are decided after the hit:
 * Eldritch Smite is worth keeping for a critical, and nobody should have to call
 * it before the die is thrown. The hit is remembered for the turn it was made on
 * and forgotten with it. The turn is whoever's is running, not the Warlock's, so
 * an opportunity attack has its own.
 */

/** Lifedrinker's three types, best first against this target. */
const DRAINS = ['necrotic', 'psychic', 'radiant'];

/** Lifedrinker's own d6, in whichever of its types hurts this one most. */
export function drainInto(
  view: FightView,
  target: Combatant,
  crit: boolean,
  rng: Rng,
  by?: string,
): { rolled: number; type: string; through: DamageOutcome } {
  const dice = rollDamage({ terms: [{ count: 1, die: 6 }], modifier: 0 }, crit, rng);
  noteDice(by, 'Lifedrinker damage', dice);
  const rolled = dice.total;
  const ways = DRAINS.map((type) => ({
    rolled,
    type,
    through: applyDefences(rolled, { type, magical: true }, defencesOf(view, target)),
  }));
  return ways.reduce((best, way) => (way.through.dealt > best.through.dealt ? way : best));
}

export type PactDeed = 'smite' | 'smite-prone' | 'drain';
export interface PactOffer {
  id: PactDeed;
  label: string;
}

/** The hit this turn that they can still add to, and whom it hit. */
function openHit(view: FightView, me: Combatant) {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const now = turnKeyOf(view.encounter);
  const hit = play?.turn.pactHit;
  if (!play || !ctx?.pactBlade || !hit || hit.on !== now || hpNowIn(view, view.roster, me) <= 0) return null;
  return { play, ctx, now, hit, target: view.encounter.combatants.find((c) => c.id === hit.id) };
}

/** The die Lifedrinker would spend: the biggest one left. */
const dieLeft = (ctx: BuildContext, play: PlayState) =>
  sheetOf(ctx, play)
    .hitDice.filter((pool) => pool.left > 0)
    .sort((a, b) => b.die - a.die)[0];

export const canFall = (view: FightView, target: Combatant): boolean =>
  sizeRank(sizeOf(view, target)) <= sizeRank('Huge') &&
  !(target.kind === 'monster' && view.monsterById(target.monsterId)?.conditionImmunities.includes('prone'));

export function pactOffers(view: FightView, me: Combatant): PactOffer[] {
  const open = openHit(view, me);
  if (!open) return [];
  const { play, ctx, now, target } = open;
  const out: PactOffer[] = [];
  const pact = sheetOf(ctx, play).pact;
  if (ctx.pactBlade!.smite && play.turn.smote !== now && pact?.left && target && hpNowIn(view, view.roster, target) > 0) {
    const label = `Eldritch Smite ${1 + pact.level}d8`;
    out.push({ id: 'smite', label });
    if (canFall(view, target)) out.push({ id: 'smite-prone', label: `${label}, knocked prone` });
  }
  const die = dieLeft(ctx, play);
  const hp = sheetOf(ctx, play).hp;
  if (ctx.pactBlade!.lifedrinker === 'once' && play.turn.fed !== now && play.turn.drained === now && die && hp.now < hp.max) {
    out.push({ id: 'drain', label: `Lifedrinker: heal 1d${die.die}${signed(ctx.mods.con)}` });
  }
  return out;
}

/** Do one that is on offer. `line` is what the players hear. */
export function doPact(
  view: FightView,
  me: Combatant & { kind: 'character' },
  id: PactDeed,
  rng: Rng,
): { roster: Roster; line: string } | null {
  if (!pactOffers(view, me).some((o) => o.id === id)) return null;
  const { play, ctx, now, hit, target } = openHit(view, me)!;
  const name = combatantName(me, view.roster);
  const said = (enc: EncounterState, line: string) => appendLog(enc, line);

  if (id === 'drain') {
    const pool = dieLeft(ctx, play);
    const face = rollDie(pool.die, rng);
    const back = Math.max(1, face + ctx.mods.con);
    noteDice(me.id, 'a Hit Die', { groups: [{ die: pool.die, values: [face] }], total: back });
    const line = `${name} — Lifedrinker, a Hit Die spent: ${back} hit points back.`;
    const paid = spendHitDie(play, pool.classId, pool.total);
    const next = heal({ ...paid, turn: { ...paid.turn, fed: now } }, back, ctx.hp.total);
    return { roster: updatePlay(updateEncounter(view.roster, said(view.encounter, line)), me.rosterId, next), line };
  }

  const pact = sheetOf(ctx, play).pact!;
  const dice = rollDamage({ terms: [{ count: 1 + pact.level, die: 8 }], modifier: 0 }, !!hit.crit, rng);
  noteDice(me.id, 'Eldritch Smite damage', dice);
  const rolled = dice.total;
  const { dealt, notes } = applyDefences(rolled, { type: 'force', magical: true }, defencesOf(view, target!));
  const paid = spendPact(play, pact.total);
  let roster = updatePlay(view.roster, me.rosterId, { ...paid, turn: { ...paid.turn, smote: now } });
  roster = landDamage({ ...view, roster }, roster, target!, dealt, me.id, rng);
  const down = id === 'smite-prone' && hpNowIn(view, roster, target!) > 0;
  if (down) roster = knockProne(roster, target!.id);
  const line = `${name} — Eldritch Smite${hit.crit ? ', CRIT' : ''}: ${dealt} force to ${combatantName(target!, view.roster)}${down ? ', knocked prone' : ''}.`;
  const log = notes.length ? line.replace(/\.$/, ` (${notes.join('; ')}).`) : line;
  return { roster: updateEncounter(roster, said(activeEncounter(roster), log)), line };
}
