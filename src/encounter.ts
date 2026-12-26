import { noteDice } from './fightDice';
import { defaultRng, parseNotation, rollD20, rollNotation } from './engine/dice';
import type { Hampers, Harm, Tear, Within } from './data/spellConditions';
import type { Web } from './engine/webs';
import type { Stroke } from './ink';
import type { Rng } from './engine/dice';
import type { LightLevel, LightSource } from './engine/light';
import type { MapSize } from './engine/dungeon';
import type { Monster } from './data/monsters';
import type { Objective } from './engine/objective';
import type { DelveState } from './engine/delve';
import { initiativeMod } from './data/monsters';
import { CONDITIONS_BY_ID } from './data/conditions';
import type { Ability } from './types';

/**
 * A fight, in turn order.
 *
 * This is the DM's side of the same line `play.ts` draws: it describes an
 * afternoon rather than a character, it is persisted so a refresh mid-fight
 * loses nothing, and it stays off the undo stack because rolling initiative is
 * not an edit to anybody.
 *
 * ## Two kinds of combatant, and only one of them owns its hit points
 *
 * A player character in the tracker is a **reference**, not a copy: the
 * combatant holds their roster id and nothing else, and every read and write
 * goes through the `PlayState` their own sheet already uses. Damage dealt here
 * *is* damage on their sheet, in the same tick, because there is only one copy
 * of the number. The alternative - a hit point total in the encounter that has
 * to be pushed back afterwards - is two sources of truth and a bug waiting for
 * the moment somebody edits one of them.
 *
 * A monster has no sheet, so its instance owns its hit points, its conditions
 * and its notes. Three goblins are three instances with one `monsterId`
 * between them, which is what lets Goblin B die while A and C fight on.
 *
 * ## What is stored
 *
 * Ids and numbers. A monster instance keeps the SRD index, never the stat
 * block, so a saved encounter is a few hundred bytes rather than 60 kB. That
 * was first done against a five megabyte `localStorage` budget; the store has
 * since moved to IndexedDB and the reason survived the move, because a stat
 * block copied into a save is a stat block that goes stale the moment the
 * bestiary is corrected. The block is resolved at render time instead.
 */

/**
 * Where a combatant is standing, in grid squares. Absent until somebody puts
 * them somewhere - a fight run in the head rather than on a map is the normal
 * case, and a token that appeared at 0,0 by default would be a lie about it.
 */
export interface Square {
  x: number;
  y: number;
}

export interface CharacterCombatant {
  kind: 'character';
  id: string;
  /** The roster entry. Their hit points live in its `PlayState`. */
  rosterId: string;
  initiative: number;
  /** Kept so ties break the same way on every render. See `sortCombatants`. */
  tieBreak: number;
  at?: Square;
  /** Hiding, and the Stealth total that hides them. A battlefield fact, so
      it lives on the combatant rather than the sheet. */
  hidden?: number;
  /**
   * Ambushed: no action, no movement and no reaction on their first turn.
   *
   * Set when the fight starts and cleared when their first turn ends, so the
   * order can say so while it is true. See `engine/surprise.ts`.
   */
  surprised?: boolean;
}

/**
 * §245: a spell paid for and not yet cast, because a 2014 Slow has put it off.
 * `ready` from the start of its caster's next turn. An action finishes it then,
 * and the end of that turn loses it.
 */
export interface HeldSpell {
  id: string;
  name: string;
  /** What it was cast at, and 0 for a cantrip. */
  level: number;
  /** The ability on the stat block it came off. */
  ability?: string;
  ready?: true;
}

export interface MonsterCombatant {
  kind: 'monster';
  id: string;
  monsterId: string;
  /** "Goblin B" - what the DM says out loud. */
  label: string;
  hp: number;
  maxHp: number;
  initiative: number;
  tieBreak: number;
  /** Condition ids from `data/conditions.ts`. */
  conditions: string[];
  /** Rounds left per condition; absent means until removed. Same clock as zones. */
  conditionTimers?: Record<string, number>;
  /** Ambushed - the monster half of the same flag the characters carry. */
  surprised?: boolean;
  /**
   * Who caused a condition, by combatant id, for the ones that turn on it.
   *
   * Frightened is the reason this exists. It costs advantage and forbids
   * approach *only while the source of the fear is in sight*, so a rule this
   * app could not apply was simply skipped - the honest choice at the time and
   * a poor ceiling. Charmed carries a source too and can use the same field.
   *
   * Sparse on purpose: most conditions have nobody to blame.
   */
  conditionSources?: Record<string, string>;
  /** Anything the stat block does not say: "bloodied", "up the stairs". */
  note?: string;
  at?: Square;
  /** §263: its size, once that is no longer the stat block's. */
  size?: string;
  /**
   * Limited abilities, spent against the stat block's own counts. `usesSpent`
   * counts the "3/Day"s by ability name; `recharge` marks a recharge ability
   * spent (absent means available - a fresh monster has everything). On the
   * *instance*, because Goblin A's breath being spent says nothing about
   * Goblin B's.
   */
  usesSpent?: Record<string, number>;
  recharge?: Record<string, boolean>;
  /** Legendary actions spent since its last turn. Reset when its turn begins. */
  legendarySpent?: number;
  /** §205: the spell it is holding up. Empty once it has lost one, which is not
      the same as never having held any. */
  concentratingOn?: string;
  held?: HeldSpell;
  /** Feet of movement spent this turn. Reset when its turn begins. */
  moved?: number;
  /** §256: the squares it walked this turn, in order. For whatever hits harder at a run. */
  ran?: Square[];
  /** §197: turn slots on the DM's side of the fight. */
  actionSpent?: boolean;
  bonusActionSpent?: boolean;
  /**
   * Its one reaction, spent. The monster side of the table had legendary
   * actions, recharges and movement and no reaction at all until §28 made
   * opportunity attacks real - which is the moment a goblin's reaction became
   * a resource somebody could run out of.
   *
   * Reset when its turn begins, with the movement, because that is when a
   * reaction comes back. Getting this wrong in the other direction - clearing
   * it at the *end* of the turn - is the mistake tables make most often.
   */
  reactionSpent?: boolean;
  /** §204: a Shield spell is up. Goes when the reaction comes back. */
  shield?: true;
  /**
   * Disengage or Dodge, taken. Same per-turn life as the movement above, and
   * the same reset. Monsters take the same actions characters do, and the
   * monster tray has offered Disengage since §13.1 while nothing read it.
   */
  stance?: 'disengage' | 'dodge' | 'ready';
  /**
   * §147: it has broken and is running.
   *
   * Not a stance: a stance is what you did with your action and is cleared
   * when your turn comes round again, and being routed is neither. It
   * lasts until the creature is cornered or the fight ends.
   */
  broken?: boolean;
  /**
   * Not yet part of the fight: skipped in the turn order, woken when the
   * party first sees it or when it takes damage - the squad-game pod,
   * translated. Meaningful mostly under fog of war.
   */
  dormant?: boolean;
  /** Hiding, and the Stealth total that hides them. Cleared by attacking,
      by being spotted, or by hand. */
  hidden?: number;
}

export type Combatant = CharacterCombatant | MonsterCombatant;

/**
 * §167: why somebody has a condition, when a spell gave it to them.
 *
 * The condition is where conditions live; this is what ends it. Read and
 * written by `fightAfflictions.ts`.
 */
export interface Affliction extends Hampers {
  id: string;
  /** Combatant ids: who suffers it, and whose spell it is. */
  on: string;
  by: string;
  /** The spell, by the name concentration knows it by. */
  label: string;
  conditions: string[];
  save: { ability: Ability; dc: number; spell: boolean };
  /** They save again at this edge of their own turn. */
  repeat?: 'start' | 'end';
  repeatOutOfSight?: true;
  /** §255: at disadvantage, while whoever did it is in sight. */
  repeatInSight?: true;
  /** §255: checks to break the grapple are at disadvantage. */
  sticky?: true;
  /** §201: Ground that holds a condition until it goes away. */
  zone?: { id: string; whileInside?: true };
  noAction?: 'action' | 'both';
  /** What failing that costs. */
  hurts?: { dice: string; type: string };
  passes: number;
  fails: number;
  /** Passes or failures it takes to settle. One pass when absent. */
  need?: number;
  worsens?: string[];
  onDamage?: 'ends' | 'saves' | 'saves with advantage';
  /** The rest hang on the first of the conditions, and go when it does. */
  together?: true;
  /** They cannot move while it holds, whatever the conditions say. */
  rooted?: true;
  /** Any other spell aimed at them ends it. */
  brittle?: true;
  /** What it worsened into stays when its clock runs out. */
  lasting?: true;
  /** Ends with the caster's concentration. */
  concentration?: true;
  /** Counted down at this edge of the caster's turn, or of the sufferer's when `theirs`. */
  clock?: { at: 'start' | 'end'; left: number; theirs?: true };
  /** §200: the DC to break a monster's grip. */
  escape?: number;
  /** §208: an action and this check, against `save.dc`, gets them out. */
  tear?: Tear;
  /** §209: or the web itself can be cut, and this is what is left of it. */
  web?: Web;
  /** §210: damage at this edge of each of their turns, no healing, and a fire to put out. */
  harms?: Harm;
  /** §239: inside whoever `by` is, and out of everybody else's reach. */
  within?: Within;
  noHeal?: true;
  /** What they had already, by some other hand, that this hangs on: cured of it, they are rid of this. */
  needs?: string[];
  douse?: 'anyone' | 'prone';
  /** §200: what holds once it has worsened. */
  after?: { repeat?: 'end'; rounds?: number; onDamage?: 'ends' };
  /** §200: over once, it cannot be done to them again. See `shaken`. */
  once?: true;
  /** §258: see `SpellHold`, which has the same four. */
  notOwn?: true;
  day?: true;
  holder?: 'lives' | 'acts';
  leans?: { on: string; ids: string[] };
  /** §262: whoever did this is clinging to them, and goes where they go. */
  attached?: true;
}

export interface EncounterState {
  /**
   * §89: what this fight is for, when it is for something other than the
   * rout. Authored in the Prep drawer, judged by `engine/objective.ts`,
   * recorded by the debrief. On the fight rather than in component state for
   * the same reason the map seed is: it is part of the session, it must
   * survive a reload, and clearing the table should take it too.
   */
  objective?: Objective;
  /**
   * §90: the run this fight is part of, when the fight is a delve - the
   * place's name, the rests taken, who fell where. On the fight for the
   * §89 reason: part of the session, survives a reload, cleared with the
   * table. Everything else the delve shows is derived from facts already
   * here (rooms, fog, hit points, dormancy) by `engine/delve.ts`.
   */
  delve?: DelveState;
  combatants: Combatant[];
  /**
   * Whose turn it is, as an index into the sorted order. -1 before the fight
   * starts, so "add three more goblins" does not read as a turn passing.
   */
  turnIndex: number;
  /** 0 before the fight starts; the first `nextTurn` makes it 1. */
  round: number;
  /** Monotonic, so a name and a tie-break are never reused within a fight. */
  nextSeq: number;
  /**
   * The map's seed, when there is a map.
   *
   * Here rather than in component state, and the reason is the tokens. A
   * combatant's square is stored on the fight, so a seed that lived in the
   * Table tab would be regenerated the moment somebody looked at a character
   * sheet and came back - leaving everyone standing where the *old* map's
   * rooms were. Eight characters is a cheap thing to keep and the map is part
   * of the session, which is exactly what this object is.
   */
  mapSeed?: string;
  /**
   * Map shape, stored beside the seed for the same reason the seed is stored:
   * the dungeon is `generate(seed, size, rooms)`, and any input left in
   * component state regenerates a *different* map on reload while the tokens
   * stay where the old one's rooms were. The room count had exactly that bug
   * until these moved here. Zero rooms is a blank grid to build on.
   */
  mapSize?: MapSize;
  mapRooms?: number;
  /**
   * §73: a hand-built architecture, carried whole. Present, it wins over the
   * seed - the generator is one way to start a map, not the only way to keep
   * one. Travels with the fight for the same reason the seed does.
   */
  mapLayout?: import('./engine/dungeon').DungeonLayout;
  /** §175: the pictures under the grid. The pictures themselves are kept apart. */
  mapArt?: import('./mapArt').MapArt[];
  /**
   * What the DM painted onto the map - pillars, trees, water, hand-carved
   * floor - keyed by square. On the fight for the same reason the tokens are:
   * the dungeon regenerates from its seed, but a fallen pillar is a fact about
   * this session and has to survive a refresh. See `terrain.ts`.
   */
  terrain?: import('./terrain').TerrainMap;
  /**
   * Z, per square, in steps - a ledge is +1, a pit is -1. Its own layer
   * because height is orthogonal to what stands on the square. See
   * `terrain.ts`.
   */
  elevation?: import('./terrain').ElevationMap;
  /**
   * Areas of effect standing on the map - a wall of fire, a cloudkill - with
   * their own round counts. See `zones.ts`.
   */
  zones?: import('./zones').Zone[];
  /** §167: the conditions spells are holding on people, and what ends them. */
  afflictions?: Affliction[];
  marks?: import('./fightMarks').Mark[];
  /** §244: a Reckoner's reckonings and a Harrier's quarries. */
  called?: import('./called').Called[];
  /** §267: what somebody may do once in a fight and has, as `who:what`. */
  usedOnce?: string[];
  /** §200: who has shaken off whose gaze or wail, as `on:by:label`. */
  shaken?: string[];
  /**
   * §81: the secret rooms this party has found, by room id.
   *
   * On the fight rather than on the map, and that is the whole point of the
   * field: a revealed room is true of an afternoon, not of a place. The saved
   * dungeon goes on hiding it, so the same map runs again next month for
   * somebody else. `engine/furniture.ts` is the only thing that reads it.
   */
  revealed?: number[];
  /** §81: traps already sprung, by square key, so one fires once. */
  sprung?: string[];
  /**
   * The last thirty things that happened, newest first, in sentences.
   *
   * A character's rolls land in their own sheet's log; a monster has no sheet,
   * and an attack resolved against a target belongs to the *fight* rather than
   * to either side of it. Capped so a long session cannot grow the save
   * without bound.
   */
  log?: { id: number; text: string }[];
  /** The debrief's score: damage dealt and taken, kills and knockdowns, per
      combatant id. Cleared when a fight starts; read when it ends. */
  tally?: Record<string, TallyEntry>;
  /** §167: whose turn has started and been delayed, so it is not started twice. */
  delayed?: string[];
  /**
   * The lights standing on the map, or carried in somebody's hand.
   *
   * Its own layer rather than a kind of zone: a zone is an *effect* with a
   * shape and a clock, and a torch is neither - it does nothing to whoever
   * stands in it, and it lasts until somebody puts it out. See `engine/light.ts`.
   */
  lights?: LightSource[];
  /**
   * How bright the map is where no light reaches.
   *
   * Absent means bright, so every encounter saved before §40 - and every
   * outdoor fight at noon - plays exactly as it did. A dungeon is `dark`, and
   * that one field is what makes darkvision matter.
   */
  ambientLight?: LightLevel;
  /** §229: what is coming down here. See `weather.ts`. */
  weather?: string;
  /** Fog of war: the map shows only what the party can see or has seen. */
  fog?: boolean;
  /** Squares the party has laid eyes on, by key - the fog's memory. On the
      encounter because what has been explored is a fact about the session. */
  explored?: string[];
  /** §218: the same memory, one character at a time, by roster id. Packed
      (`squares.ts`), or a party of five would be five lists of names. */
  mapped?: Record<string, string>;
  /** §218: the players see their own character's map and not the party's. */
  apart?: boolean;
  /** §227: what the table drew on this map, oldest first. See `ink.ts`. */
  drawings?: Stroke[];
  /** How many rounds the last fight ran, stamped by `endEncounter` - the
      round counter itself resets to 0. */
  endedAfter?: number;
  /**
   * Experience already handed out for this fight.
   *
   * A button that can be pressed twice and pays twice is a bug, and the
   * debrief stays on screen after the fight is over. Cleared when a new fight
   * starts, because that is a different fight and it has not paid yet.
   */
  paidOut?: number;
}

export function emptyEncounter(): EncounterState {
  return { combatants: [], turnIndex: -1, round: 0, nextSeq: 0 };
}

export const isRunning = (encounter: EncounterState) => encounter.round > 0;

// ------------------------------------------------------------------ ordering

/**
 * Turn order: initiative high to low, ties broken by the tie-break each
 * combatant carries.
 *
 * The tie-break is decided **once, when initiative is rolled**, and stored.
 * Deciding it at sort time - by Dexterity looked up from a stat block, or
 * worse by `Math.random` - would reorder the list on some later render for
 * reasons nobody could see, in the middle of a fight, which is the one place
 * an order has to hold still. Storing it also means the DM can drag two
 * combatants apart and have it stay.
 */
export function sortCombatants(combatants: Combatant[]): Combatant[] {
  return [...combatants].sort(
    (a, b) => b.initiative - a.initiative || b.tieBreak - a.tieBreak,
  );
}

/**
 * Afflictions out of storage or off the wire, believed only as far as they
 * check out: one naming a condition or a combatant that is not there would be
 * a thing the screen cannot show and nobody can end.
 */
export function hydrateAfflictions(parsed: unknown, present: Set<string>): Affliction[] | undefined {
  if (!Array.isArray(parsed)) return undefined;
  const conditions = (x: unknown): x is string[] =>
    Array.isArray(x) && x.length > 0 && x.every((id) => typeof id === 'string' && !!CONDITIONS_BY_ID[id]);
  const flag = (x: unknown) => x === undefined || x === true;
  const oneOf = (x: unknown, allowed: string[]) => x === undefined || allowed.includes(x as string);
  const kept = parsed.filter((x): x is Affliction => {
    const a = x as Partial<Affliction> | null;
    return (
      !!a &&
      typeof a === 'object' &&
      typeof a.id === 'string' &&
      typeof a.label === 'string' &&
      typeof a.on === 'string' &&
      typeof a.by === 'string' &&
      present.has(a.on) &&
      ((!!(a.rooted || a.noAction || a.harms || a.noHeal || a.halfSpeed || a.acPenalty || a.dexPenalty || a.noReactions || a.badSaves || a.badChecks ||
        a.slower || a.sapped || a.exposed || a.oneKind || a.oneThing || a.oneAttack || a.fumbles || a.delays ||
        a.d4 || a.acBonus || a.acBase || a.lit || a.hasted || a.daily || a.attached) &&
        Array.isArray(a.conditions) && !a.conditions.length) || conditions(a.conditions)) &&
      (a.d4 === undefined || a.d4 === 1 || a.d4 === -1) &&
      [a.acPenalty, a.dexPenalty, a.slower, a.acBonus, a.acBase].every((x) => x === undefined || Number.isFinite(x)) &&
      (a.badSaves === undefined || Array.isArray(a.badSaves)) &&
      (a.badChecks === undefined || a.badChecks === 'all' || Array.isArray(a.badChecks)) &&
      (a.also === undefined || typeof a.also === 'string') &&
      (a.worsens === undefined || conditions(a.worsens)) &&
      (a.needs === undefined || conditions(a.needs)) &&
      !!a.save &&
      ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(a.save.ability) &&
      Number.isFinite(a.save.dc) &&
      Number.isFinite(a.passes) &&
      Number.isFinite(a.fails) &&
      (a.need === undefined || Number.isFinite(a.need)) &&
      oneOf(a.repeat, ['start', 'end']) &&
      [a.repeatOutOfSight, a.repeatInSight, a.sticky, a.attached].every(flag) &&
      oneOf(a.noAction, ['action', 'both']) &&
      (flag(a.hasted) || a.hasted === 'over') &&
      oneOf(a.tear, ['str', 'athletics', 'either']) &&
      oneOf(a.douse, ['anyone', 'prone']) &&
      (a.harms === undefined ||
        (typeof a.harms?.dice === 'string' && typeof a.harms.type === 'string' && ['start', 'end'].includes(a.harms.at))) &&
      (a.daily === undefined || (typeof a.daily?.dice === 'string' && oneOf(a.daily.back, ['over', 'rest']) &&
        (a.daily.took === undefined || Number.isFinite(a.daily.took)) &&
        (a.daily.save === undefined || (Number.isFinite(a.daily.save?.dc) && ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(a.daily.save.ability))))) &&
      (a.web === undefined ||
        (Number.isFinite(a.web?.ac) && Number.isFinite(a.web.hp) && a.web.hp > 0 &&
          [a.web.immune, a.web.vulnerable].every((x) => Array.isArray(x) && x.every((t) => typeof t === 'string')))) &&
      (a.zone === undefined || (typeof a.zone?.id === 'string' && flag(a.zone.whileInside))) &&
      oneOf(a.onDamage, ['ends', 'saves', 'saves with advantage']) &&
      [a.together, a.rooted, a.brittle, a.lasting, a.concentration, a.noHeal, a.halfSpeed, a.noReactions, a.sapped, a.exposed,
        a.oneKind, a.oneThing, a.oneAttack, a.fumbles, a.delays, a.lit, a.fleeting].every(flag) &&
      (a.hurts === undefined || (typeof a.hurts?.dice === 'string' && typeof a.hurts.type === 'string')) &&
      (a.clock === undefined ||
        (Number.isFinite(a.clock?.left) && ['start', 'end'].includes(a.clock.at)))
    );
  });
  return kept.length ? kept : undefined;
}

/** Whose turn it is, or null before the fight starts. */
export function currentCombatant(encounter: EncounterState): Combatant | null {
  if (!isRunning(encounter)) return null;
  return sortCombatants(encounter.combatants)[encounter.turnIndex] ?? null;
}

/** One name for one turn: the same character next round is another. */
export const turnKeyOf = (encounter: EncounterState): string =>
  `${encounter.round}:${currentCombatant(encounter)?.id ?? ''}`;

// --------------------------------------------------------------- the roster

/**
 * §263: the same creature still up after the order has changed under it.
 * `turnIndex` counts places, so somebody arriving higher up used to hand the
 * turn back to whoever had just had theirs.
 */
function holdTurn(before: EncounterState, after: EncounterState): EncounterState {
  const up = currentCombatant(before);
  const turnIndex = up ? sortCombatants(after.combatants).findIndex((c) => c.id === up.id) : -1;
  return turnIndex < 0 || turnIndex === after.turnIndex ? after : { ...after, turnIndex };
}

/**
 * A name that says which one. The first of a kind keeps its plain name; a
 * second arrival makes both lettered, because "Goblin" and "Goblin B" reads as
 * two different things and one of them wrong.
 */
export function labelFor(existing: Combatant[], monster: Monster): {
  label: string;
  renames: { id: string; label: string }[];
} {
  const kin = existing.filter(
    (c): c is MonsterCombatant => c.kind === 'monster' && c.monsterId === monster.id,
  );
  if (!kin.length) return { label: monster.name, renames: [] };

  const letter = (n: number) => String.fromCharCode(65 + n);
  const renames =
    kin.length === 1 && kin[0].label === monster.name
      ? [{ id: kin[0].id, label: `${monster.name} A` }]
      : [];
  return { label: `${monster.name} ${letter(kin.length)}`, renames };
}

/**
 * Hit points for a new monster: the average printed on the stat block, or
 * rolled from `hpRoll`.
 *
 * Both are how tables play it, so both are offered rather than one being
 * chosen for everybody - and a rolled goblin with 3 hit points is a different
 * fight from a rolled goblin with 11.
 */
export function monsterHp(monster: Monster, roll: boolean, rng: Rng = defaultRng): number {
  if (!roll || !monster.hpRoll) return monster.hp;
  const notation = parseNotation(monster.hpRoll);
  if (!notation) return monster.hp;
  // A creature is never dropped to nothing by its own hit dice.
  return Math.max(1, rollNotation(notation, rng).total);
}

export function addMonster(
  encounter: EncounterState,
  monster: Monster,
  options: { rollHp?: boolean; rng?: Rng } = {},
): EncounterState {
  const rng = options.rng ?? defaultRng;
  const { label, renames } = labelFor(encounter.combatants, monster);
  const hp = monsterHp(monster, options.rollHp ?? false, rng);

  const combatant: MonsterCombatant = {
    kind: 'monster',
    id: `m${encounter.nextSeq}`,
    monsterId: monster.id,
    label,
    hp,
    maxHp: hp,
    // Rolled straight away, so a monster added mid-fight has a place in the
    // order rather than sitting at zero until somebody notices.
    initiative: rollD20(initiativeMod(monster), 'normal', rng).total,
    tieBreak: monster.scores.dex,
    conditions: [],
  };

  return holdTurn(encounter, {
    ...encounter,
    combatants: [
      ...encounter.combatants.map((c) => {
        const rename = renames.find((r) => r.id === c.id);
        return rename && c.kind === 'monster' ? { ...c, label: rename.label } : c;
      }),
      combatant,
    ],
    nextSeq: encounter.nextSeq + 1,
  });
}

/** A character joins by reference. Adding one twice is a no-op, not a clone. */
export function addCharacter(
  encounter: EncounterState,
  rosterId: string,
  options: { initiative?: number; dex?: number } = {},
): EncounterState {
  if (encounter.combatants.some((c) => c.kind === 'character' && c.rosterId === rosterId)) {
    return encounter;
  }
  const combatant: CharacterCombatant = {
    kind: 'character',
    id: `c${encounter.nextSeq}`,
    rosterId,
    // Zero rather than a roll: a player rolls their own initiative, and the
    // tracker taking that away is the one thing a table would notice.
    initiative: options.initiative ?? 0,
    tieBreak: options.dex ?? 0,
  };
  return holdTurn(encounter, {
    ...encounter,
    combatants: [...encounter.combatants, combatant],
    nextSeq: encounter.nextSeq + 1,
  });
}

export function removeCombatant(encounter: EncounterState, id: string): EncounterState {
  const order = sortCombatants(encounter.combatants);
  const going = order.findIndex((c) => c.id === id);
  if (going === -1) return encounter;

  const combatants = encounter.combatants.filter((c) => c.id !== id);
  // §189: the ground stays. Taking the last token off used to take the map.
  if (!combatants.length) return { ...encounter, combatants, turnIndex: -1, round: 0 };

  /*
    Keep the pointer on the same combatant.

    Removing somebody earlier in the order shifts everyone after them down one,
    so an untouched `turnIndex` would silently skip whoever is up. Removing the
    one whose turn it is leaves the index where it is, which now points at the
    next combatant - which is what "they are gone, carry on" means.
  */
  const turnIndex = !isRunning(encounter)
    ? -1
    : going < encounter.turnIndex
      ? encounter.turnIndex - 1
      : Math.min(encounter.turnIndex, combatants.length - 1);

  return { ...encounter, combatants, turnIndex };
}

export function setInitiative(
  encounter: EncounterState,
  id: string,
  initiative: number,
): EncounterState {
  const next = {
    ...encounter,
    combatants: encounter.combatants.map((c) =>
      c.id === id ? { ...c, initiative: Math.round(initiative) } : c,
    ),
  };
  // Before anybody has gone, typing the numbers in is what decides who is first.
  return encounter.round === 1 && encounter.turnIndex === 0 ? next : holdTurn(encounter, next);
}

// ------------------------------------------------------------- on the map

/**
 * Distance between two squares, in feet.
 *
 * A diagonal counts as five feet, the same as a straight step - that is the
 * ordinary rule, and the reason a battle grid measures in squares at all. The
 * alternative that alternates 5 and 10 is an optional variant, and picking it
 * for everybody would quietly change how far a Rogue can get.
 *
 * So it is Chebyshev distance, not Pythagoras: the longer of the two axes.
 * Moving three squares across and two down is fifteen feet, not twenty-five and
 * not eighteen.
 */
export function distanceBetween(a: Square, b: Square): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
}

/** Put a combatant on the map, or move them without measuring it. */
export function placeCombatant(
  encounter: EncounterState,
  id: string,
  at: Square | undefined,
  walking = false,
): EncounterState {
  return {
    ...encounter,
    combatants: encounter.combatants.map((c) => (c.id === id ? { ...c, at, ...(!walking && c.kind === 'monster' && c.ran && { ran: undefined }) } : c)),
  };
}

/**
 * Move a combatant, reporting how far in feet.
 *
 * The distance comes back rather than being applied here, because what it costs
 * depends on whose it is: a character's movement lives in their own
 * `PlayState`, which this module deliberately does not reach into. The caller
 * charges it; this measures it.
 */
export function moveCombatantTo(
  encounter: EncounterState,
  id: string,
  to: Square,
): { encounter: EncounterState; feet: number } {
  const combatant = encounter.combatants.find((c) => c.id === id);
  const feet = combatant?.at ? distanceBetween(combatant.at, to) : 0;
  return { encounter: placeCombatant(encounter, id, to), feet };
}

/**
 * The running score for the debrief: what each combatant dealt and took,
 * who they dropped, how often they went down. Written wherever damage
 * already lands, cleared when a fight starts, read back when it ends -
 * X-COM's post-mission report, tallied as it happens rather than
 * reconstructed from prose.
 */
export interface TallyEntry {
  dealt: number;
  taken: number;
  kills: number;
  drops: number;
  /** §167: separate times they were hurt, for spells that ask about each. */
  hits?: number;
  /** §258: how many of those each of the others did. */
  from?: Record<string, number>;
}

const tallyOf = (encounter: EncounterState, id: string): TallyEntry =>
  encounter.tally?.[id] ?? { dealt: 0, taken: 0, kills: 0, drops: 0 };

/**
 * §133: the dealer for damage nobody swung.
 *
 * A wall of fire, a trap, a ledge - they deal damage and the debrief should
 * say so, but there is no creature to credit it to. This is a reserved tally
 * key that is deliberately *not* a combatant id: the alphabet room codes and
 * combatant ids are built from cannot produce it, and the debrief knows to
 * render it as a row of its own rather than looking it up on the board.
 *
 * It is never the MVP. "The dungeon did the most damage" is true more often
 * than a table would like and is not the compliment the line is for.
 */
export const ENVIRONMENT = 'environment';

/**
 * Damage happened: `to` took `amount`, dealt by `by` when somebody owns it -
 * a creature, or `ENVIRONMENT` when the room itself did it. `downed` marks
 * the blow that dropped them - the dealer's kill, the target's knockdown.
 */
export function recordDamage(
  encounter: EncounterState,
  hit: { by?: string; to: string; amount: number; downed?: boolean; hits?: number },
): EncounterState {
  // §258: brought to 0 with no damage done is still somebody brought down.
  if (hit.amount <= 0 && !hit.downed) return encounter;
  const tally = { ...encounter.tally };
  const target = tallyOf(encounter, hit.to);
  tally[hit.to] = {
    ...target,
    taken: target.taken + hit.amount,
    drops: target.drops + (hit.downed ? 1 : 0),
    hits: (target.hits ?? 0) + (hit.hits ?? 1),
    // §258: and whose, for a song that its singer's own claws do not break.
    ...(hit.by ? { from: { ...target.from, [hit.by]: (target.from?.[hit.by] ?? 0) + (hit.hits ?? 1) } } : {}),
  };
  if (hit.by && hit.by !== hit.to) {
    const dealer = tallyOf({ ...encounter, tally }, hit.by);
    tally[hit.by] = {
      ...dealer,
      dealt: dealer.dealt + hit.amount,
      kills: dealer.kills + (hit.downed ? 1 : 0),
    };
  }
  // §239: what is swallowed is trying to be brought back up, and this is what counts towards it.
  const inside = (a: Affliction) => a.within?.spit && a.on === hit.by && a.by === hit.to;
  const afflictions = encounter.afflictions?.some(inside)
    ? encounter.afflictions.map((a) => (inside(a)
      ? { ...a, within: { spit: { ...a.within!.spit!, dealt: (a.within!.spit!.dealt ?? 0) + hit.amount } } } : a))
    : encounter.afflictions;
  return { ...encounter, tally, ...(afflictions ? { afflictions } : {}) };
}

/**
 * Delay: step down the order past whoever is next.
 *
 * Implemented as taking the next combatant's initiative with a tie-break just
 * under theirs, so the sorted order - the only order there is - moves them
 * exactly one place. When the delayer is the one whose turn it is, the pointer
 * stays where it is and now names the combatant who moved up, which is what
 * "you go, I'll act after" means.
 */
export function delayTurn(encounter: EncounterState, id: string): EncounterState {
  const order = sortCombatants(encounter.combatants);
  const at = order.findIndex((c) => c.id === id);
  if (at === -1 || at === order.length - 1) return encounter;
  const next = order[at + 1];
  return {
    ...encounter,
    combatants: encounter.combatants.map((c) =>
      c.id === id
        ? { ...c, initiative: next.initiative, tieBreak: next.tieBreak - 1 }
        : c,
    ),
  };
}

const pickedUp = (encounter: EncounterState, id: string) =>
  (encounter.delayed ?? []).filter((x) => x !== id);

/**
 * Delay by whoever is up, and who is up instead.
 *
 * They slip past any dormant monster as well, since that has no turn to take.
 * With nobody left to let past, it is still their turn and nobody's began.
 */
export function passTurn(
  encounter: EncounterState,
  id: string,
): { encounter: EncounterState; began: Combatant | null } {
  let out = encounter;
  for (;;) {
    const next = delayTurn(out, id);
    if (next === out) break;
    out = next;
    const up = currentCombatant(out);
    if (up?.kind !== 'monster' || !up.dormant) break;
    out = { ...out, turnIndex: out.turnIndex + 1 };
  }
  const up = currentCombatant(out);
  const began = up && up.id !== id ? up : null;
  if (!began) return { encounter, began };
  const delayed = [...pickedUp(out, began.id), id];
  return { encounter: refreshMonster({ ...out, delayed }, began), began };
}

/** The battle's own record, newest first, capped. */
export function appendLog(encounter: EncounterState, text: string): EncounterState {
  return {
    ...encounter,
    log: [{ id: encounter.nextSeq, text }, ...(encounter.log ?? [])].slice(0, 30),
    nextSeq: encounter.nextSeq + 1,
  };
}

// ---------------------------------------------------------------- the fight

/** Roll initiative for every monster. Characters keep whatever was typed. */
export function rollMonsterInitiative(
  encounter: EncounterState,
  monsters: Map<string, Monster>,
  rng: Rng = defaultRng,
  /**
   * §152: the table's edition, because 2024's surprise rule lands here and
   * nowhere else - a surprised creature rolls initiative at disadvantage
   * and then takes its (late) turn in full. A monster reads the table's
   * edition, the ruling §60 already made for exhaustion.
   */
  ruleset: '2014' | '2024' = '2014',
): EncounterState {
  return {
    ...encounter,
    combatants: encounter.combatants.map((c) => {
      if (c.kind !== 'monster') return c;
      const monster = monsters.get(c.monsterId);
      const modifier = monster ? initiativeMod(monster) : 0;
      const mode = c.surprised && ruleset === '2024' ? 'disadvantage' : 'normal';
      const d20 = rollD20(modifier, mode, rng);
      noteDice(c.id, 'initiative', d20);
      return { ...c, initiative: d20.total };
    }),
  };
}

/** Round one, top of the order. Nobody has walked anywhere or scored yet. */
export function startEncounter(encounter: EncounterState): EncounterState {
  if (!encounter.combatants.length) return encounter;
  return {
    ...encounter,
    round: 1,
    turnIndex: 0,
    tally: undefined,
    ...(encounter.delayed ? { delayed: undefined } : {}),
    endedAfter: undefined,
    // A new fight has not paid out yet, whatever the last one did.
    paidOut: undefined,
    ...(encounter.called ? { called: undefined } : {}),
    ...(encounter.usedOnce ? { usedOnce: undefined } : {}),
    combatants: encounter.combatants.map((c) =>
      c.kind === 'monster' && (c.moved || c.actionSpent || c.bonusActionSpent || c.reactionSpent || c.stance)
        ? {
            ...c,
            moved: 0,
            ran: undefined,
            actionSpent: undefined,
            bonusActionSpent: undefined,
            reactionSpent: undefined,
            shield: undefined,
            stance: undefined,
          }
        : c,
    ),
  };
}

/** What a monster gets back when its turn comes round. */
export function refreshMonster(encounter: EncounterState, began: Combatant | null): EncounterState {
  // Legendary actions, movement, turn slots, the reaction and the stance all refresh at
  // the start of the creature's own turn - the same moment a character's
  // action economy comes back, handled the same way: by the thing that knows
  // a turn began. The reaction in particular: it comes back when your turn
  // *starts*, not when the turn you spent it on ends.
  if (
    began?.kind !== 'monster' ||
    !(began.legendarySpent || began.moved || began.actionSpent || began.bonusActionSpent || began.reactionSpent || began.stance)
  ) {
    return encounter;
  }
  return {
    ...encounter,
    combatants: encounter.combatants.map((c) =>
      c.id === began.id
        ? {
            ...c,
            legendarySpent: 0,
            moved: 0,
            ran: undefined,
            actionSpent: undefined,
            bonusActionSpent: undefined,
            reactionSpent: undefined,
            shield: undefined,
            stance: undefined,
          }
        : c,
    ),
  };
}

/**
 * The next combatant, wrapping into a new round at the bottom of the order.
 *
 * Deliberately returns whose turn it *became* alongside the new state, so the
 * caller can reset that character's action economy. This is the whole point of
 * tracking a turn: `newTurn` in `play.ts` gives back the action, the bonus
 * action, the reaction and the movement at the start of a turn, and a tracker
 * that knows when a turn starts should be the thing pressing it.
 */
export function nextTurn(encounter: EncounterState): {
  encounter: EncounterState;
  began: Combatant | null;
} {
  if (!encounter.combatants.length) return { encounter, began: null };
  const order = sortCombatants(encounter.combatants);
  // A dormant monster has no turn to take: the pointer passes over it the
  // way a squad game's unactivated pod simply is not in the fight yet. If
  // everyone is dormant the pointer still moves one place - a stuck pointer
  // would be worse than an odd one.
  const dormant = (c: Combatant | undefined) => c?.kind === 'monster' && !!c.dormant;

  if (!isRunning(encounter)) {
    const started = startEncounter(encounter);
    let index = 0;
    while (index < order.length - 1 && dormant(order[index])) index += 1;
    const began = order[index] ?? null;
    return { encounter: { ...started, turnIndex: index }, began };
  }

  let round = encounter.round;
  let index = encounter.turnIndex;
  for (let step = 0; step < order.length; step++) {
    index += 1;
    if (index >= order.length) {
      index = 0;
      round += 1;
    }
    if (!dormant(order[index])) break;
  }
  const began = order[index] ?? null;
  const delayed = encounter.delayed && began ? pickedUp(encounter, began.id) : [];
  return {
    encounter: refreshMonster(
      { ...encounter, turnIndex: index, round, ...(encounter.delayed ? { delayed: delayed.length ? delayed : undefined } : {}) },
      began,
    ),
    began,
  };
}

/**
 * End the fight but keep who was in it, so "same goblins, new round" does not
 * mean adding them all again. `emptyEncounter` is the other button. The
 * rounds it ran are stamped for the debrief - the round counter itself goes
 * back to 0 - and the log gets its closing line.
 */
export function endEncounter(encounter: EncounterState): EncounterState {
  /*
    Surprise does not survive the fight it belonged to. Cleared here rather
    than when the next one starts, so that a DM marking somebody surprised
    *before* a fight - which is when an ambush is usually decided - is not
    indistinguishable from a flag left over from the last one.
  */
  const ended = {
    ...encounter,
    round: 0,
    turnIndex: -1,
    ...(encounter.called ? { called: undefined } : {}),
    ...(encounter.usedOnce ? { usedOnce: undefined } : {}),
    combatants: encounter.combatants.map((c) =>
      c.surprised ? { ...c, surprised: undefined } : c,
    ),
  };
  if (!isRunning(encounter)) return ended;
  return appendLog(
    { ...ended, endedAfter: encounter.round },
    `The fight ends — ${encounter.round} round${encounter.round === 1 ? '' : 's'}.`,
  );
}
