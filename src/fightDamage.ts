import { appendLog, recordDamage } from './encounter';
import type { Combatant } from './encounter';
import { damageMonster, setDormant } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { concentrationDc, damage } from './play';
import { rollD20 } from './engine/dice';
import type { Rng } from './engine/dice';
import { combatantName } from './hitPoints';
import { hpNowIn, maxHpOf, saveBonusFor } from './fightFacts';
import type { FightView } from './fightFacts';

/**
 * §166: damage that has already been decided, landing on somebody.
 *
 * Everything that follows from being hurt, whatever did the hurting: the
 * tally, a dormant monster waking, the hit points in whichever store owns
 * them, and the save to hold concentration. It was the back half of
 * `biteZone`, and a spell needs exactly the same.
 *
 * Returns a roster, like everything else that composes into one write.
 */
export function landDamage(
  view: FightView,
  roster: Roster,
  target: Combatant,
  dealt: number,
  /** Whose score it goes on. */
  by: string | undefined,
  rng: Rng,
): Roster {
  if (dealt <= 0) return roster;
  // §132: off the roster this write is building, so a creature already hurt
  // earlier in the same write is hit against what it has left.
  const hpBefore = hpNowIn(view, roster, target);
  let enc = recordDamage(activeEncounter(roster), {
    ...(by ? { by } : {}),
    to: target.id,
    amount: Math.min(dealt, hpBefore),
    downed: hpBefore > 0 && hpBefore - dealt <= 0,
  });
  if (target.kind === 'monster') {
    if (target.dormant) {
      enc = appendLog(setDormant(enc, target.id, false), `${target.label} activates!`);
    }
    return updateEncounter(roster, damageMonster(enc, target.id, dealt));
  }

  let out = updateEncounter(roster, enc);
  const entry = out.entries.find((e) => e.id === target.rosterId);
  if (!entry) return out;
  let play = damage(entry.play, dealt, maxHpOf(view)(target.rosterId));
  /*
    The same roll the strike path makes. Ground that hurts breaks
    concentration exactly like a sword does, and having one door roll it and
    the other only mention it would be the worse kind of inconsistency.
  */
  if (entry.play.concentratingOn && !play.concentratingOn) {
    out = updateEncounter(
      out,
      appendLog(activeEncounter(out), `${combatantName(target, roster)} loses concentration on ${entry.play.concentratingOn}.`),
    );
  } else if (entry.play.concentratingOn) {
    const dc = concentrationDc(dealt);
    const roll = rollD20(saveBonusFor(view, target, 'con') ?? 0, 'normal', rng).total;
    const held = roll >= dc;
    out = updateEncounter(
      out,
      appendLog(
        activeEncounter(out),
        `${combatantName(target, roster)} — CON save ${roll} vs DC ${dc} to hold ${entry.play.concentratingOn}: ${
          held ? 'holds' : 'LOST'
        }.`,
      ),
    );
    if (!held) play = { ...play, concentratingOn: undefined };
  }
  return updatePlay(out, entry.id, play);
}
