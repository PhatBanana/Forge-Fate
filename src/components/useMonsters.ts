import { useEffect, useMemo, useState } from 'react';
import type { Monster } from '../data/monsters';
import { loadMonsters } from '../data/monsters';
import type { Ruleset } from '../types';

const NONE: Monster[] = [];

/**
 * The SRD bestiary, fetched once on first use.
 *
 * Shared by the Table and the workshop rather than written twice, because
 * `loadMonsters` caches its promise: the second caller gets the same stat
 * blocks without a second request, and `loading` is what tells a list apart
 * from an empty one - which is the difference between "still fetching" and
 * "that monster is gone", and 11.3 depends on it.
 *
 * Two lists since §164. `monsters` is the table's own edition, for anything
 * that offers a choice. `everyEdition` is for looking an id up: a fight or a
 * dungeon saved under the other ruleset still has to find its monsters.
 */
export function useMonsters(ruleset: Ruleset): {
  monsters: Monster[];
  everyEdition: Monster[];
  loading: boolean;
} {
  const [editions, setEditions] = useState<Record<Ruleset, Monster[]> | null>(null);

  useEffect(() => {
    let live = true;
    loadMonsters().then((all) => {
      if (live) setEditions(all);
    });
    return () => {
      live = false;
    };
  }, []);

  const everyEdition = useMemo(
    () => (editions ? [...editions['2014'], ...editions['2024']] : NONE),
    [editions],
  );

  return { monsters: editions?.[ruleset] ?? NONE, everyEdition, loading: !editions };
}

/** Which document a table's stat blocks come from, for the line that says so. */
export const srdName = (ruleset: Ruleset): string => (ruleset === '2024' ? 'SRD 5.2' : 'SRD 5.1');
