// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Ruleset } from '../types';
import { useMonsters } from './useMonsters';

describe('switching edition (§164)', () => {
  it('changes what is offered and never what can be looked up', async () => {
    const { result, rerender } = renderHook(({ ruleset }) => useMonsters(ruleset), {
      initialProps: { ruleset: '2014' as Ruleset },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const ids = (list: { id: string }[]) => list.map((m) => m.id);
    expect(ids(result.current.monsters)).toContain('goblin');

    rerender({ ruleset: '2024' });
    expect(ids(result.current.monsters)).toContain('2024:goblin-warrior');
    expect(ids(result.current.monsters)).not.toContain('goblin');
    // A fight saved before the switch still holds a plain `goblin`.
    expect(ids(result.current.everyEdition)).toEqual(
      expect.arrayContaining(['goblin', '2024:goblin-warrior']),
    );
  });
});
