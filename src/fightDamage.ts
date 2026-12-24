import { appendLog, recordDamage } from './encounter';
import type { Combatant } from './encounter';
import { damageMonster, setDormant } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { damage, hpNow } from './play';
import type { PlayState } from './play';
import type { Rng } from './engine/dice';
import { combatantName } from './hitPoints';
import { hpNowIn, maxHpOf, ragingAs } from './fightFacts';
import { dropConcentration } from './fightAfflictions';
import { rollConcentration, rollSave, saveOddsFor } from './fightSaves';
import type { FightView } from './fightFacts';

/**
 * §183: Relentless Rage, when this blow would put a raging Barbarian of 11th on
 * the floor. A Constitution save, DC 10 and five more each time until a rest, and
 * they stand on 1 hit point (2014) or twice their Barbarian level (2024). Not
 * when it kills outright, which is as much damage again as they have hit points.
 *
 * Null when it does not come up. `play` is what the blow leaves of them.
 */
export function relentless(
  view: FightView,
  roster: Roster,
  target: Combatant,
  dealt: number,
  rng: Rng,
): { stands: boolean; play: PlayState; line: string } | null {
  const now = { ...view, roster };
  const ctx = ragingAs(now, target);
  if (!ctx || target.kind !== 'character' || !ctx.features.some((f) => f.name === 'Relentless Rage')) return null;
  const { play } = roster.entries.find((e) => e.id === target.rosterId)!;
  const max = ctx.hp.total;
  const over = dealt - play.tempHp - hpNow(play, max);
  if (over < 0 || over >= max || hpNow(play, max) === 0) return null;
  const odds = saveOddsFor(now, roster, target, 'con', { spell: false });
  if (!odds) return null;
  const tried = play.relentless ?? 0;
  const save = rollSave(odds, 'con', 10 + 5 * tried, rng);
  const level = ctx.slices.find((s) => s.klass.id === 'barbarian')!.entry.level;
  const back = ctx.build.ruleset === '2024' ? Math.min(max, 2 * level) : 1;
  const down = { ...damage(play, dealt, max), relentless: tried + 1 };
  return {
    stands: save.pass,
    play: save.pass ? { ...down, currentHp: back, rage: play.rage, exhaustion: play.exhaustion } : down,
    line: `${combatantName(target, roster)} — Relentless Rage, ${save.text}${save.pass ? `, still up on ${back}` : ''}.`,
  };
}

/** §205: a monster holding a spell saves to keep it, as a character does. */
export function shakeMonster(view: FightView, roster: Roster, id: string, dealt: number, rng: Rng): Roster {
  const c = activeEncounter(roster).combatants.find((one) => one.id === id);
  if (c?.kind !== 'monster' || !c.concentratingOn || dealt <= 0) return roster;
  if (c.hp <= 0) return dropConcentration(roster, c);
  const { held, text } = rollConcentration(view, roster, c, dealt, c.concentratingOn, rng);
  const out = updateEncounter(roster, appendLog(activeEncounter(roster), `${c.label} — ${text}`));
  return held ? out : dropConcentration(out, c);
}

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
  const grit = relentless(view, roster, target, dealt, rng);
  let enc = recordDamage(activeEncounter(roster), {
    ...(by ? { by } : {}),
    to: target.id,
    amount: Math.min(dealt, hpBefore),
    downed: hpBefore > 0 && hpBefore - dealt <= 0 && !grit?.stands,
  });
  if (target.kind === 'monster') {
    if (target.dormant) {
      enc = appendLog(setDormant(enc, target.id, false), `${target.label} activates!`);
    }
    return shakeMonster(view, updateEncounter(roster, damageMonster(enc, target.id, dealt)), target.id, dealt, rng);
  }

  let out = updateEncounter(roster, enc);
  const entry = out.entries.find((e) => e.id === target.rosterId);
  if (!entry) return out;
  if (grit) return updatePlay(updateEncounter(out, appendLog(activeEncounter(out), grit.line)), entry.id, grit.play);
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
    const { held, text } = rollConcentration(view, out, target, dealt, entry.play.concentratingOn, rng);
    out = updateEncounter(out, appendLog(activeEncounter(out), `${combatantName(target, roster)} — ${text}`));
    if (!held) play = { ...play, concentratingOn: undefined };
  }
  return updatePlay(out, entry.id, play);
}
