import type { SeatTurnHand } from './useSeatTurn';
import type { AttackOption, CastWay, SpellOption, Told } from '../seatTurn';

const wayName = ({ slot, level }: CastWay) => (slot === 'pact' ? `Pact slot, level ${level}` : `Level ${level} slot`);

/**
 * §173: what a player can do with their turn besides walk.
 *
 * Two taps, as for a step: one to choose and one to go. The board above lights
 * whoever the thing in hand can reach, and the list here names them, for a
 * thumb, a keyboard and a screen reader alike.
 */
export function SeatTurn({
  hand,
  told,
  busy,
  names,
}: {
  hand: SeatTurnHand;
  told: Told | null;
  /** Nothing may be asked: an ask is out already, or the line is down. */
  busy: boolean;
  /** What each token is called, by id. */
  names: Record<string, string>;
}) {
  const { turn, option, spell, way, limit, each, picks, ending } = hand;
  const outcome = told && (
    <ul className="seat-told" role="log" aria-label="What happened">
      {told.lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
  if (!turn) return outcome;

  const go = (
    <button className="btn btn-primary" disabled={busy || !hand.ready} onClick={hand.act}>
      {ending
        ? 'End my turn'
        : `${spell ? 'Cast' : 'Attack with'} ${option?.label}${
            // The list has a friend's hit points after the name; this wants the name.
            picks.length ? `: ${[...new Set(picks)].map((id) => names[id]?.split(' — ')[0] ?? 'them').join(', ')}` : ''
          }`}
    </button>
  );
  const back = (
    <button className="btn" onClick={() => hand.arm(null)}>
      Never mind
    </button>
  );

  if (ending) {
    return (
      <section className="seat-turn" aria-label="Your turn">
        {outcome}
        <p className="seat-turn-ask">End your turn?</p>
        <div className="seat-turn-go">
          {go}
          {back}
        </div>
      </section>
    );
  }

  if (option) {
    return (
      <section className="seat-turn" aria-label="Your turn">
        <p className="seat-turn-ask">
          <b>{option.label}</b> —{' '}
          {each
            ? `aim all ${limit}. ${picks.length} aimed.`
            : limit > 1
              ? `up to ${limit}. ${picks.length} chosen.`
              : 'who at?'}
        </p>
        {spell && spell.ways.length > 1 && (
          <select
            aria-label="Which slot"
            value={String(way?.slot)}
            onChange={(e) =>
              hand.arm({
                kind: 'cast',
                id: spell.id,
                slot: spell.ways.find((w) => String(w.slot) === e.target.value)!.slot,
              })
            }
          >
            {spell.ways.map((w) => (
              <option key={w.slot} value={String(w.slot)}>
                {wayName(w)}
              </option>
            ))}
          </select>
        )}
        <div className="seat-turn-list" role="group" aria-label="Targets">
          {option.targets.map((id) => {
            const times = picks.filter((x) => x === id).length;
            return (
              <button
                key={id}
                className={`btn${times ? ' is-on' : ''}`}
                aria-pressed={times > 0}
                disabled={busy}
                onClick={() => hand.pick(id)}
              >
                {names[id] ?? 'Somebody'}
                {each && times > 0 ? ` ×${times}` : ''}
              </button>
            );
          })}
        </div>
        <div className="seat-turn-go">
          {go}
          {back}
        </div>
      </section>
    );
  }

  const choice = (one: AttackOption | SpellOption, note: string, take: () => void) => (
    <button key={one.id} className="btn" disabled={busy || !one.targets.length} onClick={take}>
      {one.label}
      <small>
        {[note, one.bonus && 'bonus action', !one.targets.length && 'nobody in reach'].filter(Boolean).join(' · ')}
      </small>
    </button>
  );
  return (
    <section className="seat-turn" aria-label="Your turn">
      {outcome}
      <p className="seat-turn-ask">
        {turn.held
          ? `${turn.held}: you cannot act.`
          : `Action ${turn.left.action ? 'ready' : 'spent'} · bonus action ${turn.left.bonus ? 'ready' : 'spent'}`}
      </p>
      {turn.attacks.length > 0 && (
        <div className="seat-turn-list" role="group" aria-label="Attacks">
          {turn.attacks.map((one) => choice(one, '', () => hand.arm({ kind: 'attack', id: one.id })))}
        </div>
      )}
      {turn.spells.length > 0 && (
        <div className="seat-turn-list" role="group" aria-label="Spells">
          {turn.spells.map((one) =>
            choice(one, one.level ? `level ${one.level}` : 'cantrip', () =>
              hand.arm({ kind: 'cast', id: one.id, slot: one.ways[0].slot }),
            ),
          )}
        </div>
      )}
      {[...new Set(turn.blocked?.map((b) => b.why))].map((why) => (
        <p key={why} className="hint">
          {turn.blocked!.filter((b) => b.why === why).map((b) => b.label).join(', ')}: {why}.
        </p>
      ))}
      <button className="btn seat-turn-end" disabled={busy} onClick={() => hand.arm({ kind: 'end' })}>
        End turn
      </button>
    </section>
  );
}
