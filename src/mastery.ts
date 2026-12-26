import { appendLog, distanceBetween, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Rng } from './engine/dice';
import { cannotAct } from './engine/advantage';
import { sizeRank } from './engine/shove';
import { clearLine } from './engine/sight';
import { maxReach } from './engine/strikes';
import type { Strike } from './engine/strikes';
import type { FightEvent } from './fightEvents';
import { conditionsOf, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { now } from './fightAfflictions';
import { knockProne, pushAway } from './fightGrapple';
import { rollSave, saveOddsFor } from './fightSaves';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { combatantName } from './hitPoints';
import { canFall } from './pactHit';
import { strikeFor } from './rage';
import { keyOf } from './terrain';

/**
 * §236: Push, Topple and Cleave, the 2024 masteries somebody has to choose.
 *
 * Each is offered once the hit is in, as a smite is, and costs nothing. Push and
 * Topple are for the one that was hit. Cleave is a second swing, once a turn, at
 * somebody beside them. §243: a Hunter's Horde Breaker is another, hit or miss.
 * §268: and a Long Shot's Through and Through is one more shot, past a quarry they dropped.
 */

export type MasteryDeed = 'push-hit' | 'topple' | 'cleave' | 'horde' | 'through';
export interface MasteryOffer {
  id: MasteryDeed;
  label: string;
  /** Whom a Cleave or a Horde Breaker could go on to. */
  targets?: string[];
}
interface Field extends StrikeContext {
  /** What the party can see. Null when nothing is hidden from whoever asks. */
  visible: ReadonlySet<string> | null;
}

function openHit(view: FightView, me: Combatant) {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const hit = play?.turn.masteryHit;
  const target = hit && view.encounter.combatants.find((c) => c.id === hit.id);
  if (!play || !ctx || !target || hit.on !== turnKeyOf(view.encounter)) return null;
  if (hpNowIn(view, view.roster, me) <= 0 || cannotAct(conditionsOf(view, me))) return null;
  return { play, ctx, hit, target };
}

/** The second swing: the same weapon, without the modifier unless that is a penalty. */
function cleaving({ play, ctx, hit }: NonNullable<ReturnType<typeof openHit>>) {
  const line = ctx.attacks.find((one) => one.weapon.id === hit.weapon);
  if (!line) return null;
  const bonus = line.damage.bonus - Math.max(0, ctx.mods[line.ability]);
  const { mastery: _done, ...strike } = strikeFor(ctx, play, { ...line, damage: { ...line.damage, bonus } });
  return strike;
}

/** Who is within so many feet of the first one, and where this can get at them. */
function beside(view: FightView, field: Field, me: Combatant, target: Combatant, strike: Strike, feet = 5): string[] {
  if (!me.at || !target.at) return [];
  return view.encounter.combatants.filter((c) =>
    c.kind === 'monster' && c.id !== target.id && c.hp > 0 && c.at &&
    distanceBetween(c.at, target.at!) <= feet && distanceBetween(c.at, me.at!) <= maxReach(strike) &&
    clearLine(field.sight, me.at!, c.at) &&
    !(field.visible && (!field.visible.has(keyOf(c.at)) || c.hidden))).map((c) => c.id);
}

/** §243: the same weapon again, whole, and whom at. */
function hordeSwing(view: FightView, field: Field, me: Combatant) {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const swing = play?.turn.hordeSwing;
  const on = turnKeyOf(view.encounter);
  if (!play || !ctx || !swing || swing.on !== on || play.turn.horded === on) return null;
  if (hpNowIn(view, view.roster, me) <= 0 || cannotAct(conditionsOf(view, me))) return null;
  const target = view.encounter.combatants.find((c) => c.id === swing.id);
  const line = ctx.attacks.find((one) => one.weapon.id === swing.weapon);
  if (!target || !line) return null;
  const strike = strikeFor(ctx, play, line);
  const targets = beside(view, field, me, target, strike);
  return targets.length ? { play, strike, targets, on } : null;
}

/** §268: one more shot with the same weapon, within 10 feet of the quarry it dropped. */
function throughShot(view: FightView, field: Field, me: Combatant) {
  if (me.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  const shot = play?.turn.throughShot;
  if (!play || !ctx || !shot || shot.on !== turnKeyOf(view.encounter)) return null;
  if (hpNowIn(view, view.roster, me) <= 0 || cannotAct(conditionsOf(view, me))) return null;
  const target = view.encounter.combatants.find((c) => c.id === shot.id);
  const line = ctx.attacks.find((one) => one.weapon.id === shot.weapon);
  if (!target || !line) return null;
  const { reach: _held, ...range } = strikeFor(ctx, play, line).range ?? {};
  const strike = { ...strikeFor(ctx, play, line), range };
  const targets = beside(view, field, me, target, strike, 10);
  return targets.length ? { play, strike, targets } : null;
}

export function masteryOffers(view: FightView, field: Field, me: Combatant): MasteryOffer[] {
  const horde = hordeSwing(view, field, me);
  const through = throughShot(view, field, me);
  return [
    ...onHit(view, field, me),
    ...(horde ? [{ id: 'horde' as const, label: 'Horde Breaker', targets: horde.targets }] : []),
    ...(through ? [{ id: 'through' as const, label: 'Through and Through', targets: through.targets }] : []),
  ];
}

function onHit(view: FightView, field: Field, me: Combatant): MasteryOffer[] {
  const open = openHit(view, me);
  if (!open) return [];
  const { play, hit, target } = open;
  const name = combatantName(target, view.roster);
  if (hit.how === 'cleave') {
    const strike = play.turn.cleft === hit.on ? null : cleaving(open);
    const targets = strike ? beside(view, field, me, target, strike) : [];
    return targets.length ? [{ id: 'cleave', label: 'Cleave', targets }] : [];
  }
  if (hpNowIn(view, view.roster, target) <= 0) return [];
  if (hit.how === 'topple') {
    const can = canFall(view, target) && !conditionsOf(view, target).includes('prone');
    return can ? [{ id: 'topple', label: `Topple ${name}` }] : [];
  }
  const can = me.at && sizeRank(sizeOf(view, target)) <= sizeRank('Large') &&
    pushAway(view, view.roster, me.at, target, 2, field.sight, () => 0);
  return can ? [{ id: 'push-hit', label: `Push ${name} back` }] : [];
}

/** Do one that is on offer. `lines` are what the players hear. */
export function doMastery(
  view: FightView,
  field: Field,
  me: Combatant & { kind: 'character' },
  id: MasteryDeed,
  onto: string | undefined,
  rng: Rng,
): { roster: Roster; lines: string[]; events?: FightEvent[] } | null {
  if (id === 'horde') {
    const horde = hordeSwing(view, field, me);
    const next = horde?.targets.includes(onto ?? '') && view.encounter.combatants.find((c) => c.id === onto);
    if (!horde || !next) return null;
    const { hordeSwing: _swung, ...turn } = horde.play.turn;
    const spent = updatePlay(view.roster, me.rosterId, { ...horde.play, turn: { ...turn, horded: horde.on } });
    const lines: string[] = [];
    const roster = strikesInto(
      now(view, spent), field, spent, { name: combatantName(me, view.roster), id: me.id },
      [{ ...horde.strike, label: `${horde.strike.label} (Horde Breaker)` }], next, { tell: (line) => void lines.push(line) }, rng,
    );
    return { roster, lines };
  }
  if (id === 'through') {
    const shot = throughShot(view, field, me);
    const next = shot?.targets.includes(onto ?? '') && view.encounter.combatants.find((c) => c.id === onto);
    if (!shot || !next) return null;
    const { throughShot: _shot, ...turn } = shot.play.turn;
    const spent = updatePlay(view.roster, me.rosterId, { ...shot.play, turn });
    const lines: string[] = [];
    const roster = strikesInto(
      now(view, spent), field, spent, { name: combatantName(me, view.roster), id: me.id },
      [{ ...shot.strike, label: `${shot.strike.label} (Through and Through)` }], next, { tell: (line) => void lines.push(line) }, rng,
    );
    return { roster, lines };
  }
  const offer = onHit(view, field, me).find((o) => o.id === id);
  const open = openHit(view, me);
  if (!offer || !open) return null;
  const { play, hit, target } = open;
  const who = combatantName(me, view.roster);
  const them = combatantName(target, view.roster);
  const { masteryHit: _made, ...turn } = play.turn;
  const spent = updatePlay(view.roster, me.rosterId, {
    ...play, turn: { ...turn, ...(id === 'cleave' ? { cleft: hit.on } : {}) },
  });
  const say = (roster: Roster, line: string) => updateEncounter(roster, appendLog(activeEncounter(roster), line));

  if (id === 'cleave') {
    const next = offer.targets?.includes(onto ?? '') && view.encounter.combatants.find((c) => c.id === onto);
    const strike = cleaving(open);
    if (!next || !strike) return null;
    const lines: string[] = [];
    const roster = strikesInto(
      now(view, spent), field, spent, { name: who, id: me.id },
      [{ ...strike, label: `${strike.label} (Cleave)` }], next, { tell: (line) => void lines.push(line) }, rng,
    );
    return { roster, lines };
  }
  if (id === 'push-hit') {
    const pushed = pushAway(view, spent, me.at!, target, 2, field.sight, rng);
    if (!pushed) return null;
    const line = `${who} — Push: ${them} goes back ${pushed.feet} feet${pushed.drop > 0 ? `, off a ${pushed.drop} ft drop` : ''}.`;
    return { roster: pushed.then(say(spent, line)), lines: [line], events: pushed.events };
  }
  const odds = saveOddsFor(view, spent, target, 'con', { spell: false, against: ['prone'] });
  if (!odds) return null;
  const save = rollSave(odds, 'con', hit.dc, rng);
  const roster = say(spent, `${who} — Topple: ${them} — ${save.text}${save.pass ? '' : ', knocked prone'}.`);
  return {
    roster: save.pass ? roster : knockProne(roster, target.id),
    lines: [`${who} — Topple: ${them} ${save.pass ? 'stays up' : 'is knocked prone'}.`],
  };
}
