import type { BuildContext } from './character';
import type { Attack } from './attacks';
import type { Strike } from './strikes';

/**
 * §233: what shooting is like, and which of its troubles a build is spared.
 *
 * A shot past its normal range is at disadvantage, and so is any shot loosed
 * with somebody hostile at your elbow. The feats that say otherwise are about
 * the character, so they go on the strike where the character is known.
 */

const feats = (ctx: BuildContext) => (id: string) => ctx.featIds.has(id);
const has = (ctx: BuildContext, name: string) => ctx.features.some((f) => f.name === name);

type Aim = Pick<Strike, 'critOn' | 'farOk' | 'closeOk' | 'pastCover'>;

/** What this character does with this weapon that somebody else would not. */
export function weaponAim(ctx: BuildContext, line: Attack): Aim {
  const feat = feats(ctx);
  const is2024 = ctx.build.ruleset === '2024';
  const sharp = !line.weapon.melee && feat('sharpshooter');
  // 2014's Crossbow Expert says "ranged attack rolls", whatever makes them.
  const close =
    feat('gunner') || (is2024 ? sharp : false) ||
    (feat('crossbow-expert') && (!is2024 || line.weapon.id.includes('crossbow')));
  const critOn = has(ctx, 'Superior Critical') ? 18 : has(ctx, 'Improved Critical') ? 19 : undefined;
  return {
    ...(critOn ? { critOn } : {}),
    ...(sharp ? { farOk: true as const, pastCover: true as const } : {}),
    ...(close ? { closeOk: true as const } : {}),
  };
}

/** And with a spell attack. */
export function spellAim(ctx: BuildContext): Aim {
  const feat = feats(ctx);
  const is2024 = ctx.build.ruleset === '2024';
  const sniper = feat('spell-sniper');
  const close = is2024 ? sniper : feat('crossbow-expert') || feat('gunner');
  return {
    ...(sniper ? { pastCover: true as const } : {}),
    ...(close ? { closeOk: true as const } : {}),
  };
}

/** Whether it leaves the hand from this far away. A dagger in reach is a stab. */
export const isShot = (strike: Strike, feet?: number): boolean =>
  !!strike.range?.ranged && !(strike.range.reach && (feet === undefined || feet <= strike.range.reach));

/** Past its normal range, where the feats do not say otherwise. */
export const isFar = (strike: Strike, feet: number): boolean => {
  const range = strike.range?.ranged;
  return !!range && !strike.farOk && isShot(strike, feet) && range.long > range.normal && feet > range.normal;
};
