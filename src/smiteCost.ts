/** §235: what pays for a Divine Smite. A seat's screen reads this and none of the rules. */
export type SmiteDeed = 'divine-free' | 'divine-pact' | `divine-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export const isSmite = (id: string): id is SmiteDeed => id in SMITE_COST;

export const SMITE_COST: Record<SmiteDeed, string> = {
  'divine-free': 'takes the free use',
  'divine-1': 'takes a level 1 slot',
  'divine-2': 'takes a level 2 slot',
  'divine-3': 'takes a level 3 slot',
  'divine-4': 'takes a level 4 slot',
  'divine-5': 'takes a level 5 slot',
  'divine-6': 'takes a level 6 slot',
  'divine-7': 'takes a level 7 slot',
  'divine-8': 'takes a level 8 slot',
  'divine-9': 'takes a level 9 slot',
  'divine-pact': 'takes a pact slot',
};
