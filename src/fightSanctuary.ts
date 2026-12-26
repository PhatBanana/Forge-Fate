import { landDruidLevel } from './data/landSpells';
import { distanceBetween, appendLog } from './encounter';
import type { Combatant, Square } from './encounter';
import type { BuildContext } from './engine/character';
import type { Rng } from './engine/dice';
import { now } from './fightAfflictions';
import type { FightView } from './fightFacts';
import { rollSave, saveOddsFor } from './fightSaves';
import { combatantName } from './hitPoints';
import type { GroundOption } from './seatTurn';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { addZone } from './zones';
import type { Zone } from './zones';

/**
 * §269: a Land druid's Nature's Sanctuary, which is two different features.
 *
 * In 2014 a beast or a plant has to pass a save before it can attack them. In
 * 2024 it is a cube of trees and vines their side takes cover in. What the cube
 * is worth is read where cover and defences are, through `sanctuariesOver`.
 */
export const SANCTUARY = "Nature's Sanctuary";

const hasIt = (ctx: BuildContext | undefined, ruleset: '2014' | '2024'): ctx is BuildContext =>
  !!ctx && ctx.build.ruleset === ruleset && landDruidLevel(ctx.slices, ruleset) >= 14;

/** 2014: null when this attacker has nothing to pass, or has passed already. */
export function turnedAway(
  view: FightView, roster: Roster, attacker: Combatant | undefined, target: Combatant, by: string | undefined, rng: Rng,
): { roster: Roster; line: string; plain?: string; stops: boolean } | null {
  if (attacker?.kind !== 'monster' || target.kind !== 'character') return null;
  if (!/\b(beast|plant)/i.test(view.monsterById(attacker.monsterId)?.type ?? '')) return null;
  const ctx = view.buildOf(target.rosterId);
  const enc = activeEncounter(roster);
  const key = `${target.id}:${SANCTUARY}:${attacker.id}`;
  if (!hasIt(ctx, '2014') || enc.usedOnce?.includes(key)) return null;
  const dc = ctx.spellcasting.sources.find((s) => s.classId === 'druid')?.saveDc;
  const odds = saveOddsFor(now(view, roster), roster, attacker, 'wis', { spell: false, by: target.id });
  if (!dc || !odds) return null;
  const save = rollSave(odds, 'wis', dc, rng);
  const them = combatantName(target, roster);
  const line = `${combatantName(attacker, roster)} attacks ${them} — ${SANCTUARY}: ${save.text}`;
  if (!save.pass) {
    return { roster, stops: true, line: `${line}. It misses unless it picks somebody else.`, plain: `${by ?? 'Something'} turns away from ${them} — ${SANCTUARY}.` };
  }
  return {
    roster: updateEncounter(roster, { ...enc, usedOnce: [...(enc.usedOnce ?? []), key] }),
    stops: false, line: `${line}. It is not held off again.`,
  };
}

const theirs = (roster: Roster, me: Combatant): Zone | undefined =>
  activeEncounter(roster).zones?.find((z) => z.sanctuary?.by === me.id);

/** 2024: where the cube may go, or null when they cannot put it anywhere. */
export function sanctuaryGround(view: FightView, me: Combatant, ctx: BuildContext, move: boolean): GroundOption | null {
  if (!me.at || !hasIt(ctx, '2024')) return null;
  const old = move ? theirs(view.roster, me) : undefined;
  if (move && !old) return null;
  return { shape: 'cube', feet: 15, range: 120, ...(old ? { from: { at: old.at, feet: 60 } } : {}) };
}

/** Put it there. A second one takes the first one's place. */
export function laySanctuary(roster: Roster, me: Combatant, at: Square, move: boolean): { roster: Roster; line: string } {
  const old = theirs(roster, me);
  const enc = activeEncounter(roster);
  const others = (enc.zones ?? []).filter((z) => z.sanctuary?.by !== me.id);
  const name = combatantName(me, roster);
  const next = move && old
    ? { ...enc, zones: enc.zones!.map((z) => (z === old ? { ...z, at } : z)) }
    : addZone({ ...enc, zones: others }, { label: SANCTUARY, shape: 'cube', at, feet: 15, angle: 0, tint: 2, rounds: 10, sanctuary: { by: me.id } });
  const line = move && old
    ? `${name} moves ${SANCTUARY} ${distanceBetween(old.at, at)} ft.`
    : `${name} — ${SANCTUARY}: trees and vines give their side half cover in a 15 ft cube.`;
  return { roster: updateEncounter(roster, appendLog(next, line)), line };
}
