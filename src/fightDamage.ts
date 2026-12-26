import { appendLog, recordDamage } from './encounter';
import type { Combatant } from './encounter';
import { damageMonster, lowerMonsterMax, setDormant } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { damage, endRage, hpNow, loseMax, maxNow, resourceLeft, spendResource } from './play';
import type { Drain } from './engine/spellEffects';
import type { PlayState } from './play';
import type { Rng } from './engine/dice';
import { hasFeature } from './callFacts';
import { resourcesOf } from './sheet';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowIn, maxHpOf, psiLeft, ragingAs, sourcesOf } from './fightFacts';
import { clingsTo, dropConcentration, now } from './fightAfflictions';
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
  if (!ctx || target.kind !== 'character' || !ctx.features.some((f) => f.name === 'Relentless Rage')) return heldTogether(now, target, dealt) ?? writtenOff(now, target, dealt);
  const { play } = roster.entries.find((e) => e.id === target.rosterId)!;
  const max = ctx.hp.total;
  const most = maxNow(play, max);
  const over = dealt - play.tempHp - hpNow(play, max);
  if (over < 0 || over >= most || hpNow(play, max) === 0) return null;
  const odds = saveOddsFor(now, roster, target, 'con', { spell: false });
  if (!odds) return null;
  const tried = play.relentless ?? 0;
  const save = rollSave(odds, 'con', 10 + 5 * tried, rng);
  const level = ctx.slices.find((s) => s.klass.id === 'barbarian')!.entry.level;
  const back = ctx.build.ruleset === '2024' ? Math.min(most, 2 * level) : 1;
  const down = { ...damage(play, dealt, max), relentless: tried + 1 };
  return {
    stands: save.pass,
    play: save.pass ? { ...down, currentHp: back, rage: play.rage, exhaustion: play.exhaustion } : down,
    line: `${combatantName(target, roster)} — Relentless Rage, ${save.text}${save.pass ? `, still up on ${back}` : ''}.`,
  };
}

/** §253: a Reckoner of 18th's Written Off, for as long as there is a Reckoning to spend. */
function writtenOff(view: FightView, target: Combatant, dealt: number): { stands: boolean; play: PlayState; line: string } | null {
  if (target.kind !== 'character' || !hasFeature(view, target, 'Written Off')) return null;
  const ctx = view.buildOf(target.rosterId)!;
  const { play } = view.roster.entries.find((e) => e.id === target.rosterId)!;
  const pool = resourcesOf(ctx).find((r) => r.resource.id === 'reckonings');
  const max = ctx.hp.total;
  const over = dealt - play.tempHp - hpNow(play, max);
  if (!pool || resourceLeft(play, pool.key, pool.max) <= 0 || over < 0 || over >= maxNow(play, max) || hpNow(play, max) === 0) return null;
  return {
    stands: true,
    play: { ...spendResource(damage(play, dealt, max), pool.key, pool.max), currentHp: 1 },
    line: `${combatantName(target, view.roster)} — Written Off: a Reckoning spent, still up on 1.`,
  };
}

/** §266: a Still Mind of 11th, from anywhere above 1 hit point, while there is a psi die left. It spends none. */
function heldTogether(view: FightView, target: Combatant, dealt: number): { stands: boolean; play: PlayState; line: string } | null {
  if (target.kind !== 'character' || !hasFeature(view, target, 'Held Together')) return null;
  const ctx = view.buildOf(target.rosterId)!;
  const { play } = view.roster.entries.find((e) => e.id === target.rosterId)!;
  const max = ctx.hp.total;
  const up = hpNow(play, max);
  const over = dealt - play.tempHp - up;
  if (up <= 1 || over < 0 || over >= maxNow(play, max) || !psiLeft(ctx, play)) return null;
  return {
    stands: true,
    play: { ...damage(play, dealt, max), currentHp: 1 },
    line: `${combatantName(target, view.roster)} — Held Together: still up on 1.`,
  };
}

/** §238: how much of a blow comes off the maximum: all of it, or its necrotic. */
export const takenOf = ({ type }: Drain, took: Record<string, number>): number =>
  Object.entries(took).reduce((sum, [one, n]) => (!type || one.toLowerCase() === type ? sum + n : sum), 0);

/** §238: a hit point maximum that falls, and whatever took it feeding on it. */
export function drain(
  view: FightView, roster: Roster, target: Combatant, by: string, amount: number, { feeds, lasting }: Drain, tell?: (line: string) => void,
): Roster {
  if (amount <= 0) return roster;
  const say = (out: Roster, line: string) => updateEncounter(out, appendLog(activeEncounter(out), line));
  const name = combatantName(target, roster);
  let out = roster;
  if (target.kind === 'monster') {
    out = updateEncounter(out, lowerMonsterMax(activeEncounter(out), target.id, amount));
    if (hpNowIn(view, roster, target) > 0) {
      out = say(out, `${name} — hit point maximum down by ${amount}.`);
      tell?.(`${name} withers.`);
    }
  } else {
    const entry = out.entries.find((e) => e.id === target.rosterId);
    if (!entry) return roster;
    const max = maxHpOf(view)(entry.id);
    const play = loseMax(entry.play, amount, max, !!lasting);
    const dies = maxNow(play, max) === 0;
    const line = `${name} — hit point maximum down by ${amount}, ${dies ? 'to nothing. They are dead' : `to ${maxNow(play, max)}`}.`;
    out = say(updatePlay(out, entry.id, play), line);
    tell?.(line);
  }
  return feeds ? feedOn(out, by, amount, tell) : out;
}

/** What a monster gets back of the harm it did, up to all it is missing. */
export function feedOn(roster: Roster, by: string, amount: number, tell?: (line: string) => void): Roster {
  const say = (out: Roster, line: string) => updateEncounter(out, appendLog(activeEncounter(out), line));
  let out = roster;
  const eater = activeEncounter(out).combatants.find((c) => c.id === by);
  if (eater?.kind !== 'monster' || eater.hp <= 0) return out;
  const back = Math.min(amount, eater.maxHp - eater.hp);
  if (!back) return out;
  out = updateEncounter(out, damageMonster(activeEncounter(out), by, -back));
  tell?.(`${eater.label} looks the better for it.`);
  return say(out, `${eater.label} — ${back} hit points back.`);
}

/**
 * §258: "drops to 0 hit points", which is not damage. Temporary hit points stay
 * where they are, nothing is resisted, and nobody already down is hurt by it. A
 * Barbarian's Relentless Rage asks about dropping to 0, so it still answers.
 */
export function dropToZero(view: FightView, roster: Roster, target: Combatant, by: string | undefined, rng: Rng): Roster {
  const left = hpNowIn(view, roster, target);
  if (left <= 0) return roster;
  const entry = target.kind === 'character' ? roster.entries.find((e) => e.id === target.rosterId) : undefined;
  if (target.kind === 'character' && !entry) return roster;
  const spare = entry?.play.tempHp ?? 0;
  const grit = entry ? relentless(view, roster, target, left + spare, rng) : null;
  const enc = recordDamage(activeEncounter(roster), { ...(by ? { by } : {}), to: target.id, amount: 0, hits: 0, downed: !grit?.stands });
  const out = updateEncounter(roster, enc);
  if (!entry) return dropConcentration(updateEncounter(out, damageMonster(enc, target.id, left)), target);
  if (grit) {
    const stood = updatePlay(updateEncounter(out, appendLog(enc, grit.line)), entry.id, {
      ...grit.play, tempHp: spare, concentratingOn: entry.play.concentratingOn,
    });
    return grit.stands ? stood : dropConcentration(stood, target);
  }
  return updatePlay(dropConcentration(out, target), entry.id, {
    ...endRage(entry.play), currentHp: 0, concentratingOn: undefined,
  });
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

const SHARES = /halves the damage it takes|takes only half the damage dealt/;

/** §262: who takes part of a blow for a monster that is wrapped round them. */
export interface Share { victim: Combatant; own: number; theirs: number }

/**
 * §262: a cloaker or a rug with hold of somebody takes half of what hits it,
 * and they take the rest. 2014 shares it out to the last point. 2024 rounds the
 * half down and gives the same number to both. Null when it does not come up.
 */
export function sharing(view: FightView, roster: Roster, target: Combatant, dealt: number): Share | null {
  const block = target.kind === 'monster' && dealt > 0 ? view.monsterById(target.monsterId) : undefined;
  const said = block && [...block.traits, ...block.actions].find((x) => SHARES.test(x.desc ?? ''))?.desc;
  if (!said) return null;
  const seen = now(view, roster);
  const on = clingsTo(seen, target.id);
  const victim = seen.encounter.combatants.find((c) =>
    c.id === on || (conditionsOf(seen, c).includes('grappled') && sourcesOf(seen, c).grappled === target.id));
  const own = Math.floor(dealt / 2);
  return victim ? { victim, own, theirs: said.includes('same amount') ? own : dealt - own } : null;
}

/** §262: their part of it. No defences, as it is damage already taken. */
export function landShare(view: FightView, roster: Roster, target: Combatant, share: Share, rng: Rng, tell?: (line: string) => void): Roster {
  const [it, them] = [target, share.victim].map((c) => combatantName(c, roster));
  const line = `${it} shares the damage with ${them}: ${share.own} to it, ${share.theirs} to them.`;
  tell?.(`${it} shares the damage with ${them}, who takes ${share.theirs}.`);
  return takeDamage(view, updateEncounter(roster, appendLog(activeEncounter(roster), line)), share.victim, share.theirs, undefined, rng);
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
  const share = sharing(view, roster, target, dealt);
  if (!share) return takeDamage(view, roster, target, dealt, by, rng);
  return landShare(view, takeDamage(view, roster, target, share.own, by, rng), target, share, rng);
}

/** The same once it is settled whose it is. */
function takeDamage(view: FightView, roster: Roster, target: Combatant, dealt: number, by: string | undefined, rng: Rng): Roster {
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
