import { useEffect, useState } from 'react';
import { hydrateMonster } from './bestiary';
import type { Monster } from './data/monsters';
import { flush, read, write } from './persist';
import { readBoard } from './playersView';
import type { PlayersView } from './playersView';
import { readEntries } from './journal';
import type { SharedEntry } from './journal';
import { hydrateRoster } from './storage';
import type { Roster } from './storage';
import type { RelayConfig, TableMessage } from './sync';
import { addPicture, pictureOf, picturesIn } from './mapArt';
import { readShelf } from './shelf';
import type { Shelf } from './shelf';

type PlayerState = Extract<TableMessage, { kind: 'state' }>;
/** §191: with what the party has to read, so a player can between sessions. */
export type KeptView = Omit<PlayersView, 'faces'> & { journal: SharedEntry[] };
const ROOM = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const KEY = /^[a-f0-9]{64}$/;
const INTERVAL = 5000;

export function keepRoom(value: string): string | null {
  const room = value.trim().toUpperCase();
  return ROOM.test(room) ? room : null;
}

function endpoint(url: string, path: string): URL {
  const relay = new URL(url);
  if (!['ws:', 'wss:'].includes(relay.protocol) || relay.username || relay.password) {
    throw new Error('Enter the relay’s ws: or wss: address.');
  }
  return new URL(path, (relay.protocol === 'ws:' ? 'http://' : 'https://') + relay.host);
}

const credentialStore = (relay: RelayConfig) =>
  'dnd-forge:relay:keep:' + endpoint(relay.url, '/').origin + '/' + keepRoom(relay.room);

export function dmKey(relay: RelayConfig, create = false): string | null {
  const store = credentialStore(relay);
  const existing = read(store);
  if (existing && KEY.test(existing)) return existing;
  if (!create) return null;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  write(store, key);
  return key;
}

export const lastKept = (relay: RelayConfig) =>
  Number(read(credentialStore(relay) + ':saved-at')) || null;

export async function supportsKeep(url: string, request = fetch): Promise<boolean> {
  try {
    const response = await request(endpoint(url, '/keep/health'), {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    return response.ok && (await response.json()).keep === true;
  } catch {
    return false;
  }
}

export function keepClient(relay: RelayConfig, request = fetch) {
  async function send(kind: 'view' | 'table' | 'art' | `art/${string}`, options: RequestInit = {}) {
    const room = keepRoom(relay.room);
    if (!room) throw new Error('Enter a valid room code.');
    const response = await request(endpoint(relay.url, '/keep/' + room + '/' + kind), {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000), ...options,
    });
    if (response.status === 403 || response.status === 401) {
      throw new Error('The DM key does not match this room.');
    }
    if (response.status === 404) throw new Error('No saved copy was found on this relay.');
    if (response.status === 413) throw new Error('This copy is larger than the relay can keep.');
    if (!response.ok) throw new Error('The relay could not keep or retrieve this copy.');
    return response.status === 204 ? null : response.json();
  }

  const auth = (key: string) => ({ Authorization: 'Bearer ' + key });
  // A picture is megabytes, and somebody's upload is slow.
  const slow = () => ({ signal: AbortSignal.timeout(120_000) });
  const onRelay = async (key: string): Promise<string[]> => {
    const { ids } = await send('art', { headers: auth(key) });
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  };
  const put = (kind: Parameters<typeof send>[0], key: string, body: string, keepalive = false, more: RequestInit = {}) =>
    send(kind, {
      ...more,
      method: 'PUT',
      headers: { ...auth(key), 'Content-Type': 'application/json' },
      body, keepalive,
    });

  return {
    putView: (body: string, keepalive: boolean) => put('view', dmKey(relay, true)!, body, keepalive),
    async getView(signal?: AbortSignal): Promise<KeptView | null> {
      const { value } = await send('view', signal ? { signal } : {});
      const board = readBoard(value?.board);
      const roster = value?.kind === 'state' ? hydrateRoster(value.roster) : null;
      return board && roster ? { roster, board, journal: readEntries(value.board.journal) } : null;
    },
    async putTable(table: KeptTable): Promise<number> {
      const key = dmKey(relay, true)!;
      await flush();
      const { savedAt } = await put('table', key, JSON.stringify(table));
      write(credentialStore(relay) + ':saved-at', String(savedAt));
      return savedAt;
    },
    /**
     * §177: the pictures the kept table names, after the table itself, since
     * that is what claims the room. Only what is not there already goes up,
     * and what no map names any more comes off. Returns how many did not go.
     */
    async putPictures(table: KeptTable): Promise<number> {
      const key = dmKey(relay, true)!;
      const mine = picturesIn(JSON.stringify(table)).filter(pictureOf);
      let there: string[];
      try {
        there = await onRelay(key);
      } catch {
        return mine.length;
      }
      for (const id of there) {
        if (!mine.includes(id)) await send(`art/${id}`, { method: 'DELETE', headers: auth(key) }).catch(() => null);
      }
      let left = 0;
      for (const id of mine) {
        if (there.includes(id)) continue;
        await put(`art/${id}`, key, JSON.stringify({ src: pictureOf(id) }), false, slow()).catch(() => left++);
      }
      return left;
    },
    /** And back down again. Returns how many this device still lacks. */
    async getPictures(key: string, table: KeptTable): Promise<number> {
      const wanted = picturesIn(JSON.stringify(table)).filter((id) => !pictureOf(id));
      if (!wanted.length) return 0;
      let got = 0;
      for (const id of wanted) {
        const picture = await send(`art/${id}`, { headers: auth(key), ...slow() }).catch(() => null);
        if (addPicture(id, picture?.src)) got++;
      }
      return wanted.length - got;
    },
    async getTable(key: string): Promise<{ table: KeptTable; savedAt: number | null }> {
      if (!KEY.test(key)) throw new Error('Enter the DM key shown on the other device.');
      const { value, savedAt } = await send('table', { headers: auth(key) });
      const roster = hydrateRoster(value?.roster);
      const bestiary = Array.isArray(value?.bestiary)
        ? (value.bestiary as unknown[]).map(hydrateMonster) : null;
      if (value?.version !== 1 || !roster || !bestiary || bestiary.some((monster) => !monster)) {
        throw new Error('This saved table could not be read.');
      }
      return {
        table: {
          version: 1,
          roster,
          bestiary: bestiary.filter((monster): monster is Monster => !!monster),
          ...(value.shelf ? { shelf: readShelf(value.shelf) } : {}),
        },
        savedAt: Number.isFinite(savedAt) ? savedAt : null,
      };
    },
  };
}

export interface KeptTable {
  version: 1;
  roster: Roster;
  bestiary: Monster[];
  /** §177: absent from a copy kept before there was one. */
  shelf?: Shelf;
}

export function adoptKeptRoom(relay: RelayConfig, key: string, savedAt: number | null) {
  write(credentialStore(relay), key);
  if (savedAt !== null) write(credentialStore(relay) + ':saved-at', String(savedAt));
}

/** §174: queue the very same state sent to seats. One request at a time. */
export function publishKeptView(relay: RelayConfig, request = fetch) {
  const client = keepClient(relay, request);
  let latest = '';
  let saved = '';
  let attempted = '';
  let available = false;
  let closed = false;
  let busy = false;
  let flushRequested = false;
  let lastAttempt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    if (!available || closed || busy || timer !== undefined || latest === attempted) return;
    timer = setTimeout(() => {
      timer = undefined;
      void upload(false);
    }, Math.max(0, INTERVAL - (Date.now() - lastAttempt)));
  };

  async function upload(hiding: boolean) {
    if (!available || latest === saved) return;
    if (busy) {
      flushRequested ||= hiding;
      return;
    }
    clearTimeout(timer);
    timer = undefined;
    const body = latest;
    attempted = body;
    busy = true;
    lastAttempt = Date.now();
    try {
      // Browsers impose a 64 KiB keepalive budget.
      const survivesHide = hiding && new TextEncoder().encode(body).length <= 64_000;
      await client.putView(body, survivesHide);
      saved = body;
    } catch {
      // Retry on a later change, without an automatic loop on a refused upload.
      // A page hide may still try to carry it.
    } finally {
      busy = false;
      const flush = flushRequested;
      flushRequested = false;
      if (flush && latest !== body) void upload(true);
      else schedule();
    }
  }

  const hide = () => {
    if (document.visibilityState === 'hidden') void upload(true);
  };
  const pageHide = () => { void upload(true); };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', pageHide);
  void supportsKeep(relay.url, request).then(async (enabled) => {
    if (!enabled || closed || !keepRoom(relay.room)) return;
    // Commit the credential locally before even a page-hide upload can claim the room.
    dmKey(relay, true);
    await flush();
    available = true;
    schedule();
  });

  return {
    publish(state: PlayerState, journal: SharedEntry[] = []) {
      // In the board, because a relay refuses a view with a field it does not know.
      latest = JSON.stringify(
        journal.length && state.board ? { ...state, board: { ...state.board, journal } } : state,
      );
      schedule();
    },
    close() {
      // Leaving the table screen or changing rooms can be the last edit.
      void upload(true);
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', pageHide);
    },
  };
}

export function useKeptView(relay: RelayConfig | null, live: boolean) {
  const [kept, setKept] = useState<{ relay: RelayConfig; view: KeptView } | null>(null);
  useEffect(() => {
    setKept(null);
    if (!relay || live) return;
    const cancel = new AbortController();
    const timer = setTimeout(async () => {
      if (!(await supportsKeep(relay.url)) || cancel.signal.aborted) return;
      try {
        const view = await keepClient(relay).getView(AbortSignal.any([
          cancel.signal, AbortSignal.timeout(10_000),
        ]));
        if (view && !cancel.signal.aborted) setKept({ relay, view });
      } catch {
        // Missing or unavailable snapshots leave the usual waiting screen.
      }
    }, 3000);
    return () => {
      clearTimeout(timer);
      cancel.abort();
    };
  }, [relay, live]);
  return !live && kept?.relay === relay ? kept.view : null;
}
