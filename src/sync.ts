import type { Roster } from './storage';
import { isPlayMark, lateMark, markRoster } from './playMark';
import type { PlayMark } from './playMark';
import { INTENT_KINDS, queueIntent, releaseSeat, withdrawIntent } from './seats';
import type { Intent, Seat } from './seats';
import type { CheckCall } from './checkCall';
import { applySeatRoll, isSeatRoll } from './seatRolls';
import type { SeatRoll } from './seatRolls';
import { boardToSend, isStepAsk, readBoard } from './playersView';
import type { PlayersBoard, PlayersView, StepAsk } from './playersView';
import { isArtCut } from './mapArt';
import type { ArtCut } from './mapArt';
import { isFace } from './faces';
import type { Face } from './faces';
import { isActAsk } from './seatTurn';
import type { ActAsk } from './seatTurn';
import { isTalk } from './tableTalk';
import type { Talk } from './tableTalk';
import { isJournalNews } from './journal';
import type { JournalNews } from './journal';
import { deviceSecret, dmsWord, speaksFor } from './chairs';
import type { ChairAsk, Chairs, KnownDm } from './chairs';
import type { HeardMarks } from './heardMarks';
import { newId } from './storage';

/**
 * §94: the wire between the table and its seats.
 *
 * The §92 authority rule, made into a protocol: **one host, and everything
 * flows through it.** The DM's battle screen is the host; it broadcasts the
 * truth (the roster, whose encounter rides on it, and the plan queue), and
 * a seat sends *operations* - queue this, withdraw that, I took five
 * damage - which the host applies and echoes back. A seat never sends
 * state, so there is never a merge: last write cannot lose because only
 * one device writes.
 *
 * The transport is an interface with a deliberately tiny surface -
 * `send`, `onMessage`, `close` - and §94 ships exactly one real
 * implementation: **BroadcastChannel**, which reaches every tab of this
 * browser on this origin. That is not a toy: it is a second screen at the
 * table today (a laptop for the DM, a tab handed to a player), and it
 * proves the whole protocol end to end with no server, no accounts and no
 * new failure modes. §95 swaps the implementation for a networked one -
 * a relay or WebRTC, the one decision deliberately still open - and
 * nothing above this file changes, the same trick persist.ts (§24) used
 * to make storage pluggable.
 *
 * Two pure functions carry the semantics so the tests need no channel at
 * all: `hostApply` is everything the host does with an incoming message,
 * `seatApply` everything a seat does. The React wiring in App is only
 * plumbing around them.
 *
 * Known cost, accepted here: `state` carries the whole roster, and a
 * roster with §24.4 portraits is not small. In-process structured clones
 * make that free on this wire; the network sends it slim - `slimRoster`,
 * below, which was §95's first job.
 */

export type TableMessage =
  /** Host → seats: the fight. Over a relay it is §170's players' view, with
      the DM's secrets already out; between two tabs of one browser it is the
      whole roster, because there it is also the DM's own copy. */
  | { kind: 'state'; roster: Roster; board?: PlayersBoard }
  /** Host → seats: the plan queue as it stands. */
  | { kind: 'plans'; plans: Intent[] }
  /** Seat → host: an operation on the queue, never the queue itself. */
  | { kind: 'intent'; op: 'queue'; intent: Omit<Intent, 'id' | 'at'> }
  | { kind: 'intent'; op: 'withdraw'; combatantId: string }
  /** §188: seat → host - what a player did to their own character. The change
      and not the result, so that a phone's old copy cannot undo a wound. */
  | { kind: 'mark'; rosterId: string; mark: PlayMark; id?: string }
  /** §193: host → seats - the mark with this id has been dealt with. With no
      id: this screen has just come to the table, or answers a hello, so say
      again whatever it has not said that about. */
  | { kind: 'heard'; id?: string }
  /** What `mark` was until §188: the whole play state. Only a phone still
      running an older app says it, and it is told to reload. */
  | { kind: 'play'; rosterId: string }
  /** §170: seat → host - walk my character here. Asked, not done: the DM's
      screen runs its own rules on it and the answer is the next state. */
  | ({ kind: 'step' } & StepAsk)
  /** §173: seat → host - attack, cast or end my turn. Asked like a step. */
  | ({ kind: 'act' } & ActAsk)
  /** §170: host → seats - and why not, when it was not. §193: `to` is the one
      device it is for, when another holds that chair and need not hear it. */
  | { kind: 'refused'; rosterId: string; why: string; to?: string }
  /**
   * §96: seat → host - a player took a chair, name and all. §193: the first
   * device to do it holds the chair, where the relay says which device that is.
   */
  | { kind: 'sit'; seat: Seat }
  /**
   * §144: seat → host - this player left their chair.
   *
   * The counterpart `sit` never had. Without it a chair could only ever be
   * *replaced*, by the same player sitting somewhere else, so a player who
   * simply left stayed in the DM's lobby for the rest of the session.
   */
  | { kind: 'leave'; rosterId: string }
  /** §96: host → seats - who is sitting where, for the lobby. */
  | { kind: 'seats'; seats: Seat[] }
  /**
   * §141: host → seats - the DM asked the table for a skill. One way: the
   * answer is a hand going up in the room, not a message coming back, which
   * is §92's rule read properly rather than an exception to it. `call: null`
   * puts the question away.
   */
  | { kind: 'call'; call: CheckCall }
  /**
   * §143: seat → host - the total this player rolled for the save that was
   * called. A proposal, not a write: the seat says what it rolled and the
   * DM's screen decides what it means, which is the same shape as an
   * intent and the reason this does not breach §92. A *check* has no
   * answer message on purpose - nothing is resolved, so a hand goes up in
   * the room instead.
   */
  | { kind: 'answer'; rosterId: string; total: number }
  /**
   * §162: seat → host - something this player rolled on their phone. Said,
   * not done: the host writes it into the fight's log, and before the fight
   * starts takes an initiative roll into the order (see seatRolls.ts).
   */
  | { kind: 'roll'; roll: SeatRoll }
  /** §175: host → seats - one piece of the map's picture, with whatever the
      party has not found painted out. Apart from `state`, which goes out on
      every hit and has a frame to fit in. */
  | ({ kind: 'art' } & ArtCut)
  /** §216: host → seats - one token's picture, by the name the board gives it. */
  | ({ kind: 'face' } & Face)
  /** §172: pings, chat, dice and the mood - see tableTalk.ts for who says
      what. None of it changes a store. */
  | { kind: 'talk'; talk: Talk }
  /** §191: what the party has been given to read - see journal.ts for who
      says what. */
  | { kind: 'journal'; news: JournalNews }
  /** Seat → host: just joined; answer with state, plans and seats. */
  | { kind: 'hello' };

export interface TableWire {
  send(message: TableMessage): void;
  /** Returns the unsubscribe. A message never echoes to its sender. `from` is
      the relay's word for the device it came from (§193), where there is one. */
  onMessage(handler: (message: TableMessage, from?: string) => void): () => void;
  close(): void;
}

const CHANNEL = 'dnd-forge:table:v1';

/**
 * Every tab of this browser, this origin. Returns null where the API is
 * missing (old WebKit, some jsdom builds) - the app then simply has no
 * second screen, which is what it had before §94.
 */
export function broadcastWire(name = CHANNEL): TableWire | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel(name);
  const handlers = new Set<(message: TableMessage) => void>();
  channel.onmessage = (event: MessageEvent) => {
    for (const handler of handlers) handler(event.data as TableMessage);
  };
  return {
    send: (message) => channel.postMessage(message),
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close: () => channel.close(),
  };
}

/** Two wires joined back to back - the tests' table, no browser needed. */
export function pairedWires(): [TableWire, TableWire] {
  const a = new Set<(message: TableMessage) => void>();
  const b = new Set<(message: TableMessage) => void>();
  const wire = (
    mine: Set<(m: TableMessage) => void>,
    theirs: Set<(m: TableMessage) => void>,
  ): TableWire => ({
    send: (message) => {
      for (const handler of theirs) handler(message);
    },
    onMessage: (handler) => {
      mine.add(handler);
      return () => mine.delete(handler);
    },
    close: () => mine.clear(),
  });
  return [wire(a, b), wire(b, a)];
}

/** §186: the question without the number to beat, which is the DM's to know. */
export function publicCall(call: CheckCall): CheckCall {
  return call?.ask === 'save' ? { ask: 'save', ability: call.ability } : call;
}

/**
 * What the host does with a message: apply the operation, ignore what only
 * a host may say. Returns only what changed; `hello` changes nothing here -
 * the caller answers it by broadcasting, which is plumbing, not semantics.
 */
export function hostApply(
  message: TableMessage,
  roster: Roster,
  plans: Intent[],
  seats: Seat[] = [],
): { roster?: Roster; plans?: Intent[]; seats?: Seat[]; why?: string } {
  switch (message.kind) {
    case 'intent':
      return {
        plans:
          message.op === 'queue'
            ? queueIntent(plans, message.intent)
            : withdrawIntent(plans, message.combatantId),
      };
    case 'mark':
      // Made to the character as they stand here, or turned down (§188).
      return markRoster(roster, message.rosterId, message.mark);
    case 'play':
      return { why: 'This page is an older version of the app. Reload it.' };
    /* §162: a roll is a line in the fight's log - and, before the fight
       starts, an initiative in the order. */
    case 'roll':
      return { roster: applySeatRoll(roster, message.roll) };
    case 'sit':
      // One chair per character, §92's rule: sitting again is rejoining.
      return {
        seats: [...seats.filter((s) => s.rosterId !== message.seat.rosterId), message.seat],
      };
    // §144: and the chair empties when they go.
    case 'leave':
      return { seats: releaseSeat(seats, message.rosterId) };
    // `state`, `plans` and `seats` are the host's own words: hearing them
    // back (a second host, a §95 relay echo) must never overwrite the
    // truth source.
    case 'state':
    case 'plans':
    case 'seats':
    /* §141: the host is the one that calls, so a call reaching it came
       from somewhere else and is not its truth to take. */
    case 'call':
    /* §143: an answer is not one of the three stores either - the DM reads
       it and decides. It goes straight to the screen. */
    case 'answer':
    /* §170: a step needs the ground, the dice and the reactions, so it goes
       to the battle screen, which has them. §173: so does an act. */
    case 'step':
    case 'act':
    case 'refused':
    case 'heard':
    case 'art':
    case 'face':
    /* §172: talk changes no store; the session hands it on. §191: nor does
       the journal, which is the campaign's. */
    case 'talk':
    case 'journal':
    case 'hello':
      return {};
  }
}

/** What a seat does with a message: take the truth, ignore operations -
    those are the host's to apply, even when overheard on a broadcast bus. */
export function seatApply(
  message: TableMessage,
): { roster?: Roster; plans?: Intent[]; seats?: Seat[] } {
  switch (message.kind) {
    case 'state':
      return { roster: message.roster };
    case 'plans':
      return { plans: message.plans };
    case 'seats':
      return { seats: message.seats };
    case 'intent':
    case 'mark':
    case 'play':
    case 'sit':
    /* §144: another seat leaving is the host's to apply and broadcast. */
    case 'leave':
    /* §141: a call changes none of the three stores. It is answered in the
       room, so the session hands it straight to the screen. */
    case 'call':
    /* §143: another seat's answer is not this seat's business. */
    case 'answer':
    /* §162: nor its roll - the host writes it into the log, and the log
       arrives with the state. */
    case 'roll':
    /* §170: another seat's step, or the answer to one - the screen's. */
    case 'step':
    case 'act':
    case 'refused':
    /* §193: the wire's own business. */
    case 'heard':
    /* §175: pictures are the screen's too. */
    case 'art':
    case 'face':
    /* §172: nor this. */
    case 'talk':
    case 'journal':
    case 'hello':
      return {};
  }
}

/* ------------------------------------------------------------------ §95 -
   The relay: the same wire over an actual network. A relay is a networked
   BroadcastChannel - a websocket room that forwards each message to every
   other member and stores nothing - so the protocol above rides it
   unchanged. `relay/` in the repo holds two interchangeable rooms: a Node
   one for the laptop at the table, a Cloudflare Worker for the cloud. */

/** Where the table meets: the relay's address and the room's name. */
export interface RelayConfig {
  url: string;
  room: string;
}

/**
 * A relay config, or nothing.
 *
 * §118 shape-checked this at the one place that loaded it, because a
 * malformed config is handed straight to `new WebSocket` at boot. §124 gave
 * it a name and put it beside the shape it checks, so the check travels with
 * the type rather than living in whichever screen happened to read it.
 */
export function aRelay(parsed: unknown): RelayConfig | null {
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { url, room } = parsed as RelayConfig;
  return typeof url === 'string' && typeof room === 'string' ? { url, room } : null;
}

/**
 * A room name nobody guesses: ~30 bits from an alphabet with no 0/O or
 * 1/I/L to squint at over a table. The room name is the whole secret -
 * the relay stores nothing and admits anyone who knows it - which is the
 * bearer-token model every "join my game" code uses.
 */
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * §96: the Jackbox half of joining. A room code is what friends shout
 * across a table; the relay URL is plumbing nobody should type twice. So
 * the last relay this device used is remembered on its own, and the join
 * screen asks for the code big and the URL only once - or never, when the
 * player arrived by a seat link that carried it.
 */
const RELAY_URL_KEY = 'dnd-forge:relay-url:v1';

export function rememberRelayUrl(url: string): void {
  try {
    localStorage.setItem(RELAY_URL_KEY, url);
  } catch {
    // Private browsing; it is retyped, not lost.
  }
}

export function lastRelayUrl(): string {
  try {
    return localStorage.getItem(RELAY_URL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function newRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('');
}

/**
 * The roster without its faces. §24.4 raised the portrait ceiling and a
 * roster of five can carry a quarter-megabyte of data URLs - free as an
 * in-process structured clone, rude as a network broadcast sent on every
 * hit point typed. The wire sends the slim form; a seat that already knew
 * a face keeps it via `mergePortraits`, and one that never did shows none,
 * exactly as a share link (§45) already behaves.
 */
export function slimRoster(roster: Roster): Roster {
  return {
    ...roster,
    entries: roster.entries.map((entry) => {
      if (!entry.build.details.portrait) return entry;
      const { portrait: _face, ...details } = entry.build.details;
      return { ...entry, build: { ...entry.build, details } };
    }),
  };
}

/** §186: every phone is sent the whole party, so what somebody wrote for
    themselves about a character stays on the DM's device. */
export function withoutNotes(roster: Roster): Roster {
  return {
    ...roster,
    entries: roster.entries.map((entry) => ({ ...entry, build: { ...entry.build, notes: '' } })),
  };
}

/** Keep the faces this device already knows on the state that arrives bare. */
export function mergePortraits(incoming: Roster, known: Roster): Roster {
  return {
    ...incoming,
    entries: incoming.entries.map((entry) => {
      if (entry.build.details.portrait) return entry;
      const face = known.entries.find((k) => k.id === entry.id)?.build.details.portrait;
      if (!face) return entry;
      return {
        ...entry,
        build: { ...entry.build, details: { ...entry.build.details, portrait: face } },
      };
    }),
  };
}

/* ------------------------------------------------------------------ §97 -
   What the wire could not say, kept to say again.

   The §95 decision stands: an *operation* sent into a dead socket is
   dropped, because a stale op replayed late is worse than one retyped -
   the turn it planned for may already have run. But `sit` and `play` are
   not operations. Each carries this device's own current truth (§92: a
   player owns their hit points and their chair), so the latest one is
   idempotent to re-say and wrong to lose - a player who marks damage in a
   dead spot must not watch the host's rejoin broadcast undo it. The
   pocket keeps only the latest per character, and hands it back after
   the reconnect's hello. */

export interface Unsaid {
  sit?: Seat;
  /** §144: left the chair while the line was down. Mutually exclusive with
      `sit` - the last thing this device did to its chair is the only one
      worth re-saying, and re-saying both would seat and unseat in a row. */
  left?: string;
  /** §188: in the order they were made, because each is a change. */
  marks: { rosterId: string; mark: PlayMark; id?: string }[];
}

export const nothingUnsaid = (): Unsaid => ({ marks: [] });

/** What only the DM's screen says, and says to anybody who says hello. */
const HOST_WORDS = new Set<TableMessage['kind']>(['state', 'plans', 'seats', 'call']);

/** Fold a message the wire failed to carry into the pocket - or refuse
    it, which is how the drop-not-queue rule stays a rule. */
export function noteUnsaid(unsaid: Unsaid, message: TableMessage): Unsaid {
  switch (message.kind) {
    case 'sit':
      return { ...unsaid, sit: message.seat, left: undefined };
    /* §144: leaving beats a pocketed sit. Without this, a player who sat,
       lost the line and then left would be re-seated by their own pocket
       on the reconnect - the chair they had just given up. */
    case 'leave':
      return { ...unsaid, sit: undefined, left: message.rosterId };
    case 'mark': {
      const mark = lateMark(message.mark);
      return mark ? { ...unsaid, marks: [...unsaid.marks, { ...message, mark }] } : unsaid;
    }
    default:
      return unsaid;
  }
}

/** The pocket as messages, sit before marks - a chair before its owner
    speaks. */
export function resay(unsaid: Unsaid): TableMessage[] {
  return [
    ...(unsaid.sit ? [{ kind: 'sit', seat: unsaid.sit } satisfies TableMessage] : []),
    ...(unsaid.left ? [{ kind: 'leave', rosterId: unsaid.left } satisfies TableMessage] : []),
    ...unsaid.marks.map((one) => ({ ...one, kind: 'mark' }) satisfies TableMessage),
  ];
}

/* ----------------------------------------------------------------- §100 -
   The network boundary types its input. The room code admits whoever
   holds it - that is the Jackbox model, chosen on purpose - so what a
   member can *send* is the surface worth guarding. Two rules, both at
   the wire and only at the network wire (the same-browser broadcast is
   this browser talking to itself):

   - A frame bigger than the worker's own per-message ceiling is not a
     message. Nothing this protocol says legitimately approaches it, and
     a phone should not be made to parse a megabyte because a stranger
     found the room.
   - A frame that parses but is not shaped like a TableMessage is not a
     message either. The check is shallow by design - the deep defense is
     that hostile data has nowhere to go (React escapes what it renders,
     §96 quarantines synced state from the device's own roster) - but a
     typed boundary means hostApply and seatApply never see a `kind` they
     did not declare. */

const MAX_FRAME = 1_000_000;

/* §153: from the type's own module, because a hand-copied list here dropped
   the first kind added after it was written - queued on the phone, refused
   in transit, invisible to the DM. */
const INTENT_KIND_SET = new Set<string>(INTENT_KINDS);

const isMarkId = (v: unknown) => v === undefined || (typeof v === 'string' && v.length > 0 && v.length <= 64);

export function isTableMessage(value: unknown): value is TableMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  switch (m.kind) {
    case 'state': {
      const roster = m.roster as { entries?: unknown } | null;
      return typeof roster === 'object' && roster !== null && Array.isArray(roster.entries);
    }
    case 'plans':
      return Array.isArray(m.plans);
    case 'seats':
      return Array.isArray(m.seats);
    case 'intent': {
      if (m.op === 'withdraw') return typeof m.combatantId === 'string';
      if (m.op !== 'queue') return false;
      const intent = m.intent as Record<string, unknown> | null;
      return (
        typeof intent === 'object' &&
        intent !== null &&
        typeof intent.combatantId === 'string' &&
        INTENT_KIND_SET.has(intent.kind as string)
      );
    }
    case 'mark':
      return typeof m.rosterId === 'string' && isPlayMark(m.mark) && isMarkId(m.id);
    case 'heard':
      return isMarkId(m.id);
    case 'play':
      return typeof m.rosterId === 'string';
    case 'answer':
      return typeof m.rosterId === 'string' && typeof m.total === 'number';
    case 'roll':
      return isSeatRoll(m.roll);
    case 'call': {
      // §141: null is the whole "nothing is being asked" state, so it is a
      // valid call rather than a missing one.
      if (m.call === null) return true;
      const call = m.call as Record<string, unknown> | null;
      // §188: a save names an ability. Asking for a skill's id here too meant
      // no phone on a relay was ever asked for one.
      return typeof call === 'object' && call !== null && typeof (call.ask === 'save' ? call.ability : call.skillId) === 'string';
    }
    case 'sit': {
      const seat = m.seat as Record<string, unknown> | null;
      return typeof seat === 'object' && seat !== null && typeof seat.rosterId === 'string';
    }
    case 'leave':
      return typeof m.rosterId === 'string';
    case 'step':
      return isStepAsk(m);
    case 'act':
      return isActAsk(m);
    case 'refused':
      return typeof m.rosterId === 'string' && typeof m.why === 'string';
    case 'art':
      return isArtCut(m);
    case 'face':
      return isFace(m);
    case 'talk':
      return isTalk(m.talk);
    case 'journal':
      return isJournalNews(m.news);
    case 'hello':
      return true;
    default:
      return false;
  }
}

/**
 * §193: what a relay hands this device: its own secret, the sender's name and
 * the payload. Only the relay was told the secret, so a frame that opens with
 * it was wrapped by the relay, whatever is inside and however old the relay is.
 */
function unwrap(me: string, frame: string): { from?: string; text: string } {
  if (!frame.startsWith(`${me} `)) return { text: frame };
  const end = frame.indexOf(' ', me.length + 1);
  return end < 0 ? { text: '' } : { from: frame.slice(me.length + 1, end), text: frame.slice(end + 1) };
}

/**
 * The networked wire. JSON on a websocket, reconnecting forever with a
 * capped backoff, because the phone at the table locks its screen and the
 * whole §95 design rides on rejoining being invisible: the socket reopens,
 * `onOpen` fires, and the session above re-says `hello` (a seat) or
 * re-broadcasts the truth (the host), and the room converges. `close()`
 * is the only way out.
 *
 * §97 added the two things a dead spot needs: `onStatus` says whether the
 * line is up, so a screen can stop pretending, and the unsaid pocket
 * re-says a player's own marks after the reconnect's hello. §100 added
 * the boundary checks above.
 */
export function relayWire(
  config: RelayConfig,
  onOpen?: () => void,
  onStatus?: (up: boolean) => void,
  /** §203: whose word is taken, asked before the wire acts on any of it. */
  names?: {
    trusts(message: TableMessage, from: string | undefined): boolean;
    /** What the relay calls this device. */
    mine(name: string): void;
  },
): TableWire {
  const handlers = new Set<(message: TableMessage, from?: string) => void>();
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let unsaid = nothingUnsaid();
  /* §188: whether the DM's screen has spoken since this socket opened. A relay
     forwards to whoever is there and keeps nothing, so after it restarts a
     phone that is back first would say its marks to an empty room. */
  let answered = false;
  /* §193: marks said and not yet acknowledged, kept only for a DM's screen
     known to acknowledge. An older one would be told its marks twice over. */
  let unheard: Unsaid['marks'] = [];
  let acks = false;
  const me = deviceSecret();
  /** This device's own name in the room, once the relay has said it. */
  let named: string | undefined;

  const send = (message: TableMessage) => {
    socket?.send(JSON.stringify(message));
    if (acks && message.kind === 'mark' && message.id) unheard = [...unheard, message];
  };
  const sayHeld = () => {
    answered = true;
    const held = resay(unsaid);
    unsaid = nothingUnsaid();
    for (const one of held) send(one);
  };

  const connect = () => {
    if (closed) return;
    const joined = new URL(config.url);
    joined.searchParams.set('room', config.room);
    joined.searchParams.set('me', me);
    socket = new WebSocket(joined.toString());
    let first = true;
    socket.onopen = () => {
      attempt = 0;
      onStatus?.(true);
      answered = false;
      onOpen?.();
    };
    socket.onmessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      const { from, text } = unwrap(me, event.data);
      /* The relay's own greeting is the first thing on a socket. Later on, a
         frame with nothing in it is somebody else's, sent to pass for one. */
      const greeting = first;
      first = false;
      if (greeting && from !== undefined && !text) {
        named = from;
        names?.mine(from);
      }
      if (!text || text.length > MAX_FRAME) return;
      try {
        const message: unknown = JSON.parse(text);
        if (!isTableMessage(message)) return;
        if (message.kind === 'refused' && message.to !== undefined && message.to !== named) return;
        if (names && !names.trusts(message, from)) return;
        if (message.kind === 'heard') {
          if (message.id !== undefined) unheard = unheard.filter((one) => one.id !== message.id);
          else {
            /* §193: a DM's screen that may have missed some. What was made
               first goes first, and late, as anything said again is. */
            acks = true;
            const again = unheard.reduce((pocket, one) => noteUnsaid(pocket, { ...one, kind: 'mark' }), nothingUnsaid());
            unsaid = { ...unsaid, marks: [...again.marks, ...unsaid.marks] };
            unheard = [];
            sayHeld();
          }
        } else if (!answered && HOST_WORDS.has(message.kind) && (!acks || message.kind === 'call')) {
          /* A screen that acknowledges says so before anything else in its
             answer, and `call` is the last of it: this is an older one. */
          acks = false;
          sayHeld();
        }
        for (const handler of handlers) handler(message, from);
      } catch {
        // A frame that does not parse is not a message; the room goes on.
      }
    };
    socket.onclose = () => {
      socket = null;
      if (closed) return;
      onStatus?.(false);
      attempt += 1;
      setTimeout(connect, Math.min(500 * 2 ** attempt, 8000));
    };
    socket.onerror = () => socket?.close();
  };
  connect();

  return {
    send: (message) => {
      // A message while the socket is down: ops are dropped (state and
      // plans are re-broadcast whole on reconnect, hello is re-said by
      // onOpen), and the device's own sit and marks go in the pocket. So
      // they do while nobody has answered. A chair is said now as well,
      // since hearing it twice is no harm. A mark twice is two wounds.
      const open = socket?.readyState === WebSocket.OPEN;
      if (open && (answered || message.kind !== 'mark')) send(message);
      if (!open || !answered) unsaid = noteUnsaid(unsaid, message);
    },
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close: () => {
      closed = true;
      socket?.close();
    },
  };
}

/* ----------------------------------------------------------------- §103 -
   The session: the whole protocol policy, behind one seam.

   hostApply and seatApply carry the message algebra and always did; what
   they never carried was the *policy* around them - who answers a hello
   and with what, what a rejoin re-says, which roster incoming truth is
   allowed to touch. All of that lived inline in App's wire effect,
   threaded through eight refs, and every bug this arc has had (§96's
   data loss, §97's dead spot) lived exactly there, tested by nothing.
   The session moves the policy behind an interface small enough to hold:
   a role, a way to say an operation, a way to announce changed truth,
   and close. App keeps only the React binding - state setters on one
   side, current-value readers on the other.

   The wire is the session's seam, and it is injectable because three
   adapters really cross it: broadcastWire in a browser, relayWire over
   the network, and pairedWires in the tests - which is what finally
   lets two whole sessions converse in a test with no browser at all. */

export type SessionRole = 'host' | 'seat' | 'off';

/** What the session reads of the caller's world - current values, every
    time, because a wire outlives many renders. */
export interface SessionWorld {
  roster(): Roster;
  plans(): Intent[];
  seats(): Seat[];
  seatId(): string | null;
  tableRoster(): Roster | null;
  /** §141: what the DM is asking the table for, if anything. */
  call(): CheckCall;
  /** §170: the fight as players may know it, once the battle screen has
      worked it out. */
  view(): PlayersView | null;
  /** §193: who holds which chair, and the marks already dealt with. A caller
      that keeps neither turns nobody away and asks for no mark again. */
  chairs?(): Chairs | null;
  marks?: HeardMarks;
  /** §203: whose word a seat takes for the DM's. Without it, anybody's. */
  dm?(): KnownDm | null;
}

const TAKEN = 'Another device is in this chair. The DM can let you have it.';

/** What the session tells the caller. `home` carries §96's quarantine
    verdict: over a relay, truth lands in the table roster and never on
    the device's own characters; on the same-browser broadcast the tabs
    already share one roster and keep sharing it. */
export interface SessionEvents {
  onRoster(roster: Roster, home: 'own' | 'table'): void;
  onPlans(plans: Intent[]): void;
  onSeats(seats: Seat[]): void;
  /** §141: the DM asked for a skill, or put the question away. */
  onCall(call: CheckCall): void;
  /** §143: a seat answered the save that was called. Host-side only. */
  onAnswer(rosterId: string, total: number): void;
  /** §170: the board that came with the state, or null when none did. */
  onBoard?(board: PlayersBoard | null): void;
  /** §174: the exact public state sent over the relay. */
  onRelayState?(state: Extract<TableMessage, { kind: 'state' }>): void;
  /** §175: a piece of the map's picture. Seat-side only. */
  onArt?(cut: ArtCut): void;
  /** §216: a picture for a token. Seat-side only. */
  onFace?(face: Face): void;
  /** §170: a player wants to walk somewhere. Host-side only. */
  onStep?(ask: StepAsk): void;
  /** §173: a player wants to attack, cast or end their turn. Host-side only. */
  onAct?(ask: ActAsk): void;
  /** §170: the DM's screen said no to somebody. Seat-side only. */
  onRefused?(rosterId: string, why: string): void;
  /** §170: somebody out there is listening. Host-side only. */
  onHello?(): void;
  /** §193: a device sat in a chair that another one holds. Host-side only. */
  onChairAsk?(ask: ChairAsk): void;
  /** §203: what the relay calls this device. */
  onNamed?(name: string): void;
  /** §203: a device that is not the DM's spoke as the DM. Seat-side only. */
  onOtherDm?(name: string): void;
  /** §172: a ping, a line, a roll or a question about one. */
  onTalk?(talk: Talk): void;
  /** §191: something for the journal, or asked of it. */
  onJournal?(news: JournalNews): void;
  onStatus?(up: boolean): void;
}

export interface TableSession {
  /** The §92 rule as a switch: the battle screen is the host, a seat
      screen is a seat, and every other screen is off - a tab editing a
      character must not have broadcasts land on its half-typed name. */
  setRole(role: SessionRole): void;
  /** An operation from this device, host echo and dead-spot pocket
      included - the wire's business, not the caller's. */
  say(message: TableMessage): void;
  /** The host's truth changed; a non-host announcing is a no-op, which
      is the protocol rule kept where the protocol lives. */
  announce(kind: 'state' | 'plans' | 'seats' | 'call'): void;
  close(): void;
}

/**
 * Open the table's session. Returns null where there is no wire to be
 * had (no relay configured and no BroadcastChannel) - the app then
 * simply has no second screen. Pass `wire` to stand at the seam
 * yourself; the tests hand in one half of `pairedWires()`.
 */
export function tableSession(
  relay: RelayConfig | null,
  world: SessionWorld,
  events: SessionEvents,
  wire?: TableWire | null,
): TableSession | null {
  let role: SessionRole = 'off';
  let relayUp = false;

  /* The rejoin, §95/§97: a reopened socket converges the room. The host
     re-says the truth whole; a seat re-says hello and its own chair -
     rejoining IS re-sitting (§96), said as well as meant, because a host
     that reloaded while this phone was away has an empty lobby until the
     chairs speak up. The wire re-says dead-spot marks by itself. */
  const sayAgain = () => {
    if (role === 'host') {
      askForMarks();
      announce('state');
      announce('plans');
      /* §141: an outstanding call is truth, not an operation. A phone that
         blipped while the DM was asking otherwise sits on a blank sheet
         while the table waits on it, with no way to know it was asked. */
      announce('call');
    } else {
      line?.send({ kind: 'hello' });
      const seatId = world.seatId();
      const chair = seatId ? world.seats().find((s) => s.rosterId === seatId) : undefined;
      if (chair) line?.send({ kind: 'sit', seat: chair });
    }
  };

  /** §203: whether to listen. On the DM's own screen nothing needs asking,
      since it takes no DM's word (§94), and an old relay cannot answer. */
  const trusts = (message: TableMessage, from: string | undefined): boolean => {
    const dm = from === undefined || role === 'host' || !dmsWord(message) ? null : world.dm?.();
    if (from === undefined || !dm) return true;
    const known = dm.who();
    if (known === undefined) {
      // Learned at the table only: this may be the DM, still on the menu.
      if (role === 'seat' && from) dm.follow(from);
      return true;
    }
    if (known !== from && role === 'seat') events.onOtherDm?.(from);
    return known === from;
  };

  const line =
    wire !== undefined
      ? wire
      : relay
        ? relayWire(relay, sayAgain, (up) => {
            relayUp = up;
            events.onStatus?.(up);
          }, { trusts, mine: (name) => events.onNamed?.(name) })
        : broadcastWire();
  if (!line) return null;

  /*
    §170: over a relay the players' view or nothing. The battle screen may
    not have worked one out yet, and the whole roster is not a stand-in.
  */
  const sayState = () => {
    const view = world.view();
    if (view) {
      const state = {
        kind: 'state' as const,
        roster: slimRoster(relay ? withoutNotes(view.roster) : world.roster()),
        board: boardToSend(view.board),
      };
      line.send(state);
      if (relay) events.onRelayState?.(state);
    } else if (!relay) {
      line.send({ kind: 'state', roster: slimRoster(world.roster()) });
    }
  };

  /** §193: said before anything else, so what a phone held goes out in order. */
  const askForMarks = () => {
    if (world.marks) line.send({ kind: 'heard' });
  };

  /**
   * §193: whether a message is for a character whose chair another device
   * holds, and the answer to it if so. The refusal goes to the one that asked.
   */
  const turnedAway = (message: TableMessage, from: string | undefined): boolean => {
    const chairs = from === undefined ? null : world.chairs?.();
    if (from === undefined || !chairs) return false;
    const roster = world.roster();
    const who = speaksFor(message, roster);
    if (!who) return false;
    const holder = chairs.holder(who);
    if (holder === undefined || holder === from) {
      if (message.kind === 'sit' && roster.entries.some((e) => e.id === who)) chairs.give(who, from);
      if (message.kind === 'leave') chairs.give(who, null);
      return false;
    }
    // Nothing was asked for: a phone that was turned away has given up, or is
    // saying which key opens its whispers.
    if (message.kind === 'leave' || (message.kind === 'talk' && message.talk.t === 'key')) return true;
    if (message.kind === 'sit') {
      events.onChairAsk?.({ seat: message.seat, device: from });
      line.send({ kind: 'seats', seats: world.seats() });
    }
    if (message.kind === 'mark') {
      if (message.id) line.send({ kind: 'heard', id: message.id });
      sayState();
    }
    line.send({ kind: 'refused', rosterId: who, why: TAKEN, to: from });
    return true;
  };

  const announce = (kind: 'state' | 'plans' | 'seats' | 'call') => {
    if (role !== 'host') return;
    if (kind === 'state') sayState();
    if (kind === 'plans') line.send({ kind: 'plans', plans: world.plans() });
    if (kind === 'seats') line.send({ kind: 'seats', seats: world.seats() });
    if (kind === 'call') line.send({ kind: 'call', call: publicCall(world.call()) });
  };

  /* §170: a state that came while this device was on another screen. It is
     not listened to there, so sitting down has to ask for it again. */
  let missed = false;

  const off = line.onMessage((message, from) => {
    if (role === 'host') {
      if (turnedAway(message, from)) return;
      /* §193: once each. The first answer may be what was lost. */
      if (message.kind === 'mark' && message.id && world.marks) {
        const again = world.marks.has(message.id);
        if (!again) world.marks.add(message.id);
        line.send({ kind: 'heard', id: message.id });
        if (again) return;
      }
    }
    if (role === 'off' && (message.kind === 'state' || message.kind === 'talk' || message.kind === 'journal')) missed = true;
    if (role !== 'off' && message.kind === 'talk') events.onTalk?.(message.talk);
    /* §191: each side hears only what the other may say. */
    if (message.kind === 'journal') {
      const asked = message.news.t === 'want' || message.news.t === 'write';
      if (role === (asked ? 'host' : 'seat')) events.onJournal?.(message.news);
    }
    if (role === 'host') {
      const applied = hostApply(message, world.roster(), world.plans(), world.seats());
      if (applied.roster) events.onRoster(applied.roster, 'own');
      if (applied.plans) events.onPlans(applied.plans);
      if (applied.seats) events.onSeats(applied.seats);
      /* §188: the truth first, because the phone has already drawn what it
         asked for, and then why not. */
      if (applied.why && 'rosterId' in message) {
        sayState();
        line.send({ kind: 'refused', rosterId: message.rosterId, why: applied.why });
      }
      /* §143: a save's answers are the DM's to read. */
      if (message.kind === 'answer') events.onAnswer(message.rosterId, message.total);
      if (message.kind === 'step') {
        const { rosterId, to, door, draw } = message;
        events.onStep?.({ rosterId, to, ...(door && { door }), ...(draw && { draw }) });
      }
      if (message.kind === 'act') {
        const { rosterId, id, turn, act } = message;
        events.onAct?.({ rosterId, id, turn, act });
      }
      if (message.kind === 'hello') {
        events.onHello?.();
        // The newcomer's answer: the whole truth, in four messages. §141's
        // call is among them - a phone that joins mid-question is asked it.
        askForMarks();
        sayState();
        line.send({ kind: 'plans', plans: world.plans() });
        line.send({ kind: 'seats', seats: world.seats() });
        line.send({ kind: 'call', call: publicCall(world.call()) });
      }
    } else if (role === 'seat') {
      const applied = seatApply(message);
      if (applied.roster) {
        if (relay) {
          events.onRoster(
            mergePortraits(applied.roster, world.tableRoster() ?? world.roster()),
            'table',
          );
        } else {
          events.onRoster(mergePortraits(applied.roster, world.roster()), 'own');
        }
      }
      if (applied.plans) events.onPlans(applied.plans);
      if (applied.seats) events.onSeats(applied.seats);
      /* §141: straight through. A call changes no store, so it never
         reaches `seatApply` - the screen is the thing that answers it. */
      if (message.kind === 'call') events.onCall(message.call);
      if (message.kind === 'state') events.onBoard?.(readBoard(message.board));
      if (message.kind === 'art') events.onArt?.({ map: message.map, at: message.at, src: message.src });
      if (message.kind === 'face') events.onFace?.({ name: message.name, src: message.src });
      if (message.kind === 'refused') events.onRefused?.(message.rosterId, message.why);
    }
  });

  // A broadcast wire is up the moment it exists, so hello is said here;
  // a relay's hello is said by sayAgain when the socket actually opens.
  if (!relay) line.send({ kind: 'hello' });

  return {
    setRole: (next) => {
      const enteringSeat = next === 'seat' && role !== 'seat';
      const hosting = next === 'host' && role !== 'host';
      role = next;
      if (hosting) askForMarks();
      if (enteringSeat && (missed || relayUp)) {
        missed = false;
        line.send({ kind: 'hello' });
      }
    },
    // §193: named here, once, so that it is the same mark however often it is said.
    say: (message) => line.send(message.kind === 'mark' ? { id: newId(), ...message } : message),
    announce,
    close: () => {
      off();
      line.close();
    },
  };
}
