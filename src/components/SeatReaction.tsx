import { useEffect, useRef, useState } from 'react';
import { newId } from '../storage';
import type { SeatQuestion } from '../seatReactions';
import type { ActAsk, Told } from '../seatTurn';

/** How long an answer may go unheard before it can be given again. */
const PATIENCE_MS = 5000;
/** And how long after the question has gone a refusal is still about it. */
const LATE_MS = 1500;

/**
 * §196: "do you swing?", on somebody else's turn.
 *
 * At the top of the screen and not in the dock under the map: the dock is the
 * player's own turn, and a keyboard would push it out of sight. It takes no
 * focus, because they may be in the middle of a sentence.
 */
export function SeatReaction({
  asks,
  told = null,
  rosterId,
  linkUp,
  refusal,
  onAct,
}: {
  asks: SeatQuestion[];
  /** What came of the last thing done, which may be this. */
  told?: Told | null;
  rosterId: string;
  linkUp: boolean;
  refusal: { why: string } | null;
  onAct: (ask: ActAsk) => void;
}) {
  const ask = asks.find((one) => one.rosterId === rosterId);
  const [sent, setSent] = useState(false);
  /** Why not, or what came of it. */
  const [note, setNote] = useState<string[] | null>(null);

  const id = ask?.id;
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    last.current = id;
    setSent(false);
    setNote(null);
    // The phone is on the table while somebody else plays. Not every one can.
    navigator.vibrate?.([200, 100, 200]);
  }, [id]);
  // The DM may have got there first, so it is said whether or not it still asks.
  useEffect(() => {
    if (!refusal || !sent) return;
    setSent(false);
    setNote([refusal.why]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refusal]);
  // Said here as well as under the map, which may be a scroll away.
  useEffect(() => {
    if (!last.current || !told?.asked?.includes(last.current)) return;
    setSent(false);
    setNote(told.lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told?.id]);
  useEffect(() => {
    if (!sent && !note) return;
    const timer = setTimeout(() => {
      setSent(false);
      setNote(null);
    }, id || note ? PATIENCE_MS : LATE_MS);
    return () => clearTimeout(timer);
  }, [sent, note, id]);

  if (!ask) {
    return note && (
      <section className="seat-react" aria-label="Your reaction">
        <div role="alert">
          {note.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      </section>
    );
  }
  const answer = (take: boolean, choice?: string) => {
    setNote(null);
    setSent(true);
    onAct({ rosterId, id: newId(), turn: ask.id, act: { type: 'react', question: ask.id, take, ...(choice ? { choice } : {}) } });
  };
  const who = ask.who ?? 'Something';
  const [said, then] = {
    leaves: [`${who} is leaving your reach.`, 'Swing at it?'],
    arrives: [`${who} is coming within your reach.`, 'You were ready for this. Swing?'],
    hit: [`${who} hits you with ${ask.with}${ask.total === undefined ? '' : `, rolling ${ask.total}`}.`, 'Do something about it?'],
    casts: [`${who} is casting ${ask.with}.`, 'Stop it?'],
    hurt: [`${who} has hurt you.`, 'Answer with fire?'],
    swung: [`${who} has attacked you.`, 'Hit back?'],
    caught: [`You stopped ${ask.with} dead.`, 'Send it on?'],
    aid: [`${ask.with}.`, 'Step in?'],
  }[ask.when];
  return (
    <section className="seat-react is-asking" aria-label="Your reaction">
      <p role="alert">
        <b>{said}</b> {then} {ask.free ? 'It is not your reaction for the round.' : ask.when === 'caught' ? 'Your reaction is already spent.' : 'It takes your reaction.'}
      </p>
      <div className="seat-react-go">
        {ask.choices?.map((choice) => (
          <button key={choice.id} className="btn btn-primary" disabled={sent || !linkUp} onClick={() => answer(true, choice.id)}>
            {choice.label}
          </button>
        )) ?? (
          <button className="btn btn-primary" disabled={sent || !linkUp} onClick={() => answer(true)}>
            Swing: {ask.with}
          </button>
        )}
        <button className="btn" disabled={sent || !linkUp} onClick={() => answer(false)}>
          {ask.when === 'hit' ? 'Take it' : 'Let it go'}
        </button>
      </div>
      {(note || sent || !linkUp) && (
        <p className="hint" role="status">
          {note?.join(' ') ?? (linkUp ? 'Telling the DM’s screen…' : 'The line is down. The DM can answer for you.')}
        </p>
      )}
    </section>
  );
}
