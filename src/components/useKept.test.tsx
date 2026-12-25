// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { alike, useKept, useKeptParts } from './useKept';

describe('§225: keeping what did not change', () => {
  it('tells plain data apart by what it says, whichever order it says it in', () => {
    expect(alike({ a: [1, { b: 2 }], c: null }, { c: null, a: [1, { b: 2 }] })).toBe(true);
    expect(alike({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(alike({ a: 1, b: undefined }, { a: 1 })).toBe(false);
    expect(alike([1, 2], [2, 1])).toBe(false);
    expect(alike([], {})).toBe(false);
    expect(alike(null, {})).toBe(false);
  });

  it('hands back the last one until a new one says something else', () => {
    const first = { x: 1 };
    const { result, rerender } = renderHook(({ v }) => useKept(v, alike), { initialProps: { v: first } });
    rerender({ v: { x: 1 } });
    expect(result.current).toBe(first);
    const next = { x: 2 };
    rerender({ v: next });
    expect(result.current).toBe(next);
  });

  it('keeps each part of a thing sent whole', () => {
    const first = { ground: { '1,1': 'wall' }, tokens: [{ id: 'a', at: 1 }] };
    const { result, rerender } = renderHook(({ v }) => useKeptParts(v), { initialProps: { v: first } });
    rerender({ v: { ground: { '1,1': 'wall' }, tokens: [{ id: 'a', at: 2 }] } });
    expect(result.current.ground).toBe(first.ground);
    expect(result.current.tokens).toEqual([{ id: 'a', at: 2 }]);
  });
});
