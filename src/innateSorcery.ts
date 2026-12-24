import type { BuildContext } from './engine/character';
import type { CastingSource } from './engine/spellcasting';
import type { Spell } from './data/spells';
import { sheetOf } from './sheet';
import { spendResource } from './play';
import type { PlayState } from './play';

/**
 * §182: Innate Sorcery, switched on.
 *
 * "As a Bonus Action, you can unleash that magic for 1 minute": +1 to the save
 * DC of your Sorcerer spells and advantage on their attack rolls (SRD 5.2). The
 * minute is ten rounds of the fight's own clock, the one conditions run on.
 *
 * From 7th level Sorcery Incarnate buys another with 2 sorcery points, but only
 * once the free uses are gone.
 */

export const INNATE_ROUNDS = 10;
const POINTS = 2;

export interface InnateSorcery {
  /** Rounds left of the one that is running; 0 when none is. */
  rounds: number;
  /** What another would cost, or null when there is nothing to pay with. */
  cost: 'use' | 'points' | null;
}

/** Null for anybody who has not got it. */
export function innateSorcery(ctx: BuildContext, play: PlayState): InnateSorcery | null {
  const { resources } = sheetOf(ctx, play);
  const find = (id: string) => resources.find((r) => r.held.resource.id === id);
  const uses = find('innate-sorcery');
  if (!uses) return null;
  const incarnate = ctx.features.some((f) => f.name === 'Sorcery Incarnate');
  return {
    rounds: play.innateSorcery ?? 0,
    cost:
      uses.left > 0 ? 'use' : incarnate && (find('sorcery-points')?.left ?? 0) >= POINTS ? 'points' : null,
  };
}

/** Start one, paid for. The bonus action is the caller's to spend. */
export function startInnate(ctx: BuildContext, play: PlayState): PlayState {
  const now = innateSorcery(ctx, play);
  if (!now?.cost || now.rounds) return play;
  const { held } = sheetOf(ctx, play).resources.find(
    (r) => r.held.resource.id === (now.cost === 'use' ? 'innate-sorcery' : 'sorcery-points'),
  )!;
  return {
    ...spendResource(play, held.key, held.max, now.cost === 'use' ? 1 : POINTS),
    innateSorcery: INNATE_ROUNDS,
  };
}

export function endInnate(play: PlayState): PlayState {
  const { innateSorcery: _over, ...rest } = play;
  return rest;
}

/** Whether this spell is cast as a Sorcerer's, while one is running. */
export const isInnate = (play: PlayState, spell: Spell, source: CastingSource | null): boolean =>
  !!play.innateSorcery && source?.classId === 'sorcerer' && spell.classes.includes(source.listId);

/** "Innate Sorcery" and what it costs when it is not a use. */
export const innateLabel = ({ cost }: InnateSorcery): string =>
  cost === 'points' ? `Innate Sorcery (${POINTS} sorcery points)` : 'Innate Sorcery';

/** What it is doing right now, for beside the ordinary numbers. */
export function innateNote(ctx: BuildContext, play: PlayState): string | null {
  const source = ctx.spellcasting.sources.find((s) => s.classId === 'sorcerer');
  if (!play.innateSorcery || !source) return null;
  const left = play.innateSorcery;
  return `Innate Sorcery: Sorcerer spells at DC ${source.saveDc + 1}, with advantage to hit. ${left} round${left === 1 ? '' : 's'} left.`;
}
