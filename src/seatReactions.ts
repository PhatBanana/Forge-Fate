import type { Square } from './encounter';

/**
 * §196: a player asked whether they swing, on somebody else's turn.
 *
 * Two reactions are modelled, the opportunity attack and the readied one, and
 * both come out of a creature walking. So the walk waits: the DM's screen holds
 * it here, unmade and with nothing rolled, until everybody it was put to has
 * answered or the DM has answered for them. Then it is walked once, by the code
 * that always walked it.
 *
 * Nothing in here reads a rule. Who may swing is worked out by the caller and
 * handed in, each time it is asked, so an old question cannot outlive the
 * reaction it was about.
 */

/** What a seat is sent. Everything in it is already public to the party. */
export interface SeatQuestion {
  id: string;
  /** Whose reaction it is. Every phone is sent it, and one shows it. */
  rosterId: string;
  /** §247: a volley is over, or one of its blows was caught.
      §268: or something is happening to a friend, and `with` says what.
      §204: a blow has landed, §205's spell is being cast or §214's damage is done, as well as the two that come of a walk. */
  when: 'leaves' | 'arrives' | 'hit' | 'casts' | 'hurt' | 'swung' | 'caught' | 'aid';
  /** Absent when it is somebody the party cannot see as it is asked. */
  who?: string;
  /** What they would swing, or what has just hit them. */
  with: string;
  /** §204: what it rolled, which a table says out loud. */
  total?: number;
  /** §204: what they could do about it. */
  choices?: { id: string; label: string }[];
  /** §268: it is not their reaction for the round. */
  free?: true;
}

/** The DM's side of one. */
export interface Question extends SeatQuestion {
  combatantId: string;
  take?: boolean;
}

/** A walk that has not been taken yet. */
export interface HeldWalk<Plan = unknown> {
  turn: string;
  moverId: string;
  from: Square;
  to: Square;
  /** The rest of the turn it was the start of, when it was one. */
  plan?: Plan;
  questions: Question[];
}

/** The fight as it is now, for a question asked a moment ago. */
export interface Moment {
  turn: string;
  /** Where the mover stands, if it is still there to. */
  at?: Square;
  /** Combatants who would still get the swing. */
  able: ReadonlySet<string>;
}

/** What is still waiting on somebody, or null when the walk itself is off:
    another turn, or a mover who is somewhere else. */
export function openQuestions(held: HeldWalk, now: Moment): Question[] | null {
  if (held.turn !== now.turn || now.at?.x !== held.from.x || now.at.y !== held.from.y) return null;
  return held.questions.filter((q) => q.take === undefined && now.able.has(q.combatantId));
}

/** The walk with one answer in it. */
export const answered = <P>(held: HeldWalk<P>, id: string, take: boolean): HeldWalk<P> => ({
  ...held,
  questions: held.questions.map((q) => (q.id === id && q.take === undefined ? { ...q, take } : q)),
});

/** Why a seat's answer cannot be taken, or null when it can. */
export function whyNot(held: HeldWalk | null, open: Question[] | null, id: string, rosterId: string): string | null {
  const question = open && held?.questions.find((q) => q.id === id);
  if (!question) return 'That moment has passed.';
  if (question.rosterId !== rosterId) return 'That is not yours to answer.';
  if (question.take !== undefined) return 'That has been answered already.';
  return open.includes(question) ? null : 'You cannot react any more.';
}

export const answersOf = (held: HeldWalk): Map<string, boolean> =>
  new Map(held.questions.flatMap((q) => (q.take === undefined ? [] : [[q.combatantId, q.take] as const])));

/** Named field by named field, like the rest of what the players are sent. */
export const forSeats = (open: SeatQuestion[] | null): SeatQuestion[] =>
  (open ?? []).map(({ id, rosterId, when, who, with: weapon, total, choices, free }) => ({
    id,
    rosterId,
    when,
    ...(who === undefined ? {} : { who }),
    with: weapon,
    ...(total === undefined ? {} : { total }),
    ...(choices ? { choices: choices.map((c) => ({ id: c.id, label: c.label })) } : {}),
    ...(free ? { free: true as const } : {}),
  }));

const isShort = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;

const areChoices = (v: unknown): boolean =>
  Array.isArray(v) && v.length > 0 && v.length <= 6 && v.every((c) => !!c && isShort(c.id) && isShort(c.label));

const CHOOSING: ReadonlySet<unknown> = new Set(['hit', 'casts', 'hurt', 'swung', 'caught', 'aid']);

/** Off the wire: read, not believed. */
export function readQuestions(v: unknown): SeatQuestion[] {
  if (!Array.isArray(v)) return [];
  return forSeats(
    v.slice(0, 50).filter(
      (q): q is Question =>
        typeof q === 'object' &&
        q !== null &&
        isShort(q.id) &&
        isShort(q.rosterId) &&
        (q.when === 'leaves' || q.when === 'arrives' ? q.choices === undefined : CHOOSING.has(q.when) && areChoices(q.choices)) &&
        (q.total === undefined || Number.isFinite(q.total)) &&
        (q.who === undefined || isShort(q.who)) &&
        isShort(q.with),
    ),
  );
}
