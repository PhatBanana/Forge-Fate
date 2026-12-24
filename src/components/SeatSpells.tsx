import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, ReactNode } from 'react';
import type { SeatTurn, SpellOption } from '../seatTurn';

/** §195: how long a list is before it is worth typing at. */
const LONG = 8;

const some = (n: number, what: string) => `${n || 'no'} ${what}${n === 1 ? '' : 's'}`;

/** What is left to cast a spell of this level with. */
function leftAt(level: number, { slots, pact }: SeatTurn): string {
  const own = slots?.find((s) => s.level === level)?.left;
  const shared = pact && pact.level >= level ? pact.left : undefined;
  if (shared === undefined) return own === undefined ? '' : `${some(own, 'slot')} left`;
  if (own === undefined) return `${some(shared, 'pact slot')} left`;
  return `${some(own, 'slot')} + ${shared} pact left`;
}

/**
 * §195: the spells of a turn, by level, with a search once there are many.
 *
 * A short list is the one sliding row it always was. A long one is a box that
 * scrolls, because dozens of chips in a row could only be found by dragging
 * past all the others.
 */
export function SeatSpells({
  turn,
  chip,
}: {
  turn: SeatTurn;
  chip: (spell: SpellOption, note: string) => ReactNode;
}) {
  const [query, setQuery] = useState('');
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const long = turn.spells.length >= LONG;
  const levels = [...new Set(turn.spells.map((s) => s.level))].sort((a, b) => a - b);
  const grouped = levels.length > 1;
  const wanted = long ? query.trim().toLowerCase() : '';
  const found = turn.spells.filter((s) => s.label.toLowerCase().includes(wanted));

  /* The turn stops being pinned while this is typed in (§188), which drops it
     down the page on a phone. Go with it, and give the map back once something
     has been chosen and this is gone. */
  const followed = useRef(false);
  useEffect(() => {
    const moved = followed;
    return () => {
      if (moved.current) document.querySelector('.seat-board')?.scrollIntoView?.({ block: 'start' });
    };
  }, []);
  const follow = (e: FocusEvent<HTMLInputElement>) => {
    if (!window.matchMedia?.('(max-width: 1099px)').matches) return;
    followed.current = true;
    e.currentTarget.scrollIntoView({ block: 'start' });
  };
  const search = (next: string) => {
    setQuery(next);
    if (list.current) list.current.scrollTop = 0;
  };

  const chips = (of: SpellOption[]) =>
    of.map((s) => chip(s, grouped ? '' : s.level ? `level ${s.level}` : 'cantrip'));
  const spells = !grouped
    ? chips(found)
    : levels.map((level) => {
        const here = found.filter((s) => s.level === level);
        if (!here.length) return null;
        const left = level ? leftAt(level, turn) : '';
        return (
          <div key={level} className="seat-spell-group" role="group" aria-labelledby={`${id}${level}`}>
            <h4 id={`${id}${level}`}>
              {level ? `Level ${level}` : 'Cantrips'} {left && <small>{left}</small>}
            </h4>
            {chips(here)}
          </div>
        );
      });

  if (!long) {
    return (
      <div className="seat-turn-list" role="group" aria-label="Spells">
        {spells}
      </div>
    );
  }

  return (
    <div className={`seat-spells${wanted ? ' is-searching' : ''}`} role="group" aria-label="Spells">
      <div className="seat-spell-search">
        <input
          ref={field}
          type="search"
          aria-label="Search spells"
          placeholder={`Search ${turn.spells.length} spells`}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          onFocus={follow}
        />
        {query && (
          <button
            type="button"
            className="btn"
            aria-label="Clear search"
            // The keyboard stays up: taking the focus would put it away.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              search('');
              field.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      <div ref={list} className="seat-spell-scroll">
        {spells}
      </div>
      <p className={found.length ? 'sr-only' : 'hint'} aria-live="polite">
        {wanted && (found.length ? `${some(found.length, 'spell')} found` : 'No spell by that name.')}
      </p>
    </div>
  );
}
