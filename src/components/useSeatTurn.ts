import { useState } from 'react';
import type { Act, CastWay, SeatTurn } from '../seatTurn';

/** What the player has in hand: an attack, a spell and its slot, or the end. */
export type Armed =
  | { kind: 'attack'; id: string }
  | { kind: 'cast'; id: string; slot: CastWay['slot'] }
  | { kind: 'end' };

/**
 * §173: choosing an act and who it is for.
 *
 * Apart from the buttons because the map takes part: a lit token on the board
 * and its name in the list are the same choice. Nothing here knows a rule. The
 * targets and how many of them came from the DM's screen, and whatever is in
 * hand is looked up in the latest list, so an option that goes away goes out
 * of the player's hand with it.
 */
export function useSeatTurn(turn: SeatTurn | null, onAct: (act: Act) => void) {
  const [armed, setArmed] = useState<Armed | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);

  const attack = armed?.kind === 'attack' ? turn?.attacks.find((a) => a.id === armed.id) : undefined;
  const spell = armed?.kind === 'cast' ? turn?.spells.find((s) => s.id === armed.id) : undefined;
  const way = armed?.kind === 'cast' ? spell?.ways.find((w) => w.slot === armed.slot) : undefined;
  const ending = armed?.kind === 'end' && !!turn;
  const option = attack ?? (way && spell);
  const limit = way?.picks ?? 1;
  const each = !!spell?.each && limit > 1;
  const picks = option ? chosen.filter((id) => option.targets.includes(id)).slice(0, limit) : [];
  const ready = ending || (each ? picks.length === limit : picks.length > 0);

  const arm = (next: Armed | null) => {
    setArmed(next);
    // Another slot for the same spell keeps whoever was picked for it.
    if (next?.kind !== 'cast' || next.id !== spell?.id) setChosen([]);
  };
  const act = (at = picks) => {
    if (ending) onAct({ type: 'end' });
    else if (attack && at[0]) onAct({ type: 'attack', attackId: attack.id, target: at[0] });
    else if (spell && way && at.length) {
      onAct({ type: 'cast', spellId: spell.id, slot: way.slot, targets: at });
    }
  };
  /** One tap on somebody. False when they are not a target of this. */
  const pick = (id: string): boolean => {
    if (!option?.targets.includes(id)) return false;
    if (limit === 1) {
      if (picks[0] === id) act([id]);
      else setChosen([id]);
    } else if (!each && picks.includes(id)) setChosen(picks.filter((x) => x !== id));
    else setChosen([...picks, id].slice(-limit)); // one too many lets go of the first
    return true;
  };

  return {
    turn,
    ending,
    attack,
    spell,
    way,
    option,
    limit,
    each,
    picks,
    ready,
    arm,
    act: () => act(),
    pick,
  };
}

export type SeatTurnHand = ReturnType<typeof useSeatTurn>;
