// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MonsterCommandMenu } from './MonsterTray';
import { addMonster, emptyEncounter } from '../encounter';
import type { MonsterCombatant } from '../encounter';
import { fixtureMonster } from '../test/fight';

/** §169: a creature that cannot act is not offered actions. */
const menu = (conditions: string[], more: Partial<MonsterCombatant> = {}, id = 'ogre') => {
  const monster = fixtureMonster(id);
  const combatant = addMonster(emptyEncounter(), monster).combatants[0] as MonsterCombatant;
  render(
    <MonsterCommandMenu
      monster={monster} combatant={{ ...combatant, conditions, ...more }}
      onAim={vi.fn()} onUse={vi.fn()} onRecharge={vi.fn()} onLog={vi.fn()} onMove={vi.fn()}
      onHide={vi.fn()} onGrab={vi.fn()} onStance={vi.fn()} onEscapeGrapple={vi.fn()}
      running={false} onRefund={vi.fn()}
    />,
  );
  return screen.queryAllByRole('button').map((b) => b.textContent);
};

describe('a monster that cannot act', () => {
  it('is offered nothing while paralyzed, and told why', () => {
    expect(menu(['paralyzed'])).toEqual([]);
    expect(screen.getByText(/^Paralyzed: no actions/)).toBeTruthy();
  });

  it('can still walk when it is only incapacitated', () => {
    expect(menu(['incapacitated'])).toEqual(['Move']);
  });

  it('still rolls for its breath to come back', () => {
    expect(menu(['stunned'], { recharge: { 'Fire Breath': false } }, 'young-red-dragon'))
      .toEqual([expect.stringMatching(/Fire Breath.*: roll recharge/)]);
  });

  it('keeps its whole menu under a condition that leaves it its actions', () => {
    expect(menu(['poisoned'])).toEqual(expect.arrayContaining([expect.stringMatching(/^Attack/), 'Dodge']));
  });
});
