import type { PlayersView } from '../playersView';
import { SeatBoard } from './SeatBoard';
import { Panel } from './shared';

export function AwayTable({ view, seatId, onLeave }: {
  view: PlayersView;
  seatId: string | null;
  onLeave(): void;
}) {
  const encounter = view.roster.encounter;
  const own = encounter?.combatants.find(
    (combatant) => combatant.kind === 'character' && combatant.rosterId === seatId,
  );
  return (
    <Panel title="The table">
      <p role="status">The DM is away. This is the table as it was left.</p>
      <SeatBoard board={{ ...view.board, moves: false, steps: null }} rosterId={seatId ?? ''}
        combatantId={own?.id} running={(encounter?.turnIndex ?? -1) >= 0} linkUp={false}
        refusal={null} />
      <button className="btn btn-sm" onClick={onLeave}>Leave the table</button>
    </Panel>
  );
}
