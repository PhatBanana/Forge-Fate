import { isAsk } from './tableTalk';
import { read, write } from './persist';
import { activeEncounter } from './storage';
import type { Roster } from './storage';
import type { Seat } from './seats';
import type { RelayConfig, TableMessage } from './sync';

/**
 * §193: whose chair it is.
 *
 * A relay passes on what it is told, so anybody with the room code could speak
 * for any character. Now a device tells the relay a secret when it joins, and
 * the relay puts a name made from it on what the DM's screen hears from that
 * device. Being made from the secret, the name is the same after a dead spot or
 * a reload. The secret itself is never passed on, and a payload cannot carry a
 * name, because the name is outside it.
 *
 * The first device to sit in a chair holds it until it leaves or the DM gives
 * the chair to another. No name at all (`undefined`) is a relay that has not
 * learned to say, or two tabs of one browser, and nobody is turned away on it.
 * An empty one is an app that has not learned to say who it is: it holds
 * nothing, and cannot speak for a chair that is held.
 */
export interface Chairs {
  holder(rosterId: string): string | undefined;
  /** Null, or a device with no name, leaves the chair open. */
  give(rosterId: string, device: string | null): void;
}

/** §193: a device that wants a chair another one holds. */
export interface ChairAsk {
  seat: Seat;
  device: string;
}

const DEVICE_KEY = 'dnd-forge:device:v1';
const CHAIRS_KEY = 'dnd-forge:chairs:v1';
const DM_KEY = 'dnd-forge:dm:v1';
/** §203: tables whose DM this device remembers. */
const MOST_TABLES = 20;
/** As the relay reads it: `DEVICE_PATTERN` in relay/limits.mjs. */
const SECRET = /^[\w-]{22}$/;

let pageOnly: string | undefined;

/** Straight to localStorage, as the relay's address is, because two tabs of
    one browser are one device and `persist` keeps a copy to each tab. */
export function deviceSecret(): string {
  try {
    const kept = localStorage.getItem(DEVICE_KEY);
    if (kept && SECRET.test(kept)) return kept;
  } catch {
    // Private browsing: this page is the device.
  }
  if (!pageOnly) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    pageOnly = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
  }
  try {
    localStorage.setItem(DEVICE_KEY, pageOnly);
  } catch {
    // As above.
  }
  return pageOnly;
}

/** Kept, so a DM's page that reloads does not give the chairs to whoever is
    quickest. One room's worth: a name means nothing in another. */
export function chairsAt(relay: RelayConfig): Chairs {
  let held = new Map<string, string>();
  try {
    const was = JSON.parse(read(CHAIRS_KEY) ?? 'null');
    if (was?.url === relay.url && was.room === relay.room) {
      held = new Map(Object.entries(was.held as Record<string, unknown>).filter((one): one is [string, string] => typeof one[1] === 'string'));
    }
  } catch {
    // Unreadable is nobody sitting yet.
  }
  return {
    holder: (rosterId) => held.get(rosterId),
    give: (rosterId, device) => {
      if (held.get(rosterId) === (device || undefined)) return;
      if (device) held.set(rosterId, device);
      else held.delete(rosterId);
      write(CHAIRS_KEY, JSON.stringify({ ...relay, held: Object.fromEntries(held) }));
    },
  };
}

/**
 * §203: which device runs the table, by the name the relay gives it.
 *
 * A phone learns it from the DM's own link, or else from the first DM it
 * hears, and then takes a DM's word from no other device until the player says
 * the DM has moved. An empty name is an app too old to give one. It is listened
 * to while nobody is known, and remembered only when the player has said yes.
 */
export interface KnownDm {
  who(): string | undefined;
  follow(name: string): void;
}

export function dmAt(relay: RelayConfig): KnownDm {
  type Known = RelayConfig & { dm: string };
  let tables: Known[] = [];
  try {
    const was: unknown = JSON.parse(read(DM_KEY) ?? '[]');
    if (Array.isArray(was)) tables = was.filter((one): one is Known => typeof one?.dm === 'string');
  } catch {
    // Unreadable is nobody met yet.
  }
  const here = (one: Known) => one.url === relay.url && one.room === relay.room;
  return {
    who: () => tables.find(here)?.dm,
    follow: (dm) => {
      const others = tables.filter((one) => !here(one));
      tables = [{ ...relay, dm }, ...others].slice(0, MOST_TABLES);
      write(DM_KEY, JSON.stringify(tables));
    },
  };
}

/** §203: what only the DM's screen says. Anything not known to be a player's
    is taken for the DM's, so that a new kind of message is guarded. */
export function dmsWord(message: TableMessage): boolean {
  switch (message.kind) {
    case 'hello':
    case 'intent':
    case 'mark':
    case 'play':
    case 'step':
    case 'act':
    case 'sit':
    case 'leave':
    case 'answer':
    case 'roll':
      return false;
    case 'talk':
      if (message.talk.t === 'key') return message.talk.from === null;
      // A sealed one opens only with the key its writer is known by (§181).
      return !isAsk(message.talk) && message.talk.t !== 'sealed';
    case 'journal':
      return message.news.t !== 'want' && message.news.t !== 'write';
    default:
      return true;
  }
}

/** The character a seat's message speaks for, or null when it is for nobody. */
export function speaksFor(message: TableMessage, roster: Roster): string | null {
  switch (message.kind) {
    case 'mark':
    case 'play':
    case 'answer':
    case 'step':
    case 'act':
    case 'leave':
      return message.rosterId;
    case 'sit':
      return message.seat.rosterId;
    case 'roll':
      return message.roll.rosterId;
    case 'intent': {
      const id = message.op === 'queue' ? message.intent.combatantId : message.combatantId;
      const who = activeEncounter(roster).combatants.find((c) => c.id === id);
      return who?.kind === 'character' ? who.rosterId : null;
    }
    case 'talk':
      // A key too: a whisper to a character goes to the last one said for it.
      return isAsk(message.talk) || message.talk.t === 'key' ? message.talk.from : null;
    case 'journal':
      return message.news.t === 'write' ? message.news.rosterId : null;
    default:
      return null;
  }
}
