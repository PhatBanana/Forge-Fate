import { addCharacter, appendLog, currentCombatant, emptyEncounter, isRunning, removeCombatant, sortCombatants } from './encounter';
import type { CharacterCombatant, EncounterState, Square } from './encounter';
import type { LightSource } from './engine/light';
import type { PlayState } from './play';
import { activeEncounter, newId, updateEncounter } from './storage';
import type { Roster } from './storage';

/**
 * §189: more than one map to a table, each as it was left.
 *
 * Loading a dungeon used to lay it over the one before: the squares the party
 * had seen, the pillars painted, the goblins they had walked past, all gone. A
 * scene is a whole `EncounterState` put to one side. The one on the table stays
 * where it always was, on `roster.encounter`, and has no copy in the list, so
 * nothing that reads the fight has to know there are others.
 *
 * On the roster because changing scenes is one write to both, and an undo has
 * to put both back. It is the DM's list: `playersView` names what a phone is
 * sent, and this is not in it.
 */
export interface Scene {
  id: string;
  name: string;
  /** Absent for the one on the table. */
  encounter?: EncounterState;
  /** Made and not yet gone to: whoever lives there has still to be spread out. */
  fresh?: true;
  /** Where each character stood when they last left, by roster id. */
  stood?: Record<string, Spot>;
}

interface Spot {
  at?: Square;
  initiative: number;
  tieBreak: number;
}

/** Somebody on their way from one scene to another, and what is in their hands. */
interface Traveller extends Spot {
  rosterId: string;
  lights: LightSource[];
}

export const FIRST_SCENE = 'The first map';

/** The list, with the map on the table in it even before there is a second. */
export function scenesOf(roster: Roster): { scenes: Scene[]; here: string } {
  const { scenes, sceneId } = roster;
  if (scenes?.length && sceneId) return { scenes, here: sceneId };
  return { scenes: [{ id: 'here', name: activeEncounter(roster).delve?.name ?? FIRST_SCENE }], here: 'here' };
}

const withScenes = (roster: Roster, scenes: Scene[], sceneId: string): Roster => ({ ...roster, scenes, sceneId });

/** Put a map in the list, ready to be gone to. */
export function addScene(roster: Roster, name: string, encounter: EncounterState): { roster: Roster; id: string } {
  const { scenes, here } = scenesOf(roster);
  const id = newId();
  // Whoever a saved fight had in it is somewhere else. Their places are kept.
  const { encounter: ground, gone } = without(encounter);
  return {
    roster: withScenes(roster, [...scenes, { id, name: name.trim() || 'A new scene', encounter: ground, fresh: true, stood: spotsOf(gone) }], here),
    id,
  };
}

export function renameScene(roster: Roster, id: string, name: string): Roster {
  const { scenes, here } = scenesOf(roster);
  return withScenes(roster, scenes.map((s) => (s.id === id ? { ...s, name } : s)), here);
}

/** The one on the table stays: that is what Clear is for. */
export function removeScene(roster: Roster, id: string): Roster {
  const { scenes, here } = scenesOf(roster);
  if (id === here) return roster;
  const ways = roster.ways?.filter((way) => way.ends.every((end) => end.scene !== id));
  return withScenes({ ...roster, ...(ways && { ways }) }, scenes.filter((s) => s.id !== id), here);
}

const spotsOf = (gone: Traveller[]): Record<string, Spot> =>
  Object.fromEntries(gone.map(({ rosterId, lights: _lights, ...spot }) => [rosterId, spot]));

/** The ground with no characters on it, and the characters. */
function without(encounter: EncounterState): { encounter: EncounterState; gone: Traveller[] } {
  const party = encounter.combatants.filter((c): c is CharacterCombatant => c.kind === 'character');
  const held = (id: string) => (encounter.lights ?? []).filter((light) => light.carriedBy === id);
  const gone = party.map(({ id, rosterId, at, initiative, tieBreak }) => ({ rosterId, at, initiative, tieBreak, lights: held(id) }));
  const ids = new Set(party.map((c) => c.id));
  const left = party.reduce((rest, c) => removeCombatant(rest, c.id), encounter);
  return {
    encounter: {
      ...left,
      lights: left.lights?.filter((light) => !light.carriedBy || !ids.has(light.carriedBy)),
      // Nobody is in the grip of somebody who has gone, or afraid of them.
      combatants: left.combatants.map((c) =>
        c.kind === 'monster' ? { ...c, ...letGo(c, (id) => ids.has(id)) } : c,
      ),
    },
    gone,
  };
}

/** Conditions whose cause has been left behind. A grapple ends. Fear does not,
    but it is no longer of anybody here - and an id means somebody else there. */
function letGo<T extends Pick<PlayState, 'conditions' | 'conditionSources'>>(
  from: T,
  behind: (id: string) => boolean,
): Pick<PlayState, 'conditions' | 'conditionSources'> {
  const sources = Object.entries(from.conditionSources ?? {});
  const lost = new Set(sources.filter(([, by]) => behind(by)).map(([condition]) => condition));
  const kept = sources.filter(([condition]) => !lost.has(condition));
  return {
    conditions: from.conditions.filter((id) => id !== 'grappled' || !lost.has(id)),
    conditionSources: kept.length ? Object.fromEntries(kept) : undefined,
  };
}

/**
 * The party gets up from this map. Half of a move, because what a spell here
 * was doing to them ends as they go, and settling that is the battle's.
 */
export function leaveScene(roster: Roster): { roster: Roster; gone: Traveller[] } {
  const { scenes, here } = scenesOf(roster);
  const { encounter, gone } = without(activeEncounter(roster));
  const going = new Set(gone.map((t) => t.rosterId));
  return {
    gone,
    roster: withScenes(
      {
        ...updateEncounter(roster, encounter),
        entries: roster.entries.map((e) =>
          going.has(e.id) ? { ...e, play: { ...e.play, ...letGo(e.play, () => true) } } : e,
        ),
      },
      scenes.map((s) => (s.id === here ? { ...s, stood: { ...s.stood, ...spotsOf(gone) } } : s)),
      here,
    ),
  };
}

/**
 * Put this map to one side and that one on the table, with whoever is coming.
 *
 * They stand where they stood last time, if nothing has taken the square since.
 * Somebody who has not been here has no square, and the battle seats them. So
 * it does with everybody who came in by a way (§190): they are at the end of it.
 */
export function enterScene(roster: Roster, id: string, coming: Traveller[] = [], byWay = false): Roster {
  const { scenes, here } = scenesOf(roster);
  const next = scenes.find((s) => s.id === id);
  if (!next?.encounter || id === here) return roster;

  const up = currentCombatant(next.encounter);
  let encounter = next.encounter;
  for (const { rosterId, lights, ...from } of coming) {
    if (encounter.combatants.some((c) => c.kind === 'character' && c.rosterId === rosterId)) continue;
    const spot = next.stood?.[rosterId];
    const at = byWay ? undefined : spot?.at;
    const free = at && !encounter.combatants.some((c) => c.at && c.at.x === at.x && c.at.y === at.y);
    const seat = `c${encounter.nextSeq}`;
    encounter = addCharacter(encounter, rosterId);
    encounter = {
      ...encounter,
      combatants: encounter.combatants.map((c) =>
        c.id === seat
          ? { ...c, initiative: (spot ?? from).initiative, tieBreak: (spot ?? from).tieBreak, ...(free && { at }) }
          : c,
      ),
      ...(lights.length && {
        nextSeq: encounter.nextSeq + lights.length,
        lights: [
          ...(encounter.lights ?? []),
          ...lights.map((light, i) => ({ ...light, id: `light-${encounter.nextSeq + i}`, carriedBy: seat })),
        ],
      }),
    };
  }
  // A fight left half way goes on from whoever was up, wherever the
  // newcomers land in the order.
  if (up && isRunning(encounter)) {
    encounter = { ...encounter, turnIndex: sortCombatants(encounter.combatants).findIndex((c) => c.id === up.id) };
  }
  if (coming.length) encounter = appendLog(encounter, `The party comes to ${next.name}.`);

  const leaving = activeEncounter(roster);
  return withScenes(
    updateEncounter(roster, encounter),
    scenes.map((s) => {
      if (s.id === here) return { ...s, encounter: leaving };
      if (s.id !== id) return s;
      const { encounter: _onTheTable, fresh: _seen, ...rest } = s;
      return rest;
    }),
    id,
  );
}

/** From storage or a kept table. A list that has lost its place gets it back. */
export function hydrateScenes(
  raw: Pick<Roster, 'scenes' | 'sceneId'> | null,
  ground: (encounter: EncounterState | undefined) => EncounterState | undefined,
): Pick<Roster, 'scenes' | 'sceneId'> {
  if (!Array.isArray(raw?.scenes)) return {};
  const all = raw.scenes.filter((s) => s && typeof s.id === 'string' && s.id && typeof s.name === 'string');
  const here = all.find((s) => s.id === raw.sceneId) ?? { id: newId(), name: FIRST_SCENE };
  const scenes = (all.includes(here) ? all : [here, ...all]).map(({ id, name, encounter, fresh, stood }): Scene => ({
    id,
    name,
    ...(id !== here.id && { encounter: ground(encounter) ?? emptyEncounter() }),
    ...(fresh === true && { fresh }),
    ...(stood && typeof stood === 'object' && { stood }),
  }));
  return { scenes, sceneId: here.id };
}
