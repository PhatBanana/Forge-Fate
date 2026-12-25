// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { dmKey, keepClient, publishKeptView, supportsKeep, useKeptView } from './keep';
import { loadRoster } from './storage';
import type { PlayersBoard } from './playersView';
import { read, resetForTests, write } from './persist';
import { addPicture, pictureOf, picturesIn } from './mapArt';
import { loadFaces, saveFaces } from './faces';
import { addShelf, readShelf, takeShelf } from './shelf';
import { loadCampaigns } from './campaign';
import { loadDungeons } from './dungeons';

const relay = { room: 'aaaaaa', url: 'wss://relay.example/ws?room=OTHER' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  resetForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('detects support and does not treat a forward-only relay as a keeper', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}, 404))
    .mockResolvedValueOnce(json({ keep: true }));
  expect(await supportsKeep(relay.url, request)).toBe(false);
  expect(await supportsKeep(relay.url, request)).toBe(true);
  expect(String(request.mock.calls[0][0])).toBe('https://relay.example/keep/health');
});

it('scopes keys to the relay and room, and keeps private uploads explicit', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(json({ savedAt: 123 }));
  const table = { version: 1 as const, roster: loadRoster(), bestiary: [] };
  expect(await keepClient(relay, request).putTable(table)).toBe(123);
  const [url, options] = request.mock.calls[0];
  const key = dmKey(relay);
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  expect(dmKey({ ...relay, room: 'AAAAAA' })).toBe(key);
  expect(dmKey({ ...relay, room: 'BBBBBB' })).toBeNull();
  expect(String(url)).toBe('https://relay.example/keep/AAAAAA/table');
  expect(options).toMatchObject({ method: 'PUT', headers: { Authorization: 'Bearer ' + key } });
  expect(request).toHaveBeenCalledTimes(1);
});

/** §177. A relay of two maps: rooms' tables and their pictures. */
const fakeRelay = () => {
  const store = new Map<string, unknown>();
  const request = vi.fn(async (url: URL | RequestInfo, options: RequestInit = {}) => {
    const path = new URL(String(url)).pathname.replace('/keep/AAAAAA/', '');
    if (options.method === 'PUT') {
      store.set(path, JSON.parse(String(options.body)));
      return json({ savedAt: 5 });
    }
    if (options.method === 'DELETE') return store.delete(path) ? new Response(null, { status: 204 }) : json({}, 404);
    if (path === 'art') return json({ ids: [...store.keys()].filter((k) => k.startsWith('art/')).map((k) => k.slice(4)) });
    const found = store.get(path);
    if (!found) return json({}, 404);
    return json(path === 'table' ? { value: found, savedAt: 5 } : found);
  });
  return { store, request: request as unknown as typeof fetch, calls: request };
};
const [mill, inn, old] = ['a1', 'b2', 'c3'].map((s) => s.repeat(10));
const jpeg = (body: string) => 'data:image/jpeg;base64,' + body;
const dungeon = (id: string, savedAt: number, art?: string) => ({
  id, name: id, savedAt,
  map: { mapSeed: 's', mapSize: 'small', mapRooms: 0, ...(art ? { art: [{ id: art, x: 0, y: 0, w: 20, h: 20 }] } : {}) },
});
const drawers = (...list: unknown[]) => write('dnd-forge:dungeons:v1', JSON.stringify({ dungeons: list }));

it('§177: carries dungeons, campaigns, house rules and their pictures to another device', async () => {
  const { store, request, calls } = fakeRelay();
  store.set('art/' + old, { src: jpeg('T0xE') }); // from a map since thrown away
  addPicture(mill, jpeg('TUlM'));
  addPicture(inn, jpeg('SU5O')); // on this device, and on no map
  drawers(dungeon('Mill', 10, mill));
  write('dnd-forge:campaigns:v1', JSON.stringify({ campaigns: [{ id: 'k', name: 'The Long Road', createdAt: 1 }], activeId: 'k' }));
  write('dnd-forge:house-rules:v1', JSON.stringify({ flanking: true }));
  const table = { version: 1 as const, roster: loadRoster(), bestiary: [], shelf: takeShelf() };
  const client = keepClient(relay, request);
  await client.putTable(table);
  expect(await client.putPictures(table)).toBe(0);
  expect([...store.keys()].sort()).toEqual(['art/' + mill, 'table']);
  const sent = calls.mock.calls.length;
  expect(await client.putPictures(table)).toBe(0);
  expect(calls.mock.calls.length).toBe(sent + 1); // asked what was there, sent nothing

  const key = dmKey(relay)!;
  resetForTests(); // another device, with a dungeon of its own
  drawers(dungeon('Mine', 3));
  const copy = await client.getTable(key);
  expect(await client.getPictures(key, copy.table)).toBe(0);
  expect(pictureOf(mill)).toBe(jpeg('TUlM'));
  addShelf(copy.table.shelf!);
  expect(loadDungeons().map((d) => d.name).sort()).toEqual(['Mill', 'Mine']);
  expect(loadCampaigns()).toMatchObject({ activeId: 'k', campaigns: [{ name: 'The Long Road' }] });
  expect(JSON.parse(read('dnd-forge:house-rules:v1')!)).toMatchObject({ flanking: true });
});

it("§216: carries the monsters' pictures too, and a copy from before them loses none", () => {
  addPicture(mill, jpeg('TUlM'));
  saveFaces({ goblin: mill });
  const shelf = JSON.parse(JSON.stringify(takeShelf()));
  expect(picturesIn(JSON.stringify(shelf))).toContain(mill);
  resetForTests();
  saveFaces({ ogre: inn });
  addShelf(readShelf(shelf)!);
  expect(loadFaces()).toEqual({ ogre: inn, goblin: mill });
  const { faces: _faces, ...before } = shelf;
  addShelf(readShelf(before)!);
  expect(loadFaces()).toEqual({ ogre: inn, goblin: mill });
});

it('§177: a newer dungeon on this device outlives an older kept one', () => {
  drawers({ ...dungeon('d', 20), name: 'Redrawn' });
  const kept = (savedAt: number) => readShelf({ dungeons: [{ ...dungeon('d', savedAt), name: 'Kept' }] })!;
  addShelf(kept(10));
  expect(loadDungeons()[0].name).toBe('Redrawn');
  addShelf(kept(30));
  expect(loadDungeons()[0].name).toBe('Kept');
});

it('§177: says how many pictures an older relay would not take, and takes only pictures back', async () => {
  addPicture(mill, jpeg('TUlM'));
  drawers(dungeon('Mill', 10, mill));
  const table = { version: 1 as const, roster: loadRoster(), bestiary: [], shelf: takeShelf() };
  const old404 = vi.fn<typeof fetch>().mockImplementation(async () => json({}, 404));
  expect(await keepClient(relay, old404).putPictures(table)).toBe(1);

  const { store, request } = fakeRelay();
  store.set('art/' + mill, { src: 'javascript:alert(1)' });
  resetForTests();
  expect(await keepClient(relay, request).getPictures('a'.repeat(64), table)).toBe(1);
  expect(pictureOf(mill)).toBeNull();
});

it('sends the latest exact state per interval and flushes on page hide', async () => {
  vi.useFakeTimers();
  const request = vi.fn<typeof fetch>()
    .mockImplementation(async () => json({ keep: true, savedAt: 123 }));
  const publisher = publishKeptView(relay, request);
  const roster = loadRoster();
  const state = { kind: 'state' as const, roster, board: { moves: true } as PlayersBoard };
  const second = { ...state, board: { ...state.board, moves: false } };
  publisher.publish(state);
  publisher.publish(second);
  await vi.advanceTimersByTimeAsync(4999);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(request.mock.calls[1][1]?.body).toBe(JSON.stringify(second));
  publisher.publish(state);
  window.dispatchEvent(new Event('pagehide'));
  expect(request.mock.calls[2][1]).toMatchObject({ keepalive: true, body: JSON.stringify(state) });
  publisher.close();
});

it('waits for live state, then yields to it as soon as it arrives', async () => {
  vi.useFakeTimers();
  const roster = loadRoster();
  const board = { size: 'medium', layout: { rooms: [], corridors: [], doors: [], traps: [] } };
  const request = vi.fn(async (url: URL) => url.pathname.endsWith('health')
    ? json({ keep: true }) : json({ value: { kind: 'state', roster, board } }));
  vi.stubGlobal('fetch', request);
  const { result, rerender } = renderHook(({ live }) => useKeptView(relay, live), {
    initialProps: { live: false },
  });
  await act(async () => vi.advanceTimersByTimeAsync(2999));
  expect(request).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(result.current?.roster.activeId).toBe(roster.activeId);
  rerender({ live: true });
  expect(result.current).toBeNull();
});

it('§191: keeps what the party has to read, in fields every relay takes', async () => {
  vi.useFakeTimers();
  const kept: unknown[] = [];
  const request = vi.fn(async (_url: URL | RequestInfo, options: RequestInit = {}) => {
    if (options.method === 'PUT') kept.push(JSON.parse(String(options.body)));
    return json(options.method === 'PUT' ? { savedAt: 1 } : { keep: true, value: kept.at(-1) });
  }) as unknown as typeof fetch;
  const publisher = publishKeptView(relay, request);
  const board = { size: 'medium', layout: { rooms: [], corridors: [], doors: [], traps: [] } } as unknown as PlayersBoard;
  const letter = { id: 'a', kind: 'handout' as const, title: 'A letter', text: 'Come' };
  publisher.publish({ kind: 'state', roster: loadRoster(), board }, [letter]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(Object.keys(kept[0] as object).sort()).toEqual(['board', 'kind', 'roster']);
  expect((await keepClient(relay, request).getView())?.journal).toEqual([letter]);
  publisher.close();
});
