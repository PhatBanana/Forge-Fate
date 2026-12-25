import { noteDice } from './fightDice';
import type { ItemOption } from './seatTurn';
import type { Combatant } from './encounter';
import { appendLog } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { BuildContext } from './engine/character';
import { defaultRng, parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import { consumeItem, isDrink, quantityOf } from './engine/items';
import { heal, setTurnSlot } from './play';
import { combatantName } from './hitPoints';
import { maxHpOf } from './fightFacts';
import type { FightView } from './fightFacts';

/**
 * §180: a potion, drunk or tipped into somebody.
 *
 * Only what is drunk. The oils, the glue and the solvent are called potions in
 * the catalogue because they are used up like one, and what they do is not
 * something to press a button for.
 */

/** An action in 2014 and a bonus action in 2024, whoever drinks it. */
const slotOf = (ctx: BuildContext) => (ctx.build.ruleset === '2024' ? 'bonusAction' : 'action');

export function drinksFor(ctx: BuildContext, left: { action: boolean; bonus: boolean }, targets: string[]): ItemOption[] {
  const bonus = slotOf(ctx) === 'bonusAction';
  if (!(bonus ? left.bonus : left.action)) return [];
  const out = new Map<string, ItemOption>();
  for (const { item, carried } of ctx.items) {
    if (!item || !isDrink(item.id)) continue;
    const more = (out.get(item.id)?.count ?? 0) + quantityOf(carried);
    out.set(item.id, { id: item.id, label: item.name, count: more, ...(bonus ? { bonus: true } : {}), targets });
  }
  return [...out.values()];
}

/** One gone from the pack, the pip spent and whatever it mends mended, at once. */
export function drink(
  view: FightView,
  ctx: BuildContext,
  me: Combatant & { kind: 'character' },
  itemId: string,
  target: Combatant & { kind: 'character' },
  rng: Rng = defaultRng,
): { roster: Roster; lines: string[] } {
  const index = ctx.items.findIndex(({ item }) => item?.id === itemId);
  const item = ctx.items[index].item!;
  const parsed = item.use?.heals ? parseNotation(item.use.heals) : null;
  const dice = parsed && rollNotation(parsed, rng);
  if (dice) noteDice(me.id, item.name, dice);
  const amount = dice?.total ?? 0;
  const name = combatantName(me, view.roster);
  const does = target.id === me.id ? `drinks ${item.name}` : `gives ${combatantName(target, view.roster)} ${item.name}`;
  // What the others do lasts, and the app has nowhere to keep it. Said, so that somebody does.
  const line = `${name} ${does}: ${parsed ? `${amount} back.` : item.summary}`;

  let roster: Roster = {
    ...view.roster,
    entries: view.roster.entries.map((e) =>
      e.id === me.rosterId
        ? {
            ...e,
            build: { ...e.build, items: consumeItem(e.build.items ?? [], index) },
            play: setTurnSlot(e.play, slotOf(ctx), true),
            updatedAt: Date.now(),
          }
        : e,
    ),
  };
  const drinker = roster.entries.find((e) => e.id === target.rosterId);
  if (parsed && drinker) {
    roster = updatePlay(roster, drinker.id, heal(drinker.play, amount, maxHpOf(view)(drinker.id)));
  }
  return { roster: updateEncounter(roster, appendLog(activeEncounter(roster), line)), lines: [line] };
}
