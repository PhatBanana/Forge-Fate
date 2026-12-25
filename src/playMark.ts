import { CONDITIONS_BY_ID } from './data/conditions';
import { magicItemById } from './data/magicItems';
import { cannotAct } from './engine/advantage';
import { deriveBuild } from './engine/character';
import type { BuildContext } from './engine/character';
import { parseNotation, ROLL_LOG_LIMIT } from './engine/dice';
import type { RollRecord } from './engine/dice';
import { consumableSlot, consumeItem, isConsumable } from './engine/items';
import type { CarriedItem } from './engine/items';
import { appendLog, isRunning } from './encounter';
import { endInnate, innateSorcery, startInnate } from './innateSorcery';
import {
  addTimedCondition,
  applyDeathSaveRoll,
  isStable,
  breakConcentration,
  damage,
  endRage,
  heal,
  hpNow,
  recordRoll,
  setInspiration,
  startConcentration,
  toggleCondition,
} from './play';
import type { PlayState, TurnSlot, TurnState } from './play';
import { canDeclareReckless, declareReckless, rageOf, startRage } from './rage';
import { sheetOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §188: what a player did to their own character, rather than what it came to.
 *
 * A seat used to send its whole play state. That was a copy, and a copy is as
 * old as the last thing its phone heard: marking a spell slot while the DM was
 * writing down a wound undid the wound. So a seat sends the change - five
 * damage, one 2nd-level slot, Prone - and the DM's screen makes it to the
 * character as it stands there, or says why not.
 *
 * In a fight spending goes one way, as a turn has since §186. The DM gives
 * things back.
 */
export type PlayMark =
  | { do: 'hurt' | 'heal'; amount: number }
  | { do: 'deathSave'; total: number; natural: 20 | 1 | null }
  | ItemUseMark
  | ({ do: 'change' } & PlayChange);

export interface ItemUseMark {
  do: 'useItem';
  itemId: string;
  /** Scrolls of the same level can hold different spells. */
  detail?: string;
  amount: number;
}

type Counts = Record<string, number>;

export interface PlayChange {
  /** Hit points back, as from a second wind. Damage is `hurt`. */
  healed?: number;
  /** What is spent: more of it above nought, given back below. By level. */
  slots?: Counts;
  pact?: number;
  resources?: Counts;
  /** Conditions put on, with the rounds they last or 0 for until removed. */
  on?: Counts;
  off?: string[];
  /** The spell taken up, or null for one let go. */
  spell?: string | null;
  inspiration?: boolean;
  /** Started or ended. The cost is the rules' to take, not the phone's to say. */
  rage?: boolean;
  /** §198: with a frenzy in it, where the edition has one to start. */
  frenzy?: true;
  innate?: boolean;
  roused?: true;
  turn?: TurnChange;
  rolls?: Omit<RollRecord, 'id'>[];
}

export interface TurnChange {
  spend?: TurnSlot[];
  back?: TurnSlot[];
  dashes?: number;
  swings?: number;
  stance?: NonNullable<TurnState['stance']>;
  disengaged?: true;
  pressed?: true;
  spellCast?: true;
  bonusSpellCast?: true;
  slotCast?: true;
  nicked?: true;
  reckless?: true;
}

const SLOTS: TurnSlot[] = ['action', 'bonusAction', 'reaction'];
const STANCES = ['disengage', 'dodge', 'ready'];
const FLAGS = ['disengaged', 'pressed', 'spellCast', 'bonusSpellCast', 'slotCast', 'nicked'] as const;
const SLOT_NAMES = { action: 'action', bonusAction: 'bonus action', reaction: 'reaction' };

/** An object with nothing in it says nothing. */
const some = <T extends object>(value: T): T | undefined => (Object.keys(value).length ? value : undefined);

/** Drop what is undefined, so that `some` can tell and the wire is short. */
const bare = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

const countsBetween = (was: Counts, next: Counts): Counts | undefined =>
  some(
    Object.fromEntries(
      [...new Set([...Object.keys(was), ...Object.keys(next)])]
        .map((key) => [key, (next[key] ?? 0) - (was[key] ?? 0)] as const)
        .filter(([, by]) => by !== 0),
    ),
  );

/** `Array.from` because a 3rd-level slot spent first leaves holes below it. */
const byLevel = (spent: number[]): Counts =>
  Object.fromEntries(Array.from(spent, (n, i) => [String(i + 1), n ?? 0]));

function turnBetween(was: TurnState, next: TurnState): TurnChange | undefined {
  const spend = SLOTS.filter((slot) => next[slot] && !was[slot]);
  const back = SLOTS.filter((slot) => !next[slot] && was[slot]);
  return some(
    bare<TurnChange>({
      spend: spend.length ? spend : undefined,
      back: back.length ? back : undefined,
      dashes: next.dashes > was.dashes ? next.dashes - was.dashes : undefined,
      swings: next.swings !== was.swings ? (next.swings ?? 0) : undefined,
      stance: next.stance !== was.stance ? next.stance : undefined,
      reckless: (next.reckless === 'armed' && !was.reckless) || undefined,
      ...Object.fromEntries(FLAGS.map((flag) => [flag, (next[flag] && !was[flag]) || undefined])),
    }),
  );
}

/** What was done, given before and after. Null when nothing was. */
export function markOf(ctx: BuildContext, was: PlayState, next: PlayState): PlayMark | null {
  const max = ctx.hp.total;
  const rage = !!next.rage !== !!was.rage ? !!next.rage : undefined;
  const innate = !!next.innateSorcery !== !!was.innateSorcery ? !!next.innateSorcery : undefined;
  // Starting one is a use, a spell let go and fears shaken off, all of which
  // follow from the start and are worked out again where it is made.
  const started = rage || innate;
  const seen = new Set(was.rolls.map((r) => r.id));
  const rolls = next.rolls.filter((r) => !seen.has(r.id)).map(({ id: _id, ...roll }) => roll);
  const off = was.conditions.filter((id) => !next.conditions.includes(id));
  const change = bare<PlayChange>({
    healed: Math.max(0, hpNow(next, max) - hpNow(was, max)) || undefined,
    slots: countsBetween(byLevel(was.slotsSpent), byLevel(next.slotsSpent)),
    pact: next.pactSpent - was.pactSpent || undefined,
    resources: started ? undefined : countsBetween(was.resourcesSpent, next.resourcesSpent),
    on: some(
      Object.fromEntries(
        next.conditions
          .filter((id) => !was.conditions.includes(id))
          .map((id) => [id, next.conditionTimers?.[id] ?? 0]),
      ),
    ),
    off: !started && off.length ? off : undefined,
    spell: !started && next.concentratingOn !== was.concentratingOn ? (next.concentratingOn ?? null) : undefined,
    inspiration: !!next.inspiration !== !!was.inspiration ? !!next.inspiration : undefined,
    rage,
    frenzy: (rage && next.rage?.frenzy) || undefined,
    innate,
    roused: next.roused && !was.roused ? true : undefined,
    turn: turnBetween(was.turn, next.turn),
    rolls: rolls.length ? rolls : undefined,
  });
  return some(change) ? { do: 'change', ...change } : null;
}

/** A mark made while the line was down, as it is worth saying later. The turn
    it was made on has gone, and what is left of this one is the DM's to know. */
export function lateMark(mark: PlayMark): PlayMark | null {
  // §194: the whole use costs the pip. Replaying it could charge another turn.
  if (mark.do === 'useItem') return null;
  if (mark.do !== 'change') return mark;
  const { turn: _turn, ...rest } = mark;
  return Object.keys(rest).length > 1 ? rest : null;
}

const whole = (n: unknown, min: number, max: number): n is number =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
const maybe = (value: unknown, test: (v: unknown) => boolean) => value === undefined || test(value);
const isTrue = (v: unknown) => v === true;
const isFlag = (v: unknown) => typeof v === 'boolean';
const isShort = (v: unknown, most = 80) => typeof v === 'string' && v.length <= most;
const listOf = (test: (v: unknown) => boolean, most: number) => (v: unknown) =>
  Array.isArray(v) && v.length <= most && v.every(test);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const countsOf = (key: (k: string) => boolean, min: number, max: number) => (v: unknown) =>
  isObject(v) && Object.entries(v).every(([k, n]) => key(k) && whole(n, min, max));
const isCondition = (v: unknown) => typeof v === 'string' && Object.hasOwn(CONDITIONS_BY_ID, v);

const isRoll = (v: unknown) =>
  isObject(v) &&
  isShort(v.kind, 20) &&
  isShort(v.label, 120) &&
  Number.isFinite(v.total) &&
  isShort(v.working, 300) &&
  maybe(v.natural, (n) => n === 20 || n === 1);

const isTurnChange = (v: unknown) =>
  isObject(v) &&
  maybe(v.spend, listOf((s) => SLOTS.includes(s as TurnSlot), 3)) &&
  maybe(v.back, listOf((s) => SLOTS.includes(s as TurnSlot), 3)) &&
  maybe(v.dashes, (n) => whole(n, 1, 1)) &&
  maybe(v.swings, (n) => whole(n, 0, 9)) &&
  maybe(v.stance, (s) => STANCES.includes(s as string)) &&
  maybe(v.reckless, isTrue) &&
  FLAGS.every((flag) => maybe(v[flag], isTrue));

/** The wire carries only what passes this. */
export function isPlayMark(value: unknown): value is PlayMark {
  if (!isObject(value)) return false;
  switch (value.do) {
    case 'hurt':
    case 'heal':
      return whole(value.amount, 1, Number.MAX_SAFE_INTEGER);
    case 'deathSave':
      return whole(value.total, 1, 99) && (value.natural === null || value.natural === 20 || value.natural === 1);
    case 'useItem':
      return isShort(value.itemId) && value.itemId !== '' &&
        maybe(value.detail, (detail) => typeof detail === 'string') &&
        whole(value.amount, 0, Number.MAX_SAFE_INTEGER);
    case 'change':
      return (
        maybe(value.healed, (n) => whole(n, 1, Number.MAX_SAFE_INTEGER)) &&
        maybe(value.slots, countsOf((k) => /^[1-9]$/.test(k), -20, 20)) &&
        maybe(value.pact, (n) => whole(n, -20, 20)) &&
        maybe(value.resources, countsOf((k) => isShort(k), -999, 999)) &&
        maybe(value.on, countsOf(isCondition, 0, Number.MAX_SAFE_INTEGER)) &&
        maybe(value.off, listOf((id) => isShort(id), 40)) &&
        maybe(value.spell, (s) => s === null || isShort(s)) &&
        maybe(value.inspiration, isFlag) &&
        maybe(value.rage, isFlag) &&
        maybe(value.frenzy, isTrue) &&
        maybe(value.innate, isFlag) &&
        maybe(value.roused, isTrue) &&
        maybe(value.turn, isTurnChange) &&
        maybe(value.rolls, listOf(isRoll, ROLL_LOG_LIMIT))
      );
    default:
      return false;
  }
}

type Outcome = { play: PlayState; used?: { items: CarriedItem[]; line: string } } | { why: string };

const HELD_BACK = 'What is spent stays spent in a fight. The DM can give it back.';

function changeTurn(turn: TurnState, asked: TurnChange, fighting: boolean): { turn: TurnState } | { why: string } {
  const { spend = [], back = [], dashes = 0, swings, stance } = asked;
  if (fighting) {
    if (back.length) return { why: HELD_BACK };
    const twice = spend.find((slot) => turn[slot]);
    if (twice) return { why: `Your ${SLOT_NAMES[twice]} is already spent.` };
    if (!spend.length) {
      if (dashes || stance || asked.disengaged) return { why: 'Nothing was spent on that.' };
      if (swings !== undefined && swings >= (turn.swings ?? 0)) return { why: 'No attacks left this turn.' };
    }
  }
  return {
    turn: {
      ...turn,
      ...Object.fromEntries(back.map((slot) => [slot, false])),
      ...Object.fromEntries(spend.map((slot) => [slot, true])),
      dashes: turn.dashes + dashes,
      ...(swings !== undefined && { swings }),
      ...(stance && { stance }),
      ...Object.fromEntries(FLAGS.filter((flag) => asked[flag]).map((flag) => [flag, true])),
    },
  };
}

function change(ctx: BuildContext, was: PlayState, asked: PlayChange, fighting: boolean): Outcome {
  const { slots = {}, pact = 0, resources = {} } = asked;
  const sheet = sheetOf(ctx, was);
  let play = was;

  if (fighting && [pact, ...Object.values(slots), ...Object.values(resources)].some((by) => by < 0)) {
    return { why: HELD_BACK };
  }

  for (const [level, by] of Object.entries(slots)) {
    const index = Number(level) - 1;
    if (by > (sheet.slots[index]?.left ?? 0)) return { why: `No level ${level} slot left.` };
    const slotsSpent = Array.from({ length: Math.max(play.slotsSpent.length, index + 1) }, (_, i) => play.slotsSpent[i] ?? 0);
    slotsSpent[index] = Math.max(0, slotsSpent[index] + by);
    play = { ...play, slotsSpent };
  }
  if (pact > (sheet.pact?.left ?? 0)) return { why: 'No pact slot left.' };
  if (pact) play = { ...play, pactSpent: Math.max(0, play.pactSpent + pact) };

  for (const [key, by] of Object.entries(resources)) {
    const now = sheet.resources.find((r) => r.held.key === key);
    if (!now) return { why: 'That is not something this character has.' };
    if (by > now.left) return { why: `No ${now.held.resource.name} left.` };
    const spent = Math.max(0, (play.resourcesSpent[key] ?? 0) + by);
    play = { ...play, resourcesSpent: { ...play.resourcesSpent, [key]: spent } };
  }

  if (asked.turn) {
    const turned = changeTurn(play.turn, asked.turn, fighting);
    if ('why' in turned) return turned;
    play = { ...play, turn: turned.turn };
    if (asked.turn.reckless) {
      if (!canDeclareReckless(ctx, play)) return { why: 'That has to be said before the first attack of a turn.' };
      play = declareReckless(play);
    }
  }

  // Already going is what was asked for, by whoever asked first.
  if (asked.rage && !play.rage) {
    const next = startRage(ctx, play, asked.frenzy);
    if (next === play) return { why: `You cannot rage: ${rageOf(ctx, play)?.why ?? 'you have not got it'}.` };
    play = next;
  }
  if (asked.rage === false) play = endRage(play);
  if (asked.innate && !play.innateSorcery) {
    if (!innateSorcery(ctx, play)?.cost) return { why: 'No Innate Sorcery left.' };
    play = startInnate(ctx, play);
  }
  if (asked.innate === false) play = endInnate(play);

  if (asked.healed) play = heal(play, asked.healed, ctx.hp.total);
  for (const id of asked.off ?? []) if (play.conditions.includes(id)) play = toggleCondition(play, id);
  for (const [id, rounds] of Object.entries(asked.on ?? {})) {
    if (rounds) play = addTimedCondition(play, id, rounds);
    else if (!play.conditions.includes(id)) play = toggleCondition(play, id);
  }
  if (asked.spell === null) play = breakConcentration(play);
  else if (asked.spell) play = startConcentration(play, asked.spell).play;
  if (asked.inspiration !== undefined) play = setInspiration(play, asked.inspiration);
  if (asked.roused) play = { ...play, roused: true };
  for (const roll of [...(asked.rolls ?? [])].reverse()) play = recordRoll(play, roll);
  return { play };
}

function spendItem(ctx: BuildContext, play: PlayState, mark: ItemUseMark, fighting: boolean): Outcome {
  const item = magicItemById(mark.itemId);
  if (!item || !isConsumable(item)) return { why: 'That item cannot be used up.' };
  const items = ctx.build.items ?? [];
  const index = items.findIndex((entry) => entry.itemId === item.id && entry.detail === mark.detail);
  if (index < 0) return { why: `No matching ${item.name} left.` };

  const dice = item.use?.heals ? parseNotation(item.use.heals) : null;
  const min = dice?.terms.reduce((sum, { count }) => sum + count, dice.modifier) ?? 0;
  const max = dice?.terms.reduce((sum, { count, die }) => sum + count * die, dice.modifier) ?? 0;
  if (!whole(mark.amount, min, max)) return { why: `That is not a possible roll for ${item.name}.` };

  const held = cannotAct(play.conditions);
  if (held) return { why: `${held}: you cannot use an item.` };
  const turned = changeTurn(play.turn, { spend: [consumableSlot(ctx.build.ruleset, item.id)] }, fighting);
  if ('why' in turned) return turned;
  const next = { ...play, turn: turned.turn };

  const written = items[index].detail?.trim();
  const label = dice ? item.name : item.kind === 'scroll' ? `Read ${item.name}` : `Used ${item.name}`;
  const working = dice ? `${mark.amount} healed` : item.kind === 'scroll' ? written ?? 'unlabelled' : 'no roll';
  const line = dice
    ? `uses ${item.name} — ${working}.`
    : item.kind === 'scroll'
      ? `reads ${item.name}${written ? ` — casts ${written}` : ''}. ${item.summary}`
      : `uses ${item.name}.`;
  return {
    play: recordRoll(dice ? heal(next, mark.amount, ctx.hp.total) : next, {
      kind: 'check',
      label,
      total: mark.amount,
      working,
    }),
    used: { items: consumeItem(items, index), line },
  };
}

/** Make a mark to a character as they stand, or say why it cannot be made. */
export function applyMark(ctx: BuildContext, play: PlayState, mark: PlayMark, fighting: boolean): Outcome {
  const max = ctx.hp.total;
  switch (mark.do) {
    case 'hurt':
      return { play: damage(play, mark.amount, max) };
    case 'heal':
      return { play: heal(play, mark.amount, max) };
    case 'deathSave':
      return hpNow(play, max) > 0
        ? { why: 'You are up. There is no death save to make.' }
        : isStable(play)
        ? { why: 'You are stable. There is no death save to make.' }
        : { play: applyDeathSaveRoll(play, mark, max) };
    case 'useItem':
      return spendItem(ctx, play, mark, fighting);
    case 'change':
      return change(ctx, play, mark, fighting);
  }
}

/** What the table reads about it. Spending says so on its own pips. */
function lineFor(mark: PlayMark): string | null {
  if (mark.do === 'useItem') return null;
  if (mark.do === 'deathSave') return `rolls a death save: ${mark.total}.`;
  if (mark.do !== 'change') return `marks ${mark.amount} ${mark.do === 'hurt' ? 'damage' : 'healed'}.`;
  const names = (ids: string[]) => ids.map((id) => CONDITIONS_BY_ID[id]?.name ?? id).join(', ');
  const parts = [
    mark.healed && `${mark.healed} healed`,
    mark.on && names(Object.keys(mark.on)),
    mark.off && `no longer ${names(mark.off)}`,
  ].filter(Boolean);
  return parts.length ? `marks ${parts.join('; ')}.` : null;
}

/** A mark made to a roster: the DM's when it arrives, and the phone's own copy
    while it waits to hear. In a fight the ones that matter are in the log. */
export function markRoster(roster: Roster, rosterId: string, mark: PlayMark): { roster: Roster } | { why: string } {
  const entry = roster.entries.find((e) => e.id === rosterId);
  if (!entry) return { why: 'That character is not at this table.' };
  const encounter = activeEncounter(roster);
  const fighting =
    isRunning(encounter) && encounter.combatants.some((c) => c.kind === 'character' && c.rosterId === rosterId);
  const made = applyMark(deriveBuild(entry.build), entry.play, mark, fighting);
  if ('why' in made) return made;
  const { used } = made;
  const next = used
    ? {
        ...roster,
        entries: roster.entries.map((e) =>
          e.id === rosterId ? { ...e, build: { ...e.build, items: used.items }, play: made.play, updatedAt: Date.now() } : e,
        ),
      }
    : updatePlay(roster, rosterId, made.play);
  const line = fighting && (used?.line ?? lineFor(mark));
  return { roster: line ? updateEncounter(next, appendLog(encounter, `${entry.build.name || 'Unnamed'} ${line}`)) : next };
}
