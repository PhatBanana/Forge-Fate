import { describe, expect, it } from 'vitest';
import type { Monster } from '../data/monsters';
import { gripOf, wantsOf } from './wants';
import m2014 from '../data/srd/srd-2014-monsters.json';
import m2024 from '../data/srd/srd-2024-monsters.json';

/** §258: who an ability may be used on, in both books. */
const books = { '2014': m2014, '2024': m2024 } as unknown as Record<string, { records: Monster[] }>;
const abilities = (m: Monster) => [m.actions, m.bonusActions, m.reactions, m.legendary].flatMap((list) => list ?? []);
const every = <T>(read: (m: Monster, desc: string) => T | undefined) =>
  Object.entries(books).flatMap(([book, { records }]) => records.flatMap((m) => abilities(m).flatMap((a) => {
    const got = read(m, a.desc ?? '');
    return got ? [`${book} ${m.name} | ${a.name}: ${JSON.stringify(got)}`] : [];
  })));

describe('who an ability is for', () => {
  it('reads every one of them, in both books', () => {
    expect(every((_, desc) => wantsOf(desc))).toMatchSnapshot();
  });
  it('reads what a grip does for the attack', () => {
    expect(every(gripOf).filter((line) => !line.startsWith('2014 Mimic'))).toMatchSnapshot();
    expect(every(gripOf).some((line) => line.startsWith('2014 Mimic'))).toBe(true);
  });
  it('does not take what an ability leaves behind for what it needs', () => {
    expect(wantsOf('Melee Attack Roll: +5, reach 5 ft. Hit: 7 (1d8 + 3) damage, and the target has the Prone condition.')).toBeUndefined();
    expect(wantsOf('Dexterity Saving Throw: DC 13, one creature within 5 feet. Failure: The target has the Grappled condition.')).toBeUndefined();
  });
});
