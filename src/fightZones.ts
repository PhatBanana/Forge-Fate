import { wornDown } from './callFacts';
import { noteDice } from './fightDice';
import { ENVIRONMENT, appendLog } from './encounter';
import { damageMonster } from './monsterInstance';
import type { EncounterState } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { heal } from './play';
import { parseNotation, rollNotation, defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import { applyDefences } from './engine/defences';
import { combatantsIn } from './zones';
import { placeZone } from './surfaces';
import type { Zone } from './zones';
import { combatantName } from './hitPoints';
import { defencesOf, hpIn, hpNowIn, maxHpOf, swallowerOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { landDamage } from './fightDamage';
import { rollSave, saveOddsFor, shareTaken } from './fightSaves';
import type { SaveOdds } from './fightSaves';
import type { Ability } from './types';

/**
 * §113: ground that bites, ground that mends, and what happens when you
 * put a new one down on top of an old one (§23, §26).
 *
 * The first **write-side** step of ROADMAP §9, which is why it was
 * chosen small: everything here takes a roster and hands one back, so
 * the shape gets proven on three functions rather than on the strike
 * resolver.
 *
 * **Everything composes into one write.** A wall of fire that damaged
 * three people across three `onChange` calls would have two of them
 * build from a roster that no longer existed and the last one would
 * win - so a bite threads its roster through, and the caller writes
 * once at the end. That rule is why these return rosters rather than
 * calling setters, and it predates the plan; the plan only moved it.
 *
 * The dice are a parameter now. They were `defaultRng` reached for
 * inline, which is exactly why none of this had a test: a bite that
 * rolls its own damage cannot be asserted on. `defaultRng` is still the
 * default, so no caller changed.
 *
 * **One thing deliberately not tidied.** This path records damage into
 * the tally without asking whether the fight is running, where §106's
 * `applyHitPoints` gates on `isRunning`. Folding one into the other
 * would change what a zone does to the debrief outside a running fight,
 * which is a behaviour change wearing a cleanup's clothes. Recorded
 * here rather than done.
 */

/** A creature whose stat block is gone still rolls, with nothing to add. */
const PLAIN: SaveOdds = { bonus: 0, mode: 'normal', fails: false, notes: [], evasion: false };

/**
 * A zone bites: rolled, defended, saved against, logged and applied -
 * to whichever store owns the hit points.
 *
 * `how` is the third way to be bitten as well as the two obvious ones:
 * "is caught by" is §26's surface reacting under somebody's feet, and
 * it costs exactly like walking in.
 */
export function biteZone(
  view: FightView,
  roster: Roster,
  combatantId: string,
  zone: Zone,
  how: 'walks into' | 'starts their turn in' | 'ends their turn in' | 'is caught by',
  rng: Rng = defaultRng,
): Roster {
  const effect = zone.effect;
  if (!effect?.damage) return roster;
  const encNow = activeEncounter(roster);
  const combatant = encNow.combatants.find((c) => c.id === combatantId);
  // §239: the ground does not reach somebody inside a monster standing on it.
  if (!combatant || swallowerOf({ encounter: encNow }, combatantId)) return roster;
  const parsed = parseNotation(effect.damage.dice);
  if (!parsed) return roster;
  const dice = rollNotation(parsed, rng);
  noteDice(undefined, `${zone.label} damage`, dice);
  let rolled = dice.total;
  let saveNote = '';
  if (effect.save) {
    const ability = effect.save.ability as Ability;
    const odds = saveOddsFor(view, roster, combatant, ability, { spell: effect.spell ?? false }) ?? PLAIN;
    const save = rollSave(odds, ability, effect.save.dc, rng);
    rolled = Math.floor(rolled * shareTaken(odds.evasion, save.pass, effect.save.half));
    saveNote = ` — ${save.text}${odds.evasion && effect.save.half ? ' (Evasion)' : ''}`;
  }

  // §257: the save first, and then what they are made of. A fire elemental
  // standing in a wall of fire is the case this fixes.
  const { dealt, notes } = applyDefences(
    rolled,
    { type: effect.damage.type.toLowerCase(), ...(effect.spell ? { magical: true, spell: true } : {}) },
    defencesOf(view, combatant),
  );
  if (notes.length) saveNote = ` (${notes.join('; ')})${saveNote}`;

  const name = combatantName(combatant, roster);
  const enc = appendLog(
    encNow,
    `${name} ${how} ${zone.label}${saveNote}${dealt > 0 ? `, ${dealt} ${effect.damage.type}.` : ', no damage.'}`,
  );
  /*
    The zone's damage scores in the debrief, credited to the room rather
    than to nobody (§133). It is tallied whether or not a fight is running,
    which is the point: a party that walks into a wall of fire during setup
    took that damage, and the recap should say where it went.
  */
  return landDamage(view, updateEncounter(roster, enc), combatant, dealt, zone.guardians?.by ?? ENVIRONMENT, rng);
}

/**
 * Ground that mends rather than bites: rolled and applied like a bite,
 * with the sign turned round.
 *
 * Nothing to mend on somebody at full, and nothing at all for the dead:
 * healing the dropped is a ruling, and a loud one, not a side effect of
 * standing somewhere.
 */
export function healFromZone(
  view: FightView,
  roster: Roster,
  combatantId: string,
  dice: string,
  rng: Rng = defaultRng,
): Roster {
  const encNow = activeEncounter(roster);
  const c = encNow.combatants.find((x) => x.id === combatantId);
  const parsed = parseNotation(dice);
  if (!c || !parsed) return roster;
  const hp = hpIn(view, roster, c);
  if (!hp || hp.now <= 0 || hp.now >= hp.max) return roster;
  // §210: asked here, since the same write may have just hurt them, and a
  // before and after of the whole turn would not see the healing in it.
  const curse = encNow.afflictions?.find((a) => a.on === c.id && a.noHeal) ??
    (wornDown({ ...view, roster, encounter: encNow }, c) ? { label: 'Wear Them Down' } : undefined);
  if (curse) return updateEncounter(roster, appendLog(encNow, `${combatantName(c, roster)} regains nothing — ${curse.label}.`));
  const back = rollNotation(parsed, rng);
  noteDice(undefined, 'healing ground', back);
  const rolled = back.total;
  const enc = appendLog(
    encNow,
    `${combatantName(c, roster)} ends their turn on healing ground — ${rolled} back.`,
  );
  // Negative damage, which is how the rail's own +5 button already heals a
  // monster - `damageMonster` clamps at both ends.
  if (c.kind === 'monster') return updateEncounter(roster, damageMonster(enc, c.id, -rolled));
  let out = updateEncounter(roster, enc);
  const entry = out.entries.find((e) => e.id === c.rosterId);
  if (entry) out = updatePlay(out, entry.id, heal(entry.play, rolled, maxHpOf(view)(c.rosterId)));
  return out;
}

/**
 * Put an area down, and let the ground answer.
 *
 * §23 made a wall of fire different from a drawing of one; this makes it
 * different from a wall of fire in an empty room. `placeZone` decides
 * what the surfaces do to each other - the grease catches, the web burns
 * off, the lake conducts - and hands back the new ground, the lines to
 * say, and any jolt that has to bite right now.
 *
 * A jolt is a zone that bites once: everyone standing in it pays,
 * through the same dice, saves and stores a wall of fire already uses.
 */
export function dropZone(
  view: FightView,
  roster: Roster,
  incoming: Zone,
  rng: Rng = defaultRng,
): Roster {
  const encounter: EncounterState = view.encounter;
  const { zones, log, jolts } = placeZone(encounter.zones ?? [], incoming);

  let enc: EncounterState = { ...encounter, zones, nextSeq: encounter.nextSeq + 1 };
  for (const line of log) enc = appendLog(enc, line);
  let updated = updateEncounter(roster, enc);

  for (const jolt of jolts) {
    for (const victim of combatantsIn(jolt, activeEncounter(updated).combatants)) {
      if (hpNowIn(view, updated, victim) <= 0) continue;
      updated = biteZone(view, updated, victim.id, jolt, 'is caught by', rng);
    }
  }
  return updated;
}

