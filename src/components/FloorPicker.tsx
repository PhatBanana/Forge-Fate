import { storeyOf } from '../engine/storeys';
import type { MapPing } from './mapContract';
import type { Token } from './DungeonMap';

/**
 * §178: which storey the map is showing. Nothing at all on a map with one.
 *
 * Each button says how many stand there, because a fight on two storeys is
 * otherwise half out of sight, and lights up when somebody points at a square
 * on it.
 */
export function FloorPicker({
  storeys = 1,
  storey,
  tokens = [],
  pings = [],
  onPick,
}: {
  storeys?: number;
  storey: number;
  tokens?: Token[];
  pings?: MapPing[];
  onPick: (storey: number) => void;
}) {
  if (storeys < 2) return null;
  return (
    <span className="seg floors" role="group" aria-label="Floor">
      {Array.from({ length: storeys }, (_, n) => {
        const here = tokens.filter((t) => storeyOf(t.at) === n).length;
        const called = pings.some((p) => storeyOf(p.at) === n);
        return (
          <button
            key={n}
            type="button"
            className={`${n === storey ? 'is-on' : ''}${called && n !== storey ? ' is-called' : ''}`}
            aria-pressed={n === storey}
            aria-label={`Floor ${n + 1}${here ? `, ${here} here` : ''}`}
            title={`Floor ${n + 1}${here ? ` — ${here} here` : ''}`}
            onClick={() => onPick(n)}
          >
            {n === storey ? `Floor ${n + 1}` : n + 1}
            {here > 0 && <sup>{here}</sup>}
          </button>
        );
      })}
    </span>
  );
}
