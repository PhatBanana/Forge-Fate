import type { BuildContext } from '../engine/character';
import { endRage } from '../play';
import type { PlayState } from '../play';
import { rageOf, startRage } from '../rage';

/** §183: start a rage or end it, beside its uses on either sheet. */
export function RageSwitch({
  ctx,
  play,
  onPlayChange,
}: {
  ctx: BuildContext;
  play: PlayState;
  onPlayChange: (play: PlayState) => void;
}) {
  const rage = rageOf(ctx, play);
  if (!rage) return null;
  return (
    <button
      type="button"
      className="btn btn-sm cs-screen"
      disabled={!!rage.why}
      title={rage.why ?? (rage.on ? 'It is over' : 'Spend one and start raging')}
      onClick={() => onPlayChange(rage.on ? endRage(play) : startRage(ctx, play))}
    >
      {rage.on ? 'End it' : 'Start'}
    </button>
  );
}
