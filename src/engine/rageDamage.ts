import type { ClassSlice } from './character';

/** What Rage adds to a Strength hit, which both editions step at 9 and 16. */
export function rageDamage(slices: ClassSlice[]): number {
  const barbarian = slices
    .filter((s) => s.klass.id === 'barbarian')
    .reduce((n, s) => n + s.entry.level, 0);
  if (barbarian === 0) return 0;
  if (barbarian >= 16) return 4;
  if (barbarian >= 9) return 3;
  return 2;
}
