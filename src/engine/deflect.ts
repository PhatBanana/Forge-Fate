/** 5.2's stone giant: what its hands take off, and what it sends back. */
export function deflectOf(desc: string): { less: string; dc: number; dice: string; type: string } | null {
  const less = /reduces the damage it takes from the attack by \d+ \(([^)]+)\)/.exec(desc)?.[1];
  const back = /Dexterity Saving Throw: DC (\d+).*?Failure: \d+ \(([^)]+)\) (\w+) damage/.exec(desc);
  return less && back ? { less: less.replace(/\s/g, ''), dc: Number(back[1]), dice: back[2].replace(/\s/g, ''), type: back[3].toLowerCase() } : null;
}
