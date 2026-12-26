import { appendLog } from './encounter';
import type { Combatant } from './encounter';
import type { Rng } from './engine/dice';
import type { FightView } from './fightFacts';
import { rollHide } from './fightGrapple';
import { combatantName } from './hitPoints';
import { dash, setStance } from './play';
import type { Deed, DeedOption } from './seatTurn';
import { updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §251: what Haste adds to a turn. One more action, for one swing, a Dash, a
 * Disengage or a Hide. Offered once the ordinary action is gone, since until
 * then the ordinary one does the same and more.
 */
export type HasteDeed = Extract<Deed, `haste-${string}`>;

export const HASTE: Record<HasteDeed, string> = {
  'haste-attack': 'Haste: attack',
  'haste-dash': 'Haste: Dash',
  'haste-disengage': 'Haste: Disengage',
  'haste-hide': 'Haste: Hide',
};

const DEEDS = Object.keys(HASTE) as HasteDeed[];

export function hasteOffers(view: FightView, me: Combatant): (DeedOption & { id: HasteDeed })[] {
  const play = me.kind === 'character' ? view.roster.entries.find((e) => e.id === me.rosterId)?.play : undefined;
  const on = view.encounter.afflictions?.filter((a) => a.on === me.id) ?? [];
  if (!play?.turn.action || play.turn.hasted || !on.some((a) => a.hasted === true)) return [];
  return DEEDS.flatMap((id) =>
    (id === 'haste-hide' && me.hidden !== undefined) ||
    // Slow's one attack a turn is one, whoever else is hurrying them.
    (id === 'haste-attack' && play.turn.pressed && on.some((a) => a.oneAttack))
      ? [] : [{ id, label: HASTE[id], free: true as const }]);
}

const SAYS = { 'haste-attack': 'has one more attack', 'haste-dash': 'dashes', 'haste-disengage': 'disengages' };

/** The extra action, used. A swing also reloads: it is another action, and a crossbow fires once in each. */
export function hasten(view: FightView, me: Combatant, id: HasteDeed, rng: Rng): Roster {
  if (me.kind !== 'character') return view.roster;
  const roster = id === 'haste-hide'
    ? rollHide(view, view.roster, me, false, rng)
    : updateEncounter(view.roster, appendLog(view.encounter, `${combatantName(me, view.roster)} ${SAYS[id]}, hasted.`));
  const { play } = roster.entries.find((e) => e.id === me.rosterId)!;
  const next = id === 'haste-dash' ? dash(play) : id === 'haste-disengage' ? setStance(play, 'disengage') : play;
  const swing = id === 'haste-attack' ? { swings: (next.turn.swings ?? 0) + 1, shot: undefined } : {};
  return updatePlay(roster, me.rosterId, { ...next, turn: { ...next.turn, ...swing, hasted: true } });
}
