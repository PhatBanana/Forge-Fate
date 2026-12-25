import { ARMOR_BY_ID } from './data/armor';
import type { BuildContext } from './engine/character';
import { radiantHits, thrownAim, weaponAim } from './engine/aim';
import type { Attack } from './engine/attacks';
import type { Defences } from './engine/defences';
import { rageDamage } from './engine/rageDamage';
import { strikeOfLine } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { signed } from './format';
import { sheetOf } from './sheet';
import { endRage, spendResource } from './play';
import type { PlayState } from './play';

/**
 * §183: Rage, while it is on.
 *
 * Both editions give the same three things - resistance to bludgeoning, piercing
 * and slashing, a bonus on Strength hits, advantage on Strength checks and
 * saves - and take spells and concentration away. What differs is what keeps it
 * going, and that is `rageAfterTurn`.
 *
 * 2014 (SRD 5.1): a minute, and it ends with a turn on which you have neither
 * attacked since your last one nor been hurt. 2024 (SRD 5.2): to the end of your
 * next turn, and an attack or a bonus action on that turn buys another round,
 * for up to ten minutes. Persistent Rage waives either condition.
 */

const ROUNDS = { '2014': 10, '2024': 100 } as const;
export const RAGE_RESISTS: Defences = { resist: ['bludgeoning', 'piercing', 'slashing'] };

const has = (ctx: BuildContext, name: string) => ctx.features.some((f) => f.name === name);
const inHeavy = (ctx: BuildContext) => ARMOR_BY_ID[ctx.build.defenses.armorId]?.category === 'heavy';
const lastsAlone = (ctx: BuildContext) => has(ctx, 'Persistent Rage');

/** 2014's 20th level rages as often as it likes. */
const unlimited = (ctx: BuildContext): boolean =>
  ctx.build.ruleset === '2014' && ctx.slices.some((s) => s.klass.id === 'barbarian' && s.entry.level >= 20);

/** Whether Rage is doing anything for them. Heavy armor put on over one stops it. */
export const isRaging = (ctx: BuildContext, play: PlayState): boolean => !!play.rage && !inHeavy(ctx);

/** Berserkers of 6th: neither charmed nor frightened while they rage. */
export const isMindless = (ctx: BuildContext, play: PlayState): boolean =>
  isRaging(ctx, play) && has(ctx, 'Mindless Rage');

export interface Rage {
  on: boolean;
  /** Why one cannot be started. Null while one is on, or when it can. */
  why: string | null;
  /** 2024: a bonus action would keep it, because nothing has yet this turn. */
  slipping: boolean;
}

/** Null for anybody who has not got it. */
export function rageOf(ctx: BuildContext, play: PlayState): Rage | null {
  const uses = sheetOf(ctx, play).resources.find((r) => r.held.resource.id === 'rage');
  if (!uses) return null;
  const on = isRaging(ctx, play);
  const why = inHeavy(ctx) ? 'not in heavy armor' : uses.left > 0 || unlimited(ctx) ? null : 'no rages left';
  return {
    on,
    why: on ? null : why,
    slipping:
      on && ctx.build.ruleset === '2024' && !lastsAlone(ctx) && !play.rage!.fresh && !play.turn.pressed,
  };
}

/** Start one, paid for. The bonus action is the caller's to spend. */
export function startRage(ctx: BuildContext, play: PlayState, frenzy = false): PlayState {
  const now = rageOf(ctx, play);
  if (!now || now.on || now.why) return play;
  const { held, left } = sheetOf(ctx, play).resources.find((r) => r.held.resource.id === 'rage')!;
  const is2024 = ctx.build.ruleset === '2024';
  const next: PlayState = {
    ...(left > 0 ? spendResource(play, held.key, held.max) : play),
    concentratingOn: undefined,
    rage: {
      rounds: ROUNDS[ctx.build.ruleset],
      ...(is2024 ? { fresh: true as const } : {}),
      ...(frenzy && canStartFrenzy(ctx) ? { frenzy: true as const, fresh: true as const } : {}),
      ...(is2024 && !lastsAlone(ctx) ? { fragile: true as const } : {}),
    },
  };
  return isMindless(ctx, next)
    ? { ...next, conditions: next.conditions.filter((id) => id !== 'charmed' && id !== 'frightened') }
    : next;
}

export const canStartFrenzy = (ctx: BuildContext): boolean =>
  ctx.build.ruleset === '2014' && has(ctx, 'Frenzy');

export const frenzyAttack = (ctx: BuildContext, play: PlayState, line: Attack): boolean =>
  canStartFrenzy(ctx) && isRaging(ctx, play) && !!play.rage?.frenzy && !play.rage.fresh &&
  line.hand !== 'off' && line.weapon.melee;

export function frenzyStrike(ctx: BuildContext, play: PlayState, line: Attack): Strike {
  const strike = strikeFor(ctx, play, line);
  return { ...strike, label: `${strike.label} (Frenzy)`, range: { reach: strike.range?.reach ?? 5 } };
}

export const canDeclareReckless = (ctx: BuildContext, play: PlayState): boolean =>
  ctx.build.ruleset === '2024' && has(ctx, 'Reckless Attack') && !play.turn.attacked && !play.turn.reckless;

export const declareReckless = (play: PlayState): PlayState =>
  ({ ...play, turn: { ...play.turn, reckless: 'armed' } });

export const frenzyDice = (ctx: BuildContext, play: PlayState): number =>
  ctx.build.ruleset === '2024' && has(ctx, 'Frenzy') && isRaging(ctx, play) && !play.turn.frenzyHit
    ? rageDamage(ctx.slices)
    : 0;

/** 2024's bonus action, for a turn with nobody to hit. */
export const keepRage = (play: PlayState): PlayState => ({ ...play, turn: { ...play.turn, pressed: true } });

/**
 * Their turn is over: what is left of the rage, and whether this ended it.
 * What they did is forgotten either way, because the next turn asks again.
 */
export function rageAfterTurn(ctx: BuildContext, play: PlayState): { play: PlayState; ended: boolean } {
  const { roused, ...rest } = play;
  if (!play.rage) return { play: roused ? rest : play, ended: false };
  const { fresh, ...rage } = play.rage;
  const kept = lastsAlone(ctx) || (ctx.build.ruleset === '2024' ? fresh || play.turn.pressed : roused);
  return kept ? { play: { ...rest, rage }, ended: false } : { play: endRage(rest), ended: true };
}

/** What Rage adds to a hit with this. 2014 asks for a melee attack as well, which a throw is not. */
const rageBonus = (ctx: BuildContext, play: PlayState, line: Attack, thrown = false): number =>
  isRaging(ctx, play) && line.ability === 'str' && ((line.weapon.melee && !thrown) || ctx.build.ruleset === '2024')
    ? rageDamage(ctx.slices)
    : 0;

/** `1d12+5`, with Rage in it while they rage. */
export function damageOf(ctx: BuildContext, play: PlayState, line: Attack): string {
  const bonus = line.damage.bonus + rageBonus(ctx, play, line);
  return `${line.damage.dice}${bonus ? signed(bonus) : ''}`;
}

/** An attack line as a strike, as it would land right now. */
export function strikeFor(ctx: BuildContext, play: PlayState, line: Attack): Strike {
  const strike: Strike = { ...strikeOfLine(line), ...weaponAim(ctx, line), ...(line.ability === 'str' ? { strength: true as const } : {}) };
  if (radiantHits(ctx, line)) strike.damage = [...strike.damage, { dice: '1d8', type: 'radiant' }];
  if (line.thrown) {
    const more = rageBonus(ctx, play, line, true);
    const bonus = line.thrown.bonus + more;
    strike.thrown = {
      ...thrownAim(ctx),
      label: `${strike.label}, thrown${more ? ` (Rage ${signed(more)})` : ''}`,
      damage: [{ ...strike.damage[0], dice: `${line.thrown.dice}${bonus ? signed(bonus) : ''}` }, ...strike.damage.slice(1)],
    };
  }
  const extra = rageBonus(ctx, play, line);
  if (!extra) return strike;
  return {
    ...strike,
    label: `${strike.label} (Rage ${signed(extra)})`,
    damage: [{ ...strike.damage[0], dice: damageOf(ctx, play, line) }, ...strike.damage.slice(1)],
  };
}

/** What it is doing right now, for beside the ordinary numbers. */
export function rageNote(ctx: BuildContext, play: PlayState): string | null {
  if (!isRaging(ctx, play)) return null;
  const left = play.rage!.rounds;
  const keep = lastsAlone(ctx)
    ? ''
    : ctx.build.ruleset === '2024'
      ? ' An attack or a bonus action each turn keeps it going.'
      : ' It ends with a turn on which you have neither attacked nor been hurt.';
  const frenzy = play.rage?.frenzy ? ' Frenzy adds a bonus melee attack on later turns and exhaustion when Rage ends.' : '';
  return `Raging: ${signed(rageDamage(ctx.slices))} on Strength hits, half from bludgeoning, piercing and slashing, advantage on Strength checks and saves, no spells. ${left} round${left === 1 ? '' : 's'} at most.${keep}${frenzy}`;
}
