import type { BuildContext } from './engine/character';
import { masterySlots } from './engine/attacks';
import { pressOn, setTurnSlot } from './play';
import type { PlayState } from './play';

/**
 * §236: what the off-hand swing costs.
 *
 * It is a bonus action, and with Nick it is part of the Attack action, once that
 * has been taken. Either weapon having Nick is enough, since whoever holds both
 * chooses which swings first. The swing itself comes once a turn however it is
 * paid for, and only 2024's Dual Wielder has another for the bonus action.
 */

const hasNick = (ctx: BuildContext): boolean =>
  masterySlots(ctx.slices, ctx.build.ruleset) > 0 &&
  ctx.attacks.some(({ weapon }) =>
    weapon.mastery === 'nick' && weapon.properties.includes('light') && ctx.build.masteryIds.includes(weapon.id));

export function offHandCost(ctx: BuildContext, play: PlayState): 'nick' | 'bonus' | null {
  const { turn } = play;
  // `swings` is there once the Attack action is, and at no other time.
  if (hasNick(ctx) && turn.swings !== undefined && !turn.nicked) return 'nick';
  const twice = ctx.build.ruleset === '2024' && ctx.featIds.has('dual-wielder');
  return turn.bonusAction || (turn.nicked && !twice) ? null : 'bonus';
}

/** The off-hand swing, made. */
export function swingOffHand(ctx: BuildContext, play: PlayState): PlayState {
  const cost = offHandCost(ctx, play);
  const nicked = ctx.build.ruleset === '2024' ? { nicked: true as const } : {};
  const paid = cost === 'nick' ? play : setTurnSlot(play, 'bonusAction', true);
  // A Dual Wielder's bonus action is another swing, so Nick's is still to come.
  const counts = cost === 'nick' || !ctx.featIds.has('dual-wielder');
  return pressOn(counts ? { ...paid, turn: { ...paid.turn, ...nicked } } : paid);
}
