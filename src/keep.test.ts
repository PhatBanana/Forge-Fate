// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { dmKey, keepClient, publishKeptView, supportsKeep, useKeptView } from './keep';
import { loadRoster } from './storage';
import type { PlayersBoard } from './playersView';
import { resetForTests } from './persist';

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
