import { appendLog, addMonster, placeCombatant } from './encounter';
import type { Combatant, MonsterCombatant, Square } from './encounter';
import type { Rng } from './engine/dice';
import { SIZES, sizeRank } from './engine/shove';
import { sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';

/**
 * §263. Puddings and jellies that come apart.
 *
 * All four stat blocks say it in one shape: Medium or larger, 10 hit points or
 * more, and touched by lightning or a blade. The DM presses the button, since
 * plenty of what cuts one is typed in by hand. The log says when it applies.
 */
const splitOf = (view: FightView, c: Combatant) =>
  c.kind === 'monster' ? view.monsterById(c.monsterId)?.reactions.find((r) => r.name === 'Split') : undefined;

/** Whether it has the size and the hit points for it. */
export const canSplit = (view: FightView, c: Combatant): c is MonsterCombatant =>
  c.kind === 'monster' && !!splitOf(view, c) && c.hp >= 10 && sizeRank(sizeOf(view, c)) >= sizeRank('Medium');

/** After a blow or a spell: the line that tells the DM it may come apart. */
export function sayIfSplit(view: FightView, roster: Roster, id: string, types: string[], before: number): Roster {
  const enc = activeEncounter(roster);
  const c = enc.combatants.find((x) => x.id === id);
  if (!c || !canSplit(view, c)) return roster;
  const half = c.maxHp / 2;
  // It is immune to both, so what counts is being touched and not being hurt.
  const cut = types.some((t) => /^(lightning|slashing)$/i.test(t));
  const bloodied = /bloodied/i.test(splitOf(view, c)!.desc) && before > half && c.hp <= half;
  const line = `${c.label} can split in two, from its ⋯ menu.`;
  // Three swings of one turn are three reasons and one reminder.
  if (!(cut || bloodied) || enc.log?.slice(0, 6).some((l) => l.text === line)) return roster;
  return updateEncounter(roster, appendLog(enc, line));
}

/**
 * One becomes two, each a size smaller with half of what was left.
 *
 * The first half keeps the id. Whoever was holding it still is, and the turn
 * order does not lose its place.
 */
export function splitMonster(view: FightView, roster: Roster, id: string, open: (at: Square) => boolean, rng: Rng): Roster {
  const enc = activeEncounter(roster);
  const c = enc.combatants.find((x) => x.id === id);
  const block = c?.kind === 'monster' ? view.monsterById(c.monsterId) : undefined;
  if (!c || !block || !canSplit(view, c)) return roster;
  const hp = Math.floor(c.hp / 2);
  const piece = { hp, maxHp: hp, size: SIZES[sizeRank(sizeOf(view, c)) - 1] };
  const added = addMonster(enc, block, { rng });
  const fresh = added.combatants.at(-1)!;
  let next = {
    ...added,
    combatants: added.combatants.map((x) =>
      x.kind !== 'monster' ? x
        : x.id === id ? { ...x, ...piece }
          : x.id === fresh.id ? { ...x, ...piece, initiative: c.initiative, tieBreak: c.tieBreak } : x),
  };
  const taken = new Set(enc.combatants.flatMap((x) => (x.at ? [`${x.at.x},${x.at.y}`] : [])));
  const beside = c.at && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
    .map(([dx, dy]) => ({ x: c.at!.x + dx, y: c.at!.y + dy }))
    .find((s) => !taken.has(`${s.x},${s.y}`) && open(s));
  if (beside) next = placeCombatant(next, fresh.id, beside);
  const [one, two] = [id, fresh.id].map((x) => (next.combatants.find((y) => y.id === x) as MonsterCombatant).label);
  return updateEncounter(roster, appendLog(next, `${c.label} splits into ${one} and ${two}: ${piece.size}, ${hp} hit points each.`));
}
