import type { ChairAsk } from '../chairs';
import type { Roster } from '../storage';

/** §203: the same question on a player's phone, about the DM. */
export function DmAsk({ onAnswer }: { onAnswer: (moved: boolean) => void }) {
  return (
    <div className="toasts chair-asks" role="alert">
      <div className="toast">
        <span className="toast-text">
          A second device says it is running this table. Has your DM changed devices? Ask them if you are not sure.
        </span>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onAnswer(true)}>
          Yes, follow it
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onAnswer(false)}>
          No
        </button>
      </div>
    </div>
  );
}

/** §193: somebody is at a chair another device holds, and the DM can see who. */
export function ChairAsks({ asks, roster, onAnswer }: {
  asks: ChairAsk[];
  roster: Roster;
  onAnswer: (ask: ChairAsk, yes: boolean) => void;
}) {
  if (!asks.length) return null;
  return (
    <div className="toasts chair-asks" role="alert">
      {asks.map((ask) => {
        const who = roster.entries.find((e) => e.id === ask.seat.rosterId)?.build.name || 'Unnamed';
        const by = typeof ask.seat.playerName === 'string' && ask.seat.playerName.slice(0, 40);
        return (
          <div className="toast" key={`${ask.device} ${ask.seat.rosterId}`}>
            <span className="toast-text">
              A new device{by ? `, calling itself ${by},` : ''} wants {who}'s chair. The one that has it will lose it.
            </span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onAnswer(ask, true)}>
              Let it in
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onAnswer(ask, false)}>
              No
            </button>
          </div>
        );
      })}
    </div>
  );
}
