import type { KeptView } from '../keep';
import { ownBoard } from '../playersView';
import { SeatJournal } from './Journal';
import { SeatBoard } from './SeatBoard';
import { Panel } from './shared';

export function AwayTable({ view, seatId, onLeave }: {
  view: KeptView;
  seatId: string | null;
  onLeave(): void;
}) {
  const encounter = view.roster.encounter;
  const own = encounter?.combatants.find(
    (combatant) => combatant.kind === 'character' && combatant.rosterId === seatId,
  );
  return (
    <div className="stack">
    <Panel title="The table">
      <p role="status">The DM is away. This is the table as it was left.</p>
      <SeatBoard board={{ ...ownBoard(view.board, seatId), moves: false, steps: null }} rosterId={seatId ?? ''}
        combatantId={own?.id} running={(encounter?.turnIndex ?? -1) >= 0} linkUp={false}
        refusal={null} />
      <button className="btn btn-sm" onClick={onLeave}>Leave the table</button>
    </Panel>
    {view.journal.length > 0 && <SeatJournal held={{ entries: view.journal, pictures: {}, up: null }} />}
    </div>
  );
}
