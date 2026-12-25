import { noteDice } from './fightDice';
import { appendLog, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { maySpend, recordSpellCast, setTurnSlot, spendPact, spendResource, spendSlot } from './play';
import type { PlayState } from './play';
import { sheetOf } from './sheet';
import { isRaging } from './rage';
import { applyDefences } from './engine/defences';
import { rollDamage } from './engine/dice';
import type { Rng } from './engine/dice';
import { defencesOf, hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { silencedAt } from './fightSight';
import { landDamage } from './fightDamage';
import { combatantName } from './hitPoints';
import { SMITE_COST } from './smiteCost';
import type { SmiteDeed } from './smiteCost';

/**
 * §235: Divine Smite, chosen after a melee hit as both editions have it.
 *
 * 2014 (SRD 5.1): a class feature. Any slot, no action, one to a hit, and never
 * more than 5d8 before the extra die. It is not a spell, so a Silence or a rage
 * is no bar to it.
 *
 * 2024 (SRD 5.2): a spell with a verbal part. It takes the bonus action and
 * counts as the turn's one slot, has no cap, and has one free use a long rest.
 */

export interface SmiteOffer {
  id: SmiteDeed;
  label: string;
  cost: string;
  bonus?: true;
}

interface Way extends SmiteOffer {
  dice: number;
  pay: (play: PlayState) => PlayState;
}

const isUnholy = (view: FightView, c: Combatant): boolean =>
  c.kind === 'monster' && /undead|fiend/i.test(view.monsterById(c.monsterId)?.type ?? '');

function waysFor(view: FightView, me: Combatant): { ways: Way[]; target: Combatant; crit: boolean } | null {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const hit = play?.turn.smiteHit;
  if (!play || !ctx || !hit || hit.on !== turnKeyOf(view.encounter)) return null;
  const target = view.encounter.combatants.find((c) => c.id === hit.id);
  if (!target || hpNowIn(view, view.roster, target) <= 0 || hpNowIn(view, view.roster, me) <= 0) return null;

  const spell = ctx.build.ruleset === '2024';
  if (spell && (play.turn.bonusAction || isRaging(ctx, play) || (me.at && silencedAt(view.encounter, me.at)))) return null;
  const { slots, pact, resources } = sheetOf(ctx, play);
  const more = isUnholy(view, target) ? 1 : 0;
  const way = (id: SmiteDeed, level: number, pay: Way['pay']): Way => {
    const dice = (spell ? 1 + level : Math.min(5, 1 + level)) + more;
    return {
      id, dice, pay,
      label: `Divine Smite ${dice}d8`,
      cost: `${SMITE_COST[id]}${spell ? ' and the bonus action' : ''}`,
      ...(spell ? { bonus: true as const } : {}),
    };
  };
  const ways: Way[] = [];
  const free = spell && resources.find((r) => r.held.resource.id === 'paladins-smite' && r.left > 0);
  if (free) ways.push(way('divine-free', 1, (p) => recordSpellCast(spendResource(p, free.held.key, free.held.max), 'bonus')));
  if (!spell || maySpend(play, { level: 1, castingTime: 'bonus' }, '2024')) {
    const cast = (p: PlayState) => (spell ? recordSpellCast(p, 'bonus', true) : p);
    for (const { level, left, fromTable } of slots) {
      if (left > 0) ways.push(way(`divine-${level}` as SmiteDeed, level, (p) => cast(spendSlot(p, level, fromTable))));
    }
    if (pact?.left) ways.push(way('divine-pact', pact.level, (p) => cast(spendPact(p, pact.total))));
  }
  return { ways, target, crit: !!hit.crit };
}

export const smiteOffers = (view: FightView, me: Combatant): SmiteOffer[] =>
  (waysFor(view, me)?.ways ?? []).map(({ id, label, cost, bonus }) => ({ id, label, cost, ...(bonus ? { bonus } : {}) }));

/** Do one that is on offer. `line` is what the players hear. */
export function divineSmite(
  view: FightView,
  me: Combatant & { kind: 'character' },
  id: SmiteDeed,
  rng: Rng,
): { roster: Roster; line: string } | null {
  const open = waysFor(view, me);
  const way = open?.ways.find((one) => one.id === id);
  if (!open || !way) return null;
  const { target, crit } = open;
  const dice = rollDamage({ terms: [{ count: way.dice, die: 8 }], modifier: 0 }, crit, rng);
  noteDice(me.id, 'Divine Smite damage', dice);
  const { dealt, notes } = applyDefences(dice.total, { type: 'radiant', magical: true }, defencesOf(view, target));

  const { smiteHit: _used, ...turn } = view.roster.entries.find((e) => e.id === me.rosterId)!.play.turn;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)!.play;
  const paid = way.pay({ ...play, turn });
  let roster = updatePlay(view.roster, me.rosterId, way.bonus ? setTurnSlot(paid, 'bonusAction', true) : paid);
  roster = landDamage({ ...view, roster }, roster, target, dealt, me.id, rng);
  const line = `${combatantName(me, view.roster)} — Divine Smite${crit ? ', CRIT' : ''}: ${dealt} radiant to ${combatantName(target, view.roster)}.`;
  const log = notes.length ? line.replace(/\.$/, ` (${notes.join('; ')}).`) : line;
  return { roster: updateEncounter(roster, appendLog(activeEncounter(roster), log)), line };
}
