import { canSeeInto, lightAt, placeLights } from './engine/light';
import type { Eyes, LightLevel, LightSource } from './engine/light';
import { sensesFor, sensesForMonster } from './engine/senses';
import { clearLine } from './engine/sight';
import type { SightContext } from './engine/sight';
import { fieldOf } from './engine/field';
import type { Field } from './engine/field';
import { visibleFrom } from './engine/fog';
import { squaresOf } from './engine/storeys';
import type { Extent } from './engine/storeys';
import { inZone } from './zones';
import { keyOf } from './terrain';
import { distanceBetween } from './encounter';
import type { Square, Combatant, EncounterState } from './encounter';
import { cannotAct } from './engine/advantage';
import { conditionsOf, hpNowOf, isLit } from './fightFacts';
import type { FightView } from './fightFacts';

/**
 * §111: what the fight can see, and how dark it is where they are
 * looking (§40, §63).
 *
 * Two questions that are really one, which is why they were tangled
 * together in the battle screen and are lifted together here. **Light is
 * a fact about a square**; **sight is a fact about a pair of eyes** -
 * and since §40 every square is asked both, because the whole point of
 * darkvision is that the dwarf sees the unlit corridor and the human
 * beside him does not.
 *
 * All of it is pure. What deliberately did *not* move is the caching:
 * `litAt` is asked once per square per pair of eyes and again per drawn
 * square, so a party of five on a 40x30 map is thousands of calls, and
 * the memo that makes that cheap belongs to the render that owns it. So
 * this module hands back a *lookup* the caller memoises, rather than
 * keeping a cache of its own that would outlive the fight it described.
 * Second step of ROADMAP §9.
 */

/**
 * The lights, with carried ones stood where their bearer is standing.
 *
 * A torch is the commonest light in the game and a torch that stays
 * where it was lit is not a torch, so a carried light's position is
 * derived from its bearer rather than written down and kept in step.
 */
const lightsInPlay = (lights: LightSource[], combatants: Combatant[]) =>
  placeLights(lights, (id) => combatants.find((c) => c.id === id)?.at ?? undefined);

/** How bright the map is where no light reaches. Bright unless said. */
const ambientOf = (encounter: EncounterState): LightLevel =>
  encounter.ambientLight ?? 'bright';

/**
 * How bright one square is - as a lookup with a cache of its own, for
 * the caller to hold for exactly as long as the lights stand still.
 */
function litLookup(
  lights: ReturnType<typeof lightsInPlay>,
  ambient: LightLevel,
): (at: Square) => LightLevel {
  const cache = new Map<string, LightLevel>();
  return (at: Square): LightLevel => {
    const key = keyOf(at);
    const seen = cache.get(key);
    if (seen) return seen;
    const level = lightAt(lights, at, ambient);
    cache.set(key, level);
    return level;
  };
}

/**
 * The dark, as the map draws it: every square that is not bright, by
 * key. Only the exceptions travel, so a lit map hands the cameras an
 * empty object and both draw nothing at all.
 */
function gloomMap(
  litAt: (at: Square) => LightLevel,
  ambient: LightLevel,
  litCount: number,
  size: Extent,
): Record<string, 'dim' | 'dark' | 'magical-dark'> {
  if (ambient === 'bright' && !litCount) return {};
  const out: Record<string, 'dim' | 'dark' | 'magical-dark'> = {};
  for (const at of squaresOf(size)) {
    const level = litAt(at);
    if (level !== 'bright') out[keyOf(at)] = level;
  }
  return out;
}

/**
 * What a creature's eyes are worth: where they are, and what they can
 * see in the dark.
 *
 * The position is the fight's business; everything else is
 * `engine/senses.ts`, which gathers a character's sight from all five
 * places it can come from - species, features, invocations, feats and
 * worn items - and a monster's from the stat block's prose (§63).
 */
export function eyesOf(view: FightView, c: Combatant): Eyes | null {
  if (!c.at) return null;
  if (c.kind === 'monster') {
    return { at: c.at, ...sensesForMonster(view.monsterById(c.monsterId)?.senses) };
  }
  const ctx = view.buildOf(c.rosterId);
  return { at: c.at, ...(ctx ? sensesFor(ctx) : {}) };
}

/**
 * Fog of war: what the party can see right now, from their eyes, by the
 * same line-of-sight rule attacks and cover already use. Null when the
 * fog is off - the map shows everything, as it always has.
 *
 * Only those still standing look: a character at nought has their eyes
 * shut, which is what makes a party wipe dark rather than omniscient.
 */
export const partyVisible = (...asked: Parameters<typeof eachSees>): Set<string> | null =>
  together(eachSees(...asked));

/**
 * §225: what each pair of eyes saw, for as long as the lights stand still.
 * Somebody who has not moved gets the same answer back, the very same set, so
 * nothing downstream redraws for them. Nobody may write in one.
 */
const looked = new WeakMap<(at: Square) => LightLevel, Map<string, { field: Field; seen: Set<string> }>>();

function seenBy(sight: SightContext, eyes: Eyes, size: Extent, litAt: (at: Square) => LightLevel): Set<string> {
  let kept = looked.get(litAt);
  if (!kept) looked.set(litAt, (kept = new Map()));
  const { at, ...senses } = eyes;
  const who = `${size.width}x${size.height} ${keyOf(at)} ${JSON.stringify(senses)}`;
  const field = fieldOf(sight);
  const last = kept.get(who);
  if (last?.field === field) return last.seen;
  const seen = visibleFrom(sight, [eyes], size.width, size.height, litAt);
  if (kept.size >= 64) kept.delete(kept.keys().next().value!);
  kept.set(who, { field, seen });
  return seen;
}

/** §218: the same, one character at a time, by roster id. */
export function eachSees(
  view: FightView,
  sight: SightContext,
  size: { width: number; height: number },
  litAt: (at: Square) => LightLevel,
): Map<string, Set<string>> | null {
  if (!view.encounter.fog) return null;
  const out = new Map<string, Set<string>>();
  for (const c of view.encounter.combatants) {
    if (c.kind !== 'character' || hpNowOf(view, c) <= 0) continue;
    const eyes = eyesOf(view, c);
    if (eyes) out.set(c.rosterId, seenBy(sight, eyes, size, litAt));
  }
  return out;
}

/** §218: what they see between them. */
export function together(each: ReadonlyMap<string, Set<string>> | null): Set<string> | null {
  if (!each) return null;
  const out = new Set<string>();
  for (const seen of each.values()) for (const key of seen) out.add(key);
  return out;
}

/** Whether this watcher's eyes can make out that square, light and all. */
export function lightSees(
  view: FightView,
  watcher: Combatant,
  at: Square,
  litAt: (at: Square) => LightLevel,
): boolean {
  const eyes = eyesOf(view, watcher);
  return eyes ? canSeeInto(eyes, at, litAt(at)) : true;
}

/** §233: whether invisible is nothing to them, because they do not need eyes that close. */
export function sensesPast(view: FightView, watcher: Combatant, at: Square | undefined): boolean {
  const eyes = eyesOf(view, watcher);
  return !!at && !!eyes?.blindsight && distanceBetween(eyes.at, at) <= eyes.blindsight;
}

/**
 * §233: whoever makes this a bad place to shoot from: a foe within five feet
 * who can see them and is able to do something about it.
 */
export const crowding = (
  view: FightView,
  { sight, litAt }: { sight: SightContext; litAt: (at: Square) => LightLevel },
  me: Combatant,
): Combatant[] => {
  const { at } = me;
  if (!at || me.hidden !== undefined) return [];
  const unseen = conditionsOf(view, me).includes('invisible') && !isLit(view, me.id);
  return view.encounter.combatants.filter((c) => {
    if (c.kind === me.kind || !c.at || distanceBetween(at, c.at) > 5) return false;
    if (hpNowOf(view, c) <= 0 || (c.kind === 'monster' && c.dormant)) return false;
    const on = conditionsOf(view, c);
    if (cannotAct(on) || !clearLine(sight, c.at, at)) return false;
    if (sensesPast(view, c, at)) return true;
    return !unseen && !on.includes('blinded') && lightSees(view, c, at, litAt);
  });
};

/** Whether this watcher has a clear line to that combatant. */
export const canSeeFrom =
  (view: FightView, sight: SightContext, watcher: Combatant) =>
  (id: string): boolean => {
    const other = view.encounter.combatants.find((c) => c.id === id);
    if (!watcher.at || !other?.at) return false;
    return clearLine(sight, watcher.at, other.at);
  };

/** Whether a square sits under something that swallows sound - asked of
    a square rather than of a turn, because Silence is a zone (§64). */
export const silencedAt = (encounter: EncounterState, at: Square): boolean =>
  (encounter.zones ?? []).some((zone) => zone.effect?.silences && inZone(zone, at));

/**
 * §122: the lighting, whole.
 *
 * Four exports used to come out of this module in one fixed order, and
 * the caller carried each result into the next:
 *
 *     const lights  = lightsInPlay(encounter.lights ?? [], combatants);
 *     const ambient = ambientOf(encounter);
 *     const litAt   = litLookup(lights, ambient);
 *     const gloom   = gloomMap(litAt, ambient, lights.length, w, h);
 *
 * Every one of them had exactly one caller, and the battle screen
 * re-wrapped each back to its old shape immediately below the import -
 * which is the tell that the seam was not carrying anything. The chain
 * is implementation now.
 *
 * **The lookup still belongs to the caller.** `litAt` is asked once per
 * square per pair of eyes and again per drawn square, so a party of five
 * on a 40x30 map is thousands of calls, and the cache that makes that
 * cheap has to live exactly as long as the lights stand still. It comes
 * back inside the value rather than being kept here: a module-level
 * cache would outlive the fight it described.
 */
export interface Lighting {
  /** The standing lights, with carried ones stood where their bearer is. */
  lights: LightSource[];
  /** How bright the map is where no light reaches. */
  ambient: LightLevel;
  /** How bright one square is, cached for the life of this value. */
  litAt: (at: Square) => LightLevel;
  /** Every square that is not bright, by key - the map's own drawing. */
  gloom: Record<string, 'dim' | 'dark' | 'magical-dark'>;
}

export function lightingOf(
  encounter: EncounterState,
  size: Extent,
): Lighting {
  const lights = lightsInPlay(encounter.lights ?? [], encounter.combatants);
  const ambient = ambientOf(encounter);
  const litAt = litLookup(lights, ambient);
  return { lights, ambient, litAt, gloom: gloomMap(litAt, ambient, lights.length, size) };
}
