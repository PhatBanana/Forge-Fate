import { appendLog, isRunning } from './encounter';
import type { Combatant, EncounterState } from './encounter';
import { cannotAct } from './engine/advantage';
import { gatesBeside, sameStretch, swingGate } from './engine/edges';
import type { Stretch } from './engine/edges';
import { conditionsOf, hpNowOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { combatantName } from './hitPoints';
import { setTurnSlot } from './play';
import type { PlayState } from './play';
import { updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §220: a player opening or shutting a door they stand beside.
 *
 * On a turn the first thing handled is free and the next takes the action:
 * SRD 5.1, "Other Activity on Your Turn". 2024 says the same and calls that
 * action Utilize. Out of a fight nothing is counted.
 */

/** What handling one more thing costs this turn, or null when it cannot be paid. */
export const handlingCost = ({ turn }: PlayState): 'free' | 'action' | null =>
  !turn.handled ? 'free' : turn.action ? null : 'action';

export function swingDoor(
  view: FightView,
  encounter: EncounterState,
  me: Combatant & { kind: 'character' },
  door: Stretch,
): Roster | { why: string } {
  const { mapLayout } = encounter;
  const gate = me.at && gatesBeside(mapLayout?.gates, me.at).find((one) => sameStretch(one, door));
  if (!mapLayout || !gate) return { why: 'You are not beside that door.' };
  const held = hpNowOf(view, me) <= 0 ? 'down' : cannotAct(conditionsOf(view, me))?.toLowerCase();
  if (held) return { why: `You cannot act: ${held}.` };
  if (gate.locked) return { why: 'It is locked.' };
  let { roster } = view;
  if (isRunning(encounter)) {
    const play = roster.entries.find((e) => e.id === me.rosterId)?.play;
    const cost = play && handlingCost(play);
    if (!play || !cost) return { why: 'You have handled one thing this turn already, and your action is spent.' };
    const paid = { ...play, turn: { ...play.turn, handled: true as const } };
    roster = updatePlay(roster, me.rosterId, cost === 'free' ? paid : setTurnSlot(paid, 'action', true));
  }
  const said = `${combatantName(me, roster)} ${gate.open ? 'shuts' : 'opens'} a door.`;
  return updateEncounter(roster, appendLog({ ...encounter, mapLayout: swingGate(mapLayout, gate) }, said));
}
