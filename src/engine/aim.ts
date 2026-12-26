import type { BuildContext } from './character';
import { masterySlots } from './attacks';
import type { Attack } from './attacks';
import { cunningFor } from './cunning';
import { sneakAttackDice } from './dpr';
import { breaksHordes, chosenDice } from './blessedStrikes';
import { calledDice, psionicDice } from './forgeDice';
import type { OnceATurn, Strike } from './strikes';

/**
 * §233: what shooting is like, and which of its troubles a build is spared.
 *
 * A shot past its normal range is at disadvantage, and so is any shot loosed
 * with somebody hostile at your elbow. The feats that say otherwise are about
 * the character, so they go on the strike where the character is known.
 */

const feats = (ctx: BuildContext) => (id: string) => ctx.featIds.has(id);
const has = (ctx: BuildContext, name: string) => ctx.features.some((f) => f.name === name);

type Aim = Pick<Strike, 'critOn' | 'farOk' | 'closeOk' | 'pastCover' | 'onceATurn' | 'smites' | 'mastery' | 'horde' | 'through' | 'psionic'>;

/** §235: the extra dice one hit a turn has, with this weapon. */
function onceATurn(ctx: BuildContext, { weapon }: Attack): OnceATurn[] {
  const out: OnceATurn[] = [];
  const sneak = sneakAttackDice(ctx.slices);
  if (sneak && (!weapon.melee || weapon.properties.includes('finesse'))) {
    out.push({ name: 'Sneak Attack', dice: `${sneak}d6`, sneak: has(ctx, 'Rakish Audacity') ? 'duel' : 'ally', ...cunningFor(ctx) });
  }
  return [...out, ...chosenDice(ctx).map(({ dice, ...one }) => ({ ...one, dice: `${dice}d8` })), ...calledDice(ctx)];
}

/** §235: a Paladin of 11th's d8 on every melee hit. */
export const radiantHits = (ctx: BuildContext, line: Attack): boolean =>
  line.weapon.melee && (has(ctx, 'Improved Divine Smite') || has(ctx, 'Radiant Strikes'));

/**
 * §237: what a throw changes. 2014 words Rage, Reckless Attack and Divine Smite
 * as melee attacks, and Sharpshooter as ranged ones, so a throw loses three and
 * gains one. 2024 asks for Strength or a melee weapon, which a throw still is.
 */
export function thrownAim(ctx: BuildContext): Partial<Strike> {
  if (ctx.build.ruleset === '2024') return {};
  return {
    strength: undefined, smites: undefined,
    ...(feats(ctx)('sharpshooter') ? { farOk: true as const, pastCover: true as const } : {}),
  };
}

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
  const once = onceATurn(ctx, line);
  const smites = line.weapon.melee && (has(ctx, 'Divine Smite') || has(ctx, "Paladin's Smite"));
  // §236: known to the class, picked for the weapon, and the weapon in hand.
  const kind = is2024 && masterySlots(ctx.slices, '2024') > 0 && ctx.build.masteryIds.includes(line.weapon.id)
    ? line.weapon.mastery : undefined;
  const mod = ctx.mods[line.ability];
  return {
    ...(kind ? { mastery: { kind, mod, dc: 8 + mod + ctx.proficiency, weapon: line.weapon.id } } : {}),
    ...(once.length ? { onceATurn: once } : {}),
    ...(breaksHordes(ctx) ? { horde: line.weapon.id } : {}),
    ...(has(ctx, 'Through and Through') ? { through: line.weapon.id } : {}),
    ...(smites ? { smites: true as const } : {}),
    ...(psionicDice(ctx) ? { psionic: true as const } : {}),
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
  // §244: "the first time you hit it" does not say with what.
  const once = calledDice(ctx);
  return {
    ...(once.length ? { onceATurn: once } : {}),
    ...(sniper ? { pastCover: true as const } : {}),
    ...(close ? { closeOk: true as const } : {}),
  };
}

/** Whether it leaves the hand from this far away. A dagger in reach is a stab. */
export const isShot = (strike: Strike, feet?: number): boolean =>
  !!strike.range?.ranged && !(strike.range.reach && (feet === undefined || feet <= strike.range.reach));

/** §237: the strike as it is from here, thrown or held. */
export const fromHere = (strike: Strike, feet?: number): Strike =>
  strike.thrown && isShot(strike, feet) ? { ...strike, ...strike.thrown } : strike;

/** Past its normal range, where the feats do not say otherwise. */
export const isFar = (strike: Strike, feet: number): boolean => {
  const range = strike.range?.ranged;
  return !!range && !strike.farOk && isShot(strike, feet) && range.long > range.normal && feet > range.normal;
};
