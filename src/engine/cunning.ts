import { sneakAttackDice } from './dpr';
import type { BuildContext } from './character';
import type { Rider, SpellHold } from './spellEffects';

/** §242: something a 2024 Rogue gives Sneak Attack dice up for. */
export interface Trade {
  id: string;
  name: string;
  /** How many of the d6s. */
  cost: number;
  inflicts?: Rider;
  /** Half their speed at once, and nobody swings at it. */
  withdraw?: true;
}

const hold = (save: SpellHold['save'], conditions: string[], more: Partial<SpellHold> = {}): SpellHold => ({
  save, conditions, concentration: false, ...more,
});
/** A minute, with another try at the end of each of their turns. */
const MINUTE = { repeat: 'end', rounds: 10 } as const;

/** What this Rogue has to choose from, and how many at once. */
export function cunningFor(ctx: BuildContext): { trades: Trade[]; most: number } | null {
  const has = (name: string) => ctx.features.some((f) => f.name === name);
  if (ctx.build.ruleset !== '2024' || !has('Cunning Strike')) return null;
  const dc = 8 + ctx.mods.dex + ctx.proficiency;
  const kit = ctx.build.gear.some((g) => g.gearId === 'poisoners-kit' && g.quantity > 0);
  const saved = (id: string, name: string, cost: number, what: SpellHold): Trade => ({ id, name, cost, inflicts: { hold: what, dc } });
  const trades: Trade[] = [
    ...(kit ? [saved('poison', 'Poison', 1, hold('con', ['poisoned'], MINUTE))] : []),
    saved('trip', 'Trip', 1, hold('dex', ['prone'], { upTo: 'Large' })),
    { id: 'withdraw', name: 'Withdraw', cost: 1, withdraw: true },
    ...(has('Devious Strikes')
      ? [
          saved('daze', 'Daze', 2, hold('con', [], { oneThing: true, theirs: true })),
          saved('obscure', 'Obscure', 3, hold('dex', ['blinded'], { theirs: true })),
          saved('knock-out', 'Knock Out', 6, hold('con', ['unconscious'], { ...MINUTE, onDamage: 'ends' })),
        ]
      : []),
  ];
  const dice = sneakAttackDice(ctx.slices);
  return { trades: trades.filter((t) => t.cost <= dice), most: has('Improved Cunning Strike') ? 2 : 1 };
}
