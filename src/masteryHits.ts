import { appendLog, isRunning, turnKeyOf } from './encounter';
import type { Affliction, Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Mastery, Strike } from './engine/strikes';
import type { SpellHold } from './engine/spellEffects';
import { combatantName } from './hitPoints';
import { hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { afflict, now } from './fightAfflictions';

/**
 * §236: the 2024 weapon masteries that happen by themselves.
 *
 * Sap, Slow and Vex are afflictions with a clock and no condition. The ones
 * somebody has to choose, Push, Topple and Cleave, are only written down here
 * and are `mastery.ts`'s to offer. Graze belongs to the miss, and Nick to what
 * the turn costs.
 */

const heldOn = (roster: Roster, id: string): Affliction[] =>
  (activeEncounter(roster).afflictions ?? []).filter((a) => a.on === id);

/** What the next roll by this one at that one uses up. */
export function openingsFor(roster: Roster, attackerId: string | undefined, targetId: string) {
  if (!attackerId) return { sapped: false, vexed: false, ids: [] as string[] };
  const sap = heldOn(roster, attackerId).filter((a) => a.sapped);
  const vex = heldOn(roster, targetId).filter((a) => a.exposed && a.by === attackerId);
  return { sapped: sap.length > 0, vexed: vex.length > 0, ids: [...sap, ...vex].map((a) => a.id) };
}

/** Gone without a line: the roll that used them has named them already. */
export function without(roster: Roster, ids: string[]): Roster {
  if (!ids.length) return roster;
  const enc = activeEncounter(roster);
  const left = (enc.afflictions ?? []).filter((a) => !ids.includes(a.id));
  return updateEncounter(roster, { ...enc, afflictions: left.length ? left : undefined });
}

const LASTING: Partial<Record<Mastery['kind'], { label: string; hold: Partial<SpellHold>; does: string }>> = {
  sap: { label: 'Sap', hold: { sapped: true, lasts: 'your next turn starts' }, does: 'disadvantage on its next attack roll' },
  slow: { label: 'Slow', hold: { slower: 10, lasts: 'your next turn starts' }, does: 'speed −10 ft' },
  vex: { label: 'Vex', hold: { exposed: true, lasts: 'your next turn ends' }, does: '' },
};

/** A hit with a mastered weapon, once the blow itself is written. */
export function landMastery(
  view: FightView,
  roster: Roster,
  attacker: Combatant,
  targetId: string,
  strike: Strike,
  dealt: number,
  tell?: (line: string) => void,
): Roster {
  const { mastery } = strike;
  const enc = activeEncounter(roster);
  const target = enc.combatants.find((c) => c.id === targetId);
  if (!mastery || !target || !isRunning(enc)) return roster;
  const { kind, dc, weapon } = mastery;
  const standing = hpNowIn(now(view, roster), roster, target) > 0;

  if (kind === 'push' || kind === 'topple' || kind === 'cleave') {
    const entry = attacker.kind === 'character' && roster.entries.find((e) => e.id === attacker.rosterId);
    // Cleave goes on to somebody else, so the first may have fallen.
    if (!entry || (!standing && kind !== 'cleave')) return roster;
    const masteryHit = { on: turnKeyOf(enc), id: targetId, how: kind, dc, weapon };
    return updatePlay(roster, entry.id, { ...entry.play, turn: { ...entry.play.turn, masteryHit } });
  }

  const lasting = LASTING[kind];
  // Slow and Vex are for a hit that hurts. Sap only asks for a hit.
  if (!lasting || !standing || (kind !== 'sap' && dealt <= 0)) return roster;
  const { label, hold, does } = lasting;
  // The same one again starts over. It does not pile up.
  const again = heldOn(roster, targetId).filter((a) => a.by === attacker.id && a.label === label).map((a) => a.id);
  const clear = without(roster, again);
  const held = afflict(now(view, clear), clear, target, {
    by: attacker.id, label, dc: 0, spell: false,
    hold: { conditions: [], save: 'con', concentration: false, ...hold },
  });
  const line = `${combatantName(target, roster)} — ${label}: ${
    kind === 'vex' ? `${combatantName(attacker, roster)} has advantage on the next attack roll at them` : does}.`;
  tell?.(line);
  return updateEncounter(held.roster, appendLog(activeEncounter(held.roster), line));
}
