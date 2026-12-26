import { useState } from 'react';
import type { Act, CastWay, Deed, SeatTurn } from '../seatTurn';
import { distanceBetween } from '../encounter';
import type { Square } from '../encounter';
import { isAimed, isRooted, placeOf } from '../castGround';
import { keyOf } from '../terrain';
import { toggled } from '../cunningToggle';

/** What the player has in hand: an attack, a spell and its slot, another
    action, or the end. */
export type Armed =
  | { kind: 'attack'; id: string }
  | { kind: 'cast'; id: string; slot: CastWay['slot'] }
  | { kind: 'deed'; id: Deed; bonus?: true }
  | { kind: 'item'; id: string }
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
export function useSeatTurn(
  turn: SeatTurn | null,
  onAct: (act: Act) => void,
  me?: Square,
  whereIs: (id: string) => Square | undefined = () => undefined,
) {
  const [armed, setArmed] = useState<Armed | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [spared, setSpared] = useState<string[]>([]);
  /** §241: what the spell is to do, where they were given a choice. */
  const [said, setSaid] = useState<string>();
  /** §242: what they would give Sneak Attack dice up for. */
  const [traded, setTraded] = useState<string[]>([]);
  /** §176: where a spell's ground was put, and which way it points. */
  const [spot, setSpot] = useState<{ at?: Square; toward?: Square }>({});

  const attack = armed?.kind === 'attack' ? turn?.attacks.find((a) => a.id === armed.id) : undefined;
  const spell = armed?.kind === 'cast' ? turn?.spells.find((s) => s.id === armed.id) : undefined;
  const way = armed?.kind === 'cast' ? spell?.ways.find((w) => w.slot === armed.slot) : undefined;
  const choice = (spell?.choices?.find((c) => c.id === said) ?? spell?.choices?.[0])?.id;
  const cunning = attack?.cunning ? traded.filter((id) => attack.cunning!.trades.some((t) => t.id === id)) : [];
  const ending = armed?.kind === 'end' && !!turn;
  const deed =
    armed?.kind === 'deed'
      ? turn?.deeds.find((d) => d.id === armed.id && !!d.bonus === !!armed.bonus)
      : undefined;
  const item = armed?.kind === 'item' ? turn?.items.find((i) => i.id === armed.id) : undefined;
  const option = attack ?? (way && spell) ?? deed ?? item;
  /* §180: once the first is chosen, only whoever is close enough to them. */
  const first = spell?.near && chosen[0] ? whereIs(chosen[0]) : undefined;
  const targets = (spell?.guardians ? [] : option?.targets ?? []).filter((id) => {
    const at = first && whereIs(id);
    return !at || distanceBetween(first, at) <= spell!.near!;
  });
  const area = (way && spell?.area) || deed?.area;
  const placed = area ? placeOf(area, me, spot.at, spot.toward) : null;
  /** What the next tap on the map says about it. */
  const wants = !area
    ? null
    : isRooted(area)
      ? isAimed(area) ? 'way' : null
      : isAimed(area) && spot.at && !spot.toward ? 'way' : 'spot';
  const limit = way?.picks ?? 1;
  const each = !!spell?.each && limit > 1;
  const picks = chosen.filter((id) => targets.includes(id)).slice(0, limit);
  const ready = ending || !!placed || (!!deed && !deed.targets && !deed.area) || (!!way && !!spell?.told) || (each ? picks.length === limit : picks.length > 0);

  const arm = (next: Armed | null) => {
    setArmed(next);
    // Another slot for the same spell keeps whoever was picked for it.
    if (next?.kind !== 'cast' || next.id !== spell?.id) {
      setChosen([]);
      setSpot({});
      setSpared([]);
      setSaid(undefined);
      setTraded([]);
    }
  };
  const act = (at = picks) => {
    if (ending) onAct({ type: 'end' });
    else if (attack && at[0]) onAct({ type: 'attack', attackId: attack.id, target: at[0], ...(cunning.length ? { cunning } : {}) });
    else if (item && at[0]) onAct({ type: 'use', itemId: item.id, target: at[0] });
    else if (deed) {
      if (deed.area && !placed) return;
      onAct({
        type: 'deed',
        deed: deed.id,
        ...(deed.bonus ? { bonus: true } : {}),
        ...(at[0] ? { target: at[0] } : {}),
        ...(deed.area && placed ? { at: placed.at } : {}),
      });
    } else if (spell && way && area) {
      if (!placed) return;
      onAct({
        type: 'place',
        spellId: spell.id,
        slot: way.slot,
        ...(isRooted(area) ? {} : { at: placed.at }),
        ...(isAimed(area) ? { toward: spot.toward } : {}),
        // A smaller slot picked since spares fewer.
        ...(spared.length ? { spared: spell.guardians ? spared : spared.slice(0, way.sculpt ?? 0) } : {}),
      });
    } else if (spell && way && (at.length || spell.told)) {
      onAct({ type: 'cast', spellId: spell.id, slot: way.slot, targets: at, ...(choice ? { choice } : {}) });
    }
  };
  /** One tap on somebody. False when they are not a target of this. */
  const pick = (id: string): boolean => {
    if (!targets.includes(id)) return false;
    if (limit === 1) {
      if (picks[0] === id) act([id]);
      else setChosen([id]);
    } else if (!each && picks.includes(id)) setChosen(picks.filter((x) => x !== id));
    else if (spell?.near && picks.length === limit) setChosen([...picks.slice(0, -1), id]); // the first is what the rest hang on
    else setChosen([...picks, id].slice(-limit)); // one too many lets go of the first
    return true;
  };

  /** One tap on the ground. The same square twice is the go-ahead, as it is
      for a step and for somebody aimed at. */
  const place = (at: Square) => {
    const last = spot.toward ?? spot.at;
    if (placed && last && keyOf(last) === keyOf(at)) {
      if (!way?.sculpt) act();
    } else if (wants === 'spot') {
      setSpot({ at });
      setSpared([]);
    } else if (wants === 'way' && keyOf(at) !== keyOf(spot.at ?? me ?? at)) {
      setSpot({ ...spot, toward: at });
      setSpared([]);
    }
  };

  return {
    turn,
    deed,
    item,
    targets,
    area,
    placed,
    wants,
    place,
    ending,
    attack,
    spell,
    way,
    option,
    choice,
    choose: setSaid,
    cunning,
    trade: (id: string) => attack?.cunning && setTraded(toggled(id, cunning, attack.cunning)),
    limit,
    each,
    picks,
    spared,
    spare: (id: string, max: number) =>
      setSpared((old) => old.includes(id) ? old.filter((x) => x !== id) : old.length < max ? [...old, id] : old),
    ready,
    arm,
    act: () => act(),
    pick,
  };
}

export type SeatTurnHand = ReturnType<typeof useSeatTurn>;
