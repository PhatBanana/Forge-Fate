import type { BuildContext } from '../engine/character';
import { INNATE_ROUNDS, endInnate, innateSorcery, startInnate } from '../innateSorcery';
import type { PlayState } from '../play';

/** §182: start Innate Sorcery or end it, beside its uses on either sheet. */
export function InnateSwitch({
  ctx,
  play,
  onPlayChange,
}: {
  ctx: BuildContext;
  play: PlayState;
  onPlayChange: (play: PlayState) => void;
}) {
  const innate = innateSorcery(ctx, play);
  if (!innate) return null;
  const { rounds, cost } = innate;
  return (
    <button
      type="button"
      className="btn btn-sm cs-screen"
      disabled={!rounds && !cost}
      title={rounds ? 'It is over' : `Spend one and switch it on for ${INNATE_ROUNDS} rounds`}
      onClick={() => onPlayChange(rounds ? endInnate(play) : startInnate(ctx, play))}
    >
      {rounds ? `End it (${rounds} left)` : cost === 'points' ? 'Start (2 points)' : 'Start'}
    </button>
  );
}
