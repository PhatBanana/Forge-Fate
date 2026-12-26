import { appendLog, currentCombatant, isRunning } from './encounter';
import type { Combatant, MonsterCombatant, Square } from './encounter';
import { expectedDamage } from './engine/enemyTurn';
import type { Spot } from './engine/enemyTurn';
import type { Strike } from './engine/strikes';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { combatantName } from './hitPoints';
import { chargeOf, chargedDice, ranAt } from './engine/charge';
import type { Charge } from './engine/charge';
import type { Rng } from './engine/dice';
import type { SightContext } from './engine/sight';
import { sizeRank } from './engine/shove';
import { acOf, conditionsOf, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { now } from './fightAfflictions';
import { pushAway } from './fightGrapple';
import { landRider } from './fightHits';
import { rollSave, saveOddsFor } from './fightSaves';
import { endRun } from './monsterInstance';

/**
 * §256: what a hit with this attack gets for the run behind it, or null.
 *
 * Only on its own turn, and only while it stands where the run ended, so that
 * a token the DM has dragged or somebody has shoved is not charging.
 */
export function chargeOn(view: FightView, roster: Roster, by: Combatant | undefined, target: Combatant, label: string): Charge | null {
  if (by?.kind !== 'monster' || !by.ran || !by.at || !target.at) return null;
  const enc = activeEncounter(roster);
  const end = by.ran.at(-1);
  if (!isRunning(enc) || currentCombatant(enc)?.id !== by.id || end?.x !== by.at.x || end.y !== by.at.y) return null;
  const block = view.monsterById(by.monsterId);
  const charge = block && chargeOf(block, label);
  if (!charge || !ranAt(by.ran, target.at, charge.feet)) return null;
  return charge.upTo && sizeRank(sizeOf(view, target)) > sizeRank(charge.upTo) ? null : charge;
}

/**
 * §258: what a run at somebody adds to the round at the end of it, for "Run
 * it". `path` is the way the walk would really go, from where it stands to
 * there, and what it has already run this turn counts. Only the first of the
 * blows it helps is counted, as only the first hit has the run behind it.
 */
export function runWorth(view: FightView, by: MonsterCombatant, path: (to: Square) => Square[] | null) {
  const block = view.monsterById(by.monsterId);
  const from = by.at;
  if (!block || !from || !block.actions.some((a) => chargeOf(block, a.name))) return undefined;
  const last = by.ran?.at(-1);
  const before = last && last.x === from.x && last.y === from.y ? by.ran! : [from];
  const trails = new Map<string, Square[]>();
  const trailTo = (to: Square) => {
    const key = `${to.x},${to.y}`;
    const known = trails.get(key);
    if (known) return known;
    const steps = to.x === from.x && to.y === from.y ? [] : path(to) ?? [];
    const trail = [...before, ...steps.filter((at, i) => i > 0 || at.x !== from.x || at.y !== from.y)];
    trails.set(key, trail);
    return trail;
  };
  const charges = new Map<string, Charge | null>();
  const chargeFor = (label: string) => {
    if (!charges.has(label)) charges.set(label, chargeOf(block, label));
    return charges.get(label)!;
  };
  return (routine: Strike[], foeId: string, { at }: Spot): { worth: number; name: string } | null => {
    const target = view.encounter.combatants.find((c) => c.id === foeId);
    if (!target?.at) return null;
    for (const strike of routine) {
      const charge = chargeFor(strike.label);
      if (!charge || (charge.upTo && sizeRank(sizeOf(view, target)) > sizeRank(charge.upTo))) continue;
      const trail = trailTo(at);
      const end = trail.at(-1);
      if (end?.x !== at.x || end.y !== at.y || !ranAt(trail, target.at, charge.feet)) continue;
      const ac = acOf(view, target) ?? 10;
      const charged = { ...strike, damage: chargedDice(strike.damage, charge).damage };
      return { worth: expectedDamage([charged], ac) - expectedDamage([strike], ac), name: charge.name };
    }
    return null;
  };
}

/** The rest of it, once the blow is in: the save, the fall, and the shove. */
export function landCharge(
  view: FightView,
  roster: Roster,
  targetId: string,
  by: Combatant,
  charge: Charge,
  sight: SightContext,
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  // One run, one charge.
  let out = updateEncounter(roster, endRun(activeEncounter(roster), by.id));
  const say = (line: string) => { out = updateEncounter(out, appendLog(activeEncounter(out), line)); };
  const found = () => activeEncounter(out).combatants.find((c) => c.id === targetId);
  const target = found();
  if (!target || (target.kind === 'monster' && hpNowIn(now(view, out), out, target) <= 0)) return out;
  const name = combatantName(target, out);
  if (charge.prone) {
    if (charge.dc !== undefined) {
      const odds = saveOddsFor(now(view, out), out, target, 'str', { spell: false, against: ['prone'], by: by.id });
      if (!odds) return out;
      const save = rollSave(odds, 'str', charge.dc, rng);
      say(`${name} — ${save.text} against ${charge.name}.`);
      tell?.(`${name} ${save.pass ? 'saves' : 'fails the save'} against ${charge.name}.`);
      if (save.pass) return offer();
    }
    const pushed = charge.push && by.at ? pushAway(now(view, out), out, by.at, target, charge.push / 5, sight, rng) : null;
    if (pushed) {
      const line = `${name} is pushed back ${pushed.feet} feet.`;
      say(line);
      tell?.(line);
      out = pushed.then(out);
    }
    const strike = { label: charge.name, toHit: 0, damage: [], inflicts: { hold: { conditions: ['prone'], save: 'str' as const, concentration: false } } };
    out = landRider(view, out, targetId, by.id, strike, rng, tell);
  }
  return offer();

  /** The extra attack is the DM's to make, or not. */
  function offer(): Roster {
    const still = found();
    if (!charge.more || !still || (still.kind === 'monster' && still.hp <= 0)) return out;
    const spent = activeEncounter(out).combatants.some((c) => c.id === by.id && c.kind === 'monster' && c.bonusActionSpent);
    if (charge.moreIfProne && (spent || !conditionsOf(now(view, out), still).includes('prone'))) return out;
    say(`${combatantName(by, out)} can make ${charge.more.replace('against it', `against ${name}`)}.`);
    return out;
  }
}
