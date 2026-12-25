import type { EncounterState, Square } from './encounter';
import { scenesOf } from './scenes';
import type { Scene } from './scenes';
import { activeEncounter, newId } from './storage';
import type { Roster } from './storage';

/**
 * §190: a way out of one scene and into another.
 *
 * One record with two ends, on the roster beside the scenes. Two markers that
 * named each other, one on each map, could disagree, and a saved fight would
 * have carried the name of a scene that is not at the next table.
 *
 * An end is a square, and a square means nothing on a map that has been
 * replaced. So an end keeps which ground it was put on, and is not there when
 * the ground is another: no loader has to remember to clear it, and an undo
 * that brings the old map back brings its stairs with it.
 */
export interface Way {
  id: string;
  ends: [WayEnd, WayEnd];
}

interface WayEnd {
  scene: string;
  /** Absent until it is put down, or until somebody first comes in by it. */
  at?: Square;
  ground?: string;
}

/** A way as the map on the table has it. */
export interface WayHere {
  id: string;
  to: Scene;
  /** Where it is on this map, or null while it has no place on it. */
  at: Square | null;
}

export const groundOf = ({ mapSeed, mapSize, mapRooms }: EncounterState): string =>
  [mapSeed, mapSize, mapRooms].join('/');

export function waysHere(roster: Roster): WayHere[] {
  if (!roster.ways?.length) return [];
  const { scenes, here } = scenesOf(roster);
  const ground = groundOf(activeEncounter(roster));
  return roster.ways.flatMap(({ id, ends }) => {
    const mine = ends.find((end) => end.scene === here);
    const to = mine && scenes.find((s) => s.id === ends.find((end) => end !== mine)!.scene);
    return to ? [{ id, to, at: (mine.ground === ground && mine.at) || null }] : [];
  });
}

/** A new way from this square to that scene. Its far end is wherever they
    first come in, unless the DM goes there and says. */
export function addWay(roster: Roster, to: string, at: Square): Roster {
  const { here } = scenesOf(roster);
  const way: Way = {
    id: newId(),
    ends: [{ scene: here, at, ground: groundOf(activeEncounter(roster)) }, { scene: to }],
  };
  return { ...roster, ways: [...(roster.ways ?? []), way] };
}

/** This map's end of a way, put here. */
export function placeWay(roster: Roster, id: string, at: Square): Roster {
  const { here } = scenesOf(roster);
  const ground = groundOf(activeEncounter(roster));
  return {
    ...roster,
    ways: roster.ways?.map((way) =>
      way.id === id
        ? { ...way, ends: way.ends.map((end) => (end.scene === here ? { ...end, at, ground } : end)) as Way['ends'] }
        : way,
    ),
  };
}

export const removeWay = (roster: Roster, id: string): Roster => ({
  ...roster,
  ways: roster.ways?.filter((way) => way.id !== id),
});

/** From storage or a kept table: ways between two scenes that are still there. */
export function hydrateWays(raw: unknown, scenes: Scene[] | undefined): Way[] | undefined {
  if (!Array.isArray(raw) || !scenes) return undefined;
  const known = new Set(scenes.map((s) => s.id));
  const endOf = (end: Partial<WayEnd> | null | undefined): WayEnd | null => {
    if (!end || !known.has(end.scene!)) return null;
    const { at, ground } = end;
    const placed = Number.isInteger(at?.x) && Number.isInteger(at?.y) && typeof ground === 'string';
    return { scene: end.scene!, ...(placed && { at: { x: at!.x, y: at!.y }, ground }) };
  };
  const ways = raw.flatMap((way): Way[] => {
    const [a, b] = Array.isArray(way?.ends) ? way.ends.map(endOf) : [];
    return typeof way?.id === 'string' && a && b && a.scene !== b.scene ? [{ id: way.id, ends: [a, b] }] : [];
  });
  return ways.length ? ways : undefined;
}
