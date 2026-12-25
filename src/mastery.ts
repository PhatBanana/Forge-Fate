import { appendLog, distanceBetween, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Rng } from './engine/dice';
import { cannotAct } from './engine/advantage';
import { sizeRank } from './engine/shove';
import { clearLine } from './engine/sight';
import { maxReach } from './engine/strikes';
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
 * somebody beside them.
 */

export type MasteryDeed = 'push-hit' | 'topple' | 'cleave';
export interface MasteryOffer {
  id: MasteryDeed;
  label: string;
  /** Whom a Cleave could go on to. */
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

export function masteryOffers(view: FightView, field: Field, me: Combatant): MasteryOffer[] {
  const open = openHit(view, me);
  if (!open) return [];
  const { play, hit, target } = open;
  const name = combatantName(target, view.roster);
  if (hit.how === 'cleave') {
    const strike = play.turn.cleft === hit.on ? null : cleaving(open);
    if (!strike || !me.at || !target.at) return [];
    const targets = view.encounter.combatants.filter((c) =>
      c.kind === 'monster' && c.id !== target.id && c.hp > 0 && c.at &&
      distanceBetween(c.at, target.at!) <= 5 && distanceBetween(c.at, me.at!) <= maxReach(strike) &&
      clearLine(field.sight, me.at!, c.at) &&
      !(field.visible && (!field.visible.has(keyOf(c.at)) || c.hidden)));
    return targets.length ? [{ id: 'cleave', label: 'Cleave', targets: targets.map((c) => c.id) }] : [];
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
  const offer = masteryOffers(view, field, me).find((o) => o.id === id);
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
