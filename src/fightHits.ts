import { appendLog } from './encounter';
import type { Monster } from './data/monsters';
import { riderOf } from './engine/monsterHolds';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import type { Rng } from './engine/dice';
import type { Strike } from './engine/strikes';
import { combatantName } from './hitPoints';
import { hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { afflict, heldBack, landedAs, now, shakeOff, sparedBy } from './fightAfflictions';
import { rollSave, saveOddsFor } from './fightSaves';

/**
 * §200: a stat block's strike with the condition its own words give it.
 *
 * Attached at the swing and not in `strikeOf`, which a first visit downloads:
 * reading the blocks is the battle screen's business.
 */
export function withRider(monster: Monster, strike: Strike): Strike {
  if (strike.inflicts) return strike;
  const ability = monster.actions.find((a) => a.name === strike.label);
  const inflicts = ability && riderOf(ability);
  return inflicts ? { ...strike, inflicts } : strike;
}

/**
 * §200: what a hit does besides hurting - a ghoul's claws, a Ray of Sickness.
 *
 * Asked once the blow is written, so the save is rolled by somebody who has
 * already taken it. From there it is an affliction like any spell's: the same
 * repeat saves, clocks and ways of ending (§167).
 */
export function landRider(
  view: FightView,
  roster: Roster,
  targetId: string,
  by: string,
  strike: Strike,
  rng: Rng,
  /** Said for the players: whether they saved, not by how much or why not. */
  tell?: (line: string) => void,
): Roster {
  const seen = now(view, roster);
  const target = activeEncounter(roster).combatants.find((c) => c.id === targetId);
  const rider = strike.inflicts;
  // A corpse is not paralyzed.
  if (!rider || !target || (target.kind === 'monster' && hpNowIn(seen, roster, target) <= 0)) return roster;
  const { hold, dc } = rider;
  const { label } = strike;
  const spell = !!strike.spell;
  const name = combatantName(target, roster);
  const say = (out: Roster, line: string) => updateEncounter(out, appendLog(activeEncounter(out), line));

  const no = sparedBy(seen, target, hold) ?? (spell ? null : heldBack(seen, target, { by, label, hold }));
  if (no) {
    tell?.(`${name} is unaffected.`);
    return say(roster, `${name} — ${no}.`);
  }
  let verdict = '';
  if (dc !== undefined) {
    const odds = saveOddsFor(seen, roster, target, hold.save, { spell, against: hold.conditions });
    if (!odds) return roster;
    const save = rollSave(odds, hold.save, dc, rng);
    if (save.pass) {
      tell?.(`${name} saves against ${label}.`);
      const out = hold.once ? shakeOff(roster, targetId, by, label) : roster;
      return say(out, `${name} — ${save.text} against ${label}.`);
    }
    verdict = ` ${save.text},`;
  }
  const held = afflict(seen, roster, target, { by, label, dc: dc ?? 0, spell, hold });
  // §210: a fire or a curse is no condition, and has landed all the same.
  if (!held.landed.length && held.roster === roster) return roster;
  const does = landedAs(hold, held.landed);
  tell?.(`${name} — ${verdict ? 'fails the save, ' : ''}${does}.`);
  return say(held.roster, `${name} —${verdict} ${does}.`);
}
