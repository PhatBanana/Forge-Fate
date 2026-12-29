import { addMonster, appendLog, placeCombatant } from './encounter';
import type { EncounterState, Square } from './encounter';
import type { Monster } from './data/monsters';
import type { DungeonLayout, MapSize } from './engine/dungeon';
import type { LightSource } from './engine/light';
import { addLight } from './encounterLights';
import { MAP_SIZES, MOST_ROOMS, hydrateLayout } from './engine/dungeon';
import { dropStorey, storeyOf } from './engine/storeys';
import type { ElevationMap, TerrainMap } from './terrain';
import { hydrateElevation, hydrateTerrain } from './terrain';
import { newId } from './storage';
import { floorOf, hydrateArt } from './mapArt';
import type { MapArt } from './mapArt';
import { read, write } from './persist';

/**
 * Prepared places, in their own drawer.
 *
 * A dungeon is a place, not a fight: the seed that regenerates its rooms and
 * the terrain painted over them. The Dungeons tab authors these; the battle
 * loads one under whatever fight is on the table. Zones are deliberately not
 * part of the shape - a Wall of Fire is fight state, not architecture - and
 * neither are combatants, initiative or the log.
 *
 * Its own `localStorage` key for the bestiary's reason: a map outlives any
 * particular party or fight, and clearing either must not clear it.
 */

const DUNGEONS_KEY = 'dnd-forge:dungeons:v1';

/** §219: a light that is part of the place, not in anybody's hand. */
export type FixedLight = Pick<LightSource, 'label' | 'bright' | 'dim'> & { at: Square };

/** The map fields of an EncounterState, and nothing else. */
export interface DungeonMapFields {
  mapSeed: string;
  mapSize: MapSize;
  mapRooms: number;
  terrain?: TerrainMap;
  elevation?: ElevationMap;
  /** §73: a hand-built architecture. Present, it wins over the generator. */
  layout?: DungeonLayout;
  /** §175: the pictures lying under the grid, at most one to a floor. */
  art?: MapArt[];
  /** §219: what burns here before anybody comes. */
  lights?: FixedLight[];
  /**
   * §74: the monsters that live here, saved with the place. An entry with a
   * square is a body standing on it; one without is a wanderer - loaded
   * placeless, so "Put everyone on the map" scatters it across the rooms
   * with the rest of the deployment. One list, both authoring styles.
   */
  denizens?: DungeonDenizen[];
}

export interface DungeonDenizen {
  monsterId: string;
  at?: Square;
}

export interface SavedDungeon {
  id: string;
  name: string;
  savedAt: number;
  map: DungeonMapFields;
}

/** Never throws; an empty drawer is a valid one. */
export function loadDungeons(): SavedDungeon[] {
  try {
    const raw = read(DUNGEONS_KEY);
    return raw ? hydrateDungeons(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function hydrateDungeons(raw: unknown): SavedDungeon[] {
  const list = (raw as { dungeons?: unknown } | null)?.dungeons;
  return Array.isArray(list) ? list.map(hydrateSaved).filter((d): d is SavedDungeon => d !== null) : [];
}

export function saveDungeons(dungeons: SavedDungeon[]): void {
  try {
    write(DUNGEONS_KEY, JSON.stringify({ dungeons }));
  } catch {
    // Private browsing or a full quota - the app still works, it just forgets.
  }
}

/** The start-up discipline: whole records or nothing. */
function hydrateSaved(parsed: unknown): SavedDungeon | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const raw = parsed as Partial<SavedDungeon>;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const map = raw.map as Partial<DungeonMapFields> | undefined;
  if (!map || typeof map.mapSeed !== 'string' || !map.mapSeed) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    name: raw.name,
    savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0,
    map: {
      mapSeed: map.mapSeed,
      mapSize: map.mapSize && Object.hasOwn(MAP_SIZES, map.mapSize) ? map.mapSize : 'medium',
      mapRooms:
        typeof map.mapRooms === 'number' && Number.isFinite(map.mapRooms)
          ? Math.max(0, Math.min(MOST_ROOMS, Math.round(map.mapRooms)))
          : 8,
      terrain: hydrateTerrain(map.terrain),
      elevation: hydrateElevation(map.elevation),
      layout: hydrateLayout(map.layout) ?? undefined,
      art: hydrateArt(map.art),
      lights: hydrateLights(map.lights),
      denizens: hydrateDenizens(map.denizens),
    },
  };
}

function hydrateLights(raw: unknown): FixedLight[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const feet = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 300;
  const kept = raw.flatMap((light): FixedLight[] => {
    const { label, at, bright, dim } = (light ?? {}) as Partial<FixedLight>;
    if (typeof label !== 'string' || !feet(bright) || !feet(dim)) return [];
    if (!at || !Number.isInteger(at.x) || !Number.isInteger(at.y) || at.x < 0 || at.y < 0) return [];
    return [{ label, at: { x: at.x, y: at.y }, bright, dim }];
  });
  return kept.length ? kept : undefined;
}

/** §74: stored denizens, believed only as far as they verify. */
function hydrateDenizens(raw: unknown): DungeonDenizen[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const kept = raw.filter((d): d is DungeonDenizen => {
    if (!d || typeof d === 'string' || typeof d !== 'object') return false;
    const entry = d as Partial<DungeonDenizen>;
    if (typeof entry.monsterId !== 'string' || !entry.monsterId) return false;
    return entry.at === undefined || (num(entry.at?.x) && num(entry.at?.y));
  });
  return kept.length ? kept : undefined;
}

/** Save under a name; the same name replaces, which is what re-prep means. */
export function putDungeon(
  list: SavedDungeon[],
  name: string,
  map: DungeonMapFields,
): SavedDungeon[] {
  const existing = list.find((d) => d.name === name);
  const entry: SavedDungeon = {
    id: existing?.id ?? newId(),
    name,
    savedAt: Date.now(),
    map,
  };
  return existing ? list.map((d) => (d.id === existing.id ? entry : d)) : [...list, entry];
}

export function removeDungeon(list: SavedDungeon[], id: string): SavedDungeon[] {
  return list.filter((d) => d.id !== id);
}

/** §178: the last storey taken off, and everything that stood on it. */
export function withoutLastStorey(map: DungeonMapFields): DungeonMapFields {
  if (!map.layout) return map;
  const layout = dropStorey(map.layout);
  const stays = (at: { x: number }) => storeyOf(at) < (layout.storeys ?? 1);
  const squares = <T>(all: Record<string, T> | undefined) => {
    const kept = Object.entries(all ?? {}).filter(([key]) => stays({ x: Number(key.split(',')[0]) }));
    return kept.length ? Object.fromEntries(kept) : undefined;
  };
  const denizens = map.denizens?.filter((d) => !d.at || stays(d.at));
  const art = map.art?.filter((a) => floorOf(a) < (layout.storeys ?? 1));
  const lights = map.lights?.filter((l) => stays(l.at));
  return {
    ...map,
    art: art?.length ? art : undefined,
    lights: lights?.length ? lights : undefined,
    layout,
    terrain: squares(map.terrain),
    elevation: squares(map.elevation),
    denizens: denizens?.length ? denizens : undefined,
  };
}

/**
 * A saved dungeon, made the battlefield.
 *
 * The map fields are copied onto the live encounter; everyone comes off the
 * map, because the rooms they stood in are gone from under them. The fog's
 * memory and any standing zones go with the old ground. Combatants, hit
 * points, initiative and the log are untouched - the fight changes venue,
 * it does not restart.
 */
export function applyDungeon(
  encounter: EncounterState,
  map: DungeonMapFields,
  /**
   * §74: how a denizen's id becomes a stat block - the battle passes its
   * merged bestiary. Without a resolver (or for an id it cannot answer,
   * say a bestiary monster deleted since the map was saved) the denizen is
   * skipped rather than spawned broken.
   */
  resolveMonster?: (id: string) => Monster | undefined,
): EncounterState {
  let next: EncounterState = {
    ...encounter,
    mapSeed: map.mapSeed,
    mapSize: map.mapSize,
    mapRooms: map.mapRooms,
    mapLayout: map.layout,
    mapArt: map.art,
    terrain: map.terrain,
    elevation: map.elevation,
    zones: undefined,
    sprung: undefined,
    explored: undefined,
    mapped: undefined,
    drawings: undefined,
    weather: undefined,
    combatants: encounter.combatants.map((c) => ({ ...c, at: undefined })),
    // §219: the old place's lights stay behind. A torch in a hand comes along.
    lights: encounter.lights?.filter((l) => l.carriedBy),
  };
  for (const light of map.lights ?? []) next = addLight(next, light);
  for (const denizen of map.denizens ?? []) {
    const monster = resolveMonster?.(denizen.monsterId);
    if (!monster) continue;
    // The id addMonster will mint, taken before it does - placement needs it.
    const id = `m${next.nextSeq}`;
    next = addMonster(next, monster);
    if (denizen.at) next = placeCombatant(next, id, denizen.at);
  }
  return next;
}

/**
 * §90: the same venue, entered as a run.
 *
 * Composed *after* `applyDungeon` has set the ground: the fog comes down,
 * every monster on the table goes dormant - the place is asleep until the
 * party finds each part of it, §19.2's whole idea - and the encounter takes
 * the delve's small persistent state: the place's name for the chapter,
 * no rests yet, nobody fallen yet. Deployment is the caller's next write,
 * through the same plan every fight uses (party into room 1, monsters
 * spread far-first), because this function has no map knowledge to place
 * anybody with - and should not grow any.
 */
export function beginDelve(encounter: EncounterState, name: string): EncounterState {
  return appendLog(
    {
      ...encounter,
      fog: true,
      delve: { name, rests: 0, fallen: [] },
      combatants: encounter.combatants.map((c) =>
        c.kind === 'monster' ? { ...c, dormant: true } : c,
      ),
    },
    `The delve begins: ${name}.`,
  );
}
