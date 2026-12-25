/** §242: apart from the rules, because a player's phone needs only this. */

/** One tap: off again, on, or in place of the first where there is no room. */
export function toggled(id: string, picked: string[], { trades, most, dice }: { trades: { id: string; cost: number }[]; most: number; dice: number }): string[] {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  const cost = (ids: string[]) => ids.reduce((n, x) => n + (trades.find((t) => t.id === x)?.cost ?? 0), 0);
  let next = [...picked, id];
  while (next.length > 1 && (next.length > most || cost(next) > dice)) next = next.slice(1);
  return next;
}
