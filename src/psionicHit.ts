import { noteDice } from './fightDice';
import { appendLog, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { applyDefences } from './engine/defences';
import { parseNotation, rollDamage } from './engine/dice';
import type { Rng } from './engine/dice';
import { PSIONIC, psionicDice } from './engine/forgeDice';
import { landDamage } from './fightDamage';
import { defencesOf, hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { combatantName } from './hitPoints';
import { heal, resourceLeft, restoreResource, spendResource } from './play';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §244: what an Adept pays for once a weapon has hit.
 *
 * Psionic Strike is one psi die, once a turn, on whoever's turn it is. Nothing
 * Held Back is three, and rolls again every die the hit has had, the Psionic
 * Strike's as well when that went first.
 */
export type PsiDeed = 'psi' | 'psi-crit';
export interface PsiOffer {
  id: PsiDeed;
  label: string;
  cost: string;
}

const COST: Record<PsiDeed, number> = { psi: 1, 'psi-crit': 3 };

function openHit(view: FightView, me: Combatant) {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const hit = play?.turn.psiHit;
  if (!play || !ctx || !hit || hit.on !== turnKeyOf(view.encounter)) return null;
  const target = view.encounter.combatants.find((c) => c.id === hit.id);
  const pool = resourcesOf(ctx).find((r) => r.resource.id === 'psi-dice');
  const strike = psionicDice(ctx);
  if (!target || !pool || !strike || hpNowIn(view, view.roster, target) <= 0 || hpNowIn(view, view.roster, me) <= 0) return null;
  return { play, ctx, hit, target, pool, dice: `${strike.dice}d${strike.die}`, left: resourceLeft(play, pool.key, pool.max) };
}

export function psiOffers(view: FightView, me: Combatant): PsiOffer[] {
  const open = openHit(view, me);
  if (!open) return [];
  const { play, ctx, hit, dice, left } = open;
  const out: PsiOffer[] = [];
  if (left >= COST.psi && play.turn.onceUsed?.[PSIONIC] !== hit.on) {
    out.push({ id: 'psi', label: `${PSIONIC} ${dice}`, cost: 'takes a psi die' });
  }
  if (left >= COST['psi-crit'] && !hit.crit && ctx.features.some((f) => f.name === 'Nothing Held Back')) {
    out.push({ id: 'psi-crit', label: 'Make it a critical', cost: 'takes three psi dice' });
  }
  return out;
}

/** An Adept whose blow has just dropped somebody: one psi die back, or a Feeder's two. */
export function sustained(view: FightView, roster: Roster, me: Combatant, target: string): Roster {
  const hurt = activeEncounter(roster).combatants.find((c) => c.id === target);
  if (me.kind !== 'character' || !hurt || hpNowIn(view, roster, hurt) > 0) return roster;
  const ctx = view.buildOf(me.rosterId);
  const entry = roster.entries.find((e) => e.id === me.rosterId);
  const pool = ctx && resourcesOf(ctx).find((r) => r.resource.id === 'psi-dice');
  const has = (name: string) => !!ctx?.features.some((f) => f.name === name);
  const back = has('Feed') ? 2 : has('Sustained') ? 1 : 0;
  return entry && pool && back ? updatePlay(roster, entry.id, restoreResource(entry.play, pool.key, back)) : roster;
}

/** Do one that is on offer. `line` is what the players hear. */
export function doPsi(
  view: FightView,
  me: Combatant & { kind: 'character' },
  id: PsiDeed,
  rng: Rng,
): { roster: Roster; line: string } | null {
  if (!psiOffers(view, me).some((one) => one.id === id)) return null;
  const { play, ctx, hit, target, pool, dice } = openHit(view, me)!;
  const has = (name: string) => ctx.features.some((f) => f.name === name);
  const defences = defencesOf(view, target);
  const parts = id === 'psi' ? [{ dice, type: 'force', psi: true as const }] : hit.damage;
  let dealt = 0;
  let own = 0;
  const said: string[] = [];
  const notes = new Set<string>();
  for (const [i, part] of parts.entries()) {
    const parsed = parseNotation(part.dice);
    if (!parsed?.terms.length) continue;
    const rolled = rollDamage({ ...parsed, modifier: 0 }, id === 'psi' && !!hit.crit, rng);
    noteDice(me.id, `${id === 'psi' ? PSIONIC : 'Critical'} damage`, rolled, i > 0);
    const through = applyDefences(
      rolled.total,
      { type: part.type.toLowerCase(), magical: part.psi || hit.magical },
      part.psi && has('Piercing Thought') ? { ...defences, resist: [] } : defences,
    );
    dealt += through.dealt;
    if (part.psi) own += through.dealt;
    if (through.dealt > 0) said.push(`${through.dealt} ${part.type}`);
    for (const note of through.notes) notes.add(note);
  }

  const paid = spendResource(play, pool.key, pool.max, COST[id]);
  const turn = id === 'psi'
    ? { ...play.turn, onceUsed: { ...play.turn.onceUsed, [PSIONIC]: hit.on }, psiHit: { ...hit, damage: [...hit.damage, ...parts] } }
    : {
        ...play.turn, psiHit: { ...hit, crit: true as const },
        // It is the same hit a Paladin's smite would be on.
        ...(play.turn.smiteHit?.id === hit.id ? { smiteHit: { ...play.turn.smiteHit, crit: true as const } } : {}),
      };
  // Drain gives back half of what the Psionic Strike dealt.
  const back = has('Drain') ? Math.floor(own / 2) : 0;
  const spent = { ...paid, turn };
  let roster = updatePlay(view.roster, me.rosterId, back ? heal(spent, back, ctx.hp.total) : spent);
  roster = landDamage({ ...view, roster }, roster, target, dealt, me.id, rng);
  roster = sustained(view, roster, me, target.id);

  const what = id === 'psi' ? `${PSIONIC}${hit.crit ? ', CRIT' : ''}` : 'Nothing Held Back, CRIT';
  const line = `${combatantName(me, view.roster)} — ${what}: ${said.join(' + ') || 'no damage'} to ${combatantName(target, view.roster)}${back ? `, ${back} hit points back` : ''}.`;
  const log = notes.size ? line.replace(/\.$/, ` (${[...notes].join('; ')}).`) : line;
  return { roster: updateEncounter(roster, appendLog(activeEncounter(roster), log)), line };
}
