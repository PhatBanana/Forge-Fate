import { land2024Of, landDruidLevel } from '../data/landSpells';
import type { Land2024 } from '../data/landSpells';
import { RestLandSelect } from './RestLandSelect';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Monster, MonsterAbility } from '../data/monsters';
import type { Ruleset } from '../types';
import { formatCr, legendaryCost, monsterSummary, searchMonsters } from '../data/monsters';
import { isCustom, mergeBestiary } from '../bestiary';
import { srdName, useMonsters } from './useMonsters';
import { beastArtOf } from '../engine/beasts';
import { TERRAIN_BY_KIND, elevationAt, keyOf } from '../terrain';
import { clearLine, lineOfSight, walkable } from '../engine/sight';
import { canSplit, splitMonster } from '../fightSplit';
import { routeTo, walkMap } from '../engine/path';
import {
  ZONE_PRESETS,
  ZONE_SHAPES,
  bitesOnEndTurn,
  combatantsIn,
  grantsUnder,
  hazardsCrossed,
  inZone,
  removeZone,
  sideOf,
  tickZones,
  zoneReaches,
  zoneSquares,
} from '../zones';
import type { Zone, ZoneEffect, ZoneShape } from '../zones';
import { simulate } from '../engine/simulate';
import { makeRng } from '../engine/dungeon';
import { planDeployment, squaresBeside } from '../engine/deploy';
import { addScene, enterScene, leaveScene, removeScene, renameScene, scenesOf } from '../scenes';
import type { SceneFrom } from './ScenesPanel';
import { addWay, placeWay, removeWay, waysHere } from '../ways';
import { randomSeed } from '../engine/dungeon';
import { applyDungeon, beginDelve, loadDungeons } from '../dungeons';
import { loadEncounters, loadIntoPlay, saveEncounters } from '../encounters';
import type { Roster } from '../storage';
import { activeEncounter, newId, updateEncounter, updatePlay } from '../storage';
import type { Combatant } from '../encounter';
import { addLight, removeLight, setAmbientLight, toggleLightOut } from '../encounterLights';
import { WEATHERS } from '../weather';
import {
  addCharacter,
  addMonster,
  currentCombatant,
  emptyEncounter,
  endEncounter,
  isRunning,
  nextTurn,
  removeCombatant,
  rollMonsterInitiative,
  setInitiative,
  sortCombatants,
  placeCombatant,
  ENVIRONMENT,
  appendLog,
  delayTurn,
  distanceBetween,
  passTurn,
} from '../encounter';
import {
  setBroken,
  setDormant,
  setHidden,
  setConditionSource,
  CONDITIONS_WITH_A_SOURCE,
  toggleMonsterCondition,
  addTimedMonsterCondition,
  setMonsterRecharge,
  setSurprised,
  spendLegendary,
  recordRun,
  spendMonsterMovement,
  spendMonsterReaction,
  setMonsterStance,
  setMonsterNote,
  setMonsterTurnSlot,
  spendMonsterAbilityUse,
  type MonsterTurnSlot,
  tickMonsterConditions,
} from '../monsterInstance';
import type { EncounterState, Square } from '../encounter';
import {
  END_REASON,
  GRAPPLED,
  grappleEnds,
} from '../engine/grapple';
import type { GrabMode } from '../engine/grapple';
import {
  cannotAct,
  mayApproach,
} from '../engine/advantage';
import { easedByShortRest, restoredOn } from '../sheet';
import { describeSpoils, spoilsFor } from '../engine/spoils';
import {
  activeCampaign,
  changeJournal,
  layToRest,
  loadCampaigns,
  remember,
  saveCampaigns,
  updateCampaign,
} from '../campaign';
import type { CampaignFile } from '../campaign';
import { JournalPanel } from './Journal';
import { sharedIn, writeDown } from '../journal';
import type { Jotting, SharedEntry } from '../journal';
import { describeIntent, intentFor, queueIntent, withdrawIntent } from '../seats';
import type { RelayConfig } from '../sync';
import type { Intent, Seat } from '../seats';
import { HOUSE_RULE_INFO, highGroundBonus, loadHouseRules, saveHouseRules } from '../houseRules';
import type { HouseRules } from '../houseRules';
import { SURFACE_KINDS } from '../zones';
import type { SurfaceKind } from '../zones';
import { deriveBuild } from '../engine/character';
import type { MapCoreProps } from './mapContract';
import { TableTalk } from './TableTalk';
import { usePointer } from './usePointer';
import { addStroke, drawnFrom, keepInk, lastOf, lineOf, lineOnMap, rubOut, tintFor } from '../inkLines';
import type { Point } from '../inkLines';
import { lineKnown } from '../ink';
import type { Stroke } from '../ink';
import type { TableTalkHandle } from './useTableTalk';
import type { KeepTableActions } from './KeepTable';
import { isKnownTo, knownFor, playersView, seenFor, stepsFor, whoSteps } from '../playersView';
import { mapsWith, packSquares } from '../squares';
import { onStorey } from '../mapStorey';
import { nudge, onto, placeName, placeShort, stairsFrom, storeyOf, STOREY } from '../engine/storeys';
import { FloorPicker } from './FloorPicker';
import type { PlayersView, StepAsk } from '../playersView';
import { FallenPanel } from './FallenPanel';
import type { SaveCall, SaveResult } from './GroupSaves';
import type { CheckCall } from '../checkCall';
import { applyHitPoints, combatantName, hitPointsOf } from '../hitPoints';
import {
  conditionsOf as factConditionsOf,
  grapplerOf as factGrapplerOf,
  heldBy as factHeldBy,
  sealedOff,
  swallowerOf,
  passivePerceptionOf as factPassivePerceptionOf,
  acOf,
  noReactionYet,
  reactionSpentOf as factReactionSpentOf,
  rulesetOf as factRulesetOf,
  saveBonusFor as factSaveBonusFor,
  sourcesOf as factSourcesOf,
  stanceOf as factStanceOf,
  isDisengaged,
} from '../fightFacts';
import type { FightView } from '../fightFacts';
import { caughtIn } from '../castGround';
import type { Placed } from '../castGround';
import {
  eyesOf as sightEyesOf,
  lightingOf as sightLightingOf,
  eachSees as sightEachSees,
  together,
  silencedAt as sightSilencedAt,
} from '../fightSight';
import {
  groundFor as moveGroundFor,
  slowedBy,
  movementLeftFor as moveMovementLeftFor,
  partyApproach as movePartyApproach,
  speedOf as moveSpeedOf,
  standUpCostFor as moveStandUpCostFor,
  walkPlanFor as moveWalkPlanFor,
  walkerOf as moveWalkerOf,
} from '../fightMovement';
import type { WalkPlan } from '../fightMovement';
import {
  biteZone as zoneBite,
  dropZone as zoneDrop,
  healFromZone as zoneHeal,
} from '../fightZones';
import {
  escapeGrapple as grappleEscape,
  letGo as grappleLetGo,
  releaseGrapple as grappleRelease,
  resolveGrab as grappleResolve,
  rollHide as grappleRollHide,
  standUpFrom as grappleStandUp,
  douse,
  firesBy,
  snareOn,
  tearFree,
} from '../fightGrapple';
import type { FightEvent } from '../fightEvents';
import {
  allStrikesFor as strikeAllFor,
  clearReadyOf,
  mayTarget,
  opportunitySwing as strikeOpportunity,
  spendReactionOf as strikeSpendReaction,
  strikesInto as strikeInto,
} from '../fightStrike';
import type { StrikeContext } from '../fightStrike';
import { takeAct, turnFor, turnKey, whoActs } from '../seatActs';
import type { ActAsk, Told } from '../seatTurn';
import { answered, answersOf, openQuestions, whyNot } from '../seatReactions';
import type { HeldWalk, Question, SeatQuestion } from '../seatReactions';
import { Unanswered } from '../fightReact';
import { counters } from '../fightCounter';
import { rebukes, rebukesAtEdge } from '../fightRebuke';
import { burnsFor, cutsFor, cutWeb, webNote } from '../fightWebs';
import { hasten, hasteOffers } from '../haste';
import { steadiesFor, steady } from '../fightSteady';
import { bestAlongside, bestBonus, bestCast, bestWeb, biteWorth, castPlanned, castReach, mayStrike, payMonsterCast, poisonOf, rechargeAtStart, roundsOf } from '../fightMonsterCast';
import { castingOf, isFinishing, payForCast, plannable, wastedCast } from '../casting';
import { choicesOf, chosenOf, withChoice } from '../spellChoice';
import type { Payment } from '../casting';
import type { Spell } from '../data/spells';
import type { ReactContext } from '../fightReact';
import { PlanComposer } from './PlanComposer';
import { forecast } from '../engine/forecast';
import { picksOf, sneakGone, tradesOf, withTrades } from '../cunningPick';
import { toggled } from '../cunningToggle';
import { dash, emptyTurn, hpNow, maySwing, moveBy,  awardXp, longRest, newTurn,  setStance, setTurnSlot, shortRest, startOfEncounter, tickConditions,   applyDeathSaveRoll, isStable } from '../play';
import { noteDice, signDice, takeDice } from '../fightDice';
import type { Noted } from '../fightDice';
import { NAME_LIMIT } from '../tableTalk';
import type { ThrowPart } from '../tableTalk';
import { defaultRng, expectedTotal, parseNotation, rollD20, taped } from '../engine/dice';
import { CONDITIONS, CONDITIONS_BY_ID, conditionTextFor } from '../data/conditions';
import { hitChance } from '../engine/dpr';
import { flanked, heightAdvantage } from '../engine/tactics';
import { COVER_AC } from '../engine/sight';
import type { Cover } from '../engine/sight';
import { surprisedAtStart } from '../engine/surprise';
import {
  LIGHT_KINDS,
  perceptionPenalty,
  seenAs,
} from '../engine/light';
import type { LightLevel, LightSource } from '../engine/light';
import { ConfirmButton, DamageField, Panel } from './shared';
import { ShortcutsHelp } from './ShortcutsHelp';
import { MonsterCard } from './MonsterCard';
import { PopOut } from './PopOut';
import { HudPanel } from './HudPanel';
import { PlayCard } from './PlayCard';
import { InitiativeStrip } from './InitiativeStrip';
import { MonsterCommandMenu } from './MonsterTray';
import type { Strike } from './MonsterTray';
import { routineOptions, routineReach } from '../engine/strikes';
import { strikeFor } from '../rage';
import { doPact, pactOffers } from '../pactHit';
import { divineSmite, smiteOffers } from '../divineSmite';
import { doMastery, masteryOffers } from '../mastery';
import { applyDefences } from '../engine/defences';
import { defencesOf, hpNowOf } from '../fightFacts';
import { arrive, helps, oddsAgainst } from '../fightSpells';
import { rollSwings, swingsOn, swingWorth } from '../fightSwings';
import { landDamage } from '../fightDamage';
import { runWorth } from '../fightCharge';
import { withRider } from '../fightHits';
import { dayPasses, dazed, dropConcentration, end as endAffliction, fightOver, hampersOf, lacks, listed, now, oneAttackOn, rageEdge, refusal, settleAfflictions, stateOf, staysOn, turnEdge } from '../fightAfflictions';
import type { ArrivingEffect, Casting } from '../fightSpells';
import { losesActionInZone } from '../fightFacts';
import { crossSpellZones, spellZoneEdge } from '../fightSpellZones';
import { layCast, noStep } from '../fightLays';
import { guardiansAtEdge, guardiansOnPlacement, guardiansOnWalk, placeGuardians, settleGuardians } from '../fightGuardians';
import { cornered, slippery } from '../callFacts';
import { callable, callOffers, callOn } from '../fightCalls';
import { doPsi, psiOffers } from '../psionicHit';
import { hexes, inMarkRange, marksOn, movingMark, settleMarks } from '../fightMarks';
import { legendarySaveOf } from '../engine/saveAttack';
import { failChanceOf, rollSave, saveOddsFor, shareTaken } from '../fightSaves';
import { meleeReach, provokedBy, readiedFor } from '../engine/reactions';
import { planTurn } from '../engine/enemyTurn';
import type { Left, Spot, TurnPlan } from '../engine/enemyTurn';
import { gatesBeside, lockGate, openBetween, shutSides, swingGate } from '../engine/edges';
import { swingDoor } from '../seatDoors';
import { threatened } from '../engine/foresight';
import {
  chronicleLine,
  describeObjective,
  judgeObjective,
  progressLine,
  toggleMark,
} from '../engine/objective';
import type { FightFacts, Objective } from '../engine/objective';
import {
  breathTime,
  delveLine,
  delveProgress,
  delveStrip,
  recordFall,
  roomOf,
  roomStates,
} from '../engine/delve';
import type { DelveMonster } from '../engine/delve';
import type { IntentSegment } from '../engine/foresight';
import type { Actor } from '../engine/enemyTurn';
import { WHOLE_MAP, clampCamera, closest, panBy } from '../engine/camera';
import { cameraOn, fightGround } from '../fightFrame';
import type { Camera } from '../engine/camera';
import { useKept } from './useKept';
import { DungeonMap } from './DungeonMap';
import type { Token } from './DungeonMap';
import { Board3D } from './Board3D';
import type { Lens } from './Board3D';
import { read, write } from '../persist';
import { canUseWebGl } from '../engine/gl/context';
import { DEFAULT_SEED, dungeonFrom } from '../engine/dungeon';
import { artOf } from '../mapArt';
import { useFaces } from '../faces';
import { MonsterFace } from './MonsterFace';
import { revealRoom, secretRooms, seen, springTraps, trapSaid, trapsOn } from '../engine/furniture';
import { canRedo, canUndo, emptyHistory, recordStep, redo, undo } from '../undo';
import type { Say } from '../toast';
import type { History } from '../undo';
import { CharacterSheet } from './CharacterSheet';

/** §238: fetched when its drawer opens. The code that draws a QR came with every fight. */
const TablePanel = lazy(async () => ({ default: (await import('./TablePanel')).TablePanel }));
/** §251: the same drawer's other two. */
const ForecastPanel = lazy(async () => ({ default: (await import('./ForecastPanel')).ForecastPanel }));
/** §258: and the scenes, for the same reason. */
const ScenesPanel = lazy(async () => ({ default: (await import('./ScenesPanel')).ScenesPanel }));
/** §258: the Areas drawer's two forms, likewise. */
const GroupSaves = lazy(async () => ({ default: (await import('./GroupSaves')).GroupSaves }));
const AskTheTable = lazy(async () => ({ default: (await import('./AskTheTable')).AskTheTable }));
const EncounterLibrary = lazy(async () => ({ default: (await import('./EncounterLibrary')).EncounterLibrary }));

/**
 * The DM's screen: who is in the fight, whose turn it is, and what is left of
 * everybody.
 *
 * ## One copy of every number
 *
 * A player character here is a row over their *own* roster entry. Their hit
 * points are read with `hpNow` from the `PlayState` their sheet uses and
 * written back with `damage`/`heal` through `updatePlay`, so the number on the
 * DM's screen and the number on the player's sheet are the same number rather
 * than two that have to be reconciled. Monsters have no sheet, so their hit
 * points live on the combatant.
 *
 * ## Advancing a turn does what the rules do
 *
 * "Next" moves the pointer and, when the turn that begins belongs to a
 * character, calls `newTurn` on their play state - which gives back their
 * action, bonus action, reaction and movement. That is the rule the sheet's
 * turn tracker already encodes; here it happens at the moment the rules say it
 * does, rather than when somebody remembers to press it.
 */

/**
 * The map every session starts on, until somebody asks for another.
 *
 * A fixed seed rather than a random one, so the map does not change under a DM
 * who reloads the page - and so two people opening the app cold see the same
 * thing when they are talking about it. DEFAULT_SEED and MAP_SIZES live with
 * the generator now, shared with the Dungeons tab so the two cannot drift.
 */

/**
 * What to say when a combatant's stat block is not there.
 *
 * Two different situations that used to read as one. The bestiary is fetched,
 * so a block is genuinely absent for the first moment of a session - but a
 * *saved* monster can also be deleted while it is still standing in a fight,
 * and "still loading…" would then sit there for ever, describing a wait that
 * had already finished. The hit points on the row keep working either way,
 * because a monster's live in the encounter rather than in the stat block.
 */

const missingBlock = (loading: boolean) =>
  loading ? 'Stat block still loading…' : 'No stat block — deleted from your bestiary?';

/**
 * §137 / ADR-0001: what the DM has in hand on the battle screen.
 *
 * Exactly one, or none. §107 declined this union because the tools were not
 * mutually exclusive and it would have made a reachable state - a zone
 * placement held under an aim - unrepresentable. §134 changed the rule
 * rather than the type, so the union is honest now.
 */
type Tool =
  /** A creature is aiming; the next click on a token is the target. */
  | {
      kind: 'aim';
      attacker: string;
      attackerId?: string;
      strikes: Strike[];
      /**
       * Each click looses one and keeps the rest in hand - Scorching Ray's
       * rays go where the caster likes, and they may wait to see each land.
       * A Multiattack can also be split across targets.
       */
      oneByOne?: boolean;
      /** §214: swings of a Multiattack, which end with whoever is swinging. */
      routine?: true;
      monsterCost?: { slot: MonsterTurnSlot; ability?: MonsterAbility };
    }
  /** A spell or a breath with its dice settled, waiting for who it lands on. */
  | {
      kind: 'cast';
      caster: string;
      casterId: string;
      casting: Casting & { effect: ArrivingEffect | Extract<Casting['effect'], { kind: 'zone' }> };
      /** An aimed shape's origin: the caster, or the first of two clicks. */
      from: Square | null;
      /** The area as put down. Null until it is, and moved by another click. */
      placed: { at: Square; angle: number } | null;
      chosen: string[];
      spared?: string[];
      /** §204: who has said no to a Shield against this casting's first dart. */
      asked?: string[];
    }
  /** A grapple, a shove or a trip, waiting for whoever is within reach. */
  | { kind: 'grab'; byId: string; mode: GrabMode }
  /** A light of this kind, waiting for a square or a bearer. */
  | { kind: 'light'; lightKind: string }
  /** The mark brush: each click toggles a marked square. */
  | { kind: 'mark' }
  /** §219: each click opens or shuts the door beside a square. */
  | { kind: 'door'; lock?: true }
  /** §190: a way to another scene, waiting for its square on this one. */
  | { kind: 'way'; to: string; id?: string }
  /** The walk: clicks spend feet, and only the active combatant's. */
  | { kind: 'walk' }
  /** A spell on the ground: what it is, waiting for where. */
  | {
      kind: 'zone';
      label: string;
      shape: ZoneShape;
      feet: number;
      rounds?: number;
      effect?: ZoneEffect;
      /**
       * The first of two clicks for an aimed shape - a cone or a line needs
       * an origin, then a direction. Null until that first click. It lives
       * here rather than beside the tool because it means nothing without
       * one, which is the whole reason §137 folded it in.
       */
      from: Square | null;
    };

/** §170: whether players may walk their own tokens, and since §173 play the
    rest of their turn. On unless switched off. */
const NO_LIGHTS: LightSource[] = [];
const spotOf = (c: Combatant | undefined) => (c?.at ? keyOf(c.at) : '');
/** §225: the same people seeing the very same sets. */
const sameSights = (a: ReturnType<typeof sightEachSees>, b: ReturnType<typeof sightEachSees>) =>
  !!a && a.size === b?.size && [...a].every(([id, seen]) => b.get(id) === seen);

const PLAYERS_MOVE_KEY = 'dnd-forge:players-move:v1';

/** §196: what the players answered about a walk, and where to say what came of it. */
interface Asked {
  answers: ReadonlyMap<string, boolean>;
  tell: (line: string) => void;
}

/** §204: something stopped part-way to ask about a hit. See `attempt`. */
interface Paused {
  run: (now: Doers) => void;
  rolls: number[];
  answers: (string | null)[];
  /** The questions those answered. */
  asked: string[];
  turn: string;
  targetId: string;
  question: SeatQuestion;
}
interface Doers {
  walkTo: (moverId: string, to: Square) => void;
  runPlan: (plan: TurnPlan) => void;
  goOn: (walk: HeldWalk<TurnPlan>) => void;
  aimAt: (target: Combatant, aim: Extract<Tool, { kind: 'aim' }>) => void;
  resolveStrikes: (who: { name: string; id?: string }, strikes: Strike[], target: Combatant, opts?: Parameters<typeof strikeInto>[6]) => void;
  castOn: (ids: string[], cast: Extract<Tool, { kind: 'cast' }>) => void;
  casts: (id: string, spell: Spell, pay: Payment | null) => void;
  monsterCasts: (id: string, ability: string, spellId: string, slot: MonsterTurnSlot) => void;
  step: (ask: StepAsk) => string | undefined;
  act: (ask: ActAsk) => string | undefined;
  turnOver: (how?: 'delay' | 'leave') => void;
}

export function TableTab({
  roster,
  onChange: writeRoster,
  bestiary,
  ruleset,
  onHome,
  onSheet,
  pendingDungeonId,
  pendingDelve,
  onPendingDungeonDone,
  plans: plansProp,
  onPlansChange,
  relay,
  onRelayChange,
  keep,
  dm,
  seats = [],
  call = null,
  onCall,
  answers,
  onPlayersView,
  steps,
  onStepDone,
  talk,
  onJournal,
  onHold,
  jottings,
  onJotted,
  say,
  aside,
}: {
  roster: Roster;
  onChange: (roster: Roster) => void;
  /** Monsters you made, from their own store. See `src/bestiary.ts`. */
  bestiary: Monster[];
  /**
   * The edition this table is running, from the loaded character. §60 tightened
   * it from `string`: a monster's condition text and exhaustion both read it,
   * and `string` let a typo through to a comparison that would silently answer
   * "not 2024".
   */
  ruleset: Ruleset;
  /** Back to the title screen. The battle wears no game bar - the map takes
      the whole window - so its way home is a Menu command in its own bar,
      which is where a tactics game keeps it. */
  onHome?: () => void;
  /**
   * Out of the fight and into the Builder, and into the sheet.
   *
   * §35 gave the battle one exit, the Menu, on the reasoning that a tactics
   * game puts it there and the title screen is the only global nav. That is
   * right about the *menu* and wrong about these two: the Builder and the
   * sheet are not destinations you navigate to from a fight, they are the
   * same character seen a different way, and going through the hub to reach
   * them is the two-systems problem §35 deleted, wearing a different hat.
   *
   * Every other pair in the app already carries a door to its partner. This
   * is that rule finished rather than a new one.
   */
  onSheet?: () => void;
  /**
   * §77: a dungeon chosen on the Dungeons screen, to load on arrival.
   *
   * "Use in a battle" on a saved map is the door that closes the app's
   * flagship loop - draw, save, fight - which used to take four screens and
   * a picker to walk. The id arrives as a prop, is applied once the bestiary
   * is ready (denizens resolve through it), and the callback clears it so a
   * later visit to the battle does not reload the map over a live fight.
   */
  pendingDungeonId?: string | null;
  /** §90: the pending dungeon is being entered as a delve - fog down, the
      place asleep, the party seated at the entrance, the run chronicled. */
  pendingDelve?: boolean;
  onPendingDungeonDone?: () => void;
  /** §93: the plan queue, shared with the seat screen when App lifts it.
      Absent, the component keeps its own - §92's single-device shape. */
  plans?: Intent[];
  onPlansChange?: (plans: Intent[]) => void;
  /** §95: the table's room on a relay, and the hand that opens or closes
      it. Both from App, which owns the wire. */
  relay?: RelayConfig | null;
  onRelayChange?: (relay: RelayConfig | null) => void;
  keep?: KeepTableActions;
  /** §203: what the relay calls this device. */
  dm?: string;
  /** §191: what the party may read, whenever it changes, and null on the way out. */
  onJournal?: (entries: SharedEntry[] | null) => void;
  /** Open one on every player's screen. */
  onHold?: (id: string) => void;
  /** Notes players have sent to be written down. */
  jottings?: Jotting[];
  onJotted?: () => void;
  /** §96: who sat where, for the lobby under the room code. */
  seats?: Seat[];
  /** §141: the skill this screen is asking the table for, if any. */
  call?: CheckCall;
  /** Ask, or put the question away. Absent where there is no wire. */
  onCall?: (call: CheckCall) => void;
  /** §143: what each seat rolled for the save being asked, by roster id. */
  answers?: Record<string, number>;
  /** §170: handed the fight as players may know it, every time that changes,
      and null on the way out. Absent while nobody is watching. */
  onPlayersView?: (view: PlayersView | null) => void;
  /** §172: pings, chat, dice and ambience, the DM's end. */
  talk?: TableTalkHandle;
  /** §170, §173: what players have asked for, oldest first. */
  steps?: (StepAsk | ActAsk)[];
  /** §170: the oldest one has been dealt with - refused, when there is a why. */
  onStepDone?: (ask: StepAsk | ActAsk, why?: string) => void;
  /**
   * §83: the battle is the screen where this matters most - almost every
   * control is in a drawer covering the board it acts on, so the result of a
   * press is behind the thing that made it.
   */
  say?: Say;
  /** §78: the theme toggle, passed in like the title screen's corner takes
      it - the battle wears no gbar, so the command bar carries it. */
  aside?: React.ReactNode;
}) {
  const { monsters: srd, everyEdition, loading } = useMonsters(ruleset);
  const faceOf = useFaces();

  /*
    One list, yours first.

    The workshop is under Characters, but a fight is no time to change tabs -
    so the search box here covers both stores and a monster you saved last week
    is one keystroke away, sitting above the block you made it from.
  */
  const monsters = useMemo(() => mergeBestiary(bestiary, srd), [bestiary, srd]);
  const [restLands, setRestLands] = useState<Partial<Record<string, Land2024>>>({});
  const [query, setQuery] = useState('');
  const [rollHp, setRollHp] = useState(false);
  /*
    Which combatants are popped out, by combatant id.

    A list since §32.4, having been one at a time since the mini window was
    built. The old argument was that a DM juggling six floating windows had
    recreated the problem the tracker was meant to solve - but the tracker is
    now a HUD floating over a full-screen board, and the reason to tear a panel
    off is precisely that it is *not* on this screen: a second monitor, or a
    stat block beside a sheet. One at a time made that impossible, and closing
    the window you wanted to compare against is not a design.

    Still component state and still not remembered: a fight reopened should not
    reopen four windows.
  */
  const [popped, setPopped] = useState<string[]>([]);
  const popOut = (id: string) => setPopped((open) => (open.includes(id) ? open : [...open, id]));
  const unpop = (id: string) => setPopped((open) => open.filter((x) => x !== id));
  /*
    Which combatant the right rail is showing.

    Held rather than derived, because "whose turn it is" and "who I am looking
    at" are different questions - a DM checks the Wizard's hit points on the
    Fighter's turn, and a rail that snapped back to the active combatant every
    time the turn advanced would be unusable for exactly that.

    It falls back to whoever is up when nothing is chosen, so the rail is never
    empty during a fight without somebody having emptied it.
  */
  const [selectedId, setSelectedId] = useState<string | null>(null);

  /** Draw sight lines from whoever is selected. Off by default: lines are for
      the question "who can the archer hit", not for all the time. */
  const [showSight, setShowSight] = useState(false);
  /*
    Which camera. The top-down map is the truth - it prints - and the 3D
    board is the same battlefield stood up. The brushes live in the
    Dungeons tab now; Play only looks at the ground.
  */
  const [view, setViewState] = useState<'map' | '3d'>(() =>
    read('dnd-forge:table-view:v1') === '3d' && canUseWebGl() ? '3d' : 'map',
  );
  const setView = (next: typeof view) => {
    setViewState(next);
    write('dnd-forge:table-view:v1', next);
  };
  /** The 3D board's camera, which the buttons and keys out here can drive. */
  const lens = useRef<Lens | null>(null);
  /*
    §88: the board tells the future. Two washes borrowed from the two
    tactics games that trust their players with information - Fire Emblem's
    danger zone (every square an enemy could reach and strike this turn) and
    Into the Breach's telegraphs (what each enemy will actually do when its
    turn comes). View state, not encounter state: what the table is looking
    at, not a fact about the fight.
  */
  const [showDanger, setShowDanger] = useState(false);
  const [showIntents, setShowIntents] = useState(false);
  /*
    Where the camera is looking, as a fraction of whichever map is drawn.
    Normalised, so a map of another size keeps it.

    Not persisted. A fight reopened starts looking at the whole board, which
    is what it did before the camera existed and is the honest default -
    nobody wants to come back to somebody else's zoom.
  */
  const [camera, setCamera] = useState<Camera>(WHOLE_MAP);
  /* §171: the same buttons and keys, whichever camera is up. */
  const zoomBy = (by: number) => {
    if (view === '3d') lens.current?.zoom(by);
    else setCamera((c) => clampCamera({ ...c, scale: Math.min(closest(drawn.current?.dungeon.width ?? 0), c.scale * by) }));
  };
  const fitView = () => (view === '3d' ? lens.current?.fit() : setCamera(WHOLE_MAP));
  /** What the board last drew, which is what the camera may be aimed by. */
  const drawn = useRef<MapCoreProps | null>(null);
  /** §186: close in on the fight, rather than on all the ground there is. */
  const fitFight = () => {
    if (!drawn.current) return;
    const ground = fightGround(drawn.current);
    if (view === '3d') lens.current?.fit(ground ?? undefined);
    else setCamera(cameraOn(ground, drawn.current));
  };
  const pan = (right: number, down: number) => {
    if (view === '3d') lens.current?.pan(right, -down);
    else setCamera((c) => panBy(c, right, down));
  };

  /**
   * §137: what the DM has in hand. One, or none - see ADR-0001.
   *
   * Six tools used to be six pieces of state, and §134 made arming one put
   * the others down. This is that rule as a type: the six are members of a
   * union, so "an aim and a light at once" is not a state to be avoided but
   * a value that cannot be written down.
   *
   * `from` lives inside the zone member because it is meaningless without
   * one. Aimed shapes take two clicks - origin, then the way it points - so
   * it holds the first, and it used to sit beside `placing` as an equal.
   */
  const [tool, setTool] = useState<Tool | null>(null);

  /** Put down whatever is in hand. Every arming site calls this first. */
  const putDownTools = () => setTool(null);
  const [zoneForm, setZoneForm] = useState({
    label: '',
    shape: 'sphere' as ZoneShape,
    feet: 20,
    rounds: '',
    /** Which shelf recipe is loaded; 'custom' is the blank slate. */
    preset: 'custom',
    /** The save DC typed for a preset that saves; empty takes its default. */
    dc: '',
    /**
     * What the ground is made of, for a custom area. A preset brings its own;
     * this is how somebody drawing "Oil slick" gets it to catch fire like the
     * shelf's grease does. Empty means it reacts to nothing.
     */
    surface: '' as SurfaceKind | '',
  });

  // §137: was the aim state; the doc lives on the `Tool` member now.

  // §137: was the walk state; the doc lives on the `Tool` member now.
  /**
   * §85: the board cursor - a square the arrow keys move and Enter acts on.
   *
   * §79 looked at the GL board, found a canvas that cannot name anything to a
   * reader, and shipped the honest workaround: a line saying Classic is the
   * keyboard-friendly map. This is the real answer, and the shape of it is
   * §66.1's rather than a new idea. The temptation was to teach the canvas its
   * own keyboard - a second implementation of "where am I pointing", drifting
   * from the SVG one within a section. Instead the cursor is **one square in
   * this component's state**, and both renderers draw it from the `cursor`
   * prop they have both had since §63. Neither knows a keyboard exists.
   *
   * Enter takes the path a click takes - `tokenClick` if somebody is standing
   * there, `paintAt` if nobody is - so every mode the board already has
   * (aiming, moving, shoving, placing a light) answers the keyboard for free
   * and cannot answer it differently.
   *
   * Null until an arrow key is pressed. An always-on cursor would fight the
   * pointer for the `cursor` prop and put a marker on a board nobody asked to
   * mark; inert until summoned, and Escape puts it down like everything else.
   */
  const [boardAt, setBoardAt] = useState<Square | null>(null);
  /** §227: the Draw button. Picking up a tool puts the pen down. */
  const [penDown, setPenDown] = useState(false);
  useEffect(() => {
    if (tool) setPenDown(false);
  }, [tool]);
  /** §178: the storey on screen. The board cursor comes along to it. */
  const [storeyWanted, setStorey] = useState(0);
  const goStorey = (next: number) => {
    setStorey(next);
    setHover(null);
    setBoardAt((at) => at && onto(at, next));
  };
  // §137: was the grab state; the doc lives on the `Tool` member now.
  // §137: was the light state; the doc lives on the `Tool` member now.
  // §137: was the mark-brush state; the doc lives on the `Tool` member now.

  /*
    §137: the six names the rest of this file reads, derived from the one
    piece of state that now holds them. Scaffolding while the fold happens -
    each one is deleted in turn, and the compiler then names every site that
    used it.
  */

  /*
    Each of these puts its OWN tool down, not whatever happens to be in hand.
    That distinction is the whole reason the scaffolding is worth having: the
    first draft aliased `setMoveArmed(false)` to `setTool(null)`, which drops
    everything - and two sites (the enemy-turn runner's tail, and the
    objective changing away from `reach`) deliberately drop one named tool
    and must leave the rest alone. A shortcut here would have moved
    behaviour under cover of a refactor, which is §116's lesson exactly.
  */
  const drop = (kind: Tool['kind']) => (t: Tool | null) => (t?.kind === kind ? null : t);
  const setAim = (
    next: Omit<Extract<Tool, { kind: 'aim' }>, 'kind'> | null,
  ) =>
    setTool(next ? { kind: 'aim', ...next } : drop('aim'));
  const setGrab = (next: { byId: string; mode: GrabMode } | null) =>
    setTool(next ? { kind: 'grab', ...next } : drop('grab'));
  const setPlacingLight = (lightKind: string | null) =>
    setTool(lightKind ? { kind: 'light', lightKind } : drop('light'));
  const setPlacingMark = (on: boolean) => setTool(on ? { kind: 'mark' } : drop('mark'));
  const setMoveArmed = (on: boolean) => setTool(on ? { kind: 'walk' } : drop('walk'));
  const setPlacing = (
    next: { label: string; shape: ZoneShape; feet: number; rounds?: number; effect?: ZoneEffect } | null,
  ) => setTool(next ? { kind: 'zone', ...next, from: null } : drop('zone'));
  /** Only ever called with a zone in hand: it is that zone's first click. */
  const setAimFrom = (at: Square | null) =>
    setTool((t) => (t?.kind === 'zone' ? { ...t, from: at } : t));

  /* §90: a delve was just begun and the party still needs seating on the
     new ground. Deployment runs one commit later than the venue change, so
     the map memos it plans against are the delve's map, not the old one. */
  const [delveDeploying, setDelveDeploying] = useState(false);
  /** §189: a scene has just been gone to, and these still need a square. */
  const [arriving, setArriving] = useState<{ who: 'party' | 'everybody'; by?: string } | null>(null);
  /*
    §92: queued plans - what a player wants to do when their turn comes,
    composed while somebody else's turn runs. Ephemeral BY DESIGN, and the
    design is the argument: a plan is a proposal, not fight state. It must
    not survive in a save, land in the log unrun, or be a step Undo walks
    back through - it exists exactly until the turn it was for is over, and
    the DM's press is what turns it into anything real. This is §25.4's
    "the cockpit proposes, the DM runs it" with a person doing the
    proposing, and it is the seam §93/§94's player phones will write
    through: a seat sends intents; only this device writes the fight.
    Named `plans` locally because §88's telegraph channel already answers
    to `intents` in the map props.

    §93 lifted the queue to App so the seat screen writes the same one and
    a plan survives the DM stepping out to another screen; the local state
    remains as the fallback so this component still stands alone (every
    §92 test, and any embedding that has no seat screen to share with).
  */
  const [localPlans, setLocalPlans] = useState<Intent[]>([]);
  const plans = plansProp ?? localPlans;
  const setPlans = onPlansChange ?? setLocalPlans;
  /* §92: the composer's own scratch, cleared on queue. */
  /* §95: the relay URL being typed, until Open the table commits it. */
  /* §101: which seat's invitation is showing as a QR, one at a time. */
  /** The optional rules this table has switched on. Off is the book. */
  /*
    Which drawer is open over the map, or none.

    Component state rather than stored: what you had open last Tuesday is not
    something a battle screen should remember, and opening on a drawer would
    hide the map on arrival - which is the exact defect §31.3 exists to fix.
  */
  const [drawer, setDrawer] = useState<string | null>(null);
  /* §79: the Keys dialog - opened by its button or by `?`. */
  const [keysOpen, setKeysOpen] = useState(false);
  /* §80: which initiative row's ⋯ menu is open, and which Remove is armed -
     the roster's `menuFor`/`confirming` pair, on the fight's rows. */
  const [rowMenuFor, setRowMenuFor] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState<string | null>(null);

  /*
    Whether the cockpit is still taking width from the board.

    Two ways it stops: collapsed to its title bar on purpose, or dragged off
    its edge, which un-docks it. Both are the same answer to the safe area -
    give the space back - and neither is remembered between sessions, for the
    reason above: what you had shut last Tuesday is not the state to open on.
  */
  const [cockpitShut, setCockpitShut] = useState(false);
  const [cockpitDocked, setCockpitDocked] = useState(true);

  /* Held down, not toggled - see the keyboard handler. */
  const [hudFaded, setHudFaded] = useState(false);

  const [houseRules, setHouseRules] = useState<HouseRules>(loadHouseRules);
  useEffect(() => saveHouseRules(houseRules), [houseRules]);

  /*
    The campaign being played, if there is one.

    Read here rather than passed in, the way the house rules are: this store is
    the battle screen's business and nobody else's on this page. Written back
    only when the debrief pays out, so a session with no campaign behaves
    exactly as it did before §30 - which is the test of whether an added layer
    is optional or merely claims to be.
  */
  const [campaigns, setCampaigns] = useState<CampaignFile>(loadCampaigns);
  useEffect(() => saveCampaigns(campaigns), [campaigns]);
  const campaign = activeCampaign(campaigns);
  /* §191: the journal is the campaign's, and what is shared of it is the table's. */
  const journal = campaign?.journal;
  useEffect(() => onJournal?.(sharedIn(journal)), [journal, onJournal]);
  useEffect(() => () => onJournal?.(null), [onJournal]);
  useEffect(() => {
    if (!jottings?.length) return;
    onJotted?.();
    setCampaigns((file) =>
      changeJournal(file, (entries) =>
        jottings.reduce((now, note) => {
          const who = roster.entries.find((e) => e.id === note.rosterId);
          return who ? writeDown(now, who.build.name || 'Unnamed', note) : now;
        }, entries),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jottings]);

  /*
    "Everyone make a DEX save, DC 15" - the call, then the answers, then the
    damage, as three steps in one panel. Results are held until applied or
    re-rolled, so the DM can read them out before anything moves.
  */
  /** The hovered map square, for ghosts and the ruler. */
  const [hover, setHover] = useState<Square | null>(null);
  /** Hit counters per combatant, bumped when damage lands, replaying the flash. */
  const [flashes, setFlashes] = useState<Record<string, number>>({});
  /*
    §68: who swung, and at where. The victim's flash is derived from hit
    points dropping, so it catches every source of damage; a lunge cannot be
    derived - nothing in the stores says who attacked - so the three places
    that resolve an attack with a known attacker report it here. Purely
    cosmetic state: never persisted, never in the undo history.
  */
  /** §204: who is answering, while an `attempt` runs, and what it will show and
      say once it has got to the end. */
  const asking = useRef<(ReactContext & { lines: string[]; asked: string[]; shows: (() => void)[]; told?: Told }) | null>(null);
  const [lunges, setLunges] = useState<Record<string, { seq: number; toward: Square }>>({});
  const noteLunge = (attackerId: string | undefined, toward: Square | undefined | null) => {
    if (!attackerId || !toward) return;
    // §204: a run that is given up to ask somebody has shown nobody anything.
    if (asking.current) return void asking.current.shows.push(() => noteLunge(attackerId, toward));
    setLunges((prev) => ({
      ...prev,
      [attackerId]: { seq: (prev[attackerId]?.seq ?? 0) + 1, toward },
    }));
  };
  /*
    §69: who walked, and the way they went. Like the lunge this cannot be
    derived - by the time the store commits, only the destination survives,
    and the route (which stepped AROUND the fire) is what the animation
    should trace. Reported by the walk itself, the shove and the grapple
    drag; setup placements and deployment stay instant on purpose - nothing
    is walking before the fight. `slide` marks forced movement: a glide, no
    hop. Purely cosmetic state, like the lunges.
  */
  const [walks, setWalks] = useState<
    Record<string, { seq: number; route: Square[]; slide?: boolean }>
  >({});
  /*
    §114: what a rule said happened, played. The rules modules return
    events rather than firing them, because a module that called
    `setLunges` could never be tested without React - so this is the one
    place that turns a Resolution's list back into animation and noise.
  */
  const playFightEvents = (events: FightEvent[]) => {
    for (const event of events) {
      switch (event.kind) {
        case 'walk':
          noteWalk(event.id, event.route, event.slide);
          break;
        case 'lunge':
          noteLunge(event.id, event.toward);
          break;
        case 'flash':
          setFlashes((prev) => ({ ...prev, [event.id]: (prev[event.id] ?? 0) + 1 }));
          break;
        case 'float':
          setFloats((prev) => ({
            ...prev,
            [event.id]: {
              seq: (prev[event.id]?.seq ?? 0) + 1,
              text: event.text,
              ...(event.heal ? { heal: true } : {}),
            },
          }));
          break;
        case 'banner':
          setBanner((prev) => ({ seq: (prev?.seq ?? 0) + 1, text: event.text }));
          break;
        case 'say':
          say?.(event.text);
          break;
      }
    }
  };

  const noteWalk = (moverId: string | undefined, route: Square[], slide?: boolean) => {
    if (!moverId || route.length < 2) return;
    if (asking.current) return void asking.current.shows.push(() => noteWalk(moverId, route, slide));
    setWalks((prev) => ({
      ...prev,
      [moverId]: { seq: (prev[moverId]?.seq ?? 0) + 1, route, slide },
    }));
  };
  /** The number that floats off a token when its hit points change: "-7"
      rising red, "+5" rising green. Keyed by seq so each change replays. */
  const [floats, setFloats] = useState<
    Record<string, { seq: number; text: string; heal?: boolean }>
  >({});
  /** The FFT phase card: "Goblin A's turn", flashed over the map on advance. */
  const [banner, setBanner] = useState<{ seq: number; text: string } | null>(null);

  /** Rounds typed beside the rail-monster condition select. */
  const [monsterRounds, setMonsterRounds] = useState('');

  /*
    The drawer of prepped fights, and the name the next one saves under. Its
    own store - see `encounters.ts` - written through on every change like the
    bestiary is.
  */
  const [library, setLibrary] = useState(loadEncounters);
  useEffect(() => saveEncounters(library), [library]);

  /*
    The dungeon drawer, read-only from Play: the Dungeons tab writes it, the
    battlefield picker reads it. Loaded once per mount - a DM who saves a map
    mid-session revisits the tab, which remounts this.
  */
  const [dungeonLibrary] = useState(loadDungeons);

  /* Prep filters: "CR 2 to 4, undead" is how the question actually asks. */
  const [crMin, setCrMin] = useState('');
  const [crMax, setCrMax] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [saveResults, setSaveResults] = useState<SaveResult[] | null>(null);

  const encounter = activeEncounter(roster);
  /*
    §84: undo for the fight.

    The recorded unit is the whole **roster**, not the encounter, and that is
    the point rather than an accident. A walk moves a token (encounter) *and*
    spends movement (play state); a hit moves hit points (play) and writes the
    log (encounter). Recording either half alone would undo half a thing.

    Wrapping the prop rather than sweeping the file is deliberate too: all
    twenty writes in here already go through `onChange`, so every one of them
    becomes undoable at once and none can be forgotten later. What the battle
    hands upward is unchanged.

    The history is component state, so it dies when you leave the screen -
    `undo.ts` argues this for the Builder and the argument is the same here:
    forty copies of a fight is a strange thing to keep for ever to serve one
    afternoon.

    `recordStep` rather than `record` because the battle's bursts are not the
    Builder's: two presses half a second apart are two decisions here, and
    coalescing them would make the first Undo overshoot the thing being
    reached for. See its header.
  */
  const [history, setHistory] = useState<History<Roster>>(emptyHistory);
  /** §226: whose dice they were. Whatever is not a player's is the DM's own. */
  const thrownBy = ({ who, what, dice, total }: Noted): ThrowPart => {
    const c = encounter.combatants.find((x) => x.id === who);
    const id = c?.kind === 'character' ? c.rosterId : who;
    const entry = roster.entries.find((e) => e.id === id);
    const by = (entry ? entry.build.name || 'Unnamed' : c ? combatantName(c, roster) : 'DM').slice(0, NAME_LIMIT);
    return { from: entry?.id ?? null, by, what, dice, total, ...(entry ? {} : { secret: true as const }) };
  };
  const commit = (next: Roster) => {
    const dice = takeDice();
    if (next === roster) return;
    if (dice.length) talk?.throwFight(dice.map(thrownBy));
    setHistory((current) => recordStep(current, roster));
    writeRoster(next);
  };
  // §167: whatever this change ends - a spell nobody is concentrating on any
  // more, a sleeper who was just hit - ends in the same step.
  const settled = (next: Roster) => {
    const moved = guardiansOnPlacement(fight, roster, next, defaultRng, strikeContext);
    return settleMarks(fight, settleGuardians(fight, settleAfflictions(fight, roster, moved, defaultRng)));
  };
  const onChange = (next: Roster) => {
    if (next !== roster) commit(settled(next));
  };

  /*
    What came back, when it is visible enough to be worth naming. A stack that
    moves silently is one you cannot trust, but "Undone — 14 hit points" for a
    single tick of damage is narration. The head count is the one number that
    answers the question people actually undo about: whether the fight is
    still there. Everything else gets the plain word.
  */
  const describe = (restored: Roster): string => {
    const before = activeEncounter(restored).combatants.length;
    const now = encounter.combatants.length;
    return before === now ? 'Undone.' : `Undone — ${before} in the fight.`;
  };

  const stepBack = () => {
    const step = undo(history, roster);
    if (!step) return;
    // What was in hand was picked up in a fight that no longer happened: a
    // spell undone would otherwise still be aimed, its slot given back.
    setTool(null);
    setTold(null); // §173: it has not happened any more
    setHeld(null);
    setPaused(null);
    setHistory(step.history);
    writeRoster(keepInk(step.value, roster));
    say?.(describe(step.value), { label: 'Redo', onAct: stepForward });
  };

  const stepForward = () => {
    const step = redo(history, roster);
    if (!step) return;
    setTool(null);
    setHeld(null);
    setPaused(null);
    setHistory(step.history);
    writeRoster(keepInk(step.value, roster));
  };

  const setEncounter = (next: typeof encounter) => onChange(updateEncounter(roster, next));

  /*
    Every input to the generator lives on the encounter, because the tokens do.

    The seed learned this first - a seed in component state regenerated the map
    the moment somebody glanced at a character sheet, stranding everyone where
    the old rooms were. The room count had exactly the same bug for two phases
    before it moved here: set it to twelve, refresh, and the map was eight
    rooms again with the tokens standing in the corridors of the old one.
  */
  const seed = encounter.mapSeed ?? DEFAULT_SEED;
  const size = encounter.mapSize ?? 'medium';
  const rooms = encounter.mapRooms ?? 8;
  // §73: a hand-built layout, when the loaded dungeon carries one, wins over
  // the generator - the same rule the Dungeons editor lives by.
  const layout = encounter.mapLayout;
  /*
    §81: two dungeons, and the difference is the whole of hidden rooms.

    `authored` is what the DM built - every room, secret ones included. It is
    used for exactly one thing: the list of what is still to be found, in the
    Field drawer, where the DM reveals them.

    `dungeon` is what the table sees, and it is the one every other line in
    this file reads: the maps, the pathing, the sight model, the deployment,
    `groundCells`. Resolving hiding once, here, is what keeps a renderer from
    having to remember the rule - and §32.1 already paid for one drawing
    disagreeing with one hit test.
  */
  const authored = useMemo(
    () => dungeonFrom(seed, size, rooms, layout),
    [seed, rooms, size, layout],
  );
  const dungeon = useMemo(
    () => seen(authored, encounter.revealed),
    [authored, encounter.revealed],
  );

  /* §175: a picture shows the rooms the drawing leaves out. */
  const secret = useMemo(() => {
    const found = new Set(dungeon.rooms.map((room) => room.id));
    return new Set(
      authored.rooms
        .filter((room) => !found.has(room.id))
        .flatMap((room) =>
          Array.from({ length: room.w * room.h }, (_, i) =>
            keyOf({ x: room.x + (i % room.w), y: room.y + Math.floor(i / room.w) }),
          ),
        ),
    );
  }, [authored, dungeon]);
  const art = useMemo(() => artOf(encounter.mapArt), [encounter.mapArt]);

  const { scenes, here } = scenesOf(roster);
  const ways = waysHere(roster);
  /** §190: somebody of the party standing at a way out, and which. */
  const leaving = ways
    .map((way) => ({
      way,
      who: encounter.combatants.find((c) => c.kind === 'character' && c.at && way.at && keyOf(c.at) === keyOf(way.at))!,
    }))
    .find(({ who }) => who);

  const paintAt = (at: Square) => {
    /*
      §89: the mark tool ahead of everything - like the light, it is a tool
      deliberately armed a moment ago, and a click while it is up means
      "here". Toggling through `toggleMark` so re-clicking un-paints, and the
      tool stays armed for the next square; Escape or the Prep button puts
      it down.
    */
    if (tool?.kind === 'mark') {
      const current = encounter.objective;
      if (current?.kind === 'reach') {
        setEncounter({
          ...encounter,
          objective: { ...current, squares: toggleMark(current.squares, at) },
        });
      }
      return;
    }
    // §219: stays in hand, as the mark does. One square can have two doors, and
    // then they go together: a click has no way to say which.
    if (tool?.kind === 'door') {
      const mapLayout = encounter.mapLayout;
      const beside = gatesBeside(mapLayout?.gates, at);
      if (!mapLayout || !beside.length) return say?.('No door beside that square.');
      if (tool.lock) {
        const lock = beside.some((gate) => !gate.locked);
        // Not in the log, which the players can read.
        setEncounter({
          ...encounter,
          mapLayout: beside.filter((gate) => !gate.locked === lock).reduce(lockGate, mapLayout),
        });
        return say?.(lock ? 'Locked. The players cannot open it.' : 'Unlocked.');
      }
      const open = beside.some((gate) => !gate.open);
      setEncounter(
        appendLog(
          {
            ...encounter,
            mapLayout: beside.filter((gate) => !gate.open === open).reduce(swingGate, mapLayout),
          },
          open ? 'A door is opened.' : 'A door is shut.',
        ),
      );
      return;
    }
    // Stays in hand when the square will not do, so the next click can.
    if (tool?.kind === 'way') {
      if (!walkable(sightContext, at)) return say?.('Nobody could stand there.');
      if (ways.some((way) => way.id !== tool.id && way.at && keyOf(way.at) === keyOf(at))) {
        return say?.('There is a way out there already.');
      }
      setTool(null);
      commit(tool.id ? placeWay(roster, tool.id, at) : addWay(roster, tool.to, at));
      return;
    }
    // A light being placed claims the click first: it is the simplest tool
    // in hand and has no second step to get wrong.
    if (tool?.kind === 'light') {
      const kind = LIGHT_KINDS.find((k) => k.id === tool.lightKind);
      setPlacingLight(null);
      if (kind) {
        setEncounter(
          appendLog(
            addLight(encounter, {
              label: kind.label,
              at,
              bright: kind.bright,
              dim: kind.dim,
              ...(kind.darkness ? { darkness: kind.darkness } : {}),
            }),
            // One entry on that row takes light away rather than giving it,
            // and "a darkness (magical) is lit" would read as a bug.
            kind.darkness
              ? `Magical darkness falls — no light reaches inside it.`
              : `A ${kind.label.toLowerCase()} is lit.`,
          ),
        );
      }
      return;
    }
    /*
      A spell being placed claims the click. Aimed shapes take the origin
      first, then the click that points them.
    */
    if (tool?.kind === 'zone') {
      const aimed = ZONE_SHAPES.find((s) => s.shape === tool.shape)?.aimed;
      if (aimed && !tool.from) {
        setAimFrom(at);
        return;
      }
      const origin = aimed ? tool.from! : at;
      const angle = aimed ? Math.atan2(at.y - origin.y, at.x - origin.x) : 0;
      dropZone({
        id: `z${encounter.nextSeq}`,
        label: tool.label || 'Effect',
        shape: tool.shape,
        at: origin,
        feet: tool.feet,
        angle,
        rounds: tool.rounds,
        tint: (encounter.zones?.length ?? 0) % 4,
        effect: tool.effect,
      });
      setPlacing(null);
      setAimFrom(null);
      return;
    }
    /*
      §137: an aim only. `moveSelected` below IS the walk, so a bare
      `if (tool) return` here would have made a walk in hand stop the map
      from walking anybody - the exact shape of mistake this fold's audit
      was looking for. The zone, the light and the mark brush have all
      returned above; a grab falls through, as it always did.
    */
    if (tool?.kind === 'cast') {
      placeCast(at);
      return;
    }
    if (tool?.kind === 'aim') return;
    moveSelected(at);
  };

  /*
    The one move rule, shared by the click and the drag: free before the
    fight, and in combat only the active combatant walks, only with Move
    armed, charged what the walk costs against the budget - the amber tier
    is the Dash, beyond it nothing happens. A refused destination is simply
    no write: the token never left its square.
  */
  const moveSelected = (to: Square) => {
    if (!selected) return;
    // An occupied square belongs to the token on it - the mover's own
    // square excepted, so a drag back across the origin is not "occupied".
    if (
      encounter.combatants.some(
        (c) => c.id !== selected.id && c.at && c.at.x === to.x && c.at.y === to.y,
      )
    ) {
      return;
    }
    if (!walkable(sightContext, to)) return;

    // Before the fight, placement is setup: click a token, click a square,
    // free of any budget - nothing has been spent because nothing has begun.
    if (!isRunning(encounter) || !selected.at) {
      setEncounter(placeCombatant(encounter, selected.id, to));
      return;
    }

    // In initiative, walking is deliberate: the Move command arms it, and
    // only for whoever's turn it is. This is what makes "click the goblin
    // to attack it" safe - the click cannot be mistaken for a walk.
    if (tool?.kind !== 'walk' || selected.id !== active?.id) return;

    const moverId = selected.id;
    attempt((now) => now.walkTo(moverId, to));
  };
  const walkTo = (moverId: string, to: Square) => {
    const mover = encounter.combatants.find((c) => c.id === moverId);
    const next = mover && walkInto(roster, mover, to, moveWalkPlanFor(fight, sightContext, mover, encounter.zones));
    if (next) onChange(next);
  };

  /*
    Who swings as this one walks to a square: whoever's reach it leaves, and
    whoever was holding an attack for it. Outside the walk since §196, so that
    the question a phone is asked and the swing that follows are one rule.
  */
  const swingersLeft = (enc: typeof encounter, self: Combatant, to: Square, from = self.at!) =>
    provokedBy(
      { id: self.id, at: from, disengaged: isDisengaged(fight, self) && !cornered(fight, self) },
      to,
      reactorsTo(enc, self),
      seesComing(enc, self, from),
    );
  /** §214: as the write stands. A counter earlier in this same step takes the reaction too. */
  const mayStillReact = (written: Roster, c: Combatant) => {
    const live = now(fight, written);
    return !factReactionSpentOf(live, c) && !noReactionYet(live, c);
  };
  const swingersReady = (enc: typeof encounter, self: Combatant, to: Square) =>
    readiedFor(
      { id: self.id, at: self.at!, disengaged: false },
      to,
      reactorsTo(enc, self),
      // You cannot hold a swing for somebody you never see coming.
      seesComing(enc, self, to),
    );
  const reactorsTo = (enc: typeof encounter, self: Combatant) =>
    enc.combatants
      // §239: nobody swings out of a stomach, or into one.
      .filter((c) => c.kind !== self.kind && !sealedOff(fight, c.id, self.id))
      .map((c) => ({
        id: c.id,
        conditions: conditionsOf(c),
        reactionSpent: reactionSpentOf(c) || noReactionYet(fight, c),
        at: c.at,
        hp: hpOf(c)?.now ?? 0,
        reach: meleeReach(allStrikesFor(c)),
        readied: stanceOf(c) === 'ready',
      }));
  // Hiding is the other half of not being seen: a rogue who vanished walks out
  // of reach unremarked, which is what the Hide action buys.
  const seesComing = (enc: typeof encounter, self: Combatant, where: Square) => (watcherId: string) => {
    if (self.hidden !== undefined) return false;
    const watcher = enc.combatants.find((c) => c.id === watcherId);
    return !!watcher?.at && clearLine(sightContext, watcher.at, where);
  };

  /**
   * The charged walk, composed onto the given roster and RETURNED - null when
   * the destination is refused.
   *
   * Returning rather than writing is what lets a monster's whole turn reach
   * the store at once: the walk and the routine that follows it are one
   * gesture, and two writes would each build from this render's roster with
   * the second discarding the first - the attack would land from the square
   * the monster had already left.
   *
   * The guards are repeated here rather than trusted to the caller, because
   * this is now reachable from the turn planner as well as from a click, and
   * a plan is only a proposal until this agrees to it.
   */
  const walkInto = (
    updated: Roster,
    mover: Combatant,
    to: Square,
    /* §170: a player's walk is priced from their own feet, whoever the DM
       happens to have selected. */
    { routeTo: routeChoice, budget: walkBudget }: WalkPlan = walkPlan,
    /* §196: what the players said, on the way back from asking them. Without
       it they may have to be asked, and nothing happens until they have been. */
    asked?: Asked,
    plan?: TurnPlan,
  ): Roster | null => {
    const encNow = activeEncounter(updated);
    const self = encNow.combatants.find((c) => c.id === mover.id);
    if (!self?.at) return null;
    if (
      encNow.combatants.some(
        (c) => c.id !== self.id && c.at && c.at.x === to.x && c.at.y === to.y,
      )
    ) {
      return null;
    }
    if (!walkable(sightContext, to)) return null;

    /*
      The other half of frightened, and the more tactical one: a frightened
      creature cannot willingly move closer to what frightened it. Refused as a
      destination rather than logged as a ruling, because unlike the flanking
      note this one has a clear answer - measured in a straight line, since the
      rule is about approaching the thing, not about the route taken.
    */
    if (
      !mayApproach(
        { conditions: conditionsOf(self), conditionSources: sourcesOf(self) },
        self.at,
        to,
        (id) => encNow.combatants.find((c) => c.id === id)?.at,
      )
    ) {
      return null;
    }

    /*
      Charged what the walk costs, not what the crow flies - and the walk
      taken is the one that stays out of the fire when the budget allows,
      the burning shortcut when only it fits. Inside the plain wash it is
      just movement; inside the dash tier the click IS the Dash - the budget
      grows by their speed, a character's action pip goes with it, and the
      log says so. Beyond even that, nothing happens.
    */
    const choice = routeChoice(keyOf(to));
    if (!choice || choice.cost > walkBudget.dash) return null;
    let route = routeTo(choice.via, self.at, to) ?? [self.at, to];
    if (!asked && askSeats(self, to, plan)) return null;

    /*
      The opportunity attack, taken rather than mentioned.

      Resolved BEFORE the step, because that is when the rule fires - "right
      before the creature leaves your reach" - and because it is the only order
      in which the swing is priced from the square the mover is actually still
      standing on. Prone, cover and the ground all read from there.

      Each swing composes onto the roster the last one returned, so a walk past
      three guards is still one write. The announcement goes in before the dice
      because `appendLog` puts the newest line on top.
    */
    let afterReactions = updated;
    // §242: nobody swings at the feet a Withdraw gave, so it is asked from where they end.
    const slip = self.kind === 'character' ? updated.entries.find((e) => e.id === self.rosterId)?.play.turn.withdraw ?? 0 : 0;
    const from = (slip && route.filter((at) => (choice.via.cost.get(keyOf(at)) ?? Infinity) <= slip).at(-1)) || self.at;
    for (const taker of swingersLeft(encNow, self, to, from)) {
      const swinger = activeEncounter(afterReactions).combatants.find((c) => c.id === taker.id);
      if (!swinger || !mayStillReact(afterReactions, swinger)) continue;
      // §253: a Harrier on the run is a hard thing to hit.
      const hampered = slippery(fight, self, swinger.id);
      const strikes = opportunitySwing(swinger, self, afterReactions).map((s) => (hampered ? { ...s, hampered } : s));
      if (!strikes.length) continue;
      const said = asked?.answers.get(swinger.id);
      if (said === false) {
        afterReactions = updateEncounter(
          afterReactions,
          appendLog(activeEncounter(afterReactions), `${nameOf(swinger)} lets ${nameOf(self)} go.`),
        );
        continue;
      }
      if (said) asked!.tell(`${nameOf(swinger)} swings as ${nameOf(self)} leaves.`);
      afterReactions = updateEncounter(
        afterReactions,
        appendLog(
          activeEncounter(afterReactions),
          `${nameOf(self)} leaves ${nameOf(swinger)}'s reach — opportunity attack.`,
        ),
      );
      noteLunge(swinger.id, self.at);
      // §214: spent before the dice, so a rebuke it draws finds it gone.
      afterReactions = strikesInto(
        spendReactionOf(afterReactions, swinger),
        { name: nameOf(swinger), id: swinger.id },
        strikes,
        self,
        said ? { tell: asked!.tell } : undefined,
      );
    }

    /*
      Dropped on the way out. The step does not happen: a creature at nought
      hit points falls where it stood, and the reactions that put it there are
      already in the write we are about to return.
    */
    const encAfter = activeEncounter(afterReactions);
    const stillUp = encAfter.combatants.find((c) => c.id === self.id);
    // Read from the write being built: `hpOf` is this render's, and a character's
    // hit points live on the roster, so it never saw them fall.
    if (!stillUp || (hitPointsOf(stillUp, afterReactions, maxHpOf)?.now ?? 0) <= 0) return afterReactions;
    // §200: nor does somebody the swing has caught hold of, or paralyzed.
    if (moveSpeedOf(now(fight, afterReactions), stillUp) <= 0) return afterReactions;

    const crossed = crossSpellZones(fight, afterReactions, self.id, route);
    updated = crossed.roster;
    route = crossed.route;
    to = route[route.length - 1];
    const cost = choice.via.cost.get(keyOf(to)) ?? choice.cost;
    const needsDash = cost > walkBudget.base;
    let enc = placeCombatant(activeEncounter(updated), self.id, to, true);
    if (needsDash) enc = appendLog(enc, `${nameOf(self)} Dashes.`);

    /*
      Dragged along, which is the half of grappling that makes it tactical
      rather than a stalemate: "you can drag or carry the grappled creature
      with you, but your speed is halved". The halving is already in `speedOf`,
      so by the time the click gets here the budget has charged for it; this is
      the body moving.

      Onto the last square of the route before the destination, so they finish
      adjacent to wherever the walk ended rather than where it began. The first
      version put them on the square the grappler vacated, which is the same
      thing for one step and wrong for two: a four-square walk left them behind
      and the hold snapped on the distance check a moment later, which is not
      what dragging somebody means.

      The route's squares are all walkable and were all just walked through,
      so the spot is free - unless somebody is standing on it, which the
      pathing allows for the *final* square only when it is empty. Falling back
      to the vacated square keeps a rare case from stacking two bodies.

      Forced movement, so no opportunity attack is provoked on their behalf,
      which is why they do not go through `walkInto` themselves.
    */
    const dragged = heldBy(self);
    let draggedTo: Square | null = null;
    if (dragged?.at && !(dragged.at.x === to.x && dragged.at.y === to.y)) {
      const via = route.length >= 2 ? route[route.length - 2] : self.at;
      const taken = encAfter.combatants.some(
        (c) => c.id !== self.id && c.id !== dragged.id && c.at && c.at.x === via.x && c.at.y === via.y,
      );
      draggedTo = taken ? self.at : via;
      enc = appendLog(
        placeCombatant(enc, dragged.id, draggedTo),
        `${nameOf(self)} drags ${nameOf(dragged)} along.`,
      );
    }
    // §239: and whoever it has swallowed goes where it goes. Their figures
    // trail it, each on a square it has just left, while there is one free.
    for (const a of enc.afflictions ?? []) {
      if (!a.within || a.by !== self.id) continue;
      const all = enc.combatants;
      const spot = [...route.slice(0, -1).reverse(), self.at].find(
        (at) => !(at.x === to.x && at.y === to.y) &&
          !all.some((c) => c.id !== self.id && c.id !== a.on && c.at?.x === at.x && c.at.y === at.y),
      );
      if (spot) enc = placeCombatant(enc, a.on, spot);
    }

    /*
      §81: the place bites too, and before the fight's own hazards do - a
      trap belongs to the architecture, which was here first. Once each: the
      square goes onto the fight's sprung list, so walking back over it later
      is walking over a sprung trap.

      What it *does* is the DM's, deliberately. There is no licensed trap
      table to read a number out of, and a number this app invented would be
      one a table believed - the same line §42 drew around lair actions.
    */
    for (const trap of trapsOn(dungeon, route, encounter.sprung)) {
      enc = appendLog(springTraps(enc, [trap]), trapSaid(trap, nameOf(self)));
    }

    let next: Roster;
    if (self.kind === 'character') {
      const entry = updated.entries.find((e) => e.id === self.rosterId);
      if (!entry) return null;
      next = updateEncounter(updated, enc);
      let play = entry.play;
      if (needsDash) play = setTurnSlot(dash(play), 'action', true);
      play = moveBy(play, cost, speedOf(self));
      next = updatePlay(next, entry.id, play);
    } else {
      /*
        The monster pays the same bill: movement is a per-turn resource on
        the combatant itself, reset when its turn comes round again.
      */
      if (needsDash) enc = setMonsterTurnSlot(enc, self.id, 'actionSpent');
      // §256: and where it ran, for whatever hits harder at a run.
      next = updateEncounter(updated, recordRun(spendMonsterMovement(enc, self.id, cost), self.id, self.at, route));
    }

    // §201: dragged in is still in.
    if (dragged?.at && draggedTo) next = crossSpellZones(fight, next, dragged.id, [dragged.at, draggedTo]).roster;

    // The ground settles up: every biting zone the route entered, once each.
    for (const zone of hazardsCrossed(encNow.zones, route)) {
      // Spirit Guardians does not burn the cleric who cast it.
      if (!zoneReaches(zone, sideOf(self.kind))) continue;
      next = biteZone(next, self.id, zone, 'walks into');
    }
    next = guardiansOnWalk(fight, next, self.id, route, defaultRng, strikeContext);
    if (dragged?.at && draggedTo) {
      next = guardiansOnWalk(fight, next, dragged.id, [dragged.at, draggedTo], defaultRng, strikeContext);
    }
    // §263: burnt by somebody's aura on the way is hurt by them. The swings
    // above have asked for themselves, so this starts from after those.
    next = rebukesAtEdge(fight, afterReactions, next, strikeContext, defaultRng);
    /*
      §146: and whoever was waiting for them.

      A readied attack is the mirror of an opportunity one and fires at the
      other end of the step - as the mover *arrives* within reach rather
      than as it leaves. So it resolves here, after the body has moved and
      the ground has bitten, where an opportunity attack resolves before
      the step because that is when its own rule fires.

      Firing costs two things: the reaction, and the readied action itself.
      A creature whose held swing has gone is not holding one any more.
    */
    const arrived = activeEncounter(next).combatants.find((c) => c.id === self.id);
    if (arrived && (hitPointsOf(arrived, next, maxHpOf)?.now ?? 0) > 0) {
      for (const taker of swingersReady(activeEncounter(next), self, to)) {
        const waiting = activeEncounter(next).combatants.find((c) => c.id === taker.id);
        const mover = activeEncounter(next).combatants.find((c) => c.id === self.id);
        if (!waiting || !mover || !mayStillReact(next, waiting) || (hitPointsOf(mover, next, maxHpOf)?.now ?? 0) <= 0) continue;
        const strikes = opportunitySwing(waiting, mover, next);
        if (!strikes.length) continue;
        const said = asked?.answers.get(waiting.id);
        if (said === false) {
          // Nothing fired, so it is still held for whoever comes next.
          next = updateEncounter(
            next,
            appendLog(activeEncounter(next), `${nameOf(waiting)} holds the readied attack.`),
          );
          continue;
        }
        if (said) asked!.tell(`${nameOf(waiting)} was ready for ${nameOf(self)}.`);
        next = updateEncounter(
          next,
          appendLog(
            activeEncounter(next),
            `${nameOf(self)} steps into ${nameOf(waiting)}'s reach — the readied attack fires.`,
          ),
        );
        noteLunge(waiting.id, to);
        next = strikesInto(spendReactionOf(next, waiting), { name: nameOf(waiting), id: waiting.id }, strikes, mover, said ? { tell: asked!.tell } : undefined);
        next = clearReadyOf(next, waiting);
      }
    }

    // §69: the walk is committed - the 3D board marches the sprite down the
    // route it actually took, and drags the held body along in a flat glide.
    noteWalk(self.id, route);
    if (dragged?.at && draggedTo) noteWalk(dragged.id, [dragged.at, draggedTo], true);
    return next;
  };

  // Either edition, unlike the search: a saved fight keeps its own monsters.
  const byId = useMemo(
    () => new Map(mergeBestiary(bestiary, everyEdition).map((m) => [m.id, m])),
    [bestiary, everyEdition],
  );

  /*
    §77: the Dungeons screen's "Use in a battle" door. Applied through the
    same applyDungeon write the Field picker uses, once the bestiary has
    loaded - a map's denizens resolve against it, and applying early would
    silently skip them. Deps are deliberately only the trigger and the
    readiness flag: this runs once per handed-in id, not on every encounter
    write after it.
  */
  useEffect(() => {
    if (!pendingDungeonId || loading) return;
    const saved = dungeonLibrary.find((d) => d.id === pendingDungeonId);
    if (saved) {
      /*
        §90: the door entered as a run. The campaign's party is seated
        first if a campaign is being played - "the party enters at the
        door" should not require a walk through the Fighters drawer -
        then the fog comes down and the place goes to sleep. Seating on
        the new ground happens one commit later (see `delveDeploying`):
        the deployment plans against map memos, and this commit's memos
        still describe the old venue.
      */
      const delve = (at: typeof encounter) => {
        let next = at;
        for (const id of campaign?.partyIds ?? []) {
          const entry = roster.entries.find((e) => e.id === id);
          if (!entry) continue;
          next = addCharacter(next, id, { dex: deriveBuild(entry.build).mods.dex });
        }
        return beginDelve(next, saved.name);
      };
      if (roster.scenes?.length) {
        // §189: a table with scenes gets another, rather than losing this one.
        const made = addScene(roster, saved.name, applyDungeon(bareScene(), saved.map, (id) => byId.get(id)));
        goToScene(made.roster, made.id, true, pendingDelve ? delve : undefined);
      } else {
        const laid = applyDungeon(encounter, saved.map, (id) => byId.get(id));
        setEncounter(pendingDelve ? delve(laid) : laid);
        if (pendingDelve) {
          setDelveDeploying(true);
          say?.(`The delve begins: ${saved.name}.`);
        }
      }
    }
    onPendingDungeonDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDungeonId, loading]);

  /*
    Derived character state, once per entry rather than once per render of a
    row. `deriveBuild` walks the whole character, and a party of five redoing
    that on every hit point typed would be five walks per keystroke.
  */
  const derived = useMemo(
    () =>
      new Map(
        roster.entries.map((entry) => [
          entry.id,
          { name: entry.build.name || 'Unnamed', ctx: deriveBuild(entry.build, entry.play.landCircle) },
        ]),
      ),
    [roster.entries],
  );

  const order = sortCombatants(encounter.combatants);
  const active = currentCombatant(encounter);
  /*
    §186: a fight opens on the fight. Again on another view or floor,
    since none of them share a drawing and a camera aimed in one points at
    nothing in particular in the next. In between it is the DM's to move, and
    the board follows whoever is up on its own (see `useMapCamera`).
  */
  const fightKey = isRunning(encounter)
    ? `${view}/${storeyWanted}/${encounter.mapSeed}/${encounter.combatants.some((c) => c.kind === 'character' && c.at)}`
    : null;
  useEffect(() => {
    if (fightKey !== null) fitFight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fightKey]);
  /* §178: the board shows one storey, and goes to whoever is up or picked. */
  const storey = Math.min(storeyWanted, (dungeon.storeys ?? 1) - 1);
  /* Only to somebody the board is drawing. Going to a monster in the fog would
     tell a table that shares this screen where it is. */
  const drawnAt = (c: Combatant | null | undefined) => tokens.find((t) => t.id === c?.id)?.at;
  const follow = (c: Combatant | null) => {
    const at = drawnAt(c);
    if (at && storeyOf(at) !== storey) goStorey(storeyOf(at));
  };
  const whereToStart = (): Square =>
    [drawnAt(active), drawnAt(selected)].find((at) => at && storeyOf(at) === storey) ?? {
      x: storey * STOREY + Math.floor(dungeon.width / 2),
      y: Math.floor(dungeon.height / 2),
    };
  const inFight = new Set(
    encounter.combatants.filter((c) => c.kind === 'character').map((c) => c.rosterId),
  );

  const selected =
    (selectedId ? encounter.combatants.find((c) => c.id === selectedId) : null) ?? active;

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => follow(selected), [selected?.id, selected?.at && storeyOf(selected.at)]);
  useEffect(() => follow(active), [active?.id, active?.at && storeyOf(active.at)]);
  /* eslint-enable react-hooks/exhaustive-deps */

  /* Resolved in the order they were opened, and quietly dropping any whose
     combatant has left the fight since. */
  const poppedOut = popped
    .map((id) => encounter.combatants.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c);

  /*
    §110: what is true of one combatant, from whichever store owns the
    fact - the twelve questions the fight asks constantly. They live in
    `fightFacts.ts` now, where they are reachable without mounting a
    battle screen; what stays here is one view of this render's fight and
    the names every call site already knew. First step of ROADMAP §9.
  */
  const fight: FightView = {
    encounter,
    roster,
    monsterById: (id) => byId.get(id),
    buildOf: (rosterId) => derived.get(rosterId)?.ctx,
    ruleset,
  };

  /*
    What this fight will actually do.

    Everything it needs is already computed: each character's damage curve
    across armor class 10 to 25, and each monster's attacks. So this is a read
    rather than a second model - and it is deliberately not an XP-budget
    verdict, because those thresholds are DMG content this project does not
    reproduce. See `engine/forecast.ts`.
  */
  const sides = useMemo(() => {
    const party = encounter.combatants
      .filter((c) => c.kind === 'character')
      .map((c) => {
        const info = derived.get(c.rosterId);
        const entry = roster.entries.find((e) => e.id === c.rosterId);
        if (!info || !entry) return null;
        const max = info.ctx.hp.total;
        return {
          name: info.name,
          ac: info.ctx.ac.total,
          hp: hpNow(entry.play, max),
          dprAt: (ac: number) =>
            info.ctx.dpr.curve.find((point) => point.ac === ac)?.sustained ??
            info.ctx.dpr.sustained,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const targets = encounter.combatants.filter((c) => c.kind === 'character');
    const known = new Map<Monster, ReturnType<typeof poisonOf>>();
    // Ten spiders have the one bite between them.
    const poisoned = (monster: Monster) => {
      const one = known.get(monster) ?? poisonOf(fight, monster, targets);
      known.set(monster, one);
      return one;
    };
    const inPlay = encounter.combatants
      .filter((c) => c.kind === 'monster')
      .map((c) => {
        const monster = byId.get(c.monsterId);
        return monster ? { ...poisoned(monster), hp: c.hp } : null;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);

    return { party, monsters: inPlay };
    // `fight` is new on every render, and these are the parts of it that count here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter.combatants, derived, roster.entries, byId]);

  const outlook = useMemo(() => forecast(sides), [sides]);

  /*
    The simulation runs on request rather than continuously: a thousand fights
    is cheap once and silly on every keystroke, and its answer belongs to the
    moment the DM asked, not to whatever the party's hit points drifted to
    since. Cleared whenever the sides change, so a stale distribution can never
    sit beside fresh combatants.
  */

  /*
    The prep-time dial: a quick 200-run estimate that updates as monsters are
    added, under a fixed seed so the same fight reads the same twice. The XP
    thresholds this replaces are DMG content the app does not carry; this
    number is its own work, and a better one - it knows these characters.
  */
  const quick = useMemo(
    () =>
      sides.party.length && sides.monsters.length
        ? simulate(sides, { trials: 200, rng: makeRng(0xd1ce) })
        : null,
    [sides],
  );

  const found = useMemo(() => {
    let pool = searchMonsters(monsters, query);
    const min = crMin === '' ? null : Number(crMin);
    const max = crMax === '' ? null : Number(crMax);
    if (min !== null) pool = pool.filter((m) => m.cr >= min);
    if (max !== null) pool = pool.filter((m) => m.cr <= max);
    if (typeFilter) pool = pool.filter((m) => m.type === typeFilter);
    return pool.slice(0, 40);
  }, [monsters, query, crMin, crMax, typeFilter]);

  const monsterTypes = useMemo(
    () => [...new Set(monsters.map((m) => m.type))].sort(),
    [monsters],
  );

  /*
    §106: the two stores hit points live in, reconciled - and the rule
    lives in `hitPoints.ts` now, where it can be tested without mounting
    a battle screen. What stays here is the closure the call sites
    already knew: this render's roster, and the maximum that comes from
    this render's memoised build derivations.
  */
  const maxHpOf = (rosterId: string) => derived.get(rosterId)?.ctx.hp.total ?? 0;
  const hpOf = (combatant: Combatant) => hitPointsOf(combatant, roster, maxHpOf);
  const nameOf = (combatant: Combatant) => combatantName(combatant, roster);
  const applyHp = (combatant: Combatant, amount: number) =>
    onChange(applyHitPoints(roster, encounter, combatant, amount, maxHpOf));

  const conditionsOf = (c: Combatant) => factConditionsOf(fight, c);
  const sourcesOf = (c: Combatant) => factSourcesOf(fight, c);
  /** Where being frightened lets it walk to, from where it is. */
  const daresTo = (c: Combatant) => {
    const mover = { conditions: conditionsOf(c), conditionSources: sourcesOf(c) };
    return (to: Square) => !c.at || mayApproach(mover, c.at, to, (id) => encounter.combatants.find((o) => o.id === id)?.at);
  };
  const grapplerOf = (c: Combatant) => factGrapplerOf(fight, c);
  const heldBy = (c: Combatant) => factHeldBy(fight, c);
  const passivePerceptionOf = (c: Combatant) => factPassivePerceptionOf(fight, c);
  const rulesetOf = (c: Combatant) => factRulesetOf(fight, c);
  const stanceOf = (c: Combatant) => factStanceOf(fight, c);
  const reactionSpentOf = (c: Combatant) => factReactionSpentOf(fight, c);

  const sightContext = useMemo(
    () => ({
      dungeon,
      terrain: encounter.terrain ?? {},
      elevation: encounter.elevation ?? {},
    }),
    [dungeon, encounter.terrain, encounter.elevation],
  );

  /*
    §122: the lighting, in one value with one lifetime.

    A torch is the commonest light in the game and a torch that stays where it
    was lit is not a torch, so the position of a carried light is derived from
    its bearer on every render rather than written down and kept in step.

    `litAt` carries a cache of its own, which is why this is memoised on the
    lights and nothing else: the fog asks it once per square per pair of eyes
    and the map asks it once per drawn square, so a party of five on a 40x30
    map is six thousand calls to a loop over the lights, and the cache turns
    that into twelve hundred. Widening these dependencies would throw that
    cache away on every hit point.

    `gloom` is what the map draws: every square that is not bright, by key.
    Only the exceptions travel, so a lit map hands the cameras an empty object
    and both draw nothing at all - which is what every fight from before §40
    is, and what a table that never touches the light control stays.
  */
  const bearers = (encounter.lights ?? NO_LIGHTS)
    .map(({ carriedBy }) => carriedBy && spotOf(encounter.combatants.find((c) => c.id === carriedBy)))
    .join(' ');
  const lighting = useMemo(
    () => sightLightingOf(encounter, dungeon),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [encounter.lights, bearers, encounter.ambientLight, dungeon.width, dungeon.height, dungeon.storeys],
  );
  const { ambient, litAt, gloom } = lighting;

  /**
   * What a creature's eyes are worth: where they are, and what they can see
   * in the dark.
   *
   * The position is this component's business; everything else is
   * `engine/senses.ts`, which gathers a character's sight from all five
   * places it can come from - species, features, invocations, feats and worn
   * items - and a monster's from the stat block's prose. §63.
   *
   * This used to scrape a range out of a species trait's *display name* and
   * know about nothing else, so a Twilight Cleric, a Gloom Stalker and a
   * Warlock with Devil's Sight were all as blind as a human.
   */
  const eyesOf = (c: Combatant) => sightEyesOf(fight, c);

  /*
    Fog of war: what the party can see right now, from their eyes, by the
    same line-of-sight rule attacks and cover already use. Null when the fog
    is off - the map shows everything, as it always has.

    Since §40 it asks a second question of every square - is there light
    enough *for these eyes* - and each pair answers for itself, which is the
    whole point of darkvision: the dwarf sees the unlit corridor and the human
    beside him does not.
  */
  const eachLooks = useMemo(
    () => sightEachSees(fight, sightContext, dungeon, litAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [encounter.fog, encounter.combatants, sightContext, dungeon.width, dungeon.height, roster.entries, litAt],
  );
  // §225: a turn that ended changed the fight and nobody's view of it.
  const eachSees = useKept(eachLooks, sameSights);
  const partyVisible = useMemo(() => together(eachSees), [eachSees]);
  const explored = useMemo(() => new Set(encounter.explored), [encounter.explored]);
  const fog = useMemo(() => partyVisible && { visible: partyVisible, explored }, [partyVisible, explored]);

  /*
    The fog's bookkeeping lives in ONE effect below (memory, activation,
    spotting), because two effects each writing the encounter from their own
    closure would take turns clobbering each other - the same stale-closure
    rule every composed write in this file follows.
  */

  /*
    The fog notices things. Two kinds of noticing, one effect: a dormant
    monster the party can now see activates - the squad-game pod, sprung -
    and somebody hiding gets found the moment a watcher with the passive
    Perception to beat their Stealth has a clear line to them. Both write
    once, with the log saying what happened, and the changed-guard keeps the
    effect from chasing its own writes.
  */
  useEffect(() => {
    if (!encounter.fog || !eachSees || !partyVisible) return;
    let enc = encounter;
    let changed = false;

    // The fog's memory: anything seen joins the explored set, once. On the
    // encounter because what the party has mapped survives a refresh.
    const known = new Set(encounter.explored ?? []);
    const fresh = [...partyVisible].filter((key) => !known.has(key));
    if (fresh.length) {
      enc = { ...enc, explored: [...(enc.explored ?? []), ...fresh] };
      changed = true;
    }
    // §218: and each of them for themselves, whether or not the DM has the
    // players on maps of their own. They may be, later in the evening.
    const mapped = mapsWith(encounter.mapped, eachSees, dungeon, encounter.explored);
    if (mapped !== encounter.mapped) {
      enc = { ...enc, mapped };
      changed = true;
    }

    const watchers = encounter.combatants.filter(
      (c): c is Extract<Combatant, { kind: 'character' }> =>
        c.kind === 'character' && !!c.at && (hpOf(c)?.now ?? 0) > 0,
    );

    for (const c of encounter.combatants) {
      if (c.kind !== 'monster' || !c.at) continue;
      const seen = partyVisible.has(keyOf(c.at));
      if (!seen) continue;
      if (c.hidden !== undefined) {
        /*
          What the gloom costs a pair of eyes. Dim light is *lightly
          obscured* - disadvantage on a Perception check, which for a passive
          score is -5, the SRD's own conversion. Passive is the only form
          this can take: asking a DM to roll Perception for every watcher
          every round is not a tool, it is a chore.

          Read through the watcher's own darkvision, so a dwarf peering into
          an unlit corridor sees it as dim and takes the five, while the
          human beside him cannot see the square at all and never gets here.
        */
        const passiveOf = (watcher: Extract<Combatant, { kind: 'character' }>) => {
          const info = derived.get(watcher.rosterId);
          if (!info) return null;
          const eyes = eyesOf(watcher);
          const level = eyes ? seenAs(eyes, c.at!, litAt(c.at!)) : 'bright';
          if (level === 'dark') return null;
          return info.ctx.proficiencies.passivePerception + perceptionPenalty(level);
        };
        const spotter = watchers.find((watcher) => {
          const passive = passiveOf(watcher);
          if (passive === null || passive < c.hidden!) return false;
          return clearLine(sightContext, watcher.at!, c.at!);
        });
        if (spotter) {
          // Recomputed rather than smuggled out of the predicate; litAt is
          // memoized, so the second look costs a map read.
          const score = passiveOf(spotter);
          enc = appendLog(
            setDormant(setHidden(enc, c.id, undefined), c.id, false),
            `${nameOf(spotter)} notices ${c.label} — passive Perception ${score} against Stealth ${c.hidden}.`,
          );
          changed = true;
        }
      } else if (c.dormant) {
        enc = appendLog(setDormant(enc, c.id, false), `${c.label} is spotted — it activates!`);
        changed = true;
      }
    }

    // The other direction: a hiding character, found by a monster's ears.
    for (const c of encounter.combatants) {
      if (c.kind !== 'character' || c.hidden === undefined || !c.at) continue;
      const spotter = encounter.combatants.find((m) => {
        if (m.kind !== 'monster' || !m.at || m.dormant || (hpOf(m)?.now ?? 0) === 0) return false;
        return passivePerceptionOf(m) >= c.hidden! && clearLine(sightContext, m.at!, c.at!);
      });
      if (spotter) {
        enc = appendLog(
          setHidden(enc, c.id, undefined),
          `${nameOf(spotter)} notices ${nameOf(c)} — their hiding place is blown.`,
        );
        changed = true;
      }
    }

    /*
      §218: written without a step of its own to undo. It follows from the
      move before it, and as a step it could never be got past: Undo took
      back the noticing, the fog noticed again, and nobody ever moved back.
    */
    if (changed) writeRoster(settled(updateEncounter(roster, enc)));
    // derived/hpOf/nameOf derive from these same stores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter, partyVisible, sightContext]);

  /*
    Holds that stopped being holds.

    Checked rather than remembered, because every one of these can happen
    without the grapple being touched: the grappler is stunned by somebody
    else's spell, dropped by somebody else's arrow, or the target is teleported
    across the room. A hold that outlives its grappler is the bug this exists
    to make impossible - and the reason `grappled` was never worth applying
    before something watched it.

    One composed write for however many ended at once, for the usual reason:
    two `onChange` calls from one pass would each build from this render's
    roster and the second would erase the first.
  */
  useEffect(() => {
    let updated = roster;
    const freed: string[] = [];
    for (const c of encounter.combatants) {
      if (!conditionsOf(c).includes(GRAPPLED)) continue;
      const by = sourcesOf(c)[GRAPPLED];
      // A grappled with no grappler named is the DM's own tick on the
      // condition list, not a hold this screen made. Left well alone.
      if (!by) continue;
      const grappler = encounter.combatants.find((x) => x.id === by);
      const end = grappleEnds(
        grappler && {
          conditions: conditionsOf(grappler),
          hp: hpOf(grappler)?.now ?? 0,
          at: grappler.at,
        },
        { at: c.at },
        // Reach in squares: a creature with a ten foot arm holds somebody at
        // arm's length, and the map counts in fives.
        grappler ? Math.max(1, Math.round(meleeReach(allStrikesFor(grappler)) / 5)) : 1,
      );
      if (!end) continue;
      updated = letGo(updated, c.id);
      freed.push(`${nameOf(c)} is free — ${END_REASON[end]}.`);
    }
    if (!freed.length) return;
    let enc = activeEncounter(updated);
    for (const line of freed) enc = appendLog(enc, line);
    onChange(updateEncounter(updated, enc));
    // The readers below all derive from these two stores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter, roster.entries]);

  /*
    Who somebody is, in the terms the rules ask about.

    These four sit above `speedOf` rather than beside the rest of the readers
    because the walk budget is computed during render and calls it - a reader
    declared further down the component would still be in its temporal dead
    zone when the memo ran.
  */

  /**
   * What the ground costs *this* combatant, as the pathfinder wants it.
   *
   * §65. Difficult ground is a fact about a square, but climbing and swimming
   * are only expensive to somebody who cannot do them - so the walk needs the
   * creature as well as the map. A Water Genasi crosses the river at five
   * feet a square and the Dwarf beside them pays ten, and until this existed
   * the map charged them both the same.
   *
   * A monster's climb and swim speeds are on its stat block, where the SRD
   * puts them; a character's come from `engine/movement.ts`, which gathered
   * them off five kinds of record.
   */
  const walkerOf = (c: Combatant) => moveWalkerOf(fight, c);

  const speedOf = (c: Combatant) => moveSpeedOf(fight, c);

  const movementLeftFor = (c: Combatant) => moveMovementLeftFor(fight, c);

  /**
   * What standing up costs this combatant: half their speed, or five feet for
   * somebody carrying the grant that says so.
   */
  const standUpCostFor = (c: Combatant) => moveStandUpCostFor(fight, c);

  /*
    Where the selected combatant can still get to.

    Chebyshev within what is left of their movement - the same rule the drag
    charges by - minus rock, walls and standing-blocked terrain. For a
    character this doubles as the mis-click guard: a click outside the wash
    does nothing. Monsters track their movement too, on the combatant itself.
  */
  /*
    Walked, not radiused. The first wash was a Chebyshev circle with blocked
    squares removed, which offered the far side of a wall at five feet -
    people cannot go through walls (typically). `reachableFrom` walks the
    grid: walls and rock stop it, difficult ground costs double, corners are
    not cut, and the cost it reports per square is what the click charges.
  */
  /*
    One walk serves three masters: the wash, the click's price, and the ruler.

    The wash has two tiers - what plain movement covers and what a Dash adds -
    because "can I get there this turn" has two answers and a DM wants both at
    a glance. The walk itself runs the whole map, so the ruler can measure a
    route to anywhere the feet could ever go, bends included.
  */
  /*
    §121: the walk, whole. One walk serves three masters - the wash, the
    click's price, and the ruler - so it runs the entire map uncapped, and
    the budget is applied by whoever is asking.

    The budget has two tiers, because "can I get there this turn" has two
    answers and a DM wants both at a glance. `routeTo` prices a square by the
    route that would actually be walked: around the fire when the budget
    allows it, through it when only the burning shortcut fits, which is what
    "pathing avoids the fire when movement allows" means. The four steps that
    produce all this used to be four calls in a fixed order here.
  */
  const walkPlan = useMemo(
    () => moveWalkPlanFor(fight, sightContext, selected, encounter.zones),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, encounter.combatants, encounter.zones, roster.entries, sightContext],
  );
  const { walk, budget: walkBudget, routeTo: routeChoice } = walkPlan;

  /**
   * How far every square is from the party, by walking.
   *
   * One sweep seeded from every living character at once, so each square
   * holds its distance to the nearest of them. This is what a monster with
   * nobody in reach uses to decide which way to run, and it has to be a walk:
   * a goblin against the west wall of its room is the same straight-line
   * distance from a party to the west wherever inside the room it steps, so a
   * straight-line answer would have it stand there for the whole fight. The
   * door is the way out and only a walk knows where the door is.
   *
   * Kept apart from the plan above on purpose: this one does not depend on
   * who is selected, and it is a full-map sweep from every character, so
   * folding it in would re-run it on every click.
   *
   * Hazards are not avoided here - this is "which way is the fight", not
   * "which way should I step". The step itself is still priced by
   * `routeTo`, which does prefer the unburned route.
   */
  const partyStands = encounter.combatants
    .map((c) => (c.kind === 'character' && hpNowOf(fight, c) > 0 ? spotOf(c) : ''))
    .join(' ');
  const partyApproach = useMemo(
    () => movePartyApproach(fight, sightContext, encounter.zones),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [partyStands, encounter.zones, sightContext],
  );

  const reach = useMemo((): { at: Square; dash?: boolean }[] => {
    // The glow is the armed tool's readout: lit tiles mean "clicking walks".
    // Unarmed, clicks do not walk, so nothing lights. Each tile is priced by
    // the route that would actually be walked - around the fire when the
    // budget allows, through it when only the shortcut fits.
    if (!walk || !isRunning(encounter) || tool?.kind !== 'walk' || selected?.id !== active?.id)
      return [];
    const out: { at: Square; dash?: boolean }[] = [];
    /*
      Frightened's other half, drawn as well as enforced. `walkInto` has
      refused these squares since §27.2 - "the creature can't willingly move
      closer to the source of its fear" - and the wash went on lighting them
      anyway, so the tiles said "you can walk here" and the click did
      nothing. A refusal nobody can see is indistinguishable from a bug.

      What it depends on is all `selected`'s, so it is
      built once here rather than once per washed square.
    */
    const dares = selected && daresTo(selected);
    for (const key of walk.cost.keys()) {
      const choice = routeChoice(key);
      if (!choice || choice.cost > walkBudget.dash) continue;
      const [x, y] = key.split(',').map(Number);
      if (dares && !dares({ x, y })) continue;
      out.push(choice.cost <= walkBudget.base ? { at: { x, y } } : { at: { x, y }, dash: true });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkPlan, walk, walkBudget, encounter, tool, selected, active]);

  /**
   * What the monster whose turn it is would do, if it were driving itself.
   *
   * Only ever computed for the *active* monster while the cockpit is showing
   * it - which after End turn it always is, since the pane follows the turn.
   * That is not a shortcut so much as the correct scope: the walk, the budget
   * and the route pricing on this render all belong to `selected`, so a plan
   * for anybody else would be priced from the wrong feet. Click away to
   * inspect a goblin and the proposal steps aside; click back and it returns.
   *
   * It is a proposal and nothing more. Nothing here writes.
   */
  /*
    The fight, flattened to what a decision turns on. One builder for the
    cockpit's proposal and §88's telegraphs, because two copies of "who is
    out of the reckoning" is how the two forecasts start disagreeing.

    Out of the reckoning: a monster still asleep is not in the fight, and
    somebody who has successfully hidden is not somewhere a plan gets to
    know about. Both are already true of the turn order and the fog; this
    just stops the planner from being cleverer than the goblin.
  */
  const battleActors = (): Actor[] =>
    encounter.combatants.map((c) => ({
      id: c.id,
      name: nameOf(c),
      side: c.kind === 'monster' ? 'foe' : 'party',
      at: c.at,
      hp: hpOf(c)?.now ?? 0,
      ac:
        acOf(fight, c) ?? 10,
      harmless: !!cannotAct(conditionsOf(c)),
      out: (c.kind === 'monster' && c.dormant) || c.hidden !== undefined ||
        // §239: nothing out here reaches them, and they reach nothing out here.
        swallowerOf(fight, c.id) !== undefined,
    }));

  /** §206: with whoever is out of the reckoning left out of this as well. */
  const knownFoes = (actors: Actor[]) => actors.filter((a) => a.side === 'party' && !a.out && a.hp > 0).map((a) => a.id);
  const castFrom = (c: Extract<Combatant, { kind: 'monster' }>, actors: Actor[], spots: Spot[]) =>
    bestCast(fight, sightContext, c, knownFoes(actors), spots);
  /** §252: and with its bonus action, from where it ends up. */
  const bonusFrom = (c: Extract<Combatant, { kind: 'monster' }>, actors: Actor[], spot: Spot) =>
    bestBonus(fight, sightContext, c, knownFoes(actors), spot);
  /** §246: with an attack given up for it, and what a hit's poison adds. */
  const alongside = (c: Extract<Combatant, { kind: 'monster' }>, actors: Actor[]) => (spot: Spot, foeId: string, left: Left) =>
    bestAlongside(fight, sightContext, c, knownFoes(actors), spot, foeId, left);
  const bites = () => {
    const known = new Map<Strike, Map<string, number>>();
    return (strike: Strike, id: string) => {
      if (!strike.inflicts?.bites) return 0;
      const on = known.get(strike) ?? new Map<string, number>();
      known.set(strike, on);
      const target = on.has(id) ? undefined : encounter.combatants.find((c) => c.id === id);
      if (target) on.set(id, biteWorth(fight, target, strike));
      return on.get(id) ?? 0;
    };
  };
  const webFrom = (c: Extract<Combatant, { kind: 'monster' }>, actors: Actor[], spots: Spot[]) =>
    bestWeb(fight, sightContext, c, knownFoes(actors), spots);

  const canReach = (from: Square, to: Square) => clearLine(sightContext, from, to);

  const enemyPlan = useMemo(() => {
    /*
      §137: the three the original named - an aim, a zone, a walk - rather
      than "anything in hand". A light or the mark brush leaves the enemy's
      plan on screen, which is how it behaves today.
    */
    if (
      !isRunning(encounter) ||
      tool?.kind === 'aim' ||
      tool?.kind === 'cast' ||
      tool?.kind === 'zone' ||
      tool?.kind === 'walk'
    ) {
      return null;
    }
    if (active?.kind !== 'monster' || selected?.id !== active.id || !active.at) return null;
    if ((hpOf(active)?.now ?? 0) <= 0 || active.dormant) return null;
    // §169: nothing to propose for something that cannot act.
    if (cannotAct(active.conditions) || losesActionInZone(fight, active.id)) return null;
    const monster = byId.get(active.monsterId);
    if (!monster || !walk) return null;

    const actors = battleActors();
    const rounds = roundsOf(monster, oneAttackOn(fight, active.id));

    const candidates: Square[] = [];
    // §258: nor will it plan a walk that being frightened refuses it.
    const dares = daresTo(active);
    for (const key of walk.cost.keys()) {
      const [x, y] = key.split(',').map(Number);
      if (dares({ x, y })) candidates.push({ x, y });
    }

    return planTurn({
      self: actors.find((a) => a.id === active.id)!,
      actors,
      options: rounds,
      oneThing: dazed(fight, active.id),
      // §262: it has somebody, and walking off would let them go.
      budget: staysOn(fight, active.id, rounds.flat()) ? { base: 0, dash: 0 } : walkBudget,
      // The caller's own pricing, hazards and all: a plan can never route
      // through a wall of fire that the DM's own click would have gone round.
      priceOf: (at) => routeChoice(keyOf(at))?.cost ?? null,
      candidates,
      // Which way the fight is, measured by walking rather than by looking.
      approach: partyApproach ? (at) => partyApproach.cost.get(keyOf(at)) ?? null : undefined,
      clear: canReach,
      may: mayStrike(fight, active.id),
      chargeOn: runWorth(fight, active, (to) => { const way = routeChoice(keyOf(to)); return way && routeTo(way.via, active.at!, to); }),
      // §147: broken, so the same measurement is read the other way round.
      fleeing: active.kind === 'monster' && !!active.broken,
      castFrom: (spots) => castFrom(active, actors, spots),
      ...(active.bonusActionSpent ? {} : { bonusFrom: (spot: Spot) => bonusFrom(active, actors, spot) }),
      // §240: slowed, it has the one attack and nothing to swap.
      ...(oneAttackOn(fight, active.id) ? {} : { alongside: alongside(active, actors) }),
      bites: bites(),
      // §209: as with the try below, a second one would be a free shot.
      ...(active.actionSpent ? {} : { webFrom: (spots: Spot[]) => webFrom(active, actors, spots) }),
      // The try is the action, and a second one would be a free roll.
      ...(active.actionSpent ? {} : { snare: snareOn(fight, active)?.label }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter, tool, active, selected, byId, derived, walkPlan, walk, walkBudget, partyApproach]);

  /**
   * §88: the future, computed. For every monster that will actually act -
   * alive, on the map, awake - two forecasts of its next turn:
   *
   * **Danger** is Fire Emblem's wash: every square it could stand on with
   * ordinary movement (a Dash forfeits the attack - `planTurn`'s own rule 2)
   * spread by its longest routine's reach, flooding around what blocks
   * sight. No line-of-sight test and no cover arithmetic, and that is the
   * right kind of wrong for a warning - over-marking keeps the healer alive,
   * under-marking gets her killed by a square the wash called safe. The
   * shot, if it comes, is still priced by `lineOfSight` exactly as before.
   *
   * **Intents** are Into the Breach's telegraphs: the same `planTurn` the
   * cockpit proposes with, run for every monster against the board as it
   * stands, drawn as the walk (dashed) and the strike (solid), with each
   * target's incoming expectation summed onto the §18.1 chip over their
   * head. Every turn taken before theirs can change the board, so the lines
   * re-form as the fight moves - a forecast, not a promise, which is exactly
   * what ItB's telegraphs are.
   *
   * Fresh-turn budgets - full speed, whatever is left of the current one -
   * because both washes answer "when its turn comes", not "right now". The
   * active monster mid-turn is the cockpit's business, and its proposal
   * already prices the remaining feet.
   */
  const foresight = useMemo(() => {
    // No isRunning gate on purpose: the wash is at its most useful while the
    // party is still being placed - Fire Emblem's deployment phase - and
    // every input it needs exists as soon as monsters stand on the map.
    if (!showDanger && !showIntents) return null;

    const dangerKeys = new Set<string>();
    const segments: IntentSegment[] = [];
    const incoming = new Map<string, number>();
    const actors = battleActors();
    const overlays = moveGroundFor(encounter.zones, 'monsters');
    // What an attack cannot pass, for the danger spread: the map's own rock,
    // and terrain that blocks sight - a pillar shields the square behind it.
    const shut = shutSides(dungeon);
    const passes = (at: Square, from: Square) => {
      if (!walkable(sightContext, at) || !openBetween(shut, from, at)) return false;
      const kind = sightContext.terrain[keyOf(at)];
      return !(kind && TERRAIN_BY_KIND[kind].blocksSight);
    };

    for (const c of encounter.combatants) {
      if (c.kind !== 'monster' || !c.at || c.dormant) continue;
      if ((hpOf(c)?.now ?? 0) <= 0) continue;
      // Held creatures threaten nobody until it lets go of them.
      if (cannotAct(c.conditions)) continue;
      const monster = byId.get(c.monsterId);
      if (!monster) continue;

      const rounds = roundsOf(monster, oneAttackOn(fight, c.id));
      const speed = staysOn(fight, c.id, rounds.flat()) ? 0 : speedOf(c);
      const budget = { base: speed, dash: dazed(fight, c.id) ? speed : speed * 2 };
      const mWalk = walkMap(sightContext, c.at, budget.dash, { ...overlays, slowed: slowedBy(encounter.zones, c.id) }, walkerOf(c));
      const taken = new Set(
        encounter.combatants.filter((o) => o.id !== c.id && o.at).map((o) => keyOf(o.at!)),
      );

      const dares = daresTo(c);
      if (showDanger) {
        const spots: Square[] = [c.at];
        for (const [key, cost] of mWalk.cost) {
          if (cost > budget.base || taken.has(key)) continue;
          const [x, y] = key.split(',').map(Number);
          if (dares({ x, y })) spots.push({ x, y });
        }
        const routines = routineOptions(monster, oneAttackOn(fight, c.id));
        const reachFeet = Math.max(castReach(fight, c), ...(routines.length ? routines.map(routineReach) : [5]));
        for (const key of threatened(spots, reachFeet, passes)) dangerKeys.add(key);
      }

      if (showIntents) {
        const candidates: Square[] = [];
        for (const key of mWalk.cost.keys()) {
          const [x, y] = key.split(',').map(Number);
          if (dares({ x, y })) candidates.push({ x, y });
        }
        const plan = planTurn({
          self: actors.find((a) => a.id === c.id)!,
          actors,
          options: rounds,
          oneThing: dazed(fight, c.id),
          budget,
          priceOf: (at) => mWalk.cost.get(keyOf(at)) ?? null,
          candidates,
          approach: partyApproach ? (at) => partyApproach.cost.get(keyOf(at)) ?? null : undefined,
          clear: canReach,
          may: mayStrike(fight, c.id),
          chargeOn: runWorth(fight, c, (to) => routeTo(mWalk, c.at!, to)),
          // §147: the wash shows a broken monster running, not charging.
          fleeing: c.kind === 'monster' && !!c.broken,
          castFrom: (spots) => castFrom(c, actors, spots),
          bonusFrom: (spot) => bonusFrom(c, actors, spot),
          ...(oneAttackOn(fight, c.id) ? {} : { alongside: alongside(c, actors) }),
          bites: bites(),
          webFrom: (spots) => webFrom(c, actors, spots),
          snare: snareOn(fight, c)?.label,
        });

        const standAt = plan.move?.to ?? c.at;
        if (plan.move) segments.push({ from: c.at, to: plan.move.to, walk: true });
        for (const cast of [plan.extra, plan.cast]) {
          if (!cast) continue;
          const { placed, targetIds, expected } = cast;
          const ends = placed && keyOf(placed.at) !== keyOf(standAt)
            ? [placed.at]
            : targetIds.flatMap((id) => encounter.combatants.find((t) => t.id === id)?.at ?? []);
          for (const to of ends) segments.push({ from: standAt, to });
          // §209: a web promises them nothing.
          for (const id of targetIds) if (expected[id]) incoming.set(id, (incoming.get(id) ?? 0) + expected[id]);
        }
        if (plan.targetId) {
          const target = encounter.combatants.find((t) => t.id === plan.targetId);
          if (target?.at) {
            segments.push({ from: standAt, to: target.at });
            incoming.set(target.id, (incoming.get(target.id) ?? 0) + (plan.expected ?? 0));
          }
        }
      }
    }

    return {
      danger: [...dangerKeys].map((key) => {
        const [x, y] = key.split(',').map(Number);
        return { x, y };
      }),
      segments,
      incoming,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDanger, showIntents, encounter, byId, derived, sightContext, partyApproach]);

  /*
    §89: the objective, judged. Facts first - squares of the living party,
    whether the named ward still has hit points - then the verdict, fully
    derived so a Revivify or a heal changes it the moment it changes the
    fight. Nothing here ends anything: the app notices, the DM rules,
    exactly the jurisdiction flanking settled.
  */
  const objectiveWard = useMemo(() => {
    const objective = encounter.objective;
    if (objective?.kind !== 'protect') return undefined;
    return encounter.combatants.find((c) => c.id === objective.combatantId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter.objective, encounter.combatants]);

  const objectiveFacts = useMemo((): FightFacts => {
    // Standing and mapped are two facts: the tracker has run map-less
    // fights since §12, and a party with no tokens still holds a line.
    const living = encounter.combatants.filter(
      (c) => c.kind === 'character' && (hpOf(c)?.now ?? 0) > 0,
    );
    return {
      round: encounter.round,
      standing: living.length,
      party: living.filter((c) => c.at).map((c) => c.at!),
      ...(objectiveWard ? { wardStanding: (hpOf(objectiveWard)?.now ?? 0) > 0 } : {}),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter.combatants, encounter.round, objectiveWard, roster.entries]);

  const objectiveVerdict = encounter.objective
    ? judgeObjective(encounter.objective, objectiveFacts)
    : null;

  /*
    The win latches - once, through the ordinary write path, so it lands in
    the log, survives a reload, and un-latches under Undo like anything else.
    Only the win: the header of `engine/objective.ts` argues why a loss never
    does. The toast is for the eye that was on the board, not the flag.
  */
  useEffect(() => {
    const objective = encounter.objective;
    if (!objective || objective.wonAt !== undefined) return;
    if (objectiveVerdict?.state !== 'won') return;
    setEncounter(
      appendLog(
        { ...encounter, objective: { ...objective, wonAt: encounter.round } },
        `Objective: ${objectiveVerdict.line}`,
      ),
    );
    say?.(objectiveVerdict.line);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter, objectiveVerdict]);

  /*
    §90: the delve's instrument panel, all derived - rooms from the fog and
    the monsters' facts, a breath from nobody being awake. `dungeon` is the
    resolved architecture, so a hidden room the party has not found is not
    on the panel either, and finding one grows the total.
  */
  const delveMonsters = useMemo(
    (): DelveMonster[] =>
      encounter.combatants
        .filter((c) => c.kind === 'monster')
        .map((c) => ({
          ...(c.at ? { at: c.at } : {}),
          alive: c.kind === 'monster' && c.hp > 0,
          dormant: c.kind === 'monster' && !!c.dormant,
        })),
    [encounter.combatants],
  );
  const delveRooms = encounter.delve
    ? roomStates(dungeon.rooms, encounter.explored ?? [], delveMonsters)
    : [];

  /*
    The fallen latch - §89's pattern. A character at nought during a running
    delve is recorded once, with the room they were standing in, through the
    ordinary write path: logged, reload-proof, undoable. Healing them back
    up does not erase the record; the chronicle keeps moments, not states.
  */
  useEffect(() => {
    const delve = encounter.delve;
    if (!delve || !isRunning(encounter)) return;
    let next = delve;
    const lines: string[] = [];
    for (const c of encounter.combatants) {
      if (c.kind !== 'character' || (hpOf(c)?.now ?? 0) > 0) continue;
      const name = nameOf(c);
      if (next.fallen.some((f) => f.name === name)) continue;
      const room = c.at ? roomOf(dungeon.rooms, c.at)?.id : undefined;
      next = recordFall(next, {
        name,
        ...(room !== undefined ? { room } : {}),
        round: encounter.round,
      });
      lines.push(`${name} falls${room !== undefined ? ` in room ${room}` : ''}.`);
    }
    if (next === delve) return;
    let enc: EncounterState = { ...encounter, delve: next };
    for (const line of lines) enc = appendLog(enc, line);
    setEncounter(enc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter, dungeon.rooms]);

  /**
   * An exchange of blows, composed onto the given roster and RETURNED.
   *
   * The whole exchange is one roster write - the d20s, the damage dice, the
   * hit points and the log lines all composed before a single `onChange` -
   * because two writes here would each build from this render's roster and
   * the second would silently discard the first, which for a Multiattack
   * would mean a dragon's claws erasing its own bite.
   *
   * Returning rather than writing is what extends that rule past a single
   * gesture: a monster's whole turn is a walk *and* a routine, and those have
   * to reach the store together or the attack lands from the square the
   * monster already left. Everything here reads from the roster it was handed
   * rather than from this render's, so a move composed a moment ago is
   * already true by the time the swing is priced - the cover is computed from
   * where it ended up, not from where it started.
   */
  /* §115: the swing itself lives in `fightStrike.ts` now - every rule an
     attack asks before a die is thrown. What stays here is this render's
     context: the map it is traced across, how dark each square is, and
     whether this table counts high ground. */
  const strikeContext: StrikeContext = {
    sight: sightContext, litAt, houseRules,
    // §204: nobody is asked about anything that is not an `attempt`.
    react: (...about) => asking.current?.react?.(...about) ?? null,
    reacted: (line) => asking.current?.reacted?.(line),
  };
  const strikesInto = (
    updated: Roster,
    who: { name: string; id?: string },
    strikes: Strike[],
    targetRef: Combatant,
    opts?: Parameters<typeof strikeInto>[6],
    // As the write stands: what an earlier swing or a web just did to them counts.
  ) => strikeInto(now(fight, updated), strikeContext, updated, who, strikes, targetRef, opts);

  /** The same exchange, written. Every hand-driven attack comes through here. */
  const resolveStrikes = (
    who: { name: string; id?: string },
    strikes: Strike[],
    target: Combatant,
    opts?: Parameters<typeof strikeInto>[6],
  ) => {
    noteLunge(who.id, target.at);
    onChange(strikesInto(roster, who, strikes, target, opts));
  };

  /**
   * The DM presses the button and the plan happens - walk first, then swing,
   * in ONE write.
   *
   * The composition is the whole point. Two writes here would each build from
   * this render's roster and the second would discard the first, so the
   * monster would attack from the square it had already left. Instead the
   * walk returns a roster, the routine is composed onto *that*, and only then
   * does anything reach the store.
   *
   * The walk is still allowed to refuse - somebody may have moved since the
   * plan was drawn - and a refused walk abandons the whole turn rather than
   * attacking from the wrong place. Better to hand it back to the DM than to
   * do half of something.
   */
  const runPlan = (enemyPlan: TurnPlan, asked?: Asked) => {
    if (!active) return;
    let updated = roster;

    if (enemyPlan.move) {
      const walked = walkInto(
        updated,
        active,
        enemyPlan.move.to,
        // Its own feet, since after a question somebody else may be selected.
        moveWalkPlanFor(fight, sightContext, active, encounter.zones),
        asked,
        enemyPlan,
      );
      if (!walked) return;
      updated = walked;
    }

    // §201: a web or a grip can stop the walk short, and the bite was planned from
    // where it was going. A walk that ends in a fire can end it as well.
    const mover = activeEncounter(updated).combatants.find((c) => c.id === active.id);
    const to = enemyPlan.move?.to;
    const there =
      !to ||
      (mover?.at?.x === to.x && mover.at.y === to.y &&
        (hitPointsOf(mover, updated, maxHpOf)?.now ?? 0) > 0 &&
        !cannotAct(factConditionsOf(now(fight, updated), mover)) &&
        !losesActionInZone(now(fight, updated), mover.id));

    const swing = () => {
      if (!enemyPlan.targetId || !enemyPlan.strikes.length) return;
      const target = activeEncounter(updated).combatants.find((c) => c.id === enemyPlan.targetId);
      // Dropped by the hazard it just walked through, or already gone: the
      // walk still stands, the swing does not.
      if (target && (hitPointsOf(target, updated, maxHpOf)?.now ?? 0) > 0) {
        noteLunge(active.id, target.at);
        updated = strikesInto(
          updated,
          { name: nameOf(active), id: active.id },
          enemyPlan.strikes,
          target,
        );
        updated = updateEncounter(updated, setMonsterTurnSlot(activeEncounter(updated), active.id, 'actionSpent'));
      }
    };

    // §206: the same, and it says and spends what the menu's own casting would.
    const castIt = (cast = enemyPlan.cast) => {
      if (!cast) return;
      const first = activeEncounter(updated).combatants.find((c) => c.id === cast.targetIds[0]);
      const done = castPlanned(fight, updated, active.id, cast, strikeContext, defaultRng);
      if (done) {
        noteLunge(active.id, cast.placed && keyOf(cast.placed.at) !== keyOf(cast.at) ? cast.placed.at : first?.at);
        updated = done;
      }
    };

    const able = () => {
      const still = activeEncounter(updated).combatants.find((c) => c.id === active.id);
      return !!still && (hitPointsOf(still, updated, maxHpOf)?.now ?? 0) > 0 && !cannotAct(factConditionsOf(now(fight, updated), still));
    };
    // §252: a gaze comes first, and what it leaves on them helps the swings.
    if (there && enemyPlan.extra) castIt(enemyPlan.extra);
    if (there && enemyPlan.extra && !able()) {
      setMoveArmed(false);
      onChange(updated);
      return;
    }

    // §246: squeezed first and stabbed after, when it does both. Otherwise the
    // swings come first, and a slot is kept if they were enough.
    // §258: and a bite that needs the claws' grip waits to see if it has one.
    const first = enemyPlan.cast?.holds && !enemyPlan.cast.after;
    if (there && !first) swing();
    if (there && able()) castIt();
    if (there && first && able()) swing();

    if (enemyPlan.tear) updated = tearFree(fight, updated, active);
    else if (!enemyPlan.move && !enemyPlan.strikes.length && !enemyPlan.cast && !enemyPlan.extra) {
      updated = updateEncounter(
        updated,
        appendLog(activeEncounter(updated), `${nameOf(active)} holds.`),
      );
    }

    setMoveArmed(false);
    onChange(updated);
  };

  const resolveAim = (target: Combatant) => {
    if (tool?.kind !== 'aim') return;
    const aim = tool;
    attempt((now) => now.aimAt(target, aim));
  };
  /** Its strikes with what its stat block adds to them, such as who a stomp is for. */
  const ridden = (id: string | undefined, strikes: Strike[]) => {
    const up = encounter.combatants.find((c) => c.id === id);
    const block = up?.kind === 'monster' ? byId.get(up.monsterId) : undefined;
    return block ? strikes.map((s) => withRider(block, s)) : strikes;
  };

  const aimAt = (target: Combatant, tool: Extract<Tool, { kind: 'aim' }>) => {
    const [first, ...rest] = tool.strikes;
    const now = tool.oneByOne ? [first] : tool.strikes;
    let empowered = false;
    const who = { name: tool.attacker, id: tool.attackerId };
    // §258: nobody it may be used on, so the log says why and nothing is spent.
    if (ridden(who.id, now).every((s) => refusal(fight, target, who.id, s))) {
      onChange(strikesInto(roster, who, now, target));
      return;
    }
    const { monsterCost } = tool;
    noteLunge(who.id, target.at);
    let next = strikesInto(roster, who, now, target, { onEvocation: () => { empowered = true; } });
    if (monsterCost && who.id) {
      let enc = setMonsterTurnSlot(activeEncounter(next), who.id, monsterCost.slot);
      if (monsterCost.ability) enc = spendMonsterAbilityUse(enc, who.id, monsterCost.ability);
      next = updateEncounter(next, enc);
    }
    onChange(next);
    const swinger = activeEncounter(next).combatants.find((c) => c.id === who.id);
    // Rays already loosed still fly. A thug burned down by a rebuke has no second mace.
    const fell = tool.routine && swinger && (hitPointsOf(swinger, next, maxHpOf)?.now ?? 0) <= 0;
    const remaining = empowered ? rest.map((strike) => ({ ...strike, evocationBonus: undefined })) : rest;
    // §197: the remaining swings belong to the same action.
    setTool(tool.oneByOne && rest.length && !fell ? { ...tool, strikes: remaining, monsterCost: undefined } : null);
  };

  /**
   * §166: a casting off either menu, put in hand.
   *
   * A spell that rolls to hit is an aim like any other. Everything else waits
   * as a cast; where its ground starts at the caster it is pointed from their
   * square already, and a burst around them needs no pointing at all.
   */
  const armCast = (caster: Combatant, casting: Casting) => {
    putDownTools();
    const { effect, area } = casting;
    if (effect.kind === 'strikes') {
      setAim({
        attacker: nameOf(caster),
        attackerId: caster.id,
        strikes: effect.strikes,
        oneByOne: effect.strikes.length > 1,
      });
      return;
    }
    const from = area?.self ? (caster.at ?? null) : null;
    const around = from && area?.shape === 'sphere' ? { at: from, angle: 0 } : null;
    setTool({
      kind: 'cast',
      caster: nameOf(caster),
      casterId: caster.id,
      casting: { ...casting, effect },
      from,
      placed: around,
      chosen: around && !casting.guardians ? inGround(casting, caster.id, around) : [],
    });
  };

  /**
   * §205: a character's spell off the menu: paid for, answered by whoever would
   * counter it, and only then put in hand to be aimed.
   */
  const casts = (id: string, spell: Spell, pay: Payment | null) => {
    const caster = encounter.combatants.find((c) => c.id === id);
    const entry = caster?.kind === 'character' && roster.entries.find((e) => e.id === caster.rosterId);
    const ctx = entry && derived.get(entry.id)?.ctx;
    if (!caster || !entry || !ctx) return;
    const paid = payForCast(ctx, entry.play, spell, pay);
    const said = updateEncounter(roster, appendLog(encounter, `${nameOf(caster)} ${paid.log}`));
    const { roster: next, stopped } = counters(
      fight, updatePlay(said, entry.id, paid.play), { caster, spell, level: pay?.level ?? 0, finishing: isFinishing(entry.play, spell) }, strikeContext, defaultRng,
    );
    if (stopped) {
      const { play } = next.entries.find((e) => e.id === entry.id)!;
      onChange(updatePlay(next, entry.id, wastedCast(entry.play, paid.play, spell, stopped === '2024', play)));
      return;
    }
    const casting = castingOf(ctx, entry.play, spell, pay?.level ?? spell.level);
    if (casting) armCast(caster, casting);
    onChange(next);
  };

  /** §205: and a monster's, off its own list and out of its own uses. */
  const monsterCasts = (id: string, abilityName: string, spellId: string, slot: MonsterTurnSlot) => {
    const caster = encounter.combatants.find((c) => c.id === id);
    const cast = caster && payMonsterCast(fight, roster, { id, ability: abilityName, spellId, slot }, strikeContext, defaultRng);
    if (!cast) return;
    if (cast.casting) armCast(caster, cast.casting);
    onChange(cast.roster);
  };

  /** Hit points left, or a character on the floor - who a fireball still burns. */
  const canBeHurt = (c: Combatant) => (hpOf(c)?.now ?? 0) > 0 || c.kind === 'character';

  const isUndead = (c: Combatant) => c.kind === 'monster' && /undead/i.test(byId.get(c.monsterId)?.type ?? '');

  /** Who is standing in it, as a first answer the DM can edit. */
  const inGround = ({ area, excludesUndead }: Casting, casterId: string, placed: Placed): string[] =>
    area
      ? caughtIn(sightContext, area, placed, casterId, encounter.combatants.filter(canBeHurt))
        .filter((c) => !excludesUndead || !isUndead(c))
        .map((c) => c.id)
      : [];

  /** Put its ground down, or move it: the click is where, or which way. */
  const placeCast = (at: Square) => {
    if (tool?.kind !== 'cast' || !tool.casting.area) return;
    const { area } = tool.casting;
    if (tool.casting.guardians) return;
    if (tool.casting.range && !area.self) {
      const from = encounter.combatants.find((c) => c.id === tool.casterId)?.at;
      if (from && (distanceBetween(from, at) > tool.casting.range || !clearLine(sightContext, from, at))) return;
    }
    const caster = encounter.combatants.find((c) => c.id === tool.casterId);
    if (area.empty && (!caster || noStep(fight, strikeContext, caster, at))) return;
    const aimed = ZONE_SHAPES.find((s) => s.shape === area.shape)?.aimed;
    if (aimed && (!tool.from || (tool.placed && !area.self))) {
      setTool({ ...tool, from: at, placed: null, chosen: [] });
      return;
    }
    // Pointing a cone at its own origin points it nowhere.
    if (aimed && tool.from!.x === at.x && tool.from!.y === at.y) return;
    const placed = aimed
      ? { at: tool.from!, angle: Math.atan2(at.y - tool.from!.y, at.x - tool.from!.x) }
      : { at, angle: 0 };
    setTool({ ...tool, placed, chosen: inGround(tool.casting, tool.casterId, placed), spared: [] });
  };

  /** How many creatures this one may be pointed at. */
  const castLimit = (() => {
    if (tool?.kind !== 'cast') return 0;
    const { effect, area } = tool.casting;
    if (effect.kind === 'heal') return effect.targets;
    if (effect.kind === 'hp') return area || effect.rule.word === 'divine' ? Infinity : 1;
    if (effect.kind !== 'save') return 1;
    return area ? Infinity : (effect.limit ?? (effect.many ? Infinity : 1));
  })();

  /** Cover from where it bursts, or from the caster when it is pointed at somebody. */
  const castCover = (at: Square, cast = tool): Cover => {
    if (cast?.kind !== 'cast') return 'none';
    const from = cast.placed?.at ?? encounter.combatants.find((c) => c.id === cast.casterId)?.at;
    return from ? lineOfSight(sightContext, from, at).cover : 'none';
  };

  const landCast = (ids: string[]) => {
    if (tool?.kind !== 'cast') return;
    const cast = tool;
    attempt((now) => now.castOn(ids, cast));
  };
  const castOn = (ids: string[], tool: Extract<Tool, { kind: 'cast' }>) => {
    const { effect, label, spell } = tool.casting;
    const by = { name: tool.caster, id: tool.casterId };
    const spared = tool.spared?.filter((id) => ids.includes(id));
    if (effect.kind === 'zone') {
      if (!tool.placed) return;
      const placed = layCast(fight, roster, by.id, label, effect, tool.placed, ids, defaultRng, undefined, strikeContext);
      onChange(rebukes(fight, roster, placed, by.id, strikeContext, defaultRng));
    } else {
      // §214: a later dart at the same one asks nothing again.
      const again = ids.every((id) => tool.asked?.includes(id));
      const landed = tool.casting.guardians
        ? placeGuardians(roster, by.id, tool.casting, ids)
        : arrive(fight, roster, {
          by, label, effect, spell, coverAt: (at) => castCover(at, tool), spared,
          ...(again ? {} : { asks: strikeContext }),
        }, ids);
      onChange(again ? landed : rebukes(fight, roster, landed, by.id, strikeContext, defaultRng));
    }
    setTool(
      effect.kind === 'sure' && effect.times > 1
        ? { ...tool, asked: [...(tool.asked ?? []), ...ids], casting: { ...tool.casting, effect: { ...effect, rolls: effect.laterRolls ?? effect.rolls, times: effect.times - 1 } } }
        : null,
    );
  };

  /** Somebody pointed at: the whole answer for one target, a tick for several. */
  const pickForCast = (id: string) => {
    if (tool?.kind !== 'cast' || tool.casting.effect.kind === 'zone' || !castTargets.some((t) => t.id === id)) return;
    if (castLimit === 1) {
      landCast([id]);
      return;
    }
    const without = tool.chosen.filter((x) => x !== id);
    if (without.length === tool.chosen.length && without.length >= castLimit) return;
    setTool({
      ...tool, chosen: without.length < tool.chosen.length ? without : [...without, id],
      spared: tool.spared?.filter((spared) => spared !== id),
    });
  };

  /*
    A hazard zone bites somebody: the dice rolled for real, the save with
    their real bonus, the damage into whichever store owns their hit points,
    the log saying all of it - composed onto the given roster and RETURNED,
    not written, so a walk through two zones plus the movement charge itself
    still land in one onChange. This is the machinery that makes a wall of
    fire different from a drawing of one.
  */
  const biteZone = (
    updated: Roster,
    combatantId: string,
    zone: Zone,
    how: 'walks into' | 'ends their turn in' | 'is caught by',
  ) => zoneBite(fight, updated, combatantId, zone, how);

  /**
   * Ground that mends rather than bites: rolled and applied like a bite, with
   * the sign turned round. Returns the roster so it composes with everything
   * else a turn's end settles.
   */
  const healFromZone = (updated: Roster, combatantId: string, dice: string) =>
    zoneHeal(fight, updated, combatantId, dice);

  /**
   * Put an area down, and let the ground answer.
   *
   * Section 23 made a wall of fire different from a drawing of one; this makes
   * it different from a wall of fire in an empty room. `placeZone` decides what
   * the surfaces do to each other - the grease catches, the web burns off, the
   * lake conducts - and hands back the new ground, the lines to say, and any
   * jolt that has to bite right now.
   *
   * All of it composes into ONE write. A reaction that damaged three people
   * across three `onChange` calls would have two of them build from a roster
   * that no longer existed, and the last one would win.
   */
  const dropZone = (incoming: Zone) => onChange(zoneDrop(fight, roster, incoming));

  /** Spend it, composed onto the given roster rather than written. */
  const spendReactionOf = (target: Roster, c: Combatant) => strikeSpendReaction(target, c);

  /** Everything they can swing, either side of the table, for the questions
      that are about reach rather than about choosing. */
  const allStrikesFor = (c: Combatant) => strikeAllFor(fight, c, strikesFor);

  /**
   * The one attack they get for reacting.
   *
   * One, and melee - an opportunity attack is a single melee attack, never a
   * Multiattack, and a dragon reacting with its whole routine would be the
   * biggest damage bug this app could ship. A character takes their main hand,
   * which is the first line the sheet lists.
   */
  const opportunitySwing = (c: Combatant, target?: Combatant, on = roster) =>
    strikeOpportunity({ ...fight, roster: on, encounter: activeEncounter(on) }, c, strikesFor, target);

  /**
   * Whether one combatant can see another, for the rules that ask.
   *
   * The same `lineOfSight` the cover calculation uses, so "in sight" means one
   * thing across the whole app. Somebody off the map is not visible, which is
   * the safe answer: it leaves a rule unapplied rather than applying it wrong.
   */
  /**
   * Whether the light lets this creature make out that square.
   *
   * Only the light half: line of sight is `canSeeFrom`'s business and the
   * two are asked separately because they fail for different reasons and a
   * DM wants to know which. True when the creature is off the map, so a
   * missing position leaves the rule unapplied rather than applying it in
   * the harshest direction.
   */
  /**
   * Whether this square is inside a Silence, §64.
   *
   * Its own question rather than part of the zone damage sweep, because it
   * changes what a caster may *choose* rather than what happens to them - and
   * it is asked of a square rather than of a turn.
   */
  const silencedAt = (at: Square) => sightSilencedAt(encounter, at);



  /**
   * A shove, a trip or a grapple: one contested roll, and whatever follows.
   *
   * Section 23 ruled shoving and grappling out as rulings richer than a grid
   * should model. That was wrong about shoving for a reason the register did
   * not account for - **this map has height**, and a ledge nobody can be
   * pushed off is scenery - and §26.2 took it back. §39 took grappling back
   * too, for reasons `engine/grapple.ts` sets out: the ongoing state it needs
   * has existed since conditions grew a source, and the speed it zeroes has
   * existed since movement became a budget.
   *
   * All three modes share this function because they share the contest, the
   * reach, the size rule and the cost. Only the last step differs.
   *
   * Everything composes into ONE write - the contest, the move, the fall, the
   * damage, the condition, the log. A push that damaged somebody across two
   * `onChange` calls would have the second build from a roster the first had
   * already replaced.
   */
  const resolveGrab = (targetId: string) => {
    if (tool?.kind !== 'grab') return;
    const { byId, mode } = tool;
    setGrab(null);
    const { roster: next, events } = grappleResolve(
      fight,
      roster,
      byId,
      targetId,
      mode,
      sightContext,
    );
    if (next === roster && !events.length) return;
    playFightEvents(events);
    onChange(next);
  };




  /** Let go: the condition off and the source cleared, so nothing is left
      pointing at a grappler who is no longer holding anybody. */
  const letGo = (updated: Roster, id: string) => grappleLetGo(updated, id);

  /**
   * The Escape action: their better of Athletics and Acrobatics against the
   * grappler's Athletics.
   *
   * The action is spent either way, because trying is what costs - and a table
   * that could re-roll a failed escape for free would never fail one.
   */
  const escapeGrapple = (c: Combatant) => {
    if (!grapplerOf(c)) return;
    onChange(grappleEscape(fight, roster, c));
  };

  /** §208: the way out of a web, on their own turn, for either menu. */
  const snareFor = (c: Combatant) => {
    const held = !isRunning(encounter) || c.id === active?.id ? snareOn(fight, c) : undefined;
    return held && { label: held.label, act: () => onChange(tearFree(fight, roster, c)) };
  };

  /** §209: the webs they could take a blade to, their own or a friend's, and
      §210: the fires they could put out, and §231: whoever they could keep from dying. */
  const freesFor = (c: Combatant) => {
    if (isRunning(encounter) && c.id !== active?.id) return [];
    return [
      ...cutsFor(fight, c, strikeContext).cuts.map((cut) => ({
          label: cut.held.id === c.id ? `Cut the ${cut.web.label}` : `Cut ${nameOf(cut.held)} out of the ${cut.web.label}`,
          hint: 'One swing at the web itself, with whatever does most to it',
          act: () => onChange(cutWeb(fight, roster, c, cut, strikeContext)),
        })),
      ...burnsFor(fight, c, strikeContext).map((burn) => ({
        label: `${burn.spell!.spell.name} at the ${burn.web.label}${burn.held.id === c.id ? '' : ` on ${nameOf(burn.held)}`}`,
        hint: 'A cantrip at the web itself, and it does not hurt whoever is in it',
        act: () => onChange(cutWeb(fight, roster, c, burn, strikeContext)),
      })),
      ...firesBy(fight, c).map(({ held, fire }) => ({
        label: held.id === c.id ? 'Put out the fire' : `Put out the fire on ${nameOf(held)}`,
        hint: fire.douse === 'prone' ? 'An action, and it leaves them prone' : 'An action, and no roll',
        act: () => onChange(douse(fight, roster, c, fire)),
      })),
      ...steadiesFor(fight, c, sightContext).map((one) => ({
        label: `Steady ${nameOf(one.held)}`,
        hint: one.way === 'spell' ? 'Spare the Dying, and no roll' : one.way === 'kit' ? "The healer's kit, and no roll" : 'An action, and Medicine against DC 10',
        act: () => onChange(steady(fight, roster, c, one)),
      })),
      ...hasteOffers(fight, c).map((deed) => ({
        label: deed.label,
        hint: 'The action Haste gives, once a turn',
        act: () => onChange(hasten(fight, c, deed.id, defaultRng)),
      })),
    ];
  };

  /**
   * Getting up off the floor, which costs feet rather than an action.
   *
   * §65. "Standing up costs an amount of movement equal to half your speed…
   * You can't stand up if you don't have enough movement left or if your
   * speed is 0." Both halves are enforced here: the cost is charged against
   * the same budget a step is, and the command is not offered at all when the
   * budget will not cover it - which is what makes a Trip worth an action,
   * since before this a prone character stood up for free and the condition
   * cost them nothing but a round of bad rolls.
   *
   * Monsters pay it too, from the `moved` on their combatant, because a
   * stat block has a speed and the rule is about speed rather than about
   * being a character.
   */
  const standUpFrom = (c: Combatant) => {
    const next = grappleStandUp(fight, roster, c);
    if (next) onChange(next);
  };

  /** Letting go, which the SRD makes free: no roll, no action, no argument. */
  const releaseGrapple = (c: Combatant) => {
    const next = grappleRelease(fight, roster, c);
    if (next) onChange(next);
  };

  /*
    Roll Stealth and hide, from either home: the row's Hide button or the
    command menu's Hide entry. The real bonus from whichever side owns it -
    the stat block's Stealth skill, or the sheet's.
  */
  const rollHide = (combatant: Combatant, spendAction = false, slot: MonsterTurnSlot = 'actionSpent') => {
    const next = grappleRollHide(fight, roster, combatant, spendAction);
    onChange(combatant.kind === 'monster'
      ? updateEncounter(next, setMonsterTurnSlot(activeEncounter(next), combatant.id, slot))
      : next);
  };

  /** A click on somebody in the strip or the order: target when aiming, select otherwise. */
  const choose = (id: string) => {
    const combatant = encounter.combatants.find((c) => c.id === id);
    if (tool?.kind === 'aim' && combatant) {
      resolveAim(combatant);
      return;
    }
    if (tool?.kind === 'cast') {
      pickForCast(id);
      return;
    }
    setSelectedId(id);
  };

  /** A character's main-hand attack routine, in the shape the aim flow eats -
      the same payload the command menu's vs… button builds. */
  const strikesFor = (combatant: Combatant): Strike[] => {
    if (combatant.kind !== 'character') return [];
    const ctx = derived.get(combatant.rosterId)?.ctx;
    const play = roster.entries.find((e) => e.id === combatant.rosterId)?.play;
    if (!ctx || !play) return [];
    return ctx.attacks.filter((line) => line.hand !== 'off').map((line) => strikeFor(ctx, play, line));
  };

  /*
    A click on a token. During a character's turn, clicking a living, seen
    monster IS the attack - "I hit the goblin" in one gesture, resolved
    through the same dice, cover and fog rules the aim chips use, spending
    the action with it. Everything else falls through to the old law: an
    armed aim resolves on whoever was clicked, and otherwise the click
    selects, showing their panel in the rail. Scoped to the MAP on purpose -
    the strip and the order rows still merely select, because inspecting a
    goblin from the rail must never be an assault.
  */
  /**
   * §85: what the cursor is standing on, said in words.
   *
   * This is the payoff §79 could not have. A canvas cannot name anything to a
   * screen reader and the SVG board names its tokens but not its ground, so
   * "what is on square 12, 7" was a question only a sighted mouse user could
   * ask. One sentence answers it in both views, because it is built from the
   * **encounter** rather than from either renderer - the same reason §66.1
   * put one projection behind both.
   *
   * Row and column are counted from one. The grid is a thing on a table being
   * read aloud, not an array index.
   */
  const leadsTo = (at: Square): string | null => {
    const ends = stairsFrom(dungeon.flights, at).map((end) => storeyOf(end) + 1);
    const way = ways.find((one) => one.at && keyOf(one.at) === keyOf(at) && (!partyVisible || encounter.explored?.includes(keyOf(at)) || partyVisible.has(keyOf(at))));
    if (way) return `the way to ${way.to.name}`;
    return ends.length ? `stairs to floor ${ends.sort().join(' and floor ')}` : null;
  };
  const cursorSays = ((): string => {
    if (!boardAt) return '';
    const on = storeyOf(boardAt);
    const where = `Row ${boardAt.y + 1}, column ${boardAt.x - on * STOREY + 1}${on ? `, floor ${on + 1}` : ''}`;
    const standing = encounter.combatants.find(
      (c) => c.at && c.at.x === boardAt.x && c.at.y === boardAt.y,
    );
    if (standing) {
      const hp = hpOf(standing);
      return `${where} — ${nameOf(standing)}${hp ? `, ${hp.now} of ${hp.max} hit points` : ''}`;
    }
    const ground = TERRAIN_BY_KIND[(encounter.terrain ?? {})[keyOf(boardAt)]]?.label;
    const up = elevationAt(encounter.elevation ?? {}, boardAt);
    return `${where} — ${leadsTo(boardAt) ?? ground ?? 'open ground'}${
      up ? `, ${up > 0 ? 'raised' : 'sunken'} ${Math.abs(up)}` : ''
    }`;
  })();

  /*
    The one answer to "may the active character swing at this monster right
    now" - §22.6's click takes it, and §92's Run it takes the same one, so a
    queued plan can never do what a click could not.
  */
  const maySwingAt = (target: Combatant | undefined): target is Combatant =>
    mayTarget(fight, partyVisible, target) &&
    active?.kind === 'character' &&
    // A spent action means the click is inspection, not a free second swing.
    maySwing(roster.entries.find((e) => e.id === active.rosterId)?.play.turn ?? emptyTurn());

  const tokenClick = (id: string) => {
    // An armed shove takes the click before anything else: the tool in hand
    // is the tool that answers, same as an armed aim.
    if (tool?.kind === 'grab') {
      resolveGrab(id);
      return;
    }
    const target = encounter.combatants.find((c) => c.id === id);
    // On the map a click is a place first: a fireball is aimed at the ground
    // the goblin stands on. Without an area there is only the goblin.
    if (tool?.kind === 'cast' && tool.casting.area && target?.at) {
      placeCast(target.at);
      return;
    }
    /*
      §137: the three that took the click before this one, named rather than
      collapsed to `!tool` - a light or the mark brush in hand does not stop
      a token click from being an attack, which is how it behaves today.
    */
    if (
      target &&
      tool?.kind !== 'aim' &&
      tool?.kind !== 'cast' &&
      tool?.kind !== 'zone' &&
      tool?.kind !== 'walk' &&
      maySwingAt(target)
    ) {
      const strikes = strikesFor(active!);
      if (strikes.length) {
        const who = { name: nameOf(active!), id: active!.id };
        attempt((now) => now.resolveStrikes(who, strikes, target, { spendAction: true }));
        return;
      }
    }
    choose(id);
  };

  /*
    X-COM's answer to "who can I hit": every live target with the odds the
    dice will actually face - each strike's bonus against their AC, cover
    folded in exactly as resolveAim will charge it. Enemies of the attacker
    sort first, best shot at the front, because a DM aiming a goblin's
    scimitar is rarely aiming it at another goblin.
  */
  const aimTargets = useMemo(() => {
    if (tool?.kind !== 'aim') return [];
    const aim = tool;
    const attacker = aim.attackerId
      ? encounter.combatants.find((c) => c.id === aim.attackerId)
      : undefined;
    const block = attacker?.kind === 'monster' ? byId.get(attacker.monsterId) : undefined;
    const aimed = block ? aim.strikes.map((s) => withRider(block, s)) : [];
    const out = encounter.combatants
      .filter((c) => c.id !== aim.attackerId && !(aim.attackerId && sealedOff(fight, aim.attackerId, c.id)))
      .map((c) => {
        const hp = hpOf(c);
        if (!hp || hp.now === 0) return null;
        // §258: nor is anybody offered to a stomp who is still on their feet.
        if (aimed.length && aimed.every((s) => refusal(fight, c, aim.attackerId, s))) return null;
        // A character cannot aim at what the party cannot see. A monster
        // suffers no such veil - the fog is the party's, not the world's.
        if (
          partyVisible &&
          attacker?.kind === 'character' &&
          c.kind === 'monster' &&
          (!c.at || !partyVisible.has(keyOf(c.at)) || c.hidden)
        ) {
          return null;
        }
        const ac = acOf(fight, c);
        if (ac === undefined) return null;
        const los = attacker?.at && c.at ? lineOfSight(sightContext, attacker.at, c.at) : null;
        const cover: Cover = los?.cover ?? 'none';
        const effectiveAc = ac + COVER_AC[cover];
        /*
          The same bonus the dice will get, or the percentage under the
          crosshair is a promise the roll does not keep. Since §42 that is +2
          or +5, because the grid can tell a pillar from a corner.
        */
        const uphill =
          attacker?.at && c.at ? heightAdvantage(encounter.elevation ?? {}, attacker.at, c.at) : 0;
        const uphillBonus = highGroundBonus(houseRules, uphill);
        const swing = swingWorth(swingsOn(encounter, attacker?.id));
        const chance = aim.strikes.length
          ? aim.strikes.reduce(
              (sum, s) => sum + hitChance(s.toHit + uphillBonus + swing, effectiveAc),
              0,
            ) / aim.strikes.length
          : 0;
        // Hit-weighted average damage across the whole routine - the number
        // X-COM prints under the percentage.
        const expected = aim.strikes.reduce((sum, s) => {
          const average = s.damage.reduce((n, d) => {
            const parsed = parseNotation(d.dice);
            return n + (parsed ? expectedTotal(parsed) : 0);
          }, 0);
          return sum + hitChance(s.toHit + swing, effectiveAc) * average;
        }, 0);
        /*
          Rulings the map can see coming, noted rather than applied: the
          optional flanking rule when an ally stands opposite, and steps of
          high ground. The DM makes the call; the chip just points.
        */
        const allies = attacker
          ? encounter.combatants
              .filter(
                (ally) =>
                  ally.kind === attacker.kind &&
                  ally.id !== attacker.id &&
                  ally.at &&
                  (hpOf(ally)?.now ?? 0) > 0,
              )
              .map((ally) => ally.at!)
          : [];
        const isFlanking =
          !!attacker?.at && !!c.at && c.kind !== attacker.kind && flanked(attacker.at, c.at, allies);
        const high =
          attacker?.at && c.at
            ? heightAdvantage(encounter.elevation ?? {}, attacker.at, c.at)
            : 0;
        return {
          id: c.id,
          name: nameOf(c),
          foe: attacker ? c.kind !== attacker.kind : true,
          chance,
          expected,
          cover,
          blocked: los ? !los.visible : false,
          flanking: isFlanking,
          high: Math.max(0, high),
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null);
    return out.sort((a, b) => (a.foe !== b.foe ? (a.foe ? -1 : 1) : b.chance - a.chance));
    // hpOf/nameOf are stable per render and derive from the same stores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, encounter.combatants, sightContext, roster.entries, partyVisible]);

  /**
   * The same list for a cast: who it may land on, and what the dice think.
   * A heal is for your own side, so it lists them first.
   */
  const castTargets = (() => {
    if (tool?.kind !== 'cast') return [];
    const { effect, spell } = tool.casting;
    if (effect.kind === 'zone') return [];
    const caster = encounter.combatants.find((c) => c.id === tool.casterId);
    const mends = helps(effect);
    return encounter.combatants
      .flatMap((c) => {
        const hp = hpOf(c);
        if (!hp || !canBeHurt(c)) return [];
        if (caster && sealedOff(fight, caster.id, c.id)) return [];
        if (tool.casting.excludesUndead && isUndead(c)) return [];
        const hidden = !!caster?.at && !!c.at && !clearLine(sightContext, caster.at, c.at);
        if (!tool.casting.area && tool.casting.range &&
            (hidden || (caster?.at && c.at && distanceBetween(caster.at, c.at) > tool.casting.range))) return [];
        if (tool.casting.guardians && c.id === tool.casterId) return [];
        // §258: as an aim leaves them off, when it is for one of them.
        if (effect.kind === 'save' && !tool.casting.area && lacks(fight, c, tool.casterId, effect.wants)) return [];
        if (effect.kind === 'mark' &&
            (!caster || c.id === caster.id || hidden || !inMarkRange(caster, c) ||
              (effect.move && encounter.marks?.some((mark) => mark.by === caster.id && mark.on === c.id)))) return [];
        // Three failed saves is past what healing answers.
        if (c.kind === 'character') {
          const failures = roster.entries.find((e) => e.id === c.rosterId)?.play.deathSaves.failures;
          if ((failures ?? 0) >= 3) return [];
        }
        // The party's fog, as an aim has it - but not over ground: a
        // fireball burns what nobody has seen, so a caught one is listed.
        if (
          partyVisible &&
          caster?.kind === 'character' &&
          c.kind === 'monster' &&
          (!c.at || !partyVisible.has(keyOf(c.at)) || c.hidden) &&
          !tool.chosen.includes(c.id)
        ) {
          return [];
        }
        const odds =
          effect.kind === 'save'
            ? oddsAgainst(fight, roster, c, { effect, spell, coverAt: (at) => castCover(at), by: caster?.id, foe: caster ? c.kind !== caster.kind : false })
            : null;
        return [
          {
            id: c.id,
            name: nameOf(c),
            foe: caster ? c.kind !== caster.kind : true,
            hp,
            chosen: tool.chosen.includes(c.id),
            // Why it passes them by, or else how likely it is to land.
            spared: typeof odds === 'string' ? odds : undefined,
            ...(odds && typeof odds !== 'string' && effect.kind === 'save'
              ? effect.noSave ? { fail: undefined, notes: [] } : { fail: failChanceOf(odds, effect.dc), notes: odds.notes }
              : { fail: undefined, notes: [] }),
          },
        ];
      })
      .sort((a, b) => (a.foe === b.foe ? 0 : a.foe === mends ? 1 : -1));
  })();

  /** `DEX save DC 15 · 8d6 fire`, for the banner. */
  const castLine = (() => {
    if (tool?.kind !== 'cast') return '';
    const { effect } = tool.casting;
    if (effect.kind === 'heal') return `${effect.dice} back`;
    if (effect.kind === 'zone') return 'lays' in effect ? `${effect.feet} ft` : `${effect.rule.ability.toUpperCase()} save DC ${effect.dc}`;
    if (effect.kind === 'hp') return 'dice' in effect.rule ? `${effect.rule.dice} hit point pool`
      : effect.rule.word === 'divine' ? `CHA save DC ${effect.rule.dc}` : 'current hit points';
    if (effect.kind === 'mark') return effect.move ? 'Move the mark' : 'Mark a creature';
    const does = effect.rolls.map((r) => `${r.dice} ${r.type}`);
    if (effect.kind !== 'save') return does.join(' + ');
    // §213: some of them put on no condition, only what they take away.
    if (effect.inflicts?.conditions.length) does.push(listed(effect.inflicts.conditions));
    if (effect.inflicts) does.push(...hampersOf(effect.inflicts));
    if (effect.push) does.push(`pushed ${effect.push} ft`);
    if (effect.inflicts?.boon) return does.join(' + ');
    if (effect.noSave) return `no save · ${does.join(' + ')}`;
    return `${effect.ability.toUpperCase()} save DC ${effect.dc} · ${does.join(' + ')}`;
  })();

  /**
   * The group save: everyone still standing rolls with their real bonus.
   *
   * A monster's comes from its stat block - the proficient ones from `saves`,
   * the rest from the bare ability modifier. A character's is the same sum
   * their sheet prints: modifier, proficiency if their class grants that save,
   * item bonuses. Rolling *for* the characters is what a DM tool does when the
   * players are not in the room, which is most of what balancing prep is.
   */
  /** A combatant's real saving-throw bonus - the stat block's or the sheet's. */
  const saveBonusFor = (c: Combatant, ability: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha') =>
    factSaveBonusFor(fight, c, ability);

  const rollGroupSaves = (saveForm: SaveCall) => {
    const ability = saveForm.ability as 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
    const results = encounter.combatants
      .map((c) => {
        const hp = hpOf(c);
        if (!hp || hp.now === 0) return null;
        const odds = saveOddsFor(fight, roster, c, ability, { spell: saveForm.spell });
        if (!odds) return null;
        const { total, pass } = rollSave(odds, ability, saveForm.dc, defaultRng);
        return { id: c.id, name: nameOf(c), bonus: odds.bonus, total, pass, notes: odds.notes, evasion: odds.evasion };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    setSaveResults(results);
    setEncounter(
      appendLog(
        encounter,
        `DC ${saveForm.dc} ${ability.toUpperCase()} save: ${
          results.filter((r) => r.pass).map((r) => r.name).join(', ') || 'nobody'
        } passed; ${
          results.filter((r) => !r.pass).map((r) => r.name).join(', ') || 'nobody'
        } failed.`,
      ),
    );
  };

  /** Full to the failed, half to the passed - a fireball, in one write. */
  const applySaveDamage = (saveForm: SaveCall) => {
    const amount = Math.max(0, Math.round(Number(saveForm.damage) || 0));
    if (!amount || !saveResults) return;

    let updated = roster;
    const said: string[] = [];
    for (const result of saveResults) {
      const share = Math.floor(amount * shareTaken(result.evasion, result.pass, saveForm.half));
      const target = activeEncounter(updated).combatants.find((c) => c.id === result.id);
      if (!target) continue;
      // §185: with a type said, what they resist counts, after the save.
      const { dealt, notes } = saveForm.type
        ? applyDefences(share, { type: saveForm.type, magical: saveForm.spell, spell: saveForm.spell }, defencesOf(fight, target))
        : { dealt: share, notes: [] };
      if (notes.length) said.push(`${result.name} — ${notes.join('; ')}${dealt === share ? '' : `: ${share} → ${dealt}`}.`);
      // No single hand behind it, so no dealer, but every point taken and
      // every knockdown counts.
      updated = landDamage(fight, updated, target, dealt, undefined, defaultRng);
    }
    const enc = appendLog(
      said.reduce(appendLog, activeEncounter(updated)),
      `${amount} ${saveForm.type ? `${saveForm.type} ` : ''}damage applied${saveForm.half ? ', half on a pass' : ' to the failed'}.`,
    );
    onChange(updateEncounter(updated, enc));
    setSaveResults(null);
  };

  /**
   * Next turn, and the action economy of whoever it now is.
   *
   * Both writes go through one `onChange`, because two calls would each build
   * from the roster this render was given and the second would discard the
   * first - the classic stale-closure bug, and here it would silently lose the
   * turn advance every time a character came up.
   */
  /**
   * On to the next turn. `how` is for the two ways a turn is given up rather
   * than ended: whoever is up delays, or leaves the fight. Nothing they were
   * due at the end of it falls due, and whoever is up instead gets a proper
   * start to theirs.
   */
  const advance = (how?: 'delay' | 'leave') => {
    // §260: what a turn's end or start does to somebody may be answered, so it waits like a swing.
    if (asking.current) turnOver(how);
    else attempt((now) => now.turnOver(how));
  };
  const turnOver = (how?: 'delay' | 'leave') => {
    // Nobody left to let past: it is still their turn.
    if (how === 'delay' && active && !passTurn(encounter, active.id).began) return;
    /*
      The ending turn settles its debts first: a wall of fire bites whoever
      ends a turn standing in it, composed into the same write as the turn
      advance - a second onChange here would erase the advance itself.
    */
    let base = roster;
    if (!how && isRunning(encounter) && active?.at) {
      for (const zone of (encounter.zones ?? []).filter(bitesOnEndTurn)) {
        if (!zoneReaches(zone, sideOf(active.kind))) continue;
        if (inZone(zone, active.at)) base = biteZone(base, active.id, zone, 'ends their turn in');
      }
      /*
        And the ground that heals rather than bites, on the same beat: a turn
        ended inside a helpful area is worth something, composed into the same
        write as everything else the turn's end settles.
      */
      const under = grantsUnder(encounter.zones, active.at, sideOf(active.kind));
      for (const dice of under.heals) base = healFromZone(base, active.id, dice);
      base = guardiansAtEdge(fight, base, active.id, 'end', defaultRng, strikeContext);
    }
    // And the spells on them get their save, the ones that run out run out.
    // Settled first, so ground that has just woken a sleeper does not leave
    // them saving against the sleep.
    if (!how && isRunning(encounter) && active) base = spellZoneEdge(fight, base, active.id, 'end');
    base = settleAfflictions(fight, roster, base, defaultRng);
    const settled = base;
    if (!how && isRunning(encounter) && active) {
      base = rageEdge(fight, turnEdge(fight, base, active.id, 'end', defaultRng, sightContext), active.id);
      base = rebukesAtEdge(fight, roster, base, strikeContext, defaultRng);
    }
    // §202: stamped with the turn it happened in, not the one opening.
    base = settleMarks(fight, base);
    let encNow = activeEncounter(base);

    /*
      The ambush, decided once, at the moment the fight starts.

      Everything this needs has existed since §19.3 - a hidden combatant
      carries the Stealth total that hides them, and both sides have a passive
      Perception - and initiative still started every fight the same way. The
      DM can disagree afterwards: the order's own checkbox is the override,
      because "the DM determines who might be surprised" is the rule's first
      sentence and this is only its arithmetic.
    */
    if (!isRunning(encNow) && encNow.combatants.length) {
      const caught = surprisedAtStart(
        encNow.combatants.map((c) => ({
          id: c.id,
          side: c.kind === 'character' ? ('party' as const) : ('monsters' as const),
          ...(c.hidden !== undefined ? { hidden: c.hidden } : {}),
          passivePerception: passivePerceptionOf(c),
        })),
      );
      if (caught.size) {
        encNow = [...caught].reduce((enc, id) => setSurprised(enc, id, true), encNow);
        /*
          §152: what being caught *costs* is the editions' one real
          disagreement here. 2014 spends the first turn; 2024 rewrote it as
          disadvantage on the initiative roll and nothing else. Detection is
          shared, the bill is split - and said per edition, because a mixed
          table hears both.
        */
        const caughtOf = (edition: string) =>
          encNow.combatants
            .filter((c) => caught.has(c.id) && rulesetOf(c) === edition)
            .map((c) => nameOf(c))
            .join(', ');
        const names2014 = caughtOf('2014');
        const names2024 = caughtOf('2024');
        if (names2014) {
          encNow = appendLog(
            encNow,
            `Surprised: ${names2014} — no action, no movement, and no reaction until that turn ends.`,
          );
        }
        if (names2024) {
          encNow = appendLog(
            encNow,
            `Surprised: ${names2024} — disadvantage on their initiative roll (2024). Re-roll theirs if it was rolled before the ambush was seen.`,
          );
        }
      }
    }

    /*
      And the ambush ending, which is the half everybody forgets: the
      condition lasts through the surprised creature's first turn and stops
      when it does, so it comes off here rather than when the turn began.
    */
    if (how !== 'delay' && isRunning(encNow) && active?.surprised) encNow = setSurprised(encNow, active.id, false);

    const passed = how === 'delay' && active ? passTurn(encNow, active.id) : nextTurn(encNow);
    // A turn already opened and then delayed is picked up, not opened again.
    const resumed = !!passed.began && !!encNow.delayed?.includes(passed.began.id);
    // Everyone else dormant: whoever is leaving is the only one it could be.
    const began = how === 'leave' && passed.began?.id === active?.id ? null : passed.began;
    const stepped =
      how === 'leave' && active ? removeCombatant(passed.encounter, active.id) : passed.encounter;
    // A new round burns every clock at once: the zones, and every timed
    // condition on both sides - one moment, one rule, same as 12.5.
    const wrapped = stepped.round > encNow.round && encNow.round > 0;
    const next = wrapped ? tickMonsterConditions(tickZones(stepped)) : stepped;
    let updated = updateEncounter(base, next);

    /*
      Round one begins, and every per-encounter resource comes back.

      Detected as the transition rather than as `round === 1`, because the
      round number is one again on the second fight of the evening and a
      refresh that fired on every advance would make the resource infinite.
      `nextTurn` starts the encounter when it was not running, so "was not
      running, now is" is exactly the moment.
    */
    if (!isRunning(encNow) && isRunning(next)) {
      updated = {
        ...updated,
        entries: updated.entries.map((entry) => {
          const info = derived.get(entry.id);
          if (!info) return entry;
          const keys = restoredOn(info.ctx, 'encounter');
          const play = startOfEncounter(entry.play, keys);
          return play === entry.play ? entry : { ...entry, play };
        }),
      };
    }

    if (wrapped) {
      const inFight = new Set(
        next.combatants.filter((c) => c.kind === 'character').map((c) => c.rosterId),
      );
      updated = {
        ...updated,
        entries: updated.entries.map((entry) =>
          inFight.has(entry.id) ? { ...entry, play: tickConditions(entry.play) } : entry,
        ),
      };
    }
    /*
      A surprised creature's turn happens and is over: "you can't move or take
      an action on your first turn of the combat, and you can't take a
      reaction until that turn ends". Modelled as an economy that is spent
      before it starts, because a spent economy is exactly what that is - and
      the app already enforces one everywhere, so nothing else has to learn
      the rule.

      Applied after `newTurn` gives the turn back, which is why it cannot be
      folded into the branch above: the refresh would undo it.
    */
    const spendSurprise = (r: Roster): Roster => {
      // §152: only 2014 spends the turn. A surprised 2024 creature already
      // paid at initiative, and its flag clears above with nothing owed.
      if (!began?.surprised || rulesetOf(began) !== '2014') return r;
      let out = r;
      if (began.kind === 'character') {
        const entry = out.entries.find((e) => e.id === began.rosterId);
        if (entry) {
          let play = setTurnSlot(entry.play, 'action', true);
          play = setTurnSlot(play, 'bonusAction', true);
          play = setTurnSlot(play, 'reaction', true);
          /*
            And the feet, spent rather than merely refused. `speedOf` already
            answers nought while the flag is set, so the walk would be turned
            away either way - but the cockpit's move bar reads the *sheet's*
            speed, and a card saying "30 of 30 ft left" over a map that
            refuses every step is the kind of thing this project keeps
            finding and fixing. Spent from the sheet's own number, since the
            battle's is nought by then.
          */
          const feet = derived.get(began.rosterId)?.ctx.speed.total ?? 0;
          play = moveBy(play, feet, feet);
          out = updatePlay(out, entry.id, play);
        }
      } else {
        // A monster's bar reads the battle's speed, which is already nought,
        // so only its reaction has to be taken away by hand.
        out = updateEncounter(out, spendMonsterReaction(activeEncounter(out), began.id));
      }
      return updateEncounter(
        out,
        appendLog(activeEncounter(out), `${nameOf(began)} is surprised — the turn passes.`),
      );
    };

    if (began?.kind === 'character') {
      const entry = updated.entries.find((e) => e.id === began.rosterId);
      if (entry) updated = updatePlay(updated, entry.id, newTurn(entry.play));

      /*
        A death save, at the top of a downed character's turn.

        `applyDeathSaveRoll` has had the whole rule in it since §7 - a natural
        twenty stands you up on one hit point, a natural one counts double -
        and the battle screen never called it, so a dying character simply lay
        there until the DM remembered. Rolled here because this is the moment
        the rule fires, and composed into the same write as the turn advance.
      */
      const now = updated.entries.find((e) => e.id === began.rosterId);
      const max = maxHpOf(began.rosterId);
      if (!resumed && now && hpNow(now.play, max) <= 0 && now.play.deathSaves.failures < 3 && !isStable(now.play)) {
        const d20 = rollD20(0, 'normal', defaultRng);
        noteDice(began.id, 'Death save', d20);
        const swing = rollSwings(swingsOn(activeEncounter(updated), began.id), began.id, 'Death save', defaultRng);
        const { natural } = d20;
        const roll = { total: d20.total + swing.total, natural };
        const after = applyDeathSaveRoll(now.play, roll, max);
        updated = updatePlay(updated, now.id, after);
        const said =
          natural === 20
            ? 'a natural 20 — up on one hit point'
            : natural === 1
              ? 'a natural 1 — two failures'
              : roll.total >= 10
                ? 'a success'
                : 'a failure';
        updated = updateEncounter(
          updated,
          appendLog(
            activeEncounter(updated),
            `${nameOf(began)} rolls a death save: ${roll.total}${swing.notes.length ? ` (${swing.notes.join(', ')})` : ''}, ${said}. (${after.deathSaves.successes}/3 up, ${after.deathSaves.failures}/3 down)`,
          ),
        );
      }
    }

    /*
      §147: morale, at the top of a hurt monster's turn.

      The DMG's optional rule and off unless a table asks for it. The
      trigger is the commonest of the book's three - at or below half its
      hit points - because it is the one the app can see without being
      told; "no way to harm the opposition" is a judgement and belongs to
      the DM.

      Rolled here for the same reason the death save above is: this is the
      moment the rule fires, and it composes into the same write as the
      turn advance rather than becoming a second one the undo stack has to
      walk back through separately.

      Only once. A creature that has already broken does not re-roll every
      turn to see whether it is still frightened - it runs until it is
      cornered, which `planTurn` decides.
    */
    if (
      houseRules.morale &&
      began?.kind === 'monster' &&
      !began.broken &&
      !began.dormant
    ) {
      const hp = hpOf(began);
      const monster = byId.get(began.monsterId);
      if (hp && hp.now > 0 && hp.now <= Math.floor(hp.max / 2) && monster) {
        const bonus = saveBonusFor(began, 'wis') ?? 0;
        const roll = rollD20(bonus, 'normal', defaultRng);
        noteDice(began.id, 'morale', roll);
        if (roll.total < 10) {
          updated = updateEncounter(
            updated,
            appendLog(
              setBroken(activeEncounter(updated), began.id, true),
              `${nameOf(began)} checks morale — ${roll.total} against 10, and breaks.`,
            ),
          );
        } else {
          updated = updateEncounter(
            updated,
            appendLog(
              activeEncounter(updated),
              `${nameOf(began)} checks morale — ${roll.total} against 10, and holds.`,
            ),
          );
        }
      }
    }

    updated = spendSurprise(updated);
    // Settled again before the new turn opens: a spell whose caster has just
    // lost hold of it must not get one last bite.
    updated = settleAfflictions(fight, settled, updated, defaultRng);
    if (began && !resumed && isRunning(next)) {
      const opened = rechargeAtStart(fight, updated, began.id, defaultRng);
      updated = turnEdge(fight, opened, began.id, 'start', defaultRng);
      updated = guardiansAtEdge(fight, updated, began.id, 'start', defaultRng, strikeContext);
      const ready = settleAfflictions(fight, opened, updated, defaultRng);
      const bitten = settleAfflictions(fight, ready, spellZoneEdge(fight, ready, began.id, 'start'), defaultRng);
      updated = settleAfflictions(fight, bitten, rebukesAtEdge(fight, opened, bitten, strikeContext, defaultRng), defaultRng);
    }

    /* §92: the ending turn takes its plan with it - a plan is for one turn,
       and one that lingered would read as next round's intention. Nothing above
       this line may touch the screen: a question asked up there starts it again. */
    if (isRunning(encounter) && active) setPlans(withdrawIntent(plans, active.id));

    // The phase card: a round wrap announces the round, otherwise whoever
    // just came up. Keyed by seq so each advance replays the animation.
    setBanner((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      text: wrapped ? `Round ${next.round}` : began ? `${nameOf(began)}’s turn` : '',
    }));
    // The right pane follows the turn, the way a squad game's camera does:
    // whoever came up is the cockpit until the DM clicks somebody else.
    if (began) setSelectedId(began.id);
    // The old turn's walk does not carry into the new one's hands.
    // §137/ADR-0001: a turn boundary empties the DM's hands, not just the
    // walk. An aim carries the combatant it was armed for, so surviving
    // into somebody else's turn meant pointing at the last one.
    setTool(null);
    commit(settleMarks(fight, settleGuardians(fight, updated)));
  };

  /** Out of the fight, and on to the next turn if this one was theirs. */
  const takeOut = (id: string) => {
    if (isRunning(encounter) && id === active?.id && encounter.combatants.length > 1) advance('leave');
    else setEncounter(removeCombatant(encounter, id));
  };

  /*
    The tokens, and what dragging one costs.

    A drag reports the distance it covered - five feet a square, diagonals
    included, which is the ordinary rule - and for a character that is charged
    against the movement their sheet already tracks. So the map and the turn
    tracker agree about how far somebody has gone, because there is one number
    and the map is just a way of writing to it.

    Monsters pay from the `moved` on their combatant, the same per-turn
    resource, refunded when their turn comes round.
  */
  /*
    Whether a click on an enemy token right now would be an attack - the
    same guard tokenClick applies, precomputed so the cursor can say
    crosshair BEFORE the click commits. While an aim is armed, every token
    is a target: the next click resolves on whoever it lands on.
  */
  const clickAttacks =
    isRunning(encounter) &&
    /*
      §137: the zone and the walk specifically, not "nothing in hand". An
      armed aim or grab takes the click before this is consulted, but a
      light or the mark brush leaves tokens rendering as targetable - which
      is what happens today, so it is preserved rather than tidied. Changing
      it would be a behaviour change riding along with a refactor.
    */
    tool?.kind !== 'zone' &&
    tool?.kind !== 'cast' &&
    tool?.kind !== 'walk' &&
    active?.kind === 'character' &&
    !cannotAct(conditionsOf(active)) &&
    maySwing(roster.entries.find((e) => e.id === active.rosterId)?.play.turn ?? emptyTurn()) &&
    strikesFor(active).length > 0;

  const tokens: Token[] = order
    .filter((c) => c.at)
    // Under fog, an enemy nobody can see is not on the party's map - and a
    // hidden one is not on it even in plain line of sight. The rail still
    // lists everyone; the fog governs the picture.
    .filter(
      (c) =>
        !partyVisible ||
        c.kind === 'character' ||
        (partyVisible.has(keyOf(c.at!)) && !c.hidden),
    )
    .map((c) => {
      const hp = hpOf(c);
      const name = nameOf(c);
      const conditionIds =
        c.kind === 'monster'
          ? c.conditions
          : roster.entries.find((e) => e.id === c.rosterId)?.play.conditions ?? [];
      return {
        id: c.id,
        // Initials: a grid square is fourteen pixels and a name will not fit.
        label: name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase(),
        at: c.at!,
        kind: c.kind,
        active: c.id === active?.id,
        down: hp?.now === 0,
        bloodied: hp ? hp.now > 0 && hp.now <= hp.max / 2 : false,
        flash: flashes[c.id],
        float: floats[c.id],
        hiding: c.hidden !== undefined,
        targetable: tool?.kind === 'aim'
          ? true
          : tool?.kind === 'cast'
            ? !tool.casting.area && castTargets.some((t) => t.id === c.id)
            : clickAttacks && c.kind === 'monster' && (hp?.now ?? 0) > 0,
        conditions: conditionIds.map((id) => ({
          short: id.slice(0, 3).toUpperCase(),
          name: CONDITIONS_BY_ID[id]?.name ?? id,
        })),
        // The face goes on the miniature's base in 3D.
        // The same portrait the timeline tile already shows, from the same
        // place - a character's face should be the same face everywhere.
        portrait:
          c.kind === 'character'
            ? roster.entries.find((e) => e.id === c.rosterId)?.build.details.portrait
            : faceOf(c.monsterId),
        /*
          §67: which class sprite the 3D board stands up, and in what pose.
          Characters only - a monster has no class, and its card carries its
          face or initials as before. The pose is read off the same facts the
          rules already track: on the floor, hiding, mid-fight, or at ease.
          A recorded portrait still wins over the sprite in the renderer -
          somebody's own art beats the house silhouette.
        */
        classId:
          c.kind === 'character'
            ? derived.get(c.rosterId)?.ctx.primary.klass.id
            : undefined,
        /*
          §149: and the monsters, which §67 left carrying initials. The
          stat block already says everything the art needs - `type` is a
          statement about shape, `size` is how much of the square it fills,
          and the id is what colours it - so nothing new is stored anywhere
          and a homebrew monster with a type line gets a body for free.
        */
        beast:
          c.kind === 'monster' && byId.get(c.monsterId)
            ? { monsterId: c.monsterId, ...beastArtOf({ ...byId.get(c.monsterId)!, ...(c.size && { size: c.size }) }) }
            : undefined,
        lunge: lunges[c.id],
        walk: walks[c.id],
        stance: (hp?.now === 0
          ? 'down'
          : c.hidden !== undefined
            ? 'sneak'
            : isRunning(encounter)
              ? 'battle'
              : 'idle') as Token['stance'],
        title: hp ? `${name} — ${hp.now}/${hp.max}` : name,
      };
    });

  /*
    Sight from whoever is selected to everyone else on the map.

    Computed here rather than in the map component because the *words* matter
    as much as the lines: "cannot see Goblin B — blocked" belongs in prose
    beside the map, where a DM narrating can read it out.
  */
  const sightLines = useMemo(() => {
    if (!showSight || !selected?.at) return [];
    return encounter.combatants
      .filter((c) => c.id !== selected.id && c.at)
      .map((c) => ({
        name: nameOf(c),
        from: selected.at!,
        to: c.at!,
        ...lineOfSight(sightContext, selected.at!, c.at!),
      }));
    // nameOf is stable per render and derived from the same roster this memo
    // already keys on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSight, selected, encounter.combatants, sightContext]);

  /*
    A drag is a click held down - same actor, same arming, same bill.

    It used to be the DM's budget override, teleporting anybody anywhere and
    letting the counter peg; that override is exactly how "clicking to
    attack a monster moved it instead", so it is gone. In combat every step
    of a drag goes through moveSelected - budget-priced, Move-armed, active
    combatant only. Out of combat drags are setup and free for both kinds
    (characters used to be charged for setup drags; also fixed). While an
    attack is being aimed, a drag does nothing at all - a click that slips
    one square must not move the target it meant to hit.
  */
  const onMove = (id: string, to: Square) => {
    if (tool?.kind === 'aim' || tool?.kind === 'cast') return;
    const combatant = encounter.combatants.find((c) => c.id === id);
    if (!combatant) return;
    if (!isRunning(encounter) || !combatant.at) {
      if (!walkable(sightContext, to)) return;
      if (
        encounter.combatants.some(
          (c) => c.id !== id && c.at && c.at.x === to.x && c.at.y === to.y,
        )
      ) {
        return;
      }
      setEncounter(placeCombatant(encounter, id, to));
      return;
    }
    if (id !== selected?.id) return;
    moveSelected(to);
  };

  /** §173: the ground a player's ask is judged on. */
  const field = {
    ...strikeContext,
    visible: active?.kind === 'character' ? seenFor(encounter, eachSees, partyVisible, active.rosterId) : partyVisible,
  };
  /*
    §170: what the players see, handed up for the wire. Every write to the
    fight changes it, so it is worked out once per change and only while
    somebody is watching - `onPlayersView` is absent until then.
  */
  const [playersMove, setPlayersMove] = useState(() => read(PLAYERS_MOVE_KEY) !== '0');
  /** §173: what the last act a player asked for came to. */
  const [told, setTold] = useState<Told | null>(null);

  /*
    §196: a monster's walk, held while the players it would provoke are asked.

    Only somebody sitting in a chair is asked, with the DM's screen open to
    phones and players playing their own turns. For everybody else the swing
    takes itself, as it has since §28. The DM is asked the same thing at the
    same time and either answer settles it, so a phone in a pocket holds
    nothing up.
  */
  const [held, setHeld] = useState<HeldWalk<TurnPlan> | null>(null);
  const holder = held && encounter.combatants.find((c) => c.id === held.moverId);
  const openAsks =
    held &&
    openQuestions(held, {
      turn: turnKey(fight),
      at: holder?.at,
      able: new Set(
        holder?.at
          ? [...swingersLeft(encounter, holder, held.to), ...swingersReady(encounter, holder, held.to)].map((c) => c.id)
          : [],
      ),
    });
  const askSeats = (self: Combatant, to: Square, plan?: TurnPlan): boolean => {
    if (!onPlayersView || !playersMove || self.kind !== 'monster' || !self.at) return false;
    // Pressed again while it waits: the answers already in are kept.
    if (held && openAsks && held.moverId === self.id && keyOf(held.to) === keyOf(to)) return true;
    const seen = isKnownTo(self, partyVisible);
    const put = (ids: { id: string }[], when: Question['when']) =>
      ids.flatMap(({ id }): Question[] => {
        const c = encounter.combatants.find((one) => one.id === id);
        const swing = c && opportunitySwing(c)[0];
        if (c?.kind !== 'character' || !swing || !seats.some((s) => s.rosterId === c.rosterId)) return [];
        return [{ id: newId(), rosterId: c.rosterId, combatantId: id, when, with: swing.label, ...(seen ? { who: nameOf(self) } : {}) }];
      });
    // One the party cannot see is not asked about: the question would tell them.
    const questions = [
      ...(seen ? put(swingersLeft(encounter, self, to), 'leaves') : []),
      ...(isKnownTo({ ...self, at: to }, partyVisible) ? put(swingersReady(encounter, self, to), 'arrives') : []),
    ];
    if (!questions.length) return false;
    setHeld({ turn: turnKey(fight), moverId: self.id, from: self.at, to, plan, questions });
    return true;
  };
  /**
   * §204: something with dice in it, that a reaction may have a say in.
   *
   * Nothing is written until it is finished. Where somebody has to be asked,
   * the whole of it is given up and remembered: how to do it, the dice it had
   * rolled, and the answers so far. The next answer does it again from the
   * start, with those dice and on the fight as it is by then, so a Multiattack
   * with a Shield in the middle is still one write and one undo.
   *
   * `run` is handed this render's own functions, because the ones it was
   * written beside belong to a fight that may since have changed.
   */
  const [paused, setPaused] = useState<Paused | null>(null);
  const waiting =
    paused && paused.turn === turnKey(fight) && encounter.combatants.some((c) => c.id === paused.targetId) ? paused : null;
  useEffect(() => {
    if (paused && !waiting) setPaused(null);
  }, [paused, waiting]);
  const doers = {
    walkTo, runPlan, aimAt, resolveStrikes, castOn, casts, monsterCasts, turnOver,
    goOn: (walk: HeldWalk<TurnPlan>) => goOn(walk),
    step: (ask: StepAsk) => takeStep(ask),
    act: (ask: ActAsk) => takeActed(ask),
  };
  const attempt = (run: Paused['run'], from?: Paused, answer: string | null = null) => {
    if (waiting && !from) {
      say?.('Somebody has a reaction to decide on first.');
      return false;
    }
    const rolls = from ? [...from.rolls] : [];
    const answers = from ? [...from.answers, answer] : [];
    const asked = from ? [...from.asked, from.question.id] : [];
    let next = 0;
    const lines: string[] = [];
    const mine: NonNullable<typeof asking.current> = {
      lines,
      asked,
      shows: [],
      react: (target, blow, choices) => {
        if (next < answers.length) return answers[next++];
        throw new Unanswered(target, blow, choices);
      },
      reacted: (line) => void lines.push(line),
    };
    asking.current = mine;
    try {
      taped(rolls, () => run(doers));
      asking.current = null;
      if (from) setPaused(null);
      for (const show of mine.shows) show();
      // What came of a player's own act has the reactions in it already.
      if (mine.told) setTold({ ...mine.told, ...(asked.length ? { asked } : {}) });
      else if (lines.length && asked.length) setTold({ id: newId(), turn: turnKey(fight), lines, asked });
    } catch (stop) {
      if (!(stop instanceof Unanswered)) throw stop;
      takeDice(); // §226: it is all done again, with the same dice.
      const { target, blow, choices } = stop;
      setPaused({
        run, rolls, answers, asked, turn: turnKey(fight), targetId: target.id,
        question: {
          id: newId(), when: blow.then ?? (blow.hurt ? 'hurt' : blow.level === undefined ? 'hit' : 'casts'), with: blow.label, choices,
          rosterId: target.kind === 'character' ? target.rosterId : '',
          ...(blow.by === undefined ? {} : { who: blow.by }),
          ...(blow.total === undefined ? {} : { total: blow.total }),
        },
      });
      return 'waiting';
    } finally {
      asking.current = null;
    }
    return 'done';
  };
  /** The one phone that is asked as well, when somebody is sitting there. */
  const seatAsk =
    waiting && onPlayersView && playersMove && seats.some((s) => s.rosterId === waiting.question.rosterId)
      ? waiting.question
      : null;
  const answerPaused = (choice: string | null) => waiting && attempt(waiting.run, waiting, choice);

  /** Everybody has answered, so it walks. */
  const goOn = (walk: HeldWalk<TurnPlan>) => {
    const mover = encounter.combatants.find((c) => c.id === walk.moverId);
    if (!mover) return;
    const lines: string[] = [];
    const asked: Asked = { answers: answersOf(walk), tell: (line) => void lines.push(line) };
    if (walk.plan) runPlan(walk.plan, asked);
    else {
      const next = walkInto(roster, mover, walk.to, moveWalkPlanFor(fight, sightContext, mover, encounter.zones), asked);
      if (next) onChange(next);
      else say?.(`${nameOf(mover)} cannot get there any more.`);
    }
    // Said with whatever else comes of it, once all of it has.
    asking.current?.lines.unshift(...lines);
    asking.current?.asked.push(...walk.questions.filter((q) => q.take).map((q) => q.id));
  };
  useEffect(() => {
    // One question at a time: it walks once the other has been settled.
    if (!held || openAsks?.length || waiting) return;
    setHeld(null);
    if (openAsks && holder) attempt((now) => now.goOn(held));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, roster, waiting]);

  const shared = useMemo(
    () =>
      onPlayersView
        ? playersView({
            view: fight,
            sight: sightContext,
            visible: partyVisible,
            each: eachSees,
            gloom,
            tokens,
            moves: playersMove,
            secret,
            turn: turnFor(fight, field),
            told,
            asks: [...(openAsks ?? []), ...(seatAsk ? [seatAsk] : [])],
          })
        : null,
    // `fight` and `tokens` are rebuilt every render from exactly these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [!onPlayersView, roster, byId, ruleset, sightContext, eachSees, gloom, playersMove, told, held, seatAsk, flashes, floats, lunges, walks, faceOf],
  );
  /* §227: drawn lines. Written past the undo history, as §218's record of who
     has seen what is: a doodle is not a step in the fight. */
  const setInk = (drawings: Stroke[]) => writeRoster(updateEncounter(roster, { ...encounter, drawings }));
  const drawInk = (points: Point[]) => {
    const line = lineOf(points);
    if (!line || !lineOnMap(line, dungeon)) return;
    setInk(addStroke(encounter.drawings, { id: newId(), from: null, by: 'DM', tint: tintFor(roster, null), line }));
  };
  const lastInk = lastOf(encounter.drawings, null);
  const rubLast = () => lastInk && setInk(rubOut(encounter.drawings, null, lastInk.id));
  const drawings = useMemo(
    () => drawnFrom(encounter.drawings, shared ? (shared.board.drawings ?? []) : undefined),
    [encounter.drawings, shared],
  );
  /** A player's line. Not a move, so it waits for no turn and no reaction. */
  const inkFor = ({ rosterId, draw }: StepAsk): string | undefined => {
    const entry = roster.entries.find((e) => e.id === rosterId);
    if (!entry) return 'The DM does not have that character.';
    const { id, line } = draw!;
    if (!line) return void setInk(rubOut(encounter.drawings, rosterId, id));
    if (!lineOnMap(line, dungeon) || !lineKnown(line, fog?.explored ?? null)) return 'You do not know that ground yet.';
    const by = (entry.build.name || 'Unnamed').slice(0, NAME_LIMIT);
    return void setInk(addStroke(encounter.drawings, { id: id!, from: rosterId, by, tint: tintFor(roster, rosterId), line }));
  };
  useEffect(() => {
    onPlayersView?.(shared);
  }, [onPlayersView, shared]);
  useEffect(() => () => onPlayersView?.(null), [onPlayersView]);

  /**
   * §170: walk a player's own character where they asked.
   *
   * In a fight this is the DM's own `walkInto`, so a player's step provokes,
   * springs and burns exactly as the DM's click would. Out of one there is no
   * budget: any ground they have seen and can walk to, traps included.
   */
  const takeStep = (ask: StepAsk): string | undefined => {
    const who = whoSteps(encounter, ask, playersMove);
    if ('why' in who) return who.why;
    const { mover } = who;
    if (ask.door) {
      const next = mover.kind === 'character' && swingDoor(fight, encounter, mover, ask.door);
      if (!next) return undefined;
      if ('why' in next) return next.why;
      onChange(next);
      return undefined;
    }
    const key = keyOf(ask.to);
    const sees = seenFor(encounter, eachSees, partyVisible, ask.rosterId);
    const known = knownFor(encounter, dungeon, sees, ask.rosterId);
    if (encounter.combatants.some((c) => c.id !== mover.id && c.at && keyOf(c.at) === key)) {
      return 'Something is in the way.';
    }
    const plan = moveWalkPlanFor(fight, sightContext, mover, encounter.zones);
    if (isRunning(encounter)) {
      const allowed = stepsFor(fight, mover, plan, known, sees);
      const next = allowed.some((s) => keyOf(s.at) === key)
        ? walkInto(roster, mover, ask.to, plan)
        : null;
      if (!next) return 'You cannot get there this turn.';
      onChange(next);
      return undefined;
    }
    const route = plan.walk && mover.at && routeTo(plan.walk, mover.at, ask.to);
    if (!route || (known && !known.has(key))) return 'There is no way there that you know of.';
    let enc = placeCombatant(encounter, mover.id, ask.to);
    for (const trap of trapsOn(dungeon, route, encounter.sprung)) {
      enc = appendLog(springTraps(enc, [trap]), trapSaid(trap, nameOf(mover)));
    }
    noteWalk(mover.id, route);
    setEncounter(enc);
    return undefined;
  };
  /**
   * §173: the rest of a player's turn. The dice, the slot and the log are the
   * ones a click here would have used, and ending it is the DM's own button.
   *
   * An ask that has been here before is dropped without a word: a relay may
   * say a thing twice, and the player has already had the answer.
   */
  const stepOnce = (ask: StepAsk): string | undefined => {
    if (waiting) return 'Somebody is deciding on a reaction. Try again in a moment.';
    let why: string | undefined;
    attempt((now) => void (why = now.step(ask)));
    return why;
  };
  const actsDone = useRef(new Set<string>());
  const takeTurn = (ask: ActAsk): string | undefined => {
    if (actsDone.current.has(ask.id)) return undefined;
    actsDone.current.add(ask.id);
    if (ask.act.type === 'react') {
      const { question, take, choice } = ask.act;
      if (!playersMove) return 'The DM is taking the turns just now.';
      if (waiting && question === waiting.question.id) {
        if (waiting.question.rosterId !== ask.rosterId) return 'That is not yours to answer.';
        if (take && !waiting.question.choices?.some((c) => c.id === choice)) return 'You cannot do that now.';
        answerPaused(take ? choice! : null);
        return undefined;
      }
      const why = whyNot(held, openAsks, question, ask.rosterId);
      if (why) return why;
      setHeld(answered(held!, question, take));
      return undefined;
    }
    if (waiting) return 'Somebody is deciding on a reaction. Try again in a moment.';
    let why: string | undefined;
    if (attempt((now) => void (why = now.act(ask))) === 'waiting') {
      setTold({ id: newId(), turn: turnKey(fight), lines: ['The DM has something to settle first.'] });
    }
    return why;
  };
  const takeActed = (ask: ActAsk): string | undefined => {
    const who = whoActs(fight, ask, playersMove);
    if ('why' in who) return who.why;
    const { act } = ask;
    if (act.type === 'react') return undefined;
    if (act.type === 'end') {
      advance();
      return undefined;
    }
    const done = takeAct(fight, field, { rosterId: ask.rosterId, act });
    if ('why' in done) return done.why;
    noteLunge(who.me.id, done.toward);
    playFightEvents(done.events ?? []);
    const said = { id: ask.id, turn: turnKey(fight), lines: done.lines };
    if (asking.current) asking.current.told = said;
    else setTold(said);
    onChange(done.roster);
    return undefined;
  };
  /* One a render, because each has to start from what the last one left. The
     ref is for StrictMode, which runs an effect twice on mount. */
  const lastStep = useRef<StepAsk | ActAsk | null>(null);
  useEffect(() => {
    const ask = steps?.[0];
    if (!ask || loading || lastStep.current === ask) return;
    lastStep.current = ask;
    onStepDone?.(ask, 'act' in ask ? takeTurn(ask) : ask.draw ? inkFor(ask) : stepOnce(ask));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, loading]);

  /*
    Put everyone who is not on the map onto it - the party into room 1, the
    monsters spread across the other rooms, farthest first. Nobody starts a
    dungeon in melee. The plan is pure (engine/deploy.ts); this just feeds
    it the map's law - walkable, and not already stood on - and folds every
    placement into one write.
  */
  const seatPlan = (everybody = true, beside?: Square) => {
    const occupied = new Set(
      encounter.combatants.filter((c) => c.at).map((c) => keyOf(c.at!)),
    );
    const placeless = encounter.combatants.filter((c) => !c.at);
    const party = placeless.filter((c) => c.kind === 'character').map((c) => c.id);
    // §190: round the end of the way they came by, and the rest as ever.
    const near = new Map<string, Square>();
    if (beside) {
      const ends = ways.flatMap((way) => (way.at ? [keyOf(way.at)] : []));
      squaresBeside(sightContext, beside, new Set([...occupied, ...ends]))
        .slice(0, party.length)
        .forEach((at, i) => near.set(party[i], at));
      for (const at of [beside, ...near.values()]) occupied.add(keyOf(at));
    }
    const rest = planDeployment(
      dungeon,
      (at) => walkable(sightContext, at) && !occupied.has(keyOf(at)),
      party.filter((id) => !near.has(id)),
      everybody ? placeless.filter((c) => c.kind === 'monster').map((c) => c.id) : [],
    );
    const plan = new Map([...near, ...rest]);
    let next = encounter;
    for (const [id, at] of plan) next = placeCombatant(next, id, at);
    return { plan, next };
  };
  const deploy = () => {
    const { plan, next } = seatPlan();
    setEncounter(next);
    /* §83: the seating happens on the board, behind the open Field drawer
       that holds this button. The count is the part you cannot see at a
       glance anyway - "nobody had anywhere to go" is worth saying. */
    say?.(
      plan.size
        ? `Seated ${plan.size} on the map.`
        : 'Nobody to seat — everyone is already standing somewhere.',
    );
  };

  /*
    §90: the delve's second step. `beginDelve` changed the venue; this
    commit's memos (`dungeon`, `sightContext`) now describe the new ground,
    so the ordinary deployment can seat the party in room 1 and spread the
    sleeping denizens far-first - the same plan every fight uses, §22.2.
  */
  useEffect(() => {
    if (!delveDeploying) return;
    setDelveDeploying(false);
    deploy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delveDeploying]);

  /**
   * §189: from one map to another, and what that ends on the way.
   *
   * What a spell here was doing to somebody ends as they go, by the rules any
   * other leaving goes by. A plan or a chosen target names somebody on the map
   * being left, and on the next one the same id is somebody else.
   */
  const moveTo = (from: Roster, id: string, withParty: boolean, byWay: boolean): Roster => {
    if (!withParty) return enterScene(from, id);
    const { roster: left, gone } = leaveScene(from);
    return enterScene(settleAfflictions(fight, from, left, defaultRng), id, gone, byWay);
  };
  const goToScene = (
    from: Roster,
    id: string,
    withParty: boolean,
    change = (at: typeof encounter) => at,
    by?: string,
  ) => {
    const scene = scenesOf(from).scenes.find((s) => s.id === id);
    if (!scene) return;
    const next = moveTo(from, id, withParty, !!by);
    commit(updateEncounter(next, change(activeEncounter(next))));
    setPlans([]);
    setTool(null);
    setSelectedId(null);
    setTold(null);
    setHeld(null);
    setPaused(null);
    setSaveResults(null);
    setBoardAt(null);
    setStorey(0);
    setCamera(WHOLE_MAP); // a fight in progress closes in on itself
    setArriving({ who: scene.fresh ? 'everybody' : 'party', by });
    say?.(`${scene.name} is on the table.`);
  };
  /** Bare ground under the light this table is playing by. */
  const bareScene = () => ({
    ...emptyEncounter(),
    fog: encounter.fog,
    ambientLight: encounter.ambientLight,
    mapSize: size,
    mapSeed: randomSeed(),
  });
  const addSceneFrom = (name: string, from: SceneFrom) => {
    const made =
      from.kind === 'dungeon'
        ? applyDungeon(bareScene(), from.saved.map, (id) => byId.get(id))
        : from.kind === 'fight'
          ? loadIntoPlay(from.saved, new Set(roster.entries.map((e) => e.id)))
          : { ...bareScene(), mapRooms: from.kind === 'blank' ? 0 : 8 };
    commit(addScene(roster, name, made).roster);
    say?.(`${name} is ready.`);
  };
  /* One commit after the move, as a delve's is, and part of the same step: it
     is not a thing anybody did, so an undo goes back past it. */
  useEffect(() => {
    if (!arriving) return;
    setArriving(null);
    const everybody = arriving.who === 'everybody';
    const way = ways.find((one) => one.id === arriving.by);
    // Nobody has said where a new way comes out, so it is where a deployment
    // would have put the first of them, and is there to go back by.
    const first = encounter.combatants.find((c) => c.kind === 'character' && !c.at);
    const end = way && (way.at ?? (first && seatPlan(false).plan.get(first.id)));
    const { plan, next } = seatPlan(everybody, end);
    if (end) setStorey(storeyOf(end));
    if (plan.size) {
      const seated = updateEncounter(roster, next);
      writeRoster(way && end && !way.at ? placeWay(seated, way.id, end) : seated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arriving]);

  const rollAll = () =>
    setEncounter(rollMonsterInitiative(encounter, byId, defaultRng, ruleset));

  /** A character's initiative, rolled here for a table that wants that. */
  const rollFor = (combatant: Combatant) => {
    const mod =
      combatant.kind === 'character'
        ? derived.get(combatant.rosterId)?.ctx.mods.dex ?? 0
        : 0;
    // §152: 2024's whole cost of being surprised lands here - disadvantage
    // on this one roll. The DM's checkbox in the order is what arms it.
    const mode =
      combatant.surprised && rulesetOf(combatant) === '2024' ? 'disadvantage' : 'normal';
    const d20 = rollD20(mod, mode, defaultRng);
    noteDice(combatant.id, 'initiative', d20);
    setEncounter(setInitiative(encounter, combatant.id, d20.total));
  };

  const selectedEntry =
    selected?.kind === 'character'
      ? roster.entries.find((e) => e.id === selected.rosterId) ?? null
      : null;

  const selectedMonster =
    selected?.kind === 'monster' ? byId.get(selected.monsterId) ?? null : null;
  const planActionSpent = selected?.kind === 'monster' && selected.actionSpent === true &&
    !!(enemyPlan?.strikes.length || enemyPlan?.cast || enemyPlan?.move?.dash);

  /*
    Acting lives in the right-pane cockpit now: the command menu behind the
    pips (a character) or standing open (a monster). The rail expansion this
    replaced had itself replaced the bottom dock - each move following the
    same instinct, that doing belongs where the doer is, with the map in
    view. One home at last.
  */
  const fightPanel = (
      <Panel
        subtitle={
          isRunning(encounter)
            ? `Round ${encounter.round} · ${nameOf(active!)} is up.`
            : encounter.combatants.length
              ? 'Roll initiative, then start. Nothing is spent until you do.'
              : 'Add your party and whatever they have run into.'
        }
      >
        {/* Starting and advancing live on the HUD bar, which is the one
            control always on screen. This panel keeps the fight's setup and
            teardown. */}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="btn btn-sm" disabled={!order.length} onClick={rollAll}>
            Roll monster initiative
          </button>
          {isRunning(encounter) && (
            <button
              className="btn btn-sm"
              onClick={() => {
                // §137: the fight is over, so nothing is still in hand.
                setTool(null);
                const over = fightOver(fight, roster);
                onChange(updateEncounter(over, endEncounter(activeEncounter(over))));
              }}
            >
              End the fight
            </button>
          )}
          {encounter.combatants.length > 0 && (
            /* §76: this used to fire on the first click, one slot from "End
               the fight" and styled the same - the worst unguarded
               destruction in the app. Now it asks, and §84's undo keeps what
               it took: the one-shot "Restore last encounter" that stood here
               was the stopgap and has retired into the general stack, which
               reaches forty steps rather than one and does not forget the
               moment a new combatant arrives. */
            <ConfirmButton
              label="Clear"
              confirmLabel="Really clear"
              title="Empty the table: combatants, positions, log and map"
              onConfirm={() => {
                // §137: the table is gone, so nothing is still in hand.
                setTool(null);
                setEncounter(emptyEncounter());
              }}
            />
          )}
        </div>

        {order.length === 0 ? (
          <p className="muted">Nobody in the fight yet.</p>
        ) : (
          <ul className="init-list">
            {order.map((combatant) => {
              const hp = hpOf(combatant);
              const monster = combatant.kind === 'monster' ? byId.get(combatant.monsterId) : null;
              const down = hp !== null && hp.now === 0;
              return (
                <React.Fragment key={combatant.id}>
                <li
                  className={`init-row ${combatant.id === active?.id ? 'is-up' : ''} ${down ? 'is-down' : ''} ${combatant.id === selected?.id ? 'is-selected' : ''}`}
                >
                  <input
                    type="number"
                    className="init-score"
                    aria-label={`${nameOf(combatant)} initiative`}
                    value={combatant.initiative}
                    onChange={(e) =>
                      setEncounter(
                        setInitiative(encounter, combatant.id, Number(e.target.value) || 0),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="init-who"
                    aria-pressed={combatant.id === selected?.id}
                    /* Explicit, because the accessible name would otherwise be
                       the row's own text - the name plus an armor class - which
                       says what this is rather than what pressing it does. The
                       visible name is still inside it, so the label contains
                       what a reader sees. */
                    aria-label={tool?.kind === 'aim' || tool?.kind === 'cast' ? `Target ${nameOf(combatant)}` : `Show ${nameOf(combatant)} in the rail`}
                    title={tool?.kind === 'aim' || tool?.kind === 'cast' ? `Target ${nameOf(combatant)}` : `Show ${nameOf(combatant)} in the rail`}
                    onClick={() => choose(combatant.id)}
                  >
                    <b>{nameOf(combatant)}</b>
                    <span className="src">
                      {combatant.kind === 'monster'
                        ? monster
                          ? monsterSummary(monster)
                          : missingBlock(loading)
                        : `AC ${acOf(fight, combatant) ?? '—'}`}
                    </span>
                  </button>

                  {hp && (
                    /* §80: a display, not an input. Monsters used to carry a
                       raw hit-point field here while characters were
                       read-only - four dialects for one operation. Damage
                       goes through the shared field like everywhere else. */
                    <span className="init-hp">
                      <b>{hp.now}</b>
                      <span className="of">/ {hp.max}</span>
                    </span>
                  )}

                  {/* §80: state at a glance - these lived only inside button
                      labels, so a hidden, surprised or dormant combatant read
                      as an ordinary row until you went looking. */}
                  {(combatant.hidden !== undefined ||
                    !!combatant.surprised ||
                    (combatant.kind === 'monster' && !!combatant.dormant)) && (
                    <span className="init-flags">
                      {combatant.hidden !== undefined && <i>hidden {combatant.hidden}</i>}
                      {!!combatant.surprised && <i>surprised</i>}
                      {combatant.kind === 'monster' && !!combatant.dormant && <i>dormant</i>}
                    </span>
                  )}

                  <span className="init-actions">
                    {/*
                      §80: the nine-button wall goes behind one door. This row
                      grew a button per feature for ten sections and hit nine
                      per combatant - the exact wall CharactersTab tore down in
                      its roster (its comment is the design brief). What stays
                      out is what every turn touches: damage, Delay, and the
                      menu. Remove confirms on the row, like a character's
                      delete always has.
                    */}
                    {confirmingRemove === combatant.id ? (
                      <>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() => {
                            takeOut(combatant.id);
                            setConfirmingRemove(null);
                          }}
                        >
                          Really remove
                        </button>
                        <button className="btn btn-sm" onClick={() => setConfirmingRemove(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <DamageField
                          label={`Damage or healing for ${nameOf(combatant)}`}
                          onDamage={(n) => applyHp(combatant, n)}
                          onHeal={(n) => applyHp(combatant, -n)}
                        />
                        {isRunning(encounter) && (
                          <button
                            className="btn btn-sm"
                            title="Step down the order past whoever is next"
                            onClick={() =>
                              combatant.id === active?.id
                                ? advance('delay')
                                : setEncounter(delayTurn(encounter, combatant.id))
                            }
                          >
                            Delay
                          </button>
                        )}
                        <span className="row-menu">
                          <button
                            className="btn btn-sm"
                            aria-haspopup="menu"
                            aria-expanded={rowMenuFor === combatant.id}
                            aria-label={`More for ${nameOf(combatant)}`}
                            onClick={() =>
                              setRowMenuFor(rowMenuFor === combatant.id ? null : combatant.id)
                            }
                          >
                            ⋯
                          </button>
                          {rowMenuFor === combatant.id && (
                            <>
                              {/* The backdrop swallows the click that would
                                  otherwise land on the row below - same
                                  reasoning as the roster's menu. */}
                              <div className="menu-backdrop" onClick={() => setRowMenuFor(null)} />
                              <div className="row-menu-list" role="menu">
                                <button
                                  role="menuitem"
                                  onClick={() => {
                                    rollFor(combatant);
                                    setRowMenuFor(null);
                                  }}
                                >
                                  Roll init
                                </button>
                                <button
                                  role="menuitem"
                                  onClick={() => {
                                    if (popped.includes(combatant.id)) unpop(combatant.id);
                                    else popOut(combatant.id);
                                    setRowMenuFor(null);
                                  }}
                                >
                                  {popped.includes(combatant.id) ? 'Close window' : 'Pop out'}
                                </button>
                                {/*
                                  The DM's override, because "the DM determines
                                  who might be surprised" is the rule's first
                                  sentence and the arithmetic the fight does on
                                  start is only its default.
                                */}
                                <button
                                  role="menuitem"
                                  title={
                                    combatant.surprised
                                      ? 'Surprised — no action, no movement and no reaction on their first turn. Press to wake them.'
                                      : 'Mark them surprised: their first turn passes'
                                  }
                                  onClick={() => {
                                    setEncounter(
                                      setSurprised(encounter, combatant.id, !combatant.surprised),
                                    );
                                    setRowMenuFor(null);
                                  }}
                                >
                                  {combatant.surprised ? 'Wake from surprise' : 'Surprised'}
                                </button>
                                {combatant.kind === 'monster' && (
                                  <button
                                    role="menuitem"
                                    title={
                                      combatant.dormant
                                        ? 'Bring it into the fight: it takes turns again'
                                        : 'Stand it down: the turn order passes over it until the party finds it'
                                    }
                                    onClick={() => {
                                      setEncounter(
                                        appendLog(
                                          setDormant(encounter, combatant.id, !combatant.dormant),
                                          combatant.dormant
                                            ? `${combatant.label} activates!`
                                            : `${combatant.label} stands down.`,
                                        ),
                                      );
                                      setRowMenuFor(null);
                                    }}
                                  >
                                    {combatant.dormant ? 'Wake' : 'Dormant'}
                                  </button>
                                )}
                                {canSplit(fight, combatant) && (
                                  <button
                                    role="menuitem"
                                    title="Lightning or a blade has touched it: two of them, a size smaller, with half its hit points each"
                                    onClick={() => {
                                      onChange(splitMonster(fight, roster, combatant.id, (at) => walkable(sightContext, at), defaultRng));
                                      setRowMenuFor(null);
                                    }}
                                  >
                                    Split in two
                                  </button>
                                )}
                                <button
                                  role="menuitem"
                                  title={
                                    combatant.hidden !== undefined
                                      ? `Hiding — Stealth ${combatant.hidden}. Press to step out.`
                                      : 'Roll Stealth and hide: unseen until spotted, until attacking, or until revealed by hand'
                                  }
                                  onClick={() => {
                                    if (combatant.hidden !== undefined) {
                                      setEncounter(
                                        appendLog(
                                          setHidden(encounter, combatant.id, undefined),
                                          `${nameOf(combatant)} steps out of hiding.`,
                                        ),
                                      );
                                    } else {
                                      rollHide(combatant);
                                    }
                                    setRowMenuFor(null);
                                  }}
                                >
                                  {combatant.hidden !== undefined ? 'Step out of hiding' : 'Hide'}
                                </button>
                                <button
                                  role="menuitem"
                                  className="is-danger"
                                  onClick={() => {
                                    setConfirmingRemove(combatant.id);
                                    setRowMenuFor(null);
                                  }}
                                >
                                  Remove
                                </button>
                              </div>
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </span>
                </li>
                </React.Fragment>
              );
            })}
          </ul>
        )}
      </Panel>
  );

  /* §107: the forecast, its simulation state and its expiry rule now live
     in ForecastPanel - this screen hands in three facts. */
  const forecastPanel = <ForecastPanel sides={sides} outlook={outlook} quick={quick} />;

  const partyPanel = (
      <Panel title="Your party" subtitle="Every character on the roster. Their hit points here are the ones on their sheet.">
        <div className="chips">
          {roster.entries.map((entry) => (
            <button
              key={entry.id}
              className={`chip-btn ${inFight.has(entry.id) ? 'is-on' : ''}`}
              aria-pressed={inFight.has(entry.id)}
              onClick={() => {
                const existing = encounter.combatants.find(
                  (c) => c.kind === 'character' && c.rosterId === entry.id,
                );
                if (existing) takeOut(existing.id);
                else
                  setEncounter(
                    addCharacter(encounter, entry.id, {
                      dex: derived.get(entry.id)?.ctx.mods.dex ?? 0,
                    }),
                  );
              }}
            >
              {entry.build.name || 'Unnamed'}
            </button>
          ))}
        </div>
        {/*
          The campaign's party, seated in one press.

          The roster is everybody you have ever built - your friend's Paladin,
          the Barbarian you were trying out, three drafts of the same Wizard.
          The campaign knows which four are actually at the table, so this is
          the difference between one click and four every Saturday. Only shown
          when a campaign says something the chips do not already.
        */}
        {campaign && campaign.partyIds.length > 0 && (
          <p style={{ marginTop: 8 }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                let enc = encounter;
                for (const id of campaign.partyIds) {
                  if (!roster.entries.some((e) => e.id === id)) continue;
                  if (enc.combatants.some((c) => c.kind === 'character' && c.rosterId === id)) {
                    continue;
                  }
                  enc = addCharacter(enc, id, { dex: derived.get(id)?.ctx.mods.dex ?? 0 });
                }
                setEncounter(enc);
              }}
            >
              Seat the {campaign.name} party
            </button>
          </p>
        )}
      </Panel>
  );

  const monstersPanel = (
      <Panel
        title="Monsters"
        subtitle={
          loading
            ? 'Fetching the bestiary…'
            : bestiary.length
              ? `${bestiary.length} of yours and ${srd.length} from ${srdName(ruleset)}. Yours come first.`
              : `${srd.length} stat blocks from ${srdName(ruleset)}. Copy one under Characters → Bestiary to make it yours.`
        }
      >
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            type="search"
            placeholder="Search — goblin, dragon, undead…"
            aria-label="Search the bestiary"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={rollHp}
              onChange={(e) => setRollHp(e.target.checked)}
            />
            <span>Roll hit points</span>
          </label>
        </div>

        {/* "CR 2 to 4, undead" is how prep actually asks. */}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <label className="checkbox">
            <span>CR</span>
            <input
              type="number"
              className="qty"
              min={0}
              step="any"
              placeholder="min"
              aria-label="Lowest challenge rating"
              value={crMin}
              onChange={(e) => setCrMin(e.target.value)}
            />
          </label>
          <label className="checkbox">
            <span>to</span>
            <input
              type="number"
              className="qty"
              min={0}
              step="any"
              placeholder="max"
              aria-label="Highest challenge rating"
              value={crMax}
              onChange={(e) => setCrMax(e.target.value)}
            />
          </label>
          <label className="checkbox">
            <span>Type</span>
            <select
              aria-label="Creature type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="">any</option>
              {monsterTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!loading && found.length === 0 && (
          <p className="muted">Nothing matches “{query}”.</p>
        )}

        <ul className="mon-list">
          {found.map((monster) => (
            <li key={monster.id}>
              <button
                className="btn btn-sm"
                onClick={() => {
                  // Under fog, a new monster arrives dormant - an unmet pod,
                  // woken the moment the party lays eyes on it.
                  const added = addMonster(encounter, monster, { rollHp });
                  const newest = added.combatants[added.combatants.length - 1];
                  setEncounter(
                    encounter.fog && newest?.kind === 'monster'
                      ? setDormant(added, newest.id, true)
                      : added,
                  );
                }}
              >
                Add
              </button>
              <b>{monster.name}</b>
              {/* A reskin usually keeps enough of the original's name to sort
                  next to it, which is exactly when a DM needs to be told which
                  of the two this row is. */}
              {isCustom(monster.id) && <span className="tag source-tag is-original">Yours</span>}
              <span className="src">
                CR {formatCr(monster.cr)} · AC {monster.ac} · {monster.hp} hp · {monster.type}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
  );

  /*
    The spell's footprint before the click that commits it. The same
    `zoneSquares` that will draw the real thing draws the ghost, so what you
    see is exactly what you get: sphere and cube ride the cursor; a cone or
    line waits for its origin, then swings toward the cursor from there.
  */
  const ghostZone = useMemo(() => {
    if (tool?.kind === 'cast') {
      // A cast keeps its ground where it was put, because who is in it is on
      // the screen beside it; before that it follows the cursor.
      const { area } = tool.casting;
      if (!area) return [];
      const aimed = ZONE_SHAPES.find((z) => z.shape === area.shape)?.aimed;
      const put =
        tool.placed ??
        (hover && aimed && tool.from
          ? { at: tool.from, angle: Math.atan2(hover.y - tool.from.y, hover.x - tool.from.x) }
          : hover && { at: hover, angle: 0 });
      if (!put) return [];
      const ground = { id: 'ghost', label: tool.casting.label, ...area, ...put, tint: 0 };
      return [
        {
          id: 'ghost',
          label: ground.label,
          tint: 0,
          origin: ground.at,
          squares: aimed && !tool.from ? [ground.at] : zoneSquares(ground),
          ghost: true,
        },
      ];
    }
    if (tool?.kind !== 'zone' || !hover) return [];
    const { from } = tool;
    const aimed = ZONE_SHAPES.find((z) => z.shape === tool.shape)?.aimed;
    const origin = aimed ? from ?? hover : hover;
    const angle =
      aimed && from ? Math.atan2(hover.y - from.y, hover.x - from.x) : 0;
    const phantom = {
      id: 'ghost',
      label: tool.label || 'Effect',
      shape: tool.shape,
      at: origin,
      feet: tool.feet,
      angle,
      tint: (encounter.zones?.length ?? 0) % 4,
    };
    return [
      {
        id: 'ghost',
        label: phantom.label,
        tint: phantom.tint,
        origin: phantom.at,
        squares: aimed && !from ? [origin] : zoneSquares(phantom),
        ghost: true,
      },
    ];
  }, [tool, hover, encounter.zones]);

  /*
    The ruler measures the walk, not the crow: the note is the walked cost and
    the line is the route the walk took, bending through the door - a straight
    line through a wall was a picture of something nobody can do. Where no
    route exists at all, it says so instead of inventing a number.
  */
  const measuring = useMemo(() => {
    if (tool?.kind === 'zone' || tool?.kind === 'aim' || tool?.kind === 'cast' || !hover || !selected?.at || !walk)
      return null;
    if (hover.x === selected.at.x && hover.y === selected.at.y) return null;
    // The ruler draws the route that would actually be walked - bending
    // around the fire exactly when the walk itself would.
    const choice = routeChoice(keyOf(hover));
    const points = choice ? routeTo(choice.via, selected.at, hover) : null;
    const cost = choice?.cost;
    // The price rides the cursor, and so does what paying it takes: plain
    // feet inside the budget, "Dash" in the outer tier, "too far" beyond.
    const note =
      points === null || cost === undefined
        ? 'no path'
        : !isRunning(encounter)
          ? `${cost} ft`
          : cost > walkBudget.dash
            ? `${cost} ft — too far`
            : cost > walkBudget.base
              ? `${cost} ft · Dash`
              : `${cost} ft`;
    return {
      to: hover,
      points: points ?? [selected.at, hover],
      note,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, hover, selected, walkPlan, walk, walkBudget, encounter]);
  const rulerNote = measuring?.note;

  /*
    The banner over the map: what the tool in hand wants next, in the place
    the player is already looking. Priority mirrors what Escape cancels.
  */
  // What the ghost would catch, counted the way the real zone will count it.
  const ghostCaught = (() => {
    const squares = ghostZone[0]?.squares;
    if (!squares || squares.length < 2) return 0;
    const inGhost = new Set(squares.map((s) => keyOf(s)));
    return encounter.combatants.filter((c) => c.at && inGhost.has(keyOf(c.at))).length;
  })();
  const bestShot = aimTargets.find((t) => t.foe) ?? aimTargets[0];
  /* §172: the Point button. The keyboard's square starts where the eye is. */
  const pointer = usePointer(talk?.ping, dungeon, () => boardAt ?? whereToStart());
  const hint = pointer.armed
    ? pointer.cursor
      ? `C${placeName(pointer.cursor).slice(1)}. Enter points there — Esc cancels`
      : 'Click a square to point at it, or use the arrow keys and Enter — Esc cancels'
    : penDown
    ? `Drag to draw — Esc stops${shared ? '. Players do not see dashed lines' : ''}`
    : tool?.kind === 'aim'
    ? bestShot
      ? `Pick ${tool.attacker}'s target — best shot: ${bestShot.name}, ${Math.round(bestShot.chance * 100)}%`
      : `Click ${tool.attacker}'s target — Esc cancels`
    : tool?.kind === 'cast'
      ? tool.casting.area && !tool.placed
        ? tool.casting.area.self && tool.from
          ? `Click to point ${tool.casting.label}`
          : `Click where ${tool.casting.label} ${
              ZONE_SHAPES.find((s) => s.shape === tool.casting.area!.shape)?.aimed && !tool.from
                ? 'starts, then point it'
                : 'lands'
            }`
        : tool.casting.effect.kind === 'zone'
          ? `Place ${tool.casting.label} — Esc cancels`
        : castLimit === 1
          ? `Pick who ${tool.casting.label} lands on — Esc cancels`
          : tool.casting.guardians ? `Choose creatures to spare, then cast ${tool.casting.label}`
          : `${tool.casting.label} on ${tool.chosen.length} — add or drop anybody below, then resolve`
    : tool?.kind === 'zone' && ZONE_SHAPES.find((s) => s.shape === tool.shape)?.aimed && !tool.from
      ? 'Click the origin square, then point the shape'
      : tool?.kind === 'zone'
        ? `Move to aim the footprint — click to place, Esc cancels${
            ghostCaught ? ` · catches ${ghostCaught} creature${ghostCaught === 1 ? '' : 's'}` : ''
          }`
        : isRunning(encounter) && tool?.kind === 'walk' && selected?.id === active?.id
          ? 'Click a lit tile to move — amber needs a Dash, Esc puts the walk down'
          : isRunning(encounter) && selected && selected.id === active?.id
            ? selected.kind === 'monster'
              ? 'Run it plays this turn — or choose Move or Attack in the cockpit'
              : 'Choose Move in the cockpit to walk — clicking a monster attacks'
            : null;

  /* The FFT height readout: steps and feet at the cursor. */
  const heightAtHover = (() => {
    if (!hover) return '';
    const level = encounter.elevation?.[keyOf(hover)] ?? 0;
    const height = level === 0 ? '0 ft' : `${level > 0 ? '+' : '-'}${Math.abs(level)} · ${Math.abs(level) * 5} ft`;
    const stairs = leadsTo(hover);
    return stairs ? `${height} · ${stairs}` : height;
  })();

  /* §108: the call is GroupSaves' own state; the fight math stays here,
     taking the call as an argument rather than reading a closure. */
  /* §141: beside the saves because that is the other panel that asks the
     whole party something - and not folded into it, because a save
     resolves damage and a check is a question. */
  const askPanel = onCall ? (
    <AskTheTable
      call={call}
      onCall={onCall}
      answers={answers}
      /* §143: the answers arrive keyed by roster id; the DM reads names. */
      names={Object.fromEntries(roster.entries.map((e) => [e.id, e.build.name || 'Unnamed']))}
    />
  ) : null;

  const savesPanel = (
    <GroupSaves
      canRoll={encounter.combatants.length > 0}
      results={saveResults}
      onRoll={rollGroupSaves}
      onApply={applySaveDamage}
      onDiscard={() => setSaveResults(null)}
    />
  );

  /* §108: the shelf, its typing state and its three verbs live in
     EncounterLibrary; reseating a loaded fight stays here, because who
     is on the roster today is this screen's knowledge. */
  const libraryPanel = (
    <EncounterLibrary
      library={library}
      encounter={encounter}
      onLibraryChange={setLibrary}
      onLoad={(saved) =>
        setEncounter(loadIntoPlay(saved, new Set(roster.entries.map((e) => e.id))))
      }
    />
  );

  /*
    What the fight was worth, and the two things a table does with it.

    The halves of this app have never spoken after a fight. Hit points carry,
    because the battle screen writes the same `PlayState` the sheet reads - and
    then the fight ends and nothing else does. Every stat block has carried an
    `xp` since the bestiary landed and only the *forecast* ever read it, to say
    how hard the fight looked beforehand. Afterwards the number was thrown away
    and somebody did the arithmetic on paper.

    Two buttons, because after a fight a party does exactly two things: they
    take what they earned, and they sit down. Both write every character in one
    composed `onChange` - a loop of writes would have each build from this
    render's roster and only the last would survive.
  */
  const spoils = useMemo(() => {
    const fallen = encounter.combatants
      .filter((c) => c.kind === 'monster' && c.hp <= 0)
      .map((c) => {
        // The stat block's name, not the combatant's label: "Goblin A" and
        // "Goblin B" are two of the same thing, and the payout says so.
        const monster = c.kind === 'monster' ? byId.get(c.monsterId) : undefined;
        return { name: monster?.name ?? 'Unknown', xp: monster?.xp ?? 0 };
      });
    const inTheFight = encounter.combatants.filter((c) => c.kind === 'character').length;
    return spoilsFor(fallen, inTheFight);
  }, [encounter.combatants, byId]);

  /** Who did the most, for the debrief's headline and the chronicle's line. */
  const mvpName = (): string | undefined => {
    const best = encounter.combatants
      .filter((c) => c.kind === 'character')
      .map((c) => ({ name: nameOf(c), dealt: encounter.tally?.[c.id]?.dealt ?? 0 }))
      .sort((a, b) => b.dealt - a.dealt)[0];
    return best?.dealt ? best.name : undefined;
  };

  /** Hand out the share, once, and say so. */
  const payOut = () => {
    if (!spoils.each || encounter.paidOut) return;
    let updated = roster;
    for (const c of encounter.combatants) {
      if (c.kind !== 'character') continue;
      const entry = updated.entries.find((e) => e.id === c.rosterId);
      if (entry) updated = updatePlay(updated, entry.id, awardXp(entry.play, spoils.each));
    }
    updated = updateEncounter(
      updated,
      appendLog(
        { ...activeEncounter(updated), paidOut: spoils.total },
        `The party earns ${spoils.each} XP each. ${describeSpoils(spoils)}`,
      ),
    );
    /*
      And into the campaign, if one is being played. This is the whole of §30's
      claim on the battle screen: the chronicle is written by the app at the
      one moment it knows everything it needs to - what was beaten, how long it
      took, who did the most, what it was worth - rather than by a DM who is
      busy running the next scene. A record nobody has to keep is the only kind
      that gets kept.
    */
    if (campaign) {
      setCampaigns(
        updateCampaign(campaigns, campaign.id, (c) =>
          remember(c, {
            defeated: spoils.defeated
              .map((d) => (d.count > 1 ? `${d.count}× ${d.name}` : d.name))
              .join(', '),
            xp: spoils.total,
            ...(encounter.endedAfter ? { rounds: encounter.endedAfter } : {}),
            ...(mvpName() ? { mvp: mvpName()! } : {}),
            /* §89: the one moment the app knows how the mission ended. */
            ...(encounter.objective
              ? {
                  objective: chronicleLine(
                    encounter.objective,
                    objectiveFacts,
                    objectiveWard ? nameOf(objectiveWard) : undefined,
                  ),
                }
              : {}),
            /* §90: and the run, whole - the chronicle's reason to exist. */
            ...(encounter.delve
              ? { delve: delveLine(encounter.delve, delveProgress(delveRooms)) }
              : {}),
          }),
        ),
      );
    }
    onChange(updated);
  };

  /**
   * Everyone rests at once.
   *
   * The sheet has had both buttons since §7 and pressing them five times over
   * is the DM's least favourite part of the evening. The class-resource lists
   * each rest needs are per character, so they are gathered per character -
   * this is the same call the sheet makes, made in a loop and written once.
   */
  const landDruids = encounter.combatants.flatMap((c) => {
    if (c.kind !== 'character') return [];
    const info = derived.get(c.rosterId);
    const entry = roster.entries.find((e) => e.id === c.rosterId);
    return entry && info?.ctx.build.ruleset === '2024' && landDruidLevel(info.ctx.slices, '2024')
      ? [entry] : [];
  });

  const partyRests = (kind: 'short' | 'long') => {
    let updated = roster;
    for (const c of encounter.combatants) {
      if (c.kind !== 'character') continue;
      const entry = updated.entries.find((e) => e.id === c.rosterId);
      const info = derived.get(c.rosterId);
      if (!entry || !info) continue;
      const custom = entry.build.customResources ?? [];
      /*
        The list each rest needs, derived exactly as the sheet derives it - a
        Warlock's pact slots come back on a short rest, a Fighter's Second
        Wind does, and which is which can depend on the class level.
      */
      const shortKeys = restoredOn(info.ctx, 'short');
      const hitDice = Object.fromEntries(
        info.ctx.slices.map((sl) => [sl.klass.id, sl.entry.level]),
      );
      const chosenLand = kind === 'long' && landDruids.some((druid) => druid.id === entry.id)
        ? restLands[entry.id] ?? land2024Of(entry.play.landCircle)
        : undefined;
      const rested =
        kind === 'short'
          ? shortRest(entry.play, shortKeys, custom, easedByShortRest(info.ctx))
          : longRest(entry.play, hitDice, custom, chosenLand);
      // §254: a mummy's curse can make a night's sleep worth nothing, and it still takes its due.
      const wasted = kind === 'long' && encounter.afflictions?.some((a) => a.on === c.id && a.daily?.noRest);
      if (!wasted) updated = updatePlay(updated, entry.id, rested);
      if (kind === 'long') updated = dayPasses(fight, updated, c.id, defaultRng);
    }
    if (kind === 'long') setRestLands({});
    /* §90: a short rest during a delve is a breath of the run - counted on
       the strip and in the chapter, in the same write as the rest itself. */
    const enc = activeEncounter(updated);
    const rested =
      kind === 'short' && enc.delve
        ? { ...enc, delve: { ...enc.delve, rests: enc.delve.rests + 1 } }
        : enc;
    onChange(
      updateEncounter(
        updated,
        appendLog(
          rested,
          kind === 'short' ? 'The party takes a short rest.' : 'The party takes a long rest.',
        ),
      ),
    );
  };

  const payout = (
    <div className="debrief-payout">
      {spoils.defeated.length > 0 && (
        <p className="hint" style={{ marginTop: 8 }}>
          {describeSpoils(spoils)}
        </p>
      )}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={payOut}
          disabled={!spoils.each || !!encounter.paidOut}
          title={
            encounter.paidOut
              ? 'Already paid — a button that pays twice is a bug'
              : 'Adds the share to every character who was in the fight'
          }
        >
          {encounter.paidOut ? `Paid ${encounter.paidOut} XP` : `Award ${spoils.each} XP each`}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => partyRests('short')}>
          Short rest
        </button>
        {landDruids.map((entry) => (
          <RestLandSelect
            key={entry.id}
            label={`${entry.build.name || 'Unnamed'}: land after long rest`}
            value={restLands[entry.id] ?? land2024Of(entry.play.landCircle)}
            onChange={(land) => setRestLands((current) => ({ ...current, [entry.id]: land }))}
          />
        ))}
        <button type="button" className="btn btn-sm" onClick={() => partyRests('long')}>
          Long rest
        </button>
      </div>
    </div>
  );

  /*
    The debrief, when the dust settles: X-COM's post-mission screen as a DM's
    recap. Shown once a fight has ended and something was scored - rounds
    taken, then a row per combatant with what they dealt, took, dropped and
    suffered, MVP first. Printable on purpose: it is the recap you read to
    the table.
  */
  const debriefPanel = (() => {
    if (isRunning(encounter) || !encounter.tally) return null;
    const rows = encounter.combatants
      .map((c) => ({ id: c.id, name: nameOf(c), kind: c.kind, ...(encounter.tally![c.id] ?? {
        dealt: 0, taken: 0, kills: 0, drops: 0,
      }) }))
      .filter((r) => r.dealt || r.taken || r.kills || r.drops)
      .sort((a, b) => b.dealt - a.dealt);
    /*
      §133: the room's own damage, which has no combatant to hang off and so
      would otherwise be tallied and never seen. It sits at the bottom rather
      than in the ranking, and it is never the MVP - "the dungeon did the most
      damage" is true more often than a table would like, and is not the
      compliment that line is for.
    */
    const environment = encounter.tally![ENVIRONMENT];
    const mvp = rows[0];
    if (!rows.length && !environment) return null;
    return (
      <Panel
        title="The debrief"
        subtitle={
          !mvp
            ? 'Nobody swung; the room did the damage.'
            : encounter.endedAfter
              ? `${encounter.endedAfter} round${encounter.endedAfter === 1 ? '' : 's'}. MVP: ${mvp.name} — ${mvp.dealt} damage${mvp.kills ? `, ${mvp.kills} down` : ''}.`
              : `MVP: ${mvp.name} — ${mvp.dealt} damage.`
        }
      >
        {/* §89: how the mission went, above who hit hardest - X-COM's own
            ordering, because the objective is what the fight was for. */}
        {encounter.objective && (
          <p className="hint" style={{ marginTop: 0 }}>
            ⚑{' '}
            {chronicleLine(
              encounter.objective,
              objectiveFacts,
              objectiveWard ? nameOf(objectiveWard) : undefined,
            )}
          </p>
        )}
        {/* §90: the run, said whole where the fight is settled. */}
        {encounter.delve && (
          <p className="hint" style={{ marginTop: 0 }}>
            ⛏ {delveLine(encounter.delve, delveProgress(delveRooms))}
          </p>
        )}
        <table className="debrief">
          <thead>
            <tr>
              <th>Who</th>
              <th>Dealt</th>
              <th>Took</th>
              <th>Downed</th>
              <th>Dropped</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={row.kind === 'monster' ? 'is-monster' : ''}>
                <td>{row.name}</td>
                <td>{row.dealt}</td>
                <td>{row.taken}</td>
                <td>{row.kills || ''}</td>
                <td>{row.drops || ''}</td>
              </tr>
            ))}
            {environment && (
              <tr className="is-environment">
                <td>The room</td>
                <td>{environment.dealt}</td>
                <td>{environment.taken || ''}</td>
                <td>{environment.kills || ''}</td>
                <td>{environment.drops || ''}</td>
              </tr>
            )}
          </tbody>
        </table>
        {payout}
      </Panel>
    );
  })();

  const logPanel = (
    <>
      {(encounter.log?.length ?? 0) > 0 && (
        <Panel title="What happened" subtitle="The fight's own record, newest first.">
          {/* §80: the whole log - the bar hint had promised it for four
              sections while this sliced at twelve, and a DM reconstructing
              round two had no way to read line thirteen. It scrolls. */}
          <ul className="battle-log">
            {encounter.log!.map((entry) => (
              <li key={entry.id}>{entry.text}</li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );

  /*
    §91: the Fallen. The app notices who is at nought when the After drawer
    opens - and, at three failed saves, that the dice themselves have ruled -
    but it writes no memorial on its own: dropping to nought is not dying in
    fifth edition, and even three failures leave the table a Revivify and a
    ruling. The button is the DM's pen. Laying someone to rest edits no
    character and touches no roster entry; it writes a name, a where (the
    delve knows the room they fell in) and a date onto the campaign's roll,
    which the Campaign screen keeps and the DM can inscribe there.
  */
  /* §108: who is down and where they fell is this screen's knowledge;
     the roll, the list and the one button are FallenPanel's. */
  const fallenPanel = (() => {
    if (!campaign) return null;
    const onRoll = new Set((campaign.fallen ?? []).map((m) => m.name));
    const down = encounter.combatants
      .filter((c) => c.kind === 'character' && hpOf(c)?.now === 0)
      .map((c) => {
        const name = nameOf(c);
        const saves =
          c.kind === 'character'
            ? roster.entries.find((e) => e.id === c.rosterId)?.play.deathSaves
            : undefined;
        const fell = encounter.delve?.fallen.find((f) => f.name === name);
        const where = encounter.delve
          ? `${encounter.delve.name}${fell?.room !== undefined ? `, room ${fell.room}` : ''}`
          : undefined;
        return {
          id: c.id,
          name,
          deadByDice: !!saves && saves.failures >= 3,
          ...(where ? { where } : {}),
          onRoll: onRoll.has(name),
        };
      });
    return (
      <FallenPanel
        down={down}
        say={say}
        onLay={(soul) => {
          setCampaigns(
            updateCampaign(campaigns, campaign.id, (one) =>
              layToRest(one, { name: soul.name, ...(soul.where ? { where: soul.where } : {}) }),
            ),
          );
          setEncounter(appendLog(encounter, `${soul.name} is laid to rest.`));
        }}
      />
    );
  })();

  /*
    §80: the After drawer while the fight is still on. The debrief rightly
    waits for the dust - but pressing After mid-fight used to open a frame
    holding twelve log lines and nothing else, which read as a broken
    drawer. A running fight has running totals; say them.
  */
  const midFightPanel = (() => {
    if (!isRunning(encounter)) return null;
    // The round and whose turn it is are known from the first second; the
    // damage lead joins the line once anyone has drawn blood.
    const rows = encounter.combatants
      .map((c) => ({ name: nameOf(c), ...(encounter.tally?.[c.id] ?? { dealt: 0, taken: 0, kills: 0, drops: 0 }) }))
      .filter((r) => r.dealt || r.taken);
    const lead = rows.length ? [...rows].sort((a, b) => b.dealt - a.dealt)[0] : null;
    return (
      <Panel
        title="So far this fight"
        subtitle={`Round ${encounter.round}${active ? ` · ${nameOf(active)} is up` : ''} · ${lead ? `leading damage: ${lead.name} (${lead.dealt}).` : 'no damage dealt yet.'}`}
      >
        <p className="muted" style={{ margin: 0 }}>
          The full debrief - the table, the MVP, the payout - arrives when the fight ends.
        </p>
      </Panel>
    );
  })();

  /*
    The stage, and the two drawers that used to sit above and below it.

    Until §31.3 all of this was one Panel: house rules, a dungeon picker, six
    toggles, the map, a sight report and the whole zone kit, stacked in a
    column that scrolled. The map was the fifth thing down and everything
    opened underneath pushed it further away - exactly backwards for the one
    element every person at the table is looking at.

    Split three ways. The stage floats free and fills the screen; the controls
    that set the field and the controls that put spells on the ground become
    drawers the command bar slides over it. Nothing inside any of them
    changed - this is a move, not a rewrite.
  */
  /*
    The map with the tactical readouts floated over it, the way squad-tactics
    screens annotate the field itself rather than a sidebar. The hint says what
    the current tool wants; the height readout answers "how high is that" at
    the cursor; the legend keeps the keyboard discoverable.
  */
  const aimPlay = tool?.kind === 'aim' && tool.strikes.length === 1
    ? roster.entries.find((e) => encounter.combatants.some((c) => c.id === tool.attackerId && c.kind === 'character' && c.rosterId === e.id))?.play
    : undefined;
  const aimTrades = aimPlay && tool?.kind === 'aim' ? tradesOf(tool.strikes[0], sneakGone(aimPlay, encounter)) : null;
  const aimPicks = tool?.kind === 'aim' && aimTrades ? picksOf(tool.strikes[0]) : [];
  const mapStage = (
      <div className="map-stage">
        {hint && (
          <div className="hud-hint" role="status">
            {hint}
          </div>
        )}
        {hover && (
          <div className="hud-height">
            <span className="hud-k">Height</span>
            <b>{heightAtHover}</b>
          </div>
        )}
        {/* The phase card, replayed by key on every advance. Decorative:
            the turn panel announces the same turn accessibly. */}
        {banner?.text && (
          <div key={banner.seq} className="turn-banner" aria-hidden="true">
            {banner.text}
          </div>
        )}
        {/*
          The shot list, floating along the map's bottom edge - the chips
          sit where the shooting is, X-COM's shot bar. Same resolveAim as
          clicking a token.
        */}
        {tool?.kind === 'aim' && (
          <div className="hud-aim-row">
            <button
              type="button"
              className="hud-aim-banner"
              onClick={() => setAim(null)}
              title="Press to cancel"
            >
              Aiming:{' '}
              <b>
                {tool.oneByOne
                  ? `${tool.strikes[0].label} ×${tool.strikes.length}`
                  : tool.strikes.map((s) => s.label).join(', ')}
              </b>{' '}
              — Esc cancels
            </button>
            {/* §242: what to give Sneak Attack dice up for, settled before the swing. */}
            {aimTrades?.trades.map(({ id, name, cost }) => (
              <button
                key={id}
                type="button"
                className="hud-target"
                aria-pressed={aimPicks.includes(id)}
                title={`Cunning Strike: give up ${cost}d6 of Sneak Attack if it lands`}
                onClick={() => {
                  const strike = withTrades(tool.strikes[0], toggled(id, aimPicks, aimTrades));
                  if (strike) setTool({ ...tool, strikes: [strike] });
                }}
              >
                {name} −{cost}d6
              </button>
            ))}
            {!tool.oneByOne && tool.monsterCost && tool.strikes.length > 1 && (
              <button
                type="button"
                className="hud-target"
                onClick={() => setTool({ ...tool, oneByOne: true, routine: true })}
              >
                One swing at a time
              </button>
            )}
            {tool.oneByOne && tool.strikes.length > 1 && (
              <button
                type="button"
                className="hud-target"
                title="The next target takes all of them"
                onClick={() => setTool({ ...tool, oneByOne: false })}
              >
                All {tool.strikes.length} at one
              </button>
            )}
            {aimTargets.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`hud-target ${t.foe ? '' : 'is-friend'}`}
                title={`${t.name} — ${Math.round(t.chance * 100)}% to hit, about ${
                  Math.round(t.expected * 10) / 10
                } damage${t.cover === 'none' ? '' : `, behind ${t.cover} cover (+${COVER_AC[t.cover]} AC)`}${
                  t.blocked ? ', no line of sight' : ''
                }${t.flanking ? '. Flanked — advantage, if your table uses the optional rule' : ''}${
                  t.high ? `. High ground: +${t.high * 5} ft over them` : ''
                }`}
                onClick={() => {
                  const target = encounter.combatants.find((c) => c.id === t.id);
                  if (target) resolveAim(target);
                }}
              >
                <b>{t.name}</b>
                <span className="hud-odds">{Math.round(t.chance * 100)}%</span>
                <span className="hud-exp">~{Math.round(t.expected)} dmg</span>
                {t.cover !== 'none' && <i>{t.cover === 'half' ? 'cover' : '¾ cover'}</i>}
                {t.blocked && <i>no sight</i>}
                {t.flanking && <i className="is-boon">flanked</i>}
                {t.high > 0 && <i className="is-boon">high ground</i>}
              </button>
            ))}
          </div>
        )}
        {/* §166: a cast, on the same bar - who it lands on, what each of them
            is likely to roll, and one press to resolve it. */}
        {tool?.kind === 'cast' && (
          <div className="hud-aim-row">
            <button
              type="button"
              className="hud-aim-banner"
              onClick={() => setTool(null)}
              title="Press to cancel. The slot stays spent; Undo gives it back"
            >
              <b>
                {tool.casting.label}
                {tool.casting.effect.kind === 'sure' && tool.casting.effect.times > 1
                  ? ` ×${tool.casting.effect.times}`
                  : ''}
              </b>{' '}
              · {castLine} — Esc cancels
            </button>
            {/* Blinded or deafened, or §241 which ability Hex is on: the caster's
                choice, made before the cast lands. */}
            {choicesOf(tool.casting.effect).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className="hud-target"
                aria-pressed={chosenOf(tool.casting.effect) === id}
                onClick={() => {
                  const effect = withChoice(tool.casting.effect, id);
                  if (effect) setTool({ ...tool, casting: { ...tool.casting, effect } });
                }}
              >
                {label}
              </button>
            ))}
            {castTargets.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`hud-target ${t.foe === (tool.casting.effect.kind === 'heal') ? 'is-friend' : ''}`}
                aria-pressed={castLimit > 1 ? t.chosen : undefined}
                title={
                  t.spared
                    ? `${t.name} — ${t.spared}`
                    : t.fail === undefined
                    ? `${t.name} — ${t.hp.now} of ${t.hp.max} hit points`
                    : `${t.name} — ${Math.round(t.fail * 100)}% to fail the save${
                        t.notes.length ? ` (${t.notes.join('; ')})` : ''
                      }`
                }
                onClick={() => pickForCast(t.id)}
              >
                <b>{t.name}</b>
                {t.fail === undefined ? (
                  <span className="hud-exp">
                    {t.spared ?? `${t.hp.now}/${t.hp.max}`}
                  </span>
                ) : (
                  <span className="hud-odds">{Math.round(t.fail * 100)}% fail</span>
                )}
              </button>
            ))}
            {tool.casting.effect.kind === 'zone' && tool.placed && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => landCast(tool.chosen)}>
                Place {tool.casting.label}
              </button>
            )}
            {!!tool.casting.sculpt && !!tool.placed && tool.chosen.length > 0 && (
              <div className="hud-spare" role="group" aria-label="Sculpt Spells">
                <span>Sculpt Spells · spare up to {tool.casting.sculpt}</span>
                {castTargets.filter((t) => t.chosen && t.id !== tool.casterId).map((t) => {
                  const spared = tool.spared ?? [];
                  return (
                    <button key={t.id} type="button" className="hud-target"
                      aria-pressed={spared.includes(t.id)}
                      disabled={!spared.includes(t.id) && spared.length >= tool.casting.sculpt!}
                      onClick={() => setTool({ ...tool, spared: spared.includes(t.id) ? spared.filter((id) => id !== t.id) : [...spared, t.id] })}
                    >Spare {t.name}</button>
                  );
                })}
              </div>
            )}
            {castLimit > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={tool.casting.guardians ? !tool.placed : !tool.chosen.length}
                onClick={() => landCast(tool.chosen)}
              >
                {tool.casting.guardians ? `Cast ${tool.casting.label}` : `Resolve on ${tool.chosen.length}`}
              </button>
            )}
          </div>
        )}
        {/*
          The same banner for the other armed tool. An aim has said what it is
          in hand since §18.1 and a shove never did - you armed it from a menu
          that then closed, and nothing on screen said the next click would be
          a contest rather than a selection. §39 made that worse by adding a
          third mode to the same gesture, so it is fixed here rather than
          left for whoever hits it.
        */}
        {/* §137: the `&& !aim` this used to carry is gone - it guarded
            against holding a grab and an aim at once, which ADR-0001 made
            a state that cannot be written down. */}
        {tool?.kind === 'grab' && (
          <div className="hud-aim-row">
            <button
              type="button"
              className="hud-aim-banner"
              onClick={() => setGrab(null)}
              title="Press to cancel"
            >
              {tool.mode === 'grapple'
                ? 'Grappling: '
                : tool.mode === 'prone'
                  ? 'Tripping: '
                  : 'Shoving: '}
              <b>click whoever is within reach</b> — Esc cancels
            </button>
          </div>
        )}
        {tool?.kind === 'door' && (
          <div className="hud-aim-row">
            <button type="button" className="hud-aim-banner" onClick={() => setTool(null)} title="Press to cancel">
              Doors: <b>click a square beside one to {tool.lock ? 'lock or unlock' : 'open or shut'} it</b> — Esc when done
            </button>
          </div>
        )}
        {tool?.kind === 'way' && (
          <div className="hud-aim-row">
            <button type="button" className="hud-aim-banner" onClick={() => setTool(null)} title="Press to cancel">
              The way to {scenes.find((s) => s.id === tool.to)?.name}: <b>click the square it leaves from</b> — Esc cancels
            </button>
          </div>
        )}
        {/* §196: live whatever the phones are doing. The first answer settles it. */}
        {held && !!openAsks?.length && holder && (
          <div className="hud-ask-row" role="group" aria-label="Reactions">
            {openAsks.map((q) => {
              const who = nameOf(encounter.combatants.find((c) => c.id === q.combatantId)!);
              return (
                <div key={q.id} className="hud-ask">
                  <span role="status">
                    <b>{who}</b> may swing as {nameOf(holder)} {q.when === 'leaves' ? 'leaves their reach' : 'comes within reach'}. Asked on their phone too.
                  </span>
                  <button type="button" className="btn btn-sm btn-primary" aria-label={`${who} swings`} onClick={() => setHeld(answered(held, q.id, true))}>
                    Swing
                  </button>
                  <button type="button" className="btn btn-sm" aria-label={`${who} lets it go`} onClick={() => setHeld(answered(held, q.id, false))}>
                    Let it go
                  </button>
                </div>
              );
            })}
            <button type="button" className="btn btn-sm" onClick={() => setHeld(null)}>
              Call off the move
            </button>
          </div>
        )}
        {/* §204: the same, for a blow that has landed and not yet hurt, and §214's for one that has. */}
        {waiting && (
          <div className="hud-ask-row" role="group" aria-label="Reactions">
            <div className="hud-ask">
              <span role="status">
                <b>{nameOf(encounter.combatants.find((c) => c.id === waiting.targetId)!)}</b>{' '}
                {waiting.question.when === 'casts'
                  ? `sees ${waiting.question.who} casting ${waiting.question.with}`
                  : waiting.question.when === 'hurt'
                    ? `has been hurt by ${waiting.question.who}`
                    : waiting.question.when === 'swung'
                      ? `has been attacked by ${waiting.question.who ?? 'something'}, and may hit back`
                      : waiting.question.when === 'caught'
                        ? `has stopped ${waiting.question.with} dead, and may send it on`
                    : `is hit by ${waiting.question.with}${waiting.question.total === undefined ? '' : ` (${waiting.question.total})`}`}
                .
                {seatAsk && ' Asked on their phone too.'}
              </span>
              {waiting.question.choices?.map((choice) => (
                <button key={choice.id} type="button" className="btn btn-sm btn-primary" onClick={() => answerPaused(choice.id)}>
                  {choice.label}
                </button>
              ))}
              <button type="button" className="btn btn-sm" onClick={() => answerPaused(null)}>
                {waiting.question.when === 'hit' ? 'Take it' : 'Let it go'}
              </button>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => setPaused(null)}>
              Call it off
            </button>
          </div>
        )}
        {/* §190: asked, never done for them. One of the party on the stairs is
            not the party gone down them, and the DM is who can tell. */}
        {(!tool || tool.kind === 'walk') && leaving && (
          <div className="hud-aim-row" role="status">
            <span className="hud-aim-banner">
              {nameOf(leaving.who)} is at the way to <b>{leaving.way.to.name}</b>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => goToScene(roster, leaving.way.to.id, true, undefined, leaving.way.id)}
            >
              Take the party through
            </button>
          </div>
        )}
        {(() => {
          /* One props object, two cameras: the flat map that prints and
             paints, and the 3D board. Same tokens, same washes, same
             handlers.
             §104: typed against the shared contract, because a JSX spread
             from an untyped literal deletes props without a word - which
             is how sprung traps once went missing from one view. */
          const mapProps: MapCoreProps = {
            dungeon,
            art,
            /* §81: sprung traps are drawn for everyone - that is what being
               sprung means. Armed ones are not, and `authoring` stays off:
               this is the table's map, not the workshop's. */
            sprung: encounter.sprung,
            ways: ways.flatMap(({ at, to }) => (at ? [{ at, label: to.name }] : [])),
            // While aiming, each targetable token carries its odds - the
            // same number the chip shows, floated over the head X-COM puts
            // it on.
            tokens: tool?.kind === 'aim'
              ? tokens.map((t) => {
                  const shot = aimTargets.find((a) => a.id === t.id);
                  return shot ? { ...t, odds: `${Math.round(shot.chance * 100)}%` } : t;
                })
              : foresight && foresight.incoming.size
                ? /* §88: the same chip §18.1 floats over a head, carrying the
                     other direction - what is expected to land ON you when
                     the monsters take their turns. An armed aim wins the
                     channel outright; two numbers over one head is noise. */
                  tokens.map((t) => {
                    const dmg = foresight.incoming.get(t.id);
                    return dmg !== undefined ? { ...t, odds: `~${Math.max(1, Math.round(dmg))}` } : t;
                  })
                : tokens,
            terrain: encounter.terrain,
            elevation: encounter.elevation,
            sight: sightLines,
            zones: [
              ...(encounter.zones ?? []).map((zone) => ({
                id: zone.id,
                label: zone.label + (zone.rounds !== undefined ? ` (${zone.rounds})` : ''),
                tint: zone.tint,
                origin: zone.at,
                squares: zoneSquares(zone),
              })),
              ...ghostZone,
              /*
                §88: the danger wash rides the zones channel - squares,
                precomputed, tinted, exactly what the channel carries - so
                both renderers draw it without learning a new prop. Tint 0
                is the red one; the empty label keeps the board quiet. It
                lives only in these props, never in the encounter, so it
                cannot leak into pathing, hazards or a save.
              */
              /* §89: the mark, drawn the way the danger wash is - squares,
                 tinted, labelled - but from the encounter, because unlike a
                 forecast it is a fact about the fight. Tint 1 is the green:
                 a goal, not a warning. */
              ...(encounter.objective?.kind === 'reach' && encounter.objective.squares.length
                ? [
                    {
                      id: 'objective-mark',
                      label: 'The mark',
                      tint: 1,
                      origin: encounter.objective.squares[0],
                      squares: encounter.objective.squares,
                    },
                  ]
                : []),
              ...(foresight && foresight.danger.length
                ? [
                    {
                      id: 'foresight-danger',
                      label: '',
                      tint: 0,
                      origin: foresight.danger[0],
                      squares: foresight.danger,
                    },
                  ]
                : []),
            ],
            reach,
            intents: foresight?.segments ?? [],
            /* §85: one square, both renderers. The keyboard's cursor wins
               over the pointer's when it is down, because it is the one that
               had to be summoned - a hover is where the mouse happens to be,
               and a board cursor is where somebody put it. */
            cursor:
              pointer.cursor ??
              boardAt ??
              (tool?.kind === 'zone' || tool?.kind === 'way' || tool?.kind === 'door' || (tool?.kind === 'cast' && tool.casting.area) ? hover : null),
            note: rulerNote,
            noteAt: measuring?.to ?? null,
            ruler: measuring ? { points: measuring.points } : null,
            arc:
              tool?.kind === 'zone' && hover && (tool.from ?? selected?.at)
                ? { from: (tool.from ?? selected?.at)!, to: hover }
                : null,
            fog,
            gloom,
            onMove,
            onPaint: pointer.armed ? pointer.point : paintAt,
            onHover: setHover,
            onTokenClick: pointer.armed
              ? (id: string) => {
                  const hit = tokens.find((t) => t.id === id);
                  if (hit) pointer.point(hit.at);
                }
              : tokenClick,
            pings: talk?.pings,
            dice: talk?.lastRoll,
            pointing: pointer.armed,
            onPoint: talk && pointer.point,
            drawings,
            weather: encounter.weather,
            pen: penDown ? { tint: 0, draw: drawInk } : undefined,
            onTokenOpen: (id: string) => popOut(id),
            camera,
            onCamera: setCamera,
            // Keep whoever is up in sight - but only once they have left the
            // window, which at the fitted view never happens. Each map
            // projects the square itself; see `useMapCamera`.
            //
            // §85: the cursor outranks the turn while it is down. Arrowing
            // off the visible edge of a zoomed-in board and having the camera
            // stay behind is the one way to lose a cursor entirely, and the
            // machinery to prevent it was already here.
            focus: boardAt ?? (isRunning(encounter) ? (drawnAt(active) ?? null) : null),
          };
          const shown = onStorey(mapProps, storey);
          drawn.current = shown;
          if (view === '3d') return <Board3D {...shown} lens={lens} strokes={tool?.kind === 'mark'} />;
          return <DungeonMap {...shown} />;
        })()}
        {/* §79: the one-line reminder stays on the glass; the full list
            moved into the Keys dialog, which a keyboard and a finger can
            actually reach - the old legend was aria-hidden with
            pointer-events: none, documenting the keyboard to everyone
            except keyboard users.

            §85: with the cursor down the same strip says where it is, and
            *that* line is not aria-hidden - it is the region, in §79's sense,
            so a reader hears each square as the arrows walk over it. This is
            the half of the canvas problem §79 could only work around: the
            board can now be read as well as driven, in either view. One
            element either way, so nothing is announced twice. */}
        {boardAt ? (
          <div className="hud-legend" role="status">
            {cursorSays}
          </div>
        ) : (
          <div className="hud-legend" aria-hidden="true">
            Space ends the turn · Esc cancels · ? shows every key
          </div>
        )}
      </div>
  );

  /*
    Everything about how the table is looking at the board, in one place.

    The view toggle used to live inside the Field drawer, behind two clicks,
    which is a strange home for the control you reach for most often in a fight.
    §34 put it on the board's top left corner, over the squares there, and rooms
    are numbered from the top left. §186 moved it into the right-hand column,
    which the board already makes room for.
  */
  const viewTools = (
      <div className="hud-cam btl-view">
        <div className="seg" role="group" aria-label="Map view">
          <button
            type="button"
            className={view === 'map' ? 'is-on' : ''}
            aria-pressed={view === 'map'}
            aria-label="Plan view"
            title="Top-down. The view that prints."
            onClick={() => setView('map')}
          >
            Plan
          </button>
          {canUseWebGl() && (
            <button
              type="button"
              className={view === '3d' ? 'is-on' : ''}
              aria-pressed={view === '3d'}
              aria-label="3D view"
              title="The board in 3D. Drag to turn it, scroll to come closer, middle-drag to slide."
              onClick={() => setView('3d')}
            >
              3D
            </button>
          )}
        </div>
        <FloorPicker
          storeys={dungeon.storeys}
          storey={storey}
          tokens={tokens}
          pings={talk?.pings}
          onPick={goStorey}
        />
        <div className="hud-cam-row">
          <div className="seg">
            <button
              type="button"
              onClick={() => zoomBy(1 / 1.3)}
              disabled={view !== '3d' && camera.scale <= 1}
              aria-label="Zoom out"
            >
              −
            </button>
            <button type="button" onClick={fitView} aria-label="Fit the whole map">
              Fit
            </button>
              <button
                type="button"
                onClick={fitFight}
                disabled={!encounter.combatants.some((c) => c.at)}
                aria-label="Close in on the fight"
                title="Close in on the fight — F"
              >
                Fight
              </button>
            <button
              type="button"
              onClick={() => zoomBy(1.3)}
              disabled={view !== '3d' && camera.scale >= closest(dungeon.width)}
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
          {view !== '3d' && <span className="hud-zoom-n">{camera.scale.toFixed(1)}×</span>}
        </div>
        {view === '3d' && (
          <div className="seg" role="group" aria-label="Turn the board">
            <button type="button" aria-label="Turn left" title="Turn the board — Q" onClick={() => lens.current?.turn(-Math.PI / 4)}>
              ⟲
            </button>
            <button type="button" aria-label="Turn right" title="Turn the board — E" onClick={() => lens.current?.turn(Math.PI / 4)}>
              ⟳
            </button>
          </div>
        )}
        {/*
          §88: the two futures, beside the camera because they answer the
          same question the view toggle does - how the table is looking at
          the board. Offered before the fight starts on purpose: placing
          the party against the wash is the deployment phase every tactics
          game runs, and the one moment the warning is cheapest to heed.
        */}
        <div className="seg">
          <button
            type="button"
            aria-pressed={showDanger}
            className={showDanger ? 'is-on' : ''}
            title="Wash every square an enemy could reach and strike on its next turn — reach, not a promise of a clear shot"
            onClick={() => setShowDanger((was) => !was)}
          >
            Danger
          </button>
          <button
            type="button"
            aria-pressed={showIntents}
            className={showIntents ? 'is-on' : ''}
            title="Draw what each enemy will do when its turn comes — the walk dashed, the strike solid, the expected damage over its target"
            onClick={() => setShowIntents((was) => !was)}
          >
            Intents
          </button>
        </div>
        {/* §172: beside Keys, so the column is no taller over the board. */}
        <div className="hud-cam-row">
          <div className="seg">
            <ShortcutsHelp
              open={keysOpen}
              onOpen={() => setKeysOpen(true)}
              onClose={() => setKeysOpen(false)}
              shortcuts={[
                { keys: 'Space or N', does: 'End the turn' },
                // §85: first in the list under Space, because it is the one
                // that makes the board itself reachable.
                { keys: 'Arrow keys', does: 'Move the board cursor - the first press summons it' },
                ...((dungeon.storeys ?? 1) > 1
                  ? [{ keys: 'PgUp / PgDn', does: 'The next floor, or the one before' }]
                  : []),
                { keys: 'Enter', does: 'Act on the cursor - the same as clicking that square' },
                { keys: 'Esc', does: 'Cancel what is armed - a move, an aim, the cursor, a drawer' },
                { keys: 'Hold H', does: 'Fade the HUD to see the whole board' },
                { keys: 'Double-click a token', does: 'Open its sheet or stat block' },
                { keys: 'Alt+click', does: 'Point at a square for everybody - or press Point, then click or use the arrows and Enter' },
                { keys: 'Ctrl+Z while drawing', does: 'Rub out your last line' },
                { keys: 'W A S D', does: 'Pan the camera' },
                { keys: '+ / −', does: 'Zoom in and out' },
                  { keys: '0', does: 'Fit the whole map' },
                  { keys: 'F', does: 'Close in on the fight' },
                { keys: 'Q / E', does: 'Turn the 3D board' },
                { keys: '?', does: 'Open this list' },
              ]}
            />
          </div>
          <div className="seg">
            {talk && (
              <button
                type="button"
                className={pointer.armed ? 'is-on' : ''}
                aria-pressed={pointer.armed}
                title="Point at a square for everybody to see — Alt+click does the same"
                onClick={() => {
                  setPenDown(false);
                  pointer.toggle();
                }}
              >
                Point
              </button>
            )}
            <button
              type="button"
              className={penDown ? 'is-on' : ''}
              aria-pressed={penDown}
              title="Draw on the map. The players see what is on ground they know"
              onClick={() => {
                if (pointer.armed) pointer.toggle();
                setTool(null);
                setPenDown(!penDown);
              }}
            >
              Draw
            </button>
          </div>
          {penDown && (
            <div className="seg" role="group" aria-label="Drawings">
              <button type="button" disabled={!lastInk} title="Your last line. Ctrl+Z does the same" onClick={rubLast}>
                Rub out
              </button>
              <button type="button" disabled={!encounter.drawings?.length} title="Everybody's lines, the players' too" onClick={() => setInk([])}>
                Clear
              </button>
            </div>
          )}
        </div>
      </div>
  );

  const scenesPanel = (
    <Suspense fallback={null}><ScenesPanel
      scenes={scenes}
      here={here}
      encounter={encounter}
      dungeons={dungeonLibrary}
      fights={library}
      ways={ways}
      onWay={(to, id) => {
        setTool({ kind: 'way', to, id });
        setDrawer(null); // it lies over the squares this is about to need
      }}
      onRemoveWay={(id) => {
        setTool(drop('way'));
        commit(removeWay(roster, id));
      }}
      onGo={(id, withParty) => goToScene(roster, id, withParty)}
      onAdd={addSceneFrom}
      onRename={(id, name) => commit(renameScene(roster, id, name))}
      onRemove={(id) => {
        setTool(drop('way'));
        commit(removeScene(roster, id));
      }}
    /></Suspense>
  );

  /** What the field is: the ground under the fight, and how it is being looked at. */
  const fieldPanel = (
    <Panel
      title="The field"
      subtitle="The ground you are fighting on, and how the table is looking at it."
    >
      {/*
        §75: the panel leads with its verbs - load a place, seat everyone -
        and the switches follow. The picker is the Dungeons tab's drawer,
        read-only from here; loading copies the saved map's fields onto the
        live encounter in one write, and tokens come off, because the rooms
        they stood in are gone.
      */}
      {dungeonLibrary.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <label className="checkbox">
            <span>Replace this map</span>
            <select
              aria-label="Load a saved dungeon"
              value=""
              onChange={(e) => {
                const saved = dungeonLibrary.find((d) => d.id === e.target.value);
                if (saved) {
                  setEncounter(applyDungeon(encounter, saved.map, (id) => byId.get(id)));
                  // Same reason as the deployment: the map changed behind the
                  // drawer this select is in.
                  say?.(`Loaded ${saved.name}.`);
                }
              }}
            >
              <option value="">— saved on the Dungeons screen —</option>
              {dungeonLibrary.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <p className="muted" style={{ margin: '0 0 8px' }}>
        {dungeon.rooms.length === 0
          ? 'A blank grid. Each square is 5 ft.'
          : layout
            ? `Hand-built · ${dungeon.rooms.length} ${dungeon.rooms.length === 1 ? 'room' : 'rooms'} · each square is 5 ft.`
            : `Seed ${seed} · ${dungeon.rooms.length} rooms · each square is 5 ft.`}
        {' '}Rooms, corridors and denizens are drawn on the Dungeons screen; this drawer
        loads what it saves.
      </p>

      {/*
        §81: the secret rooms, and the DM's hand on the reveal.

        The reveal is deliberately a button rather than something the walk
        does by itself. A hidden room is found by a search, a spoken
        description, a lever somebody pulled - none of which this app sees.
        What it can do is make the moment one click, and then be honest
        everywhere at once: the floor appears, the pathing allows it, the
        fog re-derives, both renderers draw it.
      */}
      {secretRooms(authored, encounter.revealed).length > 0 && (
        <div className="btl-secrets">
          <span className="k">Not yet found</span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {secretRooms(authored, encounter.revealed).map((room) => (
              <button
                key={room.id}
                className="btn btn-sm"
                title={`Put room ${room.id} on the map - ${room.w}×${room.h} squares at ${room.x},${room.y}`}
                onClick={() =>
                  setEncounter(
                    appendLog(
                      revealRoom(encounter, room.id),
                      `The party finds a hidden room (room ${room.id}).`,
                    ),
                  )
                }
              >
                Reveal room {room.id}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <button
          className="btn btn-sm"
          disabled={!encounter.combatants.length}
          onClick={deploy}
        >
          Put everyone on the map
        </button>
        {tokens.length > 0 && (
          <button
            className="btn btn-sm"
            onClick={() =>
              setEncounter(
                encounter.combatants.reduce(
                  (acc, c) => placeCombatant(acc, c.id, undefined),
                  encounter,
                ),
              )
            }
          >
            Take them off
          </button>
        )}
      </div>


            {/*
        The optional rules, where the rule applies. Off is the book: the
        app's claim is that it plays fifth edition, and a number quietly
        disagreeing with it would make every other number harder to trust.
        The log names each one either way, so a fight can be read back and
        understood whichever way the switch was set.
      */}
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', margin: '8px 0' }}>
        {HOUSE_RULE_INFO.map((rule) => (
          <label className="checkbox" key={rule.id} title={rule.hint}>
            <input
              type="checkbox"
              checked={houseRules[rule.id]}
              onChange={(e) => setHouseRules({ ...houseRules, [rule.id]: e.target.checked })}
            />
            <span>{rule.label}</span>
          </label>
        ))}
      </div>

      <div className="row" style={{ alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <label className="checkbox" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={showSight}
            onChange={(e) => setShowSight(e.target.checked)}
          />
          <span>Sight lines from whoever is selected</span>
        </label>
        <label className="checkbox" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={!!encounter.fog}
            onChange={(e) => setEncounter({ ...encounter, fog: e.target.checked || undefined })}
          />
          <span>Fog of war</span>
        </label>
        {encounter.fog && (
          <label className="checkbox" style={{ margin: 0 }} title="Each phone shows what that character sees and has seen. Off, everybody has the party's map.">
            <input
              type="checkbox"
              checked={!!encounter.apart}
              onChange={(e) => setEncounter({ ...encounter, apart: e.target.checked || undefined })}
            />
            <span>Each player has their own map</span>
          </label>
        )}
        {encounter.fog && encounter.apart && (
          <button
            className="btn btn-sm"
            title="They meet, and tell each other what they found. Everybody gets the party's map."
            onClick={() => {
              const all = packSquares(encounter.explored ?? [], dungeon);
              setEncounter({
                ...encounter,
                mapped: Object.fromEntries(
                  encounter.combatants.flatMap((c) => (c.kind === 'character' ? [[c.rosterId, all]] : [])),
                ),
              });
            }}
          >
            They compare maps
          </button>
        )}
      </div>


      {/*
        The lines in words, because a DM narrates: "the archer cannot see
        Goblin B" is a sentence before it is a dashed line. Cover is a note
        rather than a modifier - whether that pillar counts is a ruling.
      */}
      {showSight && selected?.at && sightLines.length > 0 && (
        <p className="muted sight-report" style={{ marginTop: 8 }}>
          <b>{selected ? nameOf(selected) : ''}</b> sees{' '}
          {sightLines.filter((l) => l.visible).length
            ? sightLines
                .filter((l) => l.visible)
                .map((l) =>
                  l.cover === 'none'
                    ? l.name
                    : `${l.name} (${l.cover} cover, +${COVER_AC[l.cover]} AC)`,
                )
                .join(', ')
            : 'nobody'}
          {sightLines.some((l) => !l.visible) && (
            <>
              {' '}
              — cannot see{' '}
              {sightLines
                .filter((l) => !l.visible)
                .map((l) => l.name)
                .join(', ')}
            </>
          )}
          .
        </p>
      )}
      {showSight && !selected?.at && (
        <p className="muted" style={{ marginTop: 8 }}>
          Select somebody who is on the map to see their sight lines.
        </p>
      )}

      {!!encounter.mapLayout?.gates?.length && (
        <>
          <h4 className="panel-sub" style={{ marginTop: 16 }}>Doors</h4>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {([['Open and shut doors', {}], ['Lock doors', { lock: true }]] as const).map(([label, more]) => {
              const on = tool?.kind === 'door' && !!tool.lock === ('lock' in more);
              return (
                <button
                  key={label}
                  type="button"
                  className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    putDownTools();
                    if (!on) setTool({ kind: 'door', ...more });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <p className="muted">Players open the unlocked ones themselves, from the square beside.</p>
        </>
      )}

      {/*
        Light, §40. The one control that matters is the first: a dungeon is
        dark, and that single field is what makes darkvision - a trait the
        Builder rates and the battle had never once read - change anything.
      */}
      <h4 className="panel-sub" style={{ marginTop: 16 }}>Light</h4>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <label className="field field-sm" style={{ margin: 0 }}>
          <span>Where no light reaches</span>
          <select
            aria-label="Ambient light"
            value={ambient}
            onChange={(e) => setEncounter(setAmbientLight(encounter, e.target.value as LightLevel))}
          >
            <option value="bright">Bright — daylight</option>
            <option value="dim">Dim — dusk, or a lit hall beyond the lamps</option>
            <option value="dark">Dark — an unlit dungeon</option>
          </select>
        </label>
        <label className="field field-sm" style={{ margin: 0 }} title="Everybody sees it on the 3D board. It changes no rolls.">
          <span>Weather, on the 3D board</span>
          <select
            aria-label="Weather"
            value={encounter.weather ?? ''}
            onChange={(e) => setEncounter({ ...encounter, weather: e.target.value || undefined })}
          >
            <option value="">None</option>
            {WEATHERS.map(({ id, label }) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {LIGHT_KINDS.map((kind) => (
          <button
            key={kind.id}
            type="button"
            className={`btn btn-sm ${tool?.kind === 'light' && tool.lightKind === kind.id ? 'btn-primary' : ''}`}
            title={kind.hint}
            aria-pressed={tool?.kind === 'light' && tool.lightKind === kind.id}
            onClick={() => {
              const same = tool?.kind === 'light' && tool.lightKind === kind.id;
              putDownTools();
              if (!same) setPlacingLight(kind.id);
            }}
          >
            {kind.label}
          </button>
        ))}
      </div>
      {tool?.kind === 'light' && (
        <p className="hint" style={{ marginTop: 0 }}>
          Click the map to put it down — Esc puts it back.
          {selected && ' Or hand it to whoever is selected, and it walks with them.'}
        </p>
      )}
      {tool?.kind === 'light' && selected && (
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <button
            className="btn btn-sm"
            onClick={() => {
              const kind = LIGHT_KINDS.find((k) => k.id === tool.lightKind);
              setPlacingLight(null);
              if (!kind) return;
              setEncounter(
                appendLog(
                  addLight(encounter, {
                    label: kind.label,
                    carriedBy: selected.id,
                    bright: kind.bright,
                    dim: kind.dim,
                    // Darkness cast on a held object is the way the spell is
                    // actually used - a pebble in a fist - and dropping this
                    // would hand somebody a light with no radius at all.
                    ...(kind.darkness ? { darkness: kind.darkness } : {}),
                  }),
                  kind.darkness
                    ? `${nameOf(selected)} carries the darkness with them.`
                    : `${nameOf(selected)} lights a ${kind.label.toLowerCase()}.`,
                ),
              );
            }}
          >
            Give it to {nameOf(selected)}
          </button>
        </div>
      )}

      {(encounter.lights ?? []).length > 0 && (
        <ul className="light-list">
          {(encounter.lights ?? []).map((light) => {
            const bearer = light.carriedBy
              ? encounter.combatants.find((c) => c.id === light.carriedBy)
              : undefined;
            return (
              <li key={light.id} className={light.out ? 'is-out' : ''}>
                <b>{light.label}</b>
                <span className="muted">
                  {' '}
                  {light.darkness ? `${light.darkness} ft sphere` : `${light.bright}/${light.dim} ft`} ·{' '}
                  {bearer
                    ? `carried by ${nameOf(bearer)}`
                    : light.at
                      ? `at ${placeShort(light.at)}`
                      : 'nowhere'}
                  {light.out ? ' · out' : ''}
                </span>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    setEncounter(
                      appendLog(
                        toggleLightOut(encounter, light.id),
                        `The ${light.label.toLowerCase()} is ${light.out ? 'lit again' : 'snuffed'}.`,
                      ),
                    )
                  }
                >
                  {light.out ? 'Light it' : 'Snuff'}
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setEncounter(removeLight(encounter, light.id))}
                  aria-label={`Remove the ${light.label}`}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

    </Panel>
  );

  /*
    Spells on the ground. Since §23.1 a zone carries what it DOES - the shelf
    loads the SRD's standing hazards, and the placed zone bites for real:
    entry damage, end-of-turn damage, real saves, walls of force nobody walks
    through. The custom slate still places a drawn-only area for everything
    richer than the model.
  */
  const zonePanel = (
    <Panel
      title="Areas"
      subtitle="Spells on the ground. They bite for real — damage, saves, walls nobody walks through."
    >
      <div className="zone-kit">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="field field-sm">
            <span>Spell</span>
            <select
              aria-label="Load a hazard from the shelf"
              value={zoneForm.preset}
              onChange={(e) => {
                const preset = ZONE_PRESETS.find((p) => p.id === e.target.value);
                if (!preset) return;
                setZoneForm({
                  ...zoneForm,
                  preset: preset.id,
                  label: preset.id === 'custom' ? '' : preset.label,
                  shape: preset.shape,
                  feet: preset.feet,
                  rounds: preset.rounds ? String(preset.rounds) : '',
                  dc: preset.effect?.save ? String(preset.effect.save.dc) : '',
                  surface: preset.effect?.surface ?? '',
                });
              }}
            >
              {ZONE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm" style={{ flex: '1 1 130px' }}>
            <span>Effect</span>
            <input
              type="text"
              placeholder="Wall of fire"
              value={zoneForm.label}
              onChange={(e) => setZoneForm({ ...zoneForm, label: e.target.value })}
            />
          </label>
          {/* What the ground is made of, which is what reacts. A preset
              fills this in; a custom area is whatever you say it is. */}
          <label className="field field-sm">
            <span>Made of</span>
            <select
              aria-label="What this area is made of"
              value={zoneForm.surface}
              onChange={(e) =>
                setZoneForm({ ...zoneForm, surface: e.target.value as SurfaceKind | '' })
              }
            >
              <option value="">Nothing that reacts</option>
              {SURFACE_KINDS.map((s) => (
                <option key={s.kind} value={s.kind}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Shape</span>
            <select
              value={zoneForm.shape}
              onChange={(e) => {
                const shape = e.target.value as ZoneShape;
                const sizes = ZONE_SHAPES.find((s) => s.shape === shape)!.sizes;
                setZoneForm({
                  ...zoneForm,
                  shape,
                  feet: sizes.includes(zoneForm.feet) ? zoneForm.feet : sizes[1] ?? sizes[0],
                });
              }}
            >
              {ZONE_SHAPES.map((s) => (
                <option key={s.shape} value={s.shape}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Size</span>
            <select
              aria-label="Size in feet"
              value={zoneForm.feet}
              onChange={(e) => setZoneForm({ ...zoneForm, feet: Number(e.target.value) })}
            >
              {ZONE_SHAPES.find((s) => s.shape === zoneForm.shape)!.sizes.map((feet) => (
                <option key={feet} value={feet}>
                  {feet} ft
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Rounds</span>
            <input
              type="number"
              min={1}
              className="qty"
              placeholder="∞"
              aria-label="Rounds it lasts — empty means until removed"
              value={zoneForm.rounds}
              onChange={(e) => setZoneForm({ ...zoneForm, rounds: e.target.value })}
            />
          </label>
          {ZONE_PRESETS.find((p) => p.id === zoneForm.preset)?.effect?.save && (
            <label className="field field-sm">
              <span>Save DC</span>
              <input
                type="number"
                min={1}
                className="qty"
                aria-label="The save DC this casting uses"
                value={zoneForm.dc}
                onChange={(e) => setZoneForm({ ...zoneForm, dc: e.target.value })}
              />
            </label>
          )}
          <button
            type="button"
            className={`btn btn-sm ${tool?.kind === 'zone' ? 'btn-primary' : ''}`}
            style={{ alignSelf: 'center' }}
            onClick={() => {
              if (tool?.kind === 'zone') {
                setPlacing(null);
                setAimFrom(null);
                return;
              }
              // The shelf's recipe, with this casting's DC typed over it.
              const preset = ZONE_PRESETS.find((p) => p.id === zoneForm.preset);
              const base: ZoneEffect | undefined = preset?.effect
                ? {
                    ...preset.effect,
                    save: preset.effect.save
                      ? {
                          ...preset.effect.save,
                          dc: Math.max(1, Number(zoneForm.dc) || preset.effect.save.dc),
                        }
                      : undefined,
                  }
                : undefined;
              /*
                The chosen material wins over the preset's, so a DM can draw
                a plain area and declare it oil - and clearing it back to
                none means the area reacts to nothing, which is the right
                answer for a drawn-only marker.
              */
              const effect: ZoneEffect | undefined = zoneForm.surface
                ? { ...(base ?? {}), surface: zoneForm.surface }
                : base && base.surface
                  ? { ...base, surface: undefined }
                  : base;
              putDownTools();
              setPlacing({
                label: zoneForm.label,
                shape: zoneForm.shape,
                feet: zoneForm.feet,
                rounds: zoneForm.rounds ? Math.max(1, Number(zoneForm.rounds)) : undefined,
                effect,
              });
            }}
          >
            {tool?.kind === 'zone' ? 'Cancel placing' : 'Place on map'}
          </button>
        </div>
        {tool?.kind === 'zone' && (
          <p className="muted" style={{ margin: '0 0 8px' }}>
            {ZONE_SHAPES.find((s) => s.shape === tool.shape)?.aimed
              ? tool.from
                ? 'Now click the way it points.'
                : 'Click where it starts, then the way it points.'
              : 'Click the map to place it.'}
          </p>
        )}

        {(encounter.zones ?? []).map((zone) => {
          const inside = combatantsIn(zone, encounter.combatants);
          const effect = zone.effect;
          const does = effect
            ? [
                effect.damage
                  ? `${effect.damage.dice} ${effect.damage.type}${
                      effect.onEnter && effect.onEndTurn
                        ? ' on entry and turn end'
                        : effect.onEnter
                          ? ' on entry'
                          : effect.onEndTurn
                            ? ' at turn end'
                            : ''
                    }`
                  : '',
                effect.save
                  ? `${effect.save.ability.toUpperCase()} ${effect.save.dc}${effect.save.half ? ' half' : ''}`
                  : '',
                effect.blocks ? 'impassable' : '',
                effect.difficult ? 'difficult ground' : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : '';
          return (
            <p key={zone.id} className="zone-row">
              <button
                className="btn btn-sm"
                aria-label={`Remove ${zone.label}`}
                onClick={() => setEncounter(removeZone(encounter, zone.id))}
              >
                Remove
              </button>{' '}
              <b>{zone.label}</b> — {zone.shape}, {zone.feet} ft
              {zone.rounds !== undefined
                ? `, ${zone.rounds} round${zone.rounds === 1 ? '' : 's'} left`
                : ''}
              {does && <span className="src"> · {does}</span>}
              {inside.length > 0 && (
                <span className="src"> · inside: {inside.map(nameOf).join(', ')}</span>
              )}
            </p>
          );
        })}
      </div>

    </Panel>
  );

  /*
    The right rail: whoever is selected, in whatever form suits them.

    A character gets the compact play card - a view onto the same `PlayState`
    their sheet reads, so a hit point spent here is spent there. A monster gets
    its stat block plus the two controls that only make sense next to it, since
    a monster has no sheet to pop out to and its hit points live on the
    combatant.
  */
  const selectedTitle = selected ? nameOf(selected) : 'Nobody selected';

  /*
    The turn control, at the top of the right pane - the one piece of the
    retired dock that had to stay always reachable. Space and N still work;
    this is the button. The pane below it follows the turn (see advance),
    so after End turn this column is the active combatant's cockpit.
  */
  /*
    §89: what this fight is for. One objective, three kinds beyond the
    implicit rout, each a single parameter - X-COM's mission variety without
    a word of licensed content, because every objective is the DM's own.
    Authoring writes the encounter through the ordinary path: it saves with
    a prepped fight, clears with the table, and undoes like everything else.
  */
  const objectivePanel = (() => {
    const objective = encounter.objective;
    const setObjective = (next: Objective | undefined) => {
      if (!next || next.kind !== 'reach') setPlacingMark(false);
      setEncounter({ ...encounter, objective: next });
    };
    const kindBtn = (
      label: string,
      pressed: boolean,
      make: () => Objective | undefined,
      title: string,
    ) => (
      <button
        className={`btn btn-sm ${pressed ? 'btn-primary' : ''}`}
        aria-pressed={pressed}
        title={title}
        onClick={() => setObjective(pressed ? undefined : make())}
      >
        {label}
      </button>
    );
    return (
      <Panel
        title="The objective"
        subtitle="What this fight is for. The app notices when it is met; ending the fight stays yours."
      >
        <div className="btn-row" role="group" aria-label="Objective">
          {kindBtn(
            'Rout',
            !objective,
            () => undefined,
            'The unwritten default: the fight ends when one side is done',
          )}
          {kindBtn(
            'Hold the line',
            objective?.kind === 'hold',
            () => ({ kind: 'hold', rounds: 5 }),
            'Survive a set number of full rounds',
          )}
          {kindBtn(
            'Reach the mark',
            objective?.kind === 'reach',
            () => ({ kind: 'reach', squares: [] }),
            'Get somebody onto squares you paint on the board',
          )}
          {kindBtn(
            'Protect',
            objective?.kind === 'protect',
            () => ({
              kind: 'protect',
              combatantId:
                encounter.combatants.find((c) => c.kind === 'character')?.id ??
                encounter.combatants[0]?.id ??
                '',
            }),
            'A named combatant must still be standing when the dust settles',
          )}
        </div>

        {objective?.kind === 'hold' && (
          <label className="field" style={{ maxWidth: 120 }}>
            <span>Rounds</span>
            <input
              type="number"
              min={1}
              max={20}
              value={objective.rounds}
              onChange={(e) =>
                setObjective({
                  ...objective,
                  rounds: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                })
              }
            />
          </label>
        )}

        {objective?.kind === 'reach' && (
          <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              className={`btn btn-sm ${tool?.kind === 'mark' ? 'btn-primary' : ''}`}
              aria-pressed={tool?.kind === 'mark'}
              onClick={() => {
                const was = tool?.kind === 'mark';
                putDownTools();
                if (!was) setPlacingMark(true);
              }}
            >
              {tool?.kind === 'mark' ? 'Painting — click squares' : 'Paint the mark'}
            </button>
            <span className="muted">
              {objective.squares.length
                ? `${objective.squares.length} ${objective.squares.length === 1 ? 'square' : 'squares'} marked`
                : 'nothing marked yet'}
            </span>
          </div>
        )}

        {objective?.kind === 'protect' && (
          <label className="field">
            <span>Who must stand</span>
            <select
              value={objective.combatantId}
              onChange={(e) => setObjective({ ...objective, combatantId: e.target.value })}
            >
              {encounter.combatants.map((c) => (
                <option key={c.id} value={c.id}>
                  {nameOf(c)}
                </option>
              ))}
            </select>
          </label>
        )}

        {objective && (
          <p className="hint">
            {describeObjective(objective, objectiveWard ? nameOf(objectiveWard) : undefined)}.
            {objective.wonAt !== undefined ? ` Met in round ${objective.wonAt}.` : ''}
          </p>
        )}
      </Panel>
    );
  })();

  const turnPanel = (
    <div className="turn-panel">
      <span className="turn-panel-who">
        <span className="hud-k">
          {isRunning(encounter) ? `Round ${encounter.round}` : 'Standby'}
        </span>
        <b>
          {isRunning(encounter) && active
            ? `${nameOf(active)} is up`
            : order.length
              ? 'Ready when you are.'
              : 'Add combatants to begin.'}
        </b>
        {/* §89: the flag. What the fight is for and where that stands, on
            the one strip every eye returns to between turns. */}
        {encounter.objective && objectiveVerdict && (
          <span className={`turn-objective is-${objectiveVerdict.state}`}>
            ⚑{' '}
            {isRunning(encounter)
              ? progressLine(
                  encounter.objective,
                  objectiveFacts,
                  objectiveWard ? nameOf(objectiveWard) : undefined,
                )
              : describeObjective(
                  encounter.objective,
                  objectiveWard ? nameOf(objectiveWard) : undefined,
                )}
          </span>
        )}
        {/* §90: the run's counters, and - when nobody hostile is awake -
            the breath between rooms. Offered, never enforced: whether the
            party gets ten quiet minutes is the table's call. */}
        {encounter.delve && (
          <span className="turn-objective turn-delve" title={encounter.delve.name}>
            ⛏ {delveStrip(encounter.delve, delveProgress(delveRooms))}
          </span>
        )}
        {encounter.delve && isRunning(encounter) && breathTime(delveMonsters) && (
          <button
            type="button"
            className="btn btn-sm turn-breath"
            title="Nobody hostile is awake — a short rest for the whole party"
            onClick={() => partyRests('short')}
          >
            Catch your breath
          </button>
        )}
        {/* §92: the active character came with a plan - one glance says so;
            the cockpit holds the buttons. */}
        {isRunning(encounter) &&
          active &&
          (() => {
            const plan = intentFor(plans, active.id);
            if (!plan) return null;
            const target = plan.targetId
              ? encounter.combatants.find((c) => c.id === plan.targetId)
              : undefined;
            return (
              <span className="turn-objective turn-plan">
                ✋ {describeIntent(plan, target ? nameOf(target) : undefined)}
              </span>
            );
          })()}
      </span>
      <button
        type="button"
        className="hud-advance"
        disabled={order.length === 0}
        onClick={() => advance()}
      >
        {isRunning(encounter) ? 'End turn ▶' : '▶ Start the fight'}
      </button>
    </div>
  );

  /*
    §92: the plan block, above the play card. Two faces of one queue:
    while somebody ELSE is up, a selected character composes what they will
    do (pass-the-tablet today; a phone's seat writes through the same state
    in §93); on their OWN turn, the queued plan is read back to the DM with
    the §25.4 buttons. Run it takes exactly the path a click takes -
    `maySwingAt` is the same guard - so a plan can never do what a click
    could not, and everything a plan cannot automate stays a stated
    intention the DM performs with the ordinary controls.
  */
  const planTargetName = (plan: Intent): string | undefined => {
    const target = plan.targetId
      ? encounter.combatants.find((c) => c.id === plan.targetId)
      : undefined;
    return target ? nameOf(target) : undefined;
  };
  const planPanel = (() => {
    if (!isRunning(encounter) || !selected || selected.kind !== 'character') return null;
    const plan = intentFor(plans, selected.id);

    // Their own turn: the plan is the DM's to run, finish or decline.
    if (selected.id === active?.id) {
      if (!plan) return null;
      const target = plan.targetId
        ? encounter.combatants.find((c) => c.id === plan.targetId)
        : undefined;
      const swingable = plan.kind === 'attack' && maySwingAt(target);
      /*
        §153: the grabs run too. `resolveGrab`'s engine half owns the reach,
        the size rule and the refusals - a Run it out of reach logs the same
        polite no a mis-click does, spending nothing - so the button only
        asks for a live target. A shove runs as the push; the trip stays a
        tool choice, because "which way" is the DM's ruling.
      */
      const grabbable =
        (plan.kind === 'grapple' || plan.kind === 'shove') &&
        !!target &&
        (target.kind === 'monster' ? target.hp > 0 : true);
      return (
        <div className="plan-block is-up">
          <b>The plan</b>
          <span className="plan-line">{describeIntent(plan, planTargetName(plan))}</span>
          <span className="row" style={{ gap: 6 }}>
            {plan.kind === 'attack' && (
              <button
                className="btn btn-sm btn-primary"
                disabled={!swingable}
                title={
                  swingable
                    ? 'Roll the attack exactly as clicking the monster would'
                    : 'Not swingable right now — down, unseen, or the action is spent'
                }
                onClick={() => {
                  if (!maySwingAt(target)) return;
                  const strikes = strikesFor(active!);
                  if (!strikes.length) return;
                  const who = { name: nameOf(active!), id: active!.id };
                  if (!attempt((now) => now.resolveStrikes(who, strikes, target, { spendAction: true }))) return;
                  setPlans(withdrawIntent(plans, selected.id));
                }}
              >
                Run it
              </button>
            )}
            {(plan.kind === 'grapple' || plan.kind === 'shove') && (
              <button
                className="btn btn-sm btn-primary"
                disabled={!grabbable}
                title={
                  grabbable
                    ? 'Roll the contest exactly as the grab tool would'
                    : 'No target standing for it'
                }
                onClick={() => {
                  if (!target) return;
                  const { roster: next, events } = grappleResolve(
                    fight,
                    roster,
                    selected.id,
                    target.id,
                    plan.kind === 'grapple' ? 'grapple' : 'push',
                    sightContext,
                  );
                  playFightEvents(events);
                  onChange(next);
                  setPlans(withdrawIntent(plans, selected.id));
                }}
              >
                Run it
              </button>
            )}
            {plan.kind === 'ready' && (
              <button
                className="btn btn-sm btn-primary"
                title="Take the Ready action: the pip is spent, the stance is set, the trigger is the note"
                onClick={() => {
                  const entry = roster.entries.find((e) => e.id === selected.rosterId);
                  if (!entry) return;
                  // One composed write, like every command: the stance, the
                  // spent action and the log line together.
                  let updated = updatePlay(
                    roster,
                    entry.id,
                    setStance(setTurnSlot(entry.play, 'action', true), 'ready'),
                  );
                  updated = updateEncounter(
                    updated,
                    appendLog(
                      activeEncounter(updated),
                      `${nameOf(selected)} readies — ${plan.note?.trim() || 'trigger at the table'}.`,
                    ),
                  );
                  onChange(updated);
                  setPlans(withdrawIntent(plans, selected.id));
                }}
              >
                Run it
              </button>
            )}
            <button
              className="btn btn-sm"
              title="The plan happened at the table — clear it"
              onClick={() => setPlans(withdrawIntent(plans, selected.id))}
            >
              Done
            </button>
            <button
              className="btn btn-sm"
              title="The plan is overtaken — clear it unrun"
              onClick={() => {
                setPlans(withdrawIntent(plans, selected.id));
                say?.(`${nameOf(selected)}'s plan is declined.`);
              }}
            >
              Decline
            </button>
          </span>
        </div>
      );
    }

    // Somebody else is up: compose. The same veil as the aim chips governs
    // who can be named as a target - no planning around what the party
    // cannot see.
    const targets = encounter.combatants.filter(
      (c) =>
        c.kind === 'monster' &&
        (hpOf(c)?.now ?? 0) > 0 &&
        !(partyVisible && (!c.at || !partyVisible.has(keyOf(c.at)) || c.hidden)),
    );
    /* §98: what this character can cast, for the plan that casts it. */
    const ctx = derived.get(selected.rosterId)?.ctx;
    return (
      /* §105: the shared composer, in the cockpit's voice. The target
         veil above stays this screen's policy - live sight, not the
         seat's fog-memory (§93, recorded) - and the commit lands in the
         lifted queue directly, since this IS the host. */
      <PlanComposer
        title={`Queue for ${nameOf(selected)}’s turn`}
        perspective="cockpit"
        combatantId={selected.id}
        targets={targets.map((t) => ({ id: t.id, label: nameOf(t) }))}
        castable={ctx ? plannable(ctx) : []}
        /* §153: the same pack the seat sees, for the tablet passed across. */
        carried={(ctx?.inventory.lines ?? []).map((l) => l.label)}
        plan={plan}
        onQueue={(intent) => {
          setPlans(queueIntent(plans, intent));
          say?.(`${nameOf(selected)}'s plan is queued.`);
        }}
        onWithdraw={(combatantId) => setPlans(withdrawIntent(plans, combatantId))}
      />
    );
  })();

  /*
    §95: the table, opened from the screen that hosts it. A room code is
    minted unguessable, and each player's whole invitation - seat, room,
    relay - is one link to hand across. Select-on-focus instead of a copy
    button, because a copy button needs a clipboard permission and this
    needs none. Closing the table drops the room; the fight is untouched.
  */
  /* §108: the room, the chairs and the invitations live in TablePanel;
     it renders only where there is a hand to open or close a table. */
  const tablePanel = onRelayChange ? (
    <Suspense fallback={null}><TablePanel
      relay={relay ?? null}
      onRelayChange={onRelayChange}
      keep={keep}
      dm={dm}
      seats={seats}
      entries={roster.entries.map((e) => ({ id: e.id, name: e.build.name || 'Unnamed' }))}
      playersMove={playersMove}
      onPlayersMove={(on) => {
        setPlayersMove(on);
        write(PLAYERS_MOVE_KEY, on ? '1' : '0');
      }}
    /></Suspense>
  ) : null;

  const moveMark = selected && movingMark(fight, roster, selected);
  const selectedPanel = !selected ? (
    <p className="muted">
      Pick somebody in the turn order to see what is left of them.
    </p>
  ) : selectedEntry ? (
    <PlayCard
      ctx={derived.get(selectedEntry.id)!.ctx}
      play={selectedEntry.play}
      speed={speedOf(selected)}
      ac={acOf(fight, selected)}
      // The cockpit's box stands open like the monster rail's - one glance
      // answers "what can they do", no pip press first.
      standing
      ownTurn={isRunning(encounter) && selected.id === active?.id}
      onPlayChange={(next) => {
        signDice(selectedEntry.id);
        onChange(updatePlay(roster, selectedEntry.id, next));
      }}
      onPopOut={() => popOut(selected.id)}
      onAim={(strikes) => {
        // §134: one tool in hand - aiming puts every other one down.
        putDownTools();
        setAim({ attacker: nameOf(selected), attackerId: selected.id, strikes });
      }}
      onCast={(casting) => armCast(selected, casting)}
      onSpell={(spell, pay) => {
        const { id } = selected;
        attempt((now) => now.casts(id, spell, pay));
      }}
      calls={callOffers(fight, selected).flatMap(({ held, ...offer }) => {
        const targets = callable(fight, strikeContext, selected, held).map((c) => ({ id: c.id, name: nameOf(c) }));
        return targets.length ? [{
          ...offer,
          targets,
          act: (id: string) => {
            const out = callOn(fight, selected, offer.kind, id);
            if (out) onChange(out);
          },
        }] : [];
      })}
      onMoveMark={moveMark ? {
        label: `Move ${moveMark.spell}`,
        act: () => armCast(selected, {
          label: moveMark.spell, spell: true, effect: { kind: 'mark', mark: moveMark.spell, move: true },
        }),
      } : undefined}
      onMoveCommand={
        !isRunning(encounter) || selected.id === active?.id
          ? () => {
              putDownTools();
              setMoveArmed(true);
            }
          : undefined
      }
      onGrab={
        !isRunning(encounter) || selected.id === active?.id
          ? (mode) => {
              putDownTools();
              setGrab({ byId: selected.id, mode });
            }
          : undefined
      }
      /* Offered only to somebody actually held, and only on their own turn:
         escaping is an action, and an action belongs to a turn. */
      onEscapeGrapple={
        grapplerOf(selected) && (!isRunning(encounter) || selected.id === active?.id)
          ? () => escapeGrapple(selected)
          : undefined
      }
      snare={snareFor(selected)}
      frees={freesFor(selected)}
      /* Letting go is free, so it needs no turn - a DM should be able to
         release a hold whenever the fiction says the hand opened. */
      onReleaseGrapple={heldBy(selected) ? () => releaseGrapple(selected) : undefined}
      onHit={[
        ...pactOffers(fight, selected).map(({ id, label }) => ({
          label,
          act: () => {
            const out = selected.kind === 'character' && doPact(fight, selected, id, defaultRng);
            if (out) onChange(out.roster);
          },
        })),
        ...smiteOffers(fight, selected).map(({ id, label, cost }) => ({
          label,
          cost,
          act: () => {
            const out = selected.kind === 'character' && divineSmite(fight, selected, id, defaultRng);
            if (out) onChange(out.roster);
          },
        })),
        ...psiOffers(fight, selected).map(({ id, label, cost }) => ({
          label,
          cost,
          act: () => {
            const out = selected.kind === 'character' && doPsi(fight, selected, id, defaultRng);
            if (out) onChange(out.roster);
          },
        })),
        ...masteryOffers(fight, { ...strikeContext, visible: null }, selected).flatMap(({ id, label, targets }) =>
          (targets ?? [undefined]).map((onto) => ({
            label: onto ? `${label} into ${nameOf(encounter.combatants.find((c) => c.id === onto)!)}` : label,
            act: () => {
              const out = selected.kind === 'character' &&
                doMastery(fight, { ...strikeContext, visible: null }, selected, id, onto, defaultRng);
              if (!out) return;
              playFightEvents(out.events ?? []);
              onChange(out.roster);
            },
          }))),
      ]}
      /* §65. Only when they are down, only when the feet are there, and only
         on their own turn - the budget it spends belongs to that turn. */
      onStandUp={
        conditionsOf(selected).includes('prone') &&
        speedOf(selected) > 0 &&
        standUpCostFor(selected) <= movementLeftFor(selected) &&
        (!isRunning(encounter) || selected.id === active?.id)
          ? { feet: standUpCostFor(selected), act: () => standUpFrom(selected) }
          : undefined
      }
      /* Standing in a Silence, §64: no spell with a verbal component. Only
         answered when they are on the map - off it, the rule is left alone. */
      silenced={selected.at ? silencedAt(selected.at) : undefined}
      onAct={({ play, build, log }) => {
        /*
          One command, one write. A potion is a build write, a play write and
          a log line at once; composing them here is what keeps the menu from
          issuing three onChange calls built from the same snapshot, where
          each would erase the one before.
        */
        let updated = roster;
        if (build) {
          updated = {
            ...updated,
            entries: updated.entries.map((e) =>
              e.id === selectedEntry.id ? { ...e, build, updatedAt: Date.now() } : e,
            ),
          };
        }
        if (log) {
          updated = updateEncounter(updated, appendLog(encounter, `${nameOf(selected)} ${log}`));
        }
        if (play) updated = updatePlay(updated, selectedEntry.id, play);
        signDice(selectedEntry.id);
        onChange(updated);
      }}
      onHide={() => rollHide(selected, true)}
      foesBeside={encounter.combatants.flatMap((c) =>
        c.kind === 'monster' && c.hp > 0 && c.at && selected.at && distanceBetween(selected.at, c.at) <= 5 && canReach(selected.at, c.at)
          ? [{ id: c.id, name: nameOf(c) }]
          : [],
      )}
    />
  ) : selectedMonster ? (
    <div className="rail-monster">
      <div className="row" style={{ gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>
        {/* §80: a typed amount, like the character card - a DM who rolled 17
            used to press ±5 four times and swallow the difference. */}
        <DamageField
          label={`Damage or healing for ${nameOf(selected)}`}
          onDamage={(n) => applyHp(selected, n)}
          onHeal={(n) => applyHp(selected, -n)}
        />
        <button className="btn btn-sm" onClick={() => popOut(selected.id)}>
          Pop out
        </button>
      </div>

      {/* The monster's movement, the same per-turn resource the dock used to
          read out - 16.7 tracks it on the combatant. */}
      {selected.kind === 'monster' &&
        (() => {
          const speed = speedOf(selected);
          const left = Math.max(0, speed - (selected.moved ?? 0));
          return (
            <div className="pcard-movebar hud-move" title={`${left} of ${speed} feet left this turn`}>
              <span className="hud-k">Move</span>
              <span className="hud-move-bar" aria-hidden="true">
                <i style={{ width: `${speed ? Math.min(100, (left / speed) * 100) : 0}%` }} />
              </span>
              <b>
                {left}
                <span className="of">/{speed} ft</span>
              </b>
            </div>
          );
        })()}

      {/*
        Its reaction and its stance, which are per-turn facts the DM has to be
        able to see: a goblin that already swung at somebody walking past gets
        nothing when the next person does, and there is no other way to tell.
        Silent when neither has happened, so an ordinary turn stays quiet.
      */}
      {selected.kind === 'monster' && selected.concentratingOn && (
        <p className="hint" style={{ marginTop: 0 }}>
          Concentrating on {selected.concentratingOn}{' '}
          <button type="button" className="btn btn-sm" onClick={() => onChange(dropConcentration(roster, selected))}>
            Let it go
          </button>
        </p>
      )}
      {selected.kind === 'monster' && selected.held && (
        <p className="hint" style={{ marginTop: 0 }}>
          {selected.held.name} is only half cast. {selected.held.ready ? 'Finish it with its action this turn, or it is lost.' : 'It takes the action of its next turn to finish.'}
        </p>
      )}
      {selected.kind === 'monster' && (selected.reactionSpent || selected.stance) && (
        <p className="hint" style={{ marginTop: 0 }}>
          {[
            selected.shield ? 'Shield up, +5 AC' : '',
            selected.reactionSpent ? 'Reaction spent' : '',
            selected.stance === 'disengage' ? 'Disengaging' : '',
            selected.stance === 'dodge' ? 'Dodging' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
          {' — back at the start of its next turn.'}
        </p>
      )}

      {/*
        §159: the DM's pencil note on this one monster - "wounded, fleeing
        to the door", "the one holding the key". The field and its setter
        existed for a long time with nothing that read or wrote them. It
        rides on the combatant, so it saves with the fight, undoes with the
        fight, and is gone when the monster is.
      */}
      {selected.kind === 'monster' && (
        <input
          type="text"
          className="detail monster-note"
          aria-label={`Note on ${nameOf(selected)}`}
          placeholder="a note on this one — wounded, fleeing, holds the key…"
          value={selected.note ?? ''}
          onChange={(e) => setEncounter(setMonsterNote(encounter, selected.id, e.target.value))}
        />
      )}

      {/*
        The turn it would take, if it were driving itself.

        Above the command menu rather than instead of it: this is a proposal,
        and the menu underneath is how the DM disagrees. The reasoning is
        shown because a plan you cannot argue with is one you cannot sensibly
        override, and the DM is the one who knows these goblins are cowards.
      */}
      {enemyPlan && (
        <div className="rail-plan">
          <div className="rail-plan-head">
            <span className="hud-k">Its turn</span>
          </div>
          <p className="rail-plan-why">{enemyPlan.reason}</p>
          <button
            className={`hud-advance${planActionSpent ? ' is-spent' : ''}`}
            title={planActionSpent ? 'Action spent' : undefined}
            onClick={() => attempt((now) => now.runPlan(enemyPlan))}
          >
            Run it
          </button>
        </div>
      )}

      {/* The monster's command menu, standing open - Attack drills into the
          stat block's aimable rows, the rest are the table's own commands. */}
      {selected.kind === 'monster' && (
        <MonsterCommandMenu
          monster={selectedMonster}
          combatant={selected}
          actionLost={losesActionInZone(fight, selected.id)}
          oneAttack={oneAttackOn(fight, selected.id)}
          onAim={(strikes, slot, ability) => {
            putDownTools();
            setAim({ attacker: nameOf(selected), attackerId: selected.id, strikes, monsterCost: { slot, ability } });
          }}
          onCast={(casting) => armCast(selected, casting)}
          ruleset={ruleset}
          onSpell={(ability, spell, slot) => {
            const { id } = selected;
            attempt((now) => now.monsterCasts(id, ability.name, spell.spell.id, slot));
          }}
          onMove={
            !isRunning(encounter) || selected.id === active?.id
              ? () => {
                  putDownTools();
                  setMoveArmed(true);
                }
              : undefined
          }
          onGrab={
            !isRunning(encounter) || selected.id === active?.id
              ? (mode) => {
                  putDownTools();
                  setGrab({ byId: selected.id, mode });
                }
              : undefined
          }
          onEscapeGrapple={
            grapplerOf(selected) && (!isRunning(encounter) || selected.id === active?.id)
              ? () => escapeGrapple(selected)
              : undefined
          }
          snare={snareFor(selected)}
          frees={freesFor(selected)}
          onReleaseGrapple={heldBy(selected) ? () => releaseGrapple(selected) : undefined}
          onStance={
            !isRunning(encounter) || selected.id === active?.id
              ? (stance, slot = 'actionSpent') => {
                  // The state and the line in one write: two would each build
                  // from this render's encounter and the second would win.
                  setEncounter(
                    appendLog(
                      setMonsterStance(setMonsterTurnSlot(encounter, selected.id, slot), selected.id, stance),
                      `${nameOf(selected)} takes the ${
                        stance === 'disengage' ? 'Disengage' : stance === 'dodge' ? 'Dodge' : 'Ready'
                      } ${slot === 'bonusActionSpent' ? 'bonus action' : 'action'}.`,
                    ),
                  );
                }
              : undefined
          }
          onUse={(ability, note, slot) => {
            const enc = spendMonsterAbilityUse(encounter, selected.id, ability);
            setEncounter(appendLog(setMonsterTurnSlot(enc, selected.id, slot), note));
          }}
          onRecharge={(ability, ready, rolled) => {
            let enc = ready
              ? setMonsterRecharge(encounter, selected.id, ability.name, true)
              : encounter;
            enc = appendLog(
              enc,
              `${nameOf(selected)} rolls recharge for ${ability.name}: ${rolled} — ${
                ready ? 'it is back' : 'not yet'
              }.`,
            );
            setEncounter(enc);
          }}
          onLog={(text) => setEncounter(appendLog(setMonsterTurnSlot(encounter, selected.id, 'actionSpent'), `${nameOf(selected)} ${text}`))}
          onHide={(slot) => rollHide(selected, false, slot)}
          running={isRunning(encounter)}
          onRefund={(slot) => setEncounter(setMonsterTurnSlot(encounter, selected.id, slot, false))}
          moveSpent={isRunning(encounter) && (selected.moved ?? 0) >= speedOf(selected)}
        />
      )}

      {/* Conditions, removable in place, with the dock's quick-add - into
          the combatant, where a monster's conditions live. */}
      {selected.kind === 'monster' && (
        <div className="rail-conditions">
          {selected.conditions.map((id) => (
            <button
              key={id}
              type="button"
              className="tag hud-condition"
              title={`${conditionTextFor(id, rulesetOf(selected))} — press to remove`}
              onClick={() => setEncounter(toggleMonsterCondition(encounter, selected.id, id))}
            >
              {CONDITIONS_BY_ID[id]?.name ?? id} ×
            </button>
          ))}
          {/*
            Of whom? Frightened, charmed and grappled all turn on who caused
            them, and without the answer none of their rules can be applied -
            so it is asked right where the condition was set rather than
            buried in a dialog.
          */}
          {selected.conditions
            .filter((id) => CONDITIONS_WITH_A_SOURCE.includes(id))
            .map((id) => (
              <select
                key={`src-${id}`}
                className="hud-add-condition"
                aria-label={`What ${nameOf(selected)} is ${CONDITIONS_BY_ID[id]?.name.toLowerCase() ?? id} of`}
                value={selected.conditionSources?.[id] ?? ''}
                onChange={(e) =>
                  setEncounter(
                    setConditionSource(encounter, selected.id, id, e.target.value || undefined),
                  )
                }
              >
                <option value="">{CONDITIONS_BY_ID[id]?.name ?? id} of…</option>
                {encounter.combatants
                  .filter((c) => c.id !== selected.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {nameOf(c)}
                    </option>
                  ))}
              </select>
            ))}
          <input
            type="number"
            min={1}
            className="hud-rounds"
            placeholder="rounds"
            aria-label="Rounds the next condition lasts — empty means until removed"
            title="Rounds the next condition lasts — empty means until removed"
            value={monsterRounds}
            onChange={(e) => setMonsterRounds(e.target.value)}
          />
          <select
            className="hud-add-condition"
            aria-label={`Add a condition to ${nameOf(selected)}`}
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              const id = e.target.value;
              /*
                A zombie cannot be poisoned. The stat blocks have carried
                `conditionImmunities` since §8 and nothing ever read them, so
                the select would cheerfully hang any condition on anything.
                Refused with a reason rather than silently ignored - a control
                that does nothing and says nothing is the worse failure.
              */
              const immunities = byId.get(selected.monsterId)?.conditionImmunities ?? [];
              if (immunities.includes(id)) {
                setEncounter(
                  appendLog(
                    encounter,
                    `${nameOf(selected)} is immune to ${CONDITIONS_BY_ID[id]?.name ?? id}.`,
                  ),
                );
                setMonsterRounds('');
                return;
              }
              setEncounter(
                monsterRounds
                  ? addTimedMonsterCondition(
                      encounter,
                      selected.id,
                      id,
                      Math.max(1, Number(monsterRounds)),
                    )
                  : toggleMonsterCondition(encounter, selected.id, id),
              );
              setMonsterRounds('');
            }}
          >
            <option value="">+ condition</option>
            {CONDITIONS.filter(
              (c) =>
                selected.kind === 'monster' &&
                !selected.conditions.includes(c.id) &&
                // Not offered at all when the stat block says it cannot land.
                !(byId.get(selected.monsterId)?.conditionImmunities ?? []).includes(c.id),
            ).map(
              (c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ),
            )}
          </select>
        </div>
      )}

      {/*
        Legendary actions, spent between other creatures' turns - which is why
        they live on the *selected* monster in the rail rather than on the
        active one's tray: the dragon acts when it is not the dragon's turn.
        Three a round, back at the start of its own; the engine resets them.
      */}
      {selectedMonster.legendary.length > 0 && selected.kind === 'monster' && (
        <div className="rail-legendary">
          <span className="hud-k">
            Legendary · {Math.max(0, 3 - (selected.legendarySpent ?? 0))}/3
          </span>
          {selectedMonster.legendary.map((ability) => {
            const cost = legendaryCost(ability);
            const left = 3 - (selected.legendarySpent ?? 0);
            return (
              <button
                key={ability.name}
                type="button"
                className="hud-act hud-act-sub"
                disabled={cost > left || !!cannotAct(selected.conditions)}
                title={ability.desc}
                onClick={() => {
                  const casting = legendarySaveOf(ability, selectedMonster.actions);
                  if (casting) armCast(selected, casting);
                  setEncounter(
                    appendLog(
                      spendLegendary(encounter, selected.id, cost),
                      `${nameOf(selected)} uses ${ability.name} (${cost} legendary).`,
                    ),
                  );
                }}
              >
                {ability.name}
              </button>
            );
          })}
        </div>
      )}

      <MonsterFace key={selectedMonster.id} monster={selectedMonster} />
      <MonsterCard monster={selectedMonster} />
    </div>
  ) : (
    <p className="muted">
      {missingBlock(loading)} Their hit points are still on the row — those live in the fight.
    </p>
  );

  const poppedPanel = (
    <>
      {poppedOut.map((combatant) => {
        const entry =
          combatant.kind === 'character'
            ? roster.entries.find((e) => e.id === combatant.rosterId) ?? null
            : null;
        return (
          <PopOut key={combatant.id} title={nameOf(combatant)} onClose={() => unpop(combatant.id)}>
            {combatant.kind === 'monster' ? (
              byId.get(combatant.monsterId) ? (
                <MonsterCard monster={byId.get(combatant.monsterId)!} />
              ) : (
                <p className="muted">{missingBlock(loading)}</p>
              )
            ) : (
              /*
                The character's real sheet, not a summary of it. It is the same
                component the Character sheet tab renders and it is wired to the
                same roster entry, so a hit point changed here is changed there
                and on the DM's own row - which is the point of portalling rather
                than copying.
              */
              entry && (
                <CharacterSheet
                  ctx={derived.get(entry.id)!.ctx}
                  play={entry.play}
                  onPlayChange={(next) => {
                    signDice(entry.id);
                    onChange(updatePlay(roster, entry.id, next));
                  }}
                  onBuildChange={(build) =>
                    onChange({
                      ...roster,
                      entries: roster.entries.map((e) =>
                        e.id === entry.id ? { ...e, build, updatedAt: Date.now() } : e,
                      ),
                    })
                  }
                />
              )
            )}
          </PopOut>
        );
      })}
    </>
  );

  /*
    The hit flash: when anybody's hit points drop between renders, bump their
    counter so the token and tile remount and the animation replays. A ref
    remembers the last numbers; the effect only ever narrows the diff, so it
    cannot loop.
  */
  const lastHp = useRef<Record<string, number>>({});
  useEffect(() => {
    const dropped: string[] = [];
    const deltas: { id: string; delta: number }[] = [];
    for (const combatant of encounter.combatants) {
      const hp = hpOf(combatant);
      if (!hp) continue;
      const before = lastHp.current[combatant.id];
      if (before !== undefined && hp.now < before) dropped.push(combatant.id);
      if (before !== undefined && hp.now !== before) {
        deltas.push({ id: combatant.id, delta: hp.now - before });
      }
      lastHp.current[combatant.id] = hp.now;
    }
    if (dropped.length) {
      setFlashes((prev) => {
        const next = { ...prev };
        for (const id of dropped) next[id] = (next[id] ?? 0) + 1;
        return next;
      });
    }
    if (deltas.length) {
      // The floating number: every change, hurt or healed, rises off the
      // token once - the seq is what replays the animation.
      setFloats((prev) => {
        const next = { ...prev };
        for (const { id, delta } of deltas) {
          next[id] = {
            seq: (prev[id]?.seq ?? 0) + 1,
            text: delta > 0 ? `+${delta}` : `${delta}`,
            heal: delta > 0,
          };
        }
        return next;
      });
    }
    // hpOf is derived from exactly these two inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter.combatants, roster.entries]);

  /*
    The battle from the keyboard: Space or N ends the turn, Escape puts down
    whatever is in hand - the aim first, then the spell, then the save
    results - one thing per press, most urgent first.
  */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === 'Escape') {
        // The Keys dialog handles its own Escape and stops propagation;
        // this line only catches a dialog whose focus wandered.
        if (keysOpen) {
          setKeysOpen(false);
          return;
        }
        if (penDown) setPenDown(false);
        else if (tool?.kind === 'aim') setAim(null);
        else if (tool?.kind === 'cast') setTool(null);
        else if (tool?.kind === 'grab') setGrab(null);
        else if (tool?.kind === 'light') setPlacingLight(null);
        else if (tool?.kind === 'mark') setPlacingMark(false);
        else if (tool?.kind === 'way' || tool?.kind === 'door') setTool(null);
        else if (tool?.kind === 'walk') setMoveArmed(false);
        else if (tool?.kind === 'zone') setPlacing(null);
        else if (saveResults) setSaveResults(null);
        /* §85: the board cursor is the weakest thing in hand - it is a place
           being pointed at rather than a tool armed - so it goes after every
           tool and before the drawer. */
        else if (boardAt) setBoardAt(null);
        // Last, because a drawer is the least urgent thing in hand: a DM
        // pressing Escape mid-aim means "put the bow down", not "close the
        // bestiary I opened a minute ago".
        else if (drawer) setDrawer(null);
        return;
      }
      // §79: ? opens the Keys dialog - the shape every terminal app taught.
      if (e.key === '?') {
        setKeysOpen((was) => !was);
        return;
      }
      if ((e.key === ' ' || e.key.toLowerCase() === 'n') && isRunning(encounter)) {
        e.preventDefault();
        advance();
      }
      // Hold H to see the whole board. Held rather than toggled: a HUD you can
      // turn off is a HUD somebody leaves off and then wonders where the
      // controls went, and what this actually answers is "move for a second".
      if (e.key.toLowerCase() === 'h' && !e.repeat) setHudFaded(true);

      /*
        The camera on the keyboard. WASD walks it, Q and E turn it, +/- zoom
        and 0 fits the whole board again.

        Modifiers bow out first: Ctrl/Cmd+S is a browser save and Cmd+A is
        select-all, and a camera that swallowed either would be worse than one
        with no keys at all.

        Every step is a *fraction of what is on screen*, not a distance, so one
        press moves the view by the same visible amount at every zoom - a fixed
        number of squares would crawl when zoomed out and leap when zoomed in.
      */
      /*
        §84: undo, before the bail-out below - it is the one command in this
        handler that *wants* a modifier, and the camera's guard would eat it.
      */
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (penDown && !e.shiftKey) rubLast();
        else if (e.shiftKey) stepForward();
        else stepBack();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      /*
        §85: the board cursor. The arrow keys move it, Enter acts on the
        square it is on, and the first press summons it rather than moving it
        - starting on whoever is up, so the walk begins where the fight is
        rather than in a corner of a forty-square map.

        Arrow keys are the *board's*, not the camera's: WASD already pans, and
        a keyboard user reaching for the arrows means "move the thing", which
        on this screen is the cursor. The camera follows it through `focus`,
        so the two never disagree about where you are looking.
      */
      const STEPS: Record<string, [number, number] | undefined> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      };
      const step = STEPS[e.key];
      if (step) {
        e.preventDefault();
        setBoardAt((was) => {
          const from = was ?? whereToStart();
          // Summoned rather than moved on the first press: pressing an arrow
          // to *find* the cursor and having it already gone a square is how
          // you lose track of it.
          if (!was) return from;
          return nudge(dungeon, from, step);
        });
        return;
      }
      if (e.key === 'Enter' && boardAt) {
        // Enter alone. Space is the end-turn key and stays it: a key that
        // meant "act here" with the cursor down and "end my turn" without it
        // is one a DM presses at the wrong moment exactly once.
        e.preventDefault();
        const standing = tokens.find((t) => t.at.x === boardAt.x && t.at.y === boardAt.y);
        if (standing) tokenClick(standing.id);
        else paintAt(boardAt);
        return;
      }

      const STEP = 0.15;
      switch (e.key.toLowerCase()) {
        case 'pageup':
        case 'pagedown': {
          const next = storey + (e.key === 'PageUp' ? 1 : -1);
          if (next < 0 || next >= (dungeon.storeys ?? 1)) break;
          e.preventDefault();
          goStorey(next);
          break;
        }
        case 'w':
          pan(0, -STEP);
          break;
        case 's':
          pan(0, STEP);
          break;
        case 'a':
          pan(-STEP, 0);
          break;
        case 'd':
          pan(STEP, 0);
          break;
        // Q and E turn the 3D board. The plan has no facing.
        case 'q':
          lens.current?.turn(-Math.PI / 4);
          break;
        case 'e':
          lens.current?.turn(Math.PI / 4);
          break;
        case '0':
          fitView();
          break;
        case 'f':
          fitFight();
          break;
        default:
          // `=` is the unshifted key `+` lives on, and `_` the one `-` does.
          if (e.key === '+' || e.key === '=') {
            zoomBy(1.3);
          } else if (e.key === '-' || e.key === '_') {
            zoomBy(1 / 1.3);
          }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h') setHudFaded(false);
    };
    /* A window that loses focus mid-hold never sees the keyup, and a HUD
       stuck at 15% is worse than one that never faded. */
    const clear = () => setHudFaded(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', clear);
    };
  });

  /*
    The HUD: the timeline across the top of the board, the command bar along
    its bottom. Both float *inside* the stage since §32.2 rather than sitting
    above and below it.

    Both are windows onto state that already exists - the timeline onto the
    same sorted order the party drawer lists, the bar onto the same `PlayState`
    the sheet tracks - so neither can drift from anything.
  */
  // The queue counted from whoever is up: 1 is acting, 2 is next - the way
  // Tactics numbers its timeline, wrapping through the bottom of the round.
  const activeIdx = Math.max(0, active ? order.findIndex((c) => c.id === active.id) : 0);
  const stripTiles = order.map((c, i) => {
    /*
      The tile's clocks, FFT's forecast: timed conditions with the rounds
      they have left, and the concentration a hit would break. Round
      granularity, same as the clocks themselves.
    */
    const entry = c.kind === 'character' ? roster.entries.find((e) => e.id === c.rosterId) : null;
    const timers = (c.kind === 'monster' ? c.conditionTimers : entry?.play.conditionTimers) ?? {};
    const notes = Object.entries(timers).map(
      ([id, rounds]) => `${(CONDITIONS_BY_ID[id]?.name ?? id).toLowerCase()} ${rounds}`,
    );
    if (entry?.play.concentratingOn) notes.push(`conc: ${entry.play.concentratingOn}`);
    // §245: a spell a Slow has put off.
    const waiting = c.kind === 'monster' ? c.held : entry?.play.held;
    if (waiting) notes.push(`${waiting.ready ? 'finish' : 'half cast'}: ${waiting.name}`);
    if (c.kind === 'monster' && c.dormant) notes.unshift('dormant');
    if (c.hidden !== undefined) notes.unshift(`hidden ${c.hidden}`);
    // §159: the DM's own words lead - they are why the note was written.
    if (c.kind === 'monster' && c.note?.trim()) notes.unshift(`✎ ${c.note.trim()}`);
    return {
      id: c.id,
      name: nameOf(c),
      initiative: c.initiative,
      order: ((i - activeIdx + order.length) % order.length) + 1,
      portrait:
        c.kind === 'character'
          ? roster.entries.find((e) => e.id === c.rosterId)?.build.details.portrait
          : faceOf(c.monsterId),
      hp: hpOf(c),
      kind: c.kind,
      active: c.id === active?.id,
      selected: c.id === selected?.id,
      flash: flashes[c.id],
      notes,
    };
  });
  /*
    Displayed as the timeline it claims to be: whoever is up leads, the rest
    follow in queue order, and the round boundary sits where the wrap really
    happens - with whatever ends there written on the divider.
  */
  const rotatedTiles = [...stripTiles.slice(activeIdx), ...stripTiles.slice(0, activeIdx)];
  const running = isRunning(encounter);
  const strip = (
    <InitiativeStrip
      round={encounter.round}
      tiles={rotatedTiles}
      wrapAfter={running ? order.length - activeIdx - 1 : undefined}
      wrapLabel={running ? `R${encounter.round + 1}` : undefined}
      wrapNotes={(encounter.zones ?? [])
        .filter((zone) => zone.rounds === 1)
        .map((zone) => `${zone.label} ends`)}
      onSelect={choose}
    />
  );


  /*
    The battle screen, at last a screen.

    Thirty sections of very good document: the map was the fifth thing down a
    scrolling column and every panel opened underneath pushed it further away.
    §31.3 made the map the stage; §32.2 finished the job by putting the last
    two pieces of chrome - the timeline and the command bar - *inside* it. The
    stage is now the whole screen and everything else floats in it.

    Four things stay on screen always, because all four answer a question that
    never stops being live: the initiative timeline along the top, the turn and
    the cockpit down the right, and the last few lines of the log bottom-left.
    The rest - the party, the bestiary, the field, the areas, the forecast, the
    debrief - are drawers on the command bar, one at a time, Escape closes.

    The docked ones reserve their space through the stage's safe area, so a
    token can never end up under one; a drawer does not, because you opened it
    and can close it. Collapsing or dragging a docked panel hands the space
    back, and holding H fades the lot for a look at the board.

    The three-column `Workspace` from §10.1 is deleted with this, and its
    header said why in advance: it was built as a shell "so a second surface
    can adopt it if it earns it, rather than because every screen should look
    the same". No second surface ever did, and the one that had it has moved
    on - a battle screen with a resizable left rail is a tool for reading
    about a fight rather than for running one. Kept-but-unused code that
    carries its own tests reads as load-bearing, so it goes.
  */
  /*
    §75: seven drawers became six, and the bar's three exits became two,
    because the bar had quietly grown to ten buttons against a layout whose
    own comment promised seven. The merges are by subject, not just by
    count: Fighters is one answer to "who is in this fight" (the party
    list, then the bestiary the §11.3 search already spanned), and the
    group-save form lives with Areas because the room usually rolls right
    after the fireball lands on it.
  */
  /* §172: chat, dice and the mood, in a drawer of their own. */
  const talkPanel = talk && (
    <TableTalk
      talk={talk}
      people={seats.map((seat) => ({
        id: seat.rosterId,
        name: roster.entries.find((e) => e.id === seat.rosterId)?.build.name || 'Unnamed',
      }))}
    />
  );
  const drawers = [
    { id: 'party', label: 'Fighters', hint: 'The party, the bestiary, and who joins the fight', content: <>{partyPanel}{monstersPanel}</> },
    { id: 'field', label: 'Field', hint: 'Scenes, the ground, the dungeon, fog, light and weather', content: <>{scenesPanel}{fieldPanel}</> },
    { id: 'areas', label: 'Areas', hint: 'Spells on the ground, the saves they call for, and what to ask the table', content: <>{zonePanel}<Suspense fallback={null}>{savesPanel}{askPanel}</Suspense></> },
    { id: 'order', label: 'Order', hint: 'Initiative, hit points, conditions', content: fightPanel },
    /* §80: hints are visible text in the open drawer now, so each is worded
       to not echo a panel title it sits above. */
    { id: 'plan', label: 'Prep', hint: 'The objective, the forecast, and the shelf of saved fights', content: <>{objectivePanel}{tablePanel}<Suspense fallback={null}>{forecastPanel}{libraryPanel}</Suspense></> },
    { id: 'after', label: 'After', hint: 'How it went, the payout, and the whole record', content: <>{midFightPanel}{debriefPanel}{fallenPanel}{logPanel}</> },
    {
      id: 'journal',
      label: 'Journal',
      hint: 'What the party has found and been told, and what you have not given them yet',
      content: (
        <JournalPanel
          entries={journal ?? []}
          onChange={(next) => setCampaigns(changeJournal(campaigns, () => next))}
          onHold={
            onHold &&
            ((id) => {
              onHold(id);
              say?.('It is on every player’s screen.');
            })
          }
        />
      ),
    },
    ...(talk
      ? [{ id: 'talk', label: talk.unread ? `Talk (${talk.unread})` : 'Talk', hint: 'Chat, table dice, random tables and the sound of the place', content: talkPanel }]
      : []),
  ];
  const openDrawer = drawers.find((d) => d.id === drawer);

  /*
    The safe area: how much of the stage the docked floats have taken.

    Every float sits *inside* the stage now, so without this the board would
    be a rectangle with a timeline over its top squares and a command bar over
    its bottom ones. The map draws inside these insets instead, which means the
    floats have somewhere to be that is not on top of the board - and when a
    float is not there, its inset is zero and the drawing grows into the space.

    Only *docked* floats reserve. A drawer is something you opened on purpose
    and can close, so it may cover the map; the timeline, the cockpit and the
    command bar are always there, so they may not. That distinction is the
    whole rule, and §31.3 learnt it the hard way: deploy puts monsters in the
    rooms farthest from the party, reliably the rightmost, and the first draft
    of this screen floated the cockpit over exactly those squares.
  */
  const safeArea = {
    '--hud-top': stripTiles.length ? undefined : '0px',
    '--hud-right': cockpitShut || !cockpitDocked ? '0px' : undefined,
    /*
      Hold H releases the whole safe area, so the board grows into the space
      the HUD normally reserves. §32 deliberately did NOT do this, arguing the
      drawing must not resize under a held key - and that protected a key that
      did nothing: the cockpit and the command bar are *beside* the board, not
      over it, so fading them revealed no board at all. "See the board" has to
      mean the board gets the window. Squares staying put was the wrong thing
      to protect; the hit test is box-based (§32.1), so a click lands on the
      right square at every size, including mid-transition.
    */
    ...(hudFaded
      ? { '--hud-top': '0px', '--hud-right': '0px', '--hud-bottom': '0px', '--hud-left': '0px' }
      : {}),
  } as CSSProperties;

  return (
    <div className="btl">
      <div className={`btl-stage ${hudFaded ? 'is-bare' : ''}`} style={safeArea}>
        {mapStage}

        {/*
          The timeline, floating across the top of the board rather than sitting
          above it. It reserves `--hud-top`, so nothing on the map hides under
          it, and it disappears entirely before anybody has rolled initiative.
        */}
        <div className="btl-timeline">{strip}</div>

        {/*
          §77: the hub's primary button leads here, and a cold arrival used
          to be an empty board, six unexplained drawer names and a cockpit
          asking you to pick from an empty order. The pitch names the two
          first moves and presses their drawers open. It leaves the moment
          anybody joins the fight.
        */}
        {encounter.combatants.length === 0 && (
          <div className="btl-pitch empty-pitch">
            <h3>An empty table</h3>
            <p>
              A battle is fighters on a map. Bring in your party and some monsters, give them
              ground to stand on, and the initiative takes it from there.
            </p>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-sm btn-primary" onClick={() => setDrawer('party')}>
                Add the fighters
              </button>
              <button className="btn btn-sm" onClick={() => setDrawer('field')}>
                Load a dungeon
              </button>
            </div>
          </div>
        )}

        {/*
          The right edge: the turn above, the cockpit below it.

          One column rather than two floats at the same corner, so the turn
          keeps its place when the cockpit collapses and the cockpit takes
          whatever height is left without either knowing the other's size.

          The turn is out of the cockpit deliberately. It used to be a header
          on it, which made whose turn it is and End turn disappear together
          with a panel somebody shut to see the board - and those are the two
          things on this screen that must never be more than a glance away.

          Collapsing or dragging the cockpit hands `--hud-right` back to the
          board; see the safe area above.
        */}
        <div className="btl-right">
          <div className="btl-turn">{turnPanel}</div>
          {viewTools}
          <HudPanel
            id="cockpit"
            title={selectedTitle}
            className="btl-cockpit"
            collapsed={cockpitShut}
            onCollapse={setCockpitShut}
            onDockChange={setCockpitDocked}
          >
            {planPanel}
            {selected &&
              (encounter.called ?? []).filter((call) => call.on === selected.id && !call.dropped).map((call) => {
                const by = encounter.combatants.find((c) => c.id === call.by);
                return (
                  <p key={call.kind + call.by} className="rail-held">
                    <b>{call.kind === 'quarry' ? 'Quarry' : 'Reckoning'}</b>
                    {by && ` from ${nameOf(by)}`}
                  </p>
                );
              })}
            {selected &&
              marksOn(roster, selected.id).map((mark) => {
                const by = encounter.combatants.find((c) => c.id === mark.by);
                return (
                  <p key={mark.by} className="rail-held">
                    <b>{mark.spell}</b>
                    {by && ` from ${nameOf(by)}`}
                    {mark.ability && `: ${hexes(mark.ability)}`}
                  </p>
                );
              })}
            {selected &&
              (encounter.afflictions ?? [])
                .filter((a) => a.on === selected.id)
                .map((a) => (
                  <p key={a.id} className="rail-held">
                    <b>{a.label}</b>: {stateOf(a)}
                    {/* §213: and what no condition says, so the DM can hold them to it. */}
                    {hampersOf(a).length > 0 && ` (${hampersOf(a).join(', ')})`}
                    {a.repeat &&
                      `, ${a.save.ability.toUpperCase()} save DC ${a.save.dc} at the ${a.repeat} of each turn${
                        a.need && a.need > 1 ? ` (${a.passes} passed, ${a.fails} failed of ${a.need})` : ''
                      }`}
                    {a.escape && `, escape DC ${a.escape}`}
                    {a.tear && `, an action and a DC ${a.save.dc} check to break free`}
                    {a.web && `. It can be cut: ${webNote(a.web)}`}
                    {a.harms &&
                      `, ${a.harms.dice} ${a.harms.type}${a.harms.plus ? ` and ${a.harms.plus.dice} ${a.harms.plus.type}` : ''} at the ${a.harms.at} of ${
                        a.harms.mine ? (a.harms.last ? "its captor's next turn" : "each of its captor's turns") : 'each turn'
                      }${a.harms.save ? `, ${a.harms.save.ability.toUpperCase()} save DC ${a.harms.save.dc} for none` : ''}`}
                    {a.within?.spit && `. ${a.within.spit.at} damage from inside in one turn, and it must hold them down`}
                    {a.noHeal && ', no hit points back'}
                    {a.concentration && '. Ends with concentration'}
                    {a.clock && `. ${a.clock.left} round${a.clock.left === 1 ? '' : 's'} left`}{' '}
                    {/* §210: holy water, a lesser restoration, a jump in the lake. */}
                    <button type="button" className="btn btn-sm" aria-label={`End ${a.label}`} onClick={() => onChange(endAffliction(fight, roster, a, 'ended by the DM'))}>
                      End it
                    </button>
                  </p>
                ))}
            {selectedPanel}
          </HudPanel>
        </div>

        {/*
          The last few lines of the fight, where a DM can read them without
          opening anything. The whole log is behind the After drawer; this is
          the tail, which is the part anybody actually looks at.
        */}
        {/*
          §79: the fight, said out loud. The tail was aria-hidden, and no
          live region existed anywhere - every attack, save, death and turn
          was written to the log and announced to nobody. The tail itself is
          the live region now: one copy of the text, visible to everyone,
          and each prepended line is announced politely as it arrives. The
          container stays mounted even empty (a live region that appears
          together with its first message is often not announced at all);
          CSS hides the empty pill.
        */}
        <div className="btl-tail" role="log" aria-live="polite">
          {(encounter.log ?? []).slice(0, 3).map((entry) => (
            <p key={entry.id}>{entry.text}</p>
          ))}
        </div>

        {/*
          The drawer, over the map rather than under it. One at a time, because
          two open would be the scrolling column again with extra steps.
        */}
        {openDrawer && (
          <HudPanel
            id={`drawer-${openDrawer.id}`}
            /* Keyed by which drawer, so switching drawers builds a new frame
               rather than carrying the last one's drag offset over. */
            key={openDrawer.id}
            title={openDrawer.label}
            className="btl-drawer"
            onClose={() => setDrawer(null)}
          >
            {/* §80: the hint was a title= tooltip on the bar button - hover
                only, so a finger or a keyboard never read what "Prep" or
                "Areas" meant. Said once, visibly, where the drawer opens. */}
            <p className="drawer-hint">{openDrawer.hint}</p>
            {openDrawer.content}
          </HudPanel>
        )}

        {/*
          The command bar, along the bottom edge *of the board* rather than
          under it. Every one of these used to be a panel you scrolled past;
          each is now a button that puts the thing on screen and takes it away
          again, which is the difference between a page and a game.
        */}
        <nav className="btl-bar" aria-label="Battle menus">
          {drawers.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`btl-cmd ${drawer === d.id ? 'is-on' : ''}`}
              aria-pressed={drawer === d.id}
              title={d.hint}
              onClick={() => setDrawer(drawer === d.id ? null : d.id)}
            >
              {d.label}
            </button>
          ))}
          {/*
            §84: the way back, before the ways out. Undo belongs with the
            commands rather than with the doors - it acts on the fight, it does
            not leave it - so it sits at the end of the drawers and before the
            group that departs. Disabled rather than hidden, because a control
            that appears when it becomes possible is one nobody finds.
          */}
          <button
            type="button"
            className="btl-cmd"
            disabled={!canUndo(history)}
            title="Undo the last thing that changed the fight (Ctrl+Z)"
            onClick={stepBack}
          >
            ↶ Undo
          </button>
          <button
            type="button"
            className="btl-cmd"
            disabled={!canRedo(history)}
            title="Put it back (Ctrl+Shift+Z)"
            onClick={stepForward}
          >
            ↷ Redo
          </button>
          {/*
            The three ways out, grouped at the end and styled apart from the
            drawers beside them - a drawer opens something over the board, and
            these leave it. Every one of them keeps the fight: the encounter
            lives on the roster, so coming back finds the same round, the same
            initiative and the same hit points.
          */}
          {onSheet && (
            <button
              type="button"
              className="btl-cmd btl-cmd-home"
              title="The loaded character's sheet - the Builder is one click from there. The fight stays on the table."
              onClick={onSheet}
            >
              Character
            </button>
          )}
          {onHome && (
            <button
              type="button"
              className="btl-cmd btl-cmd-home"
              title="Back to the main menu. The fight stays on the table."
              onClick={onHome}
            >
              Menu
            </button>
          )}
          {aside && <span className="btl-aside">{aside}</span>}
        </nav>
      </div>

      {poppedPanel}
    </div>
  );
}
