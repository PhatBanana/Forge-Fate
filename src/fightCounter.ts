import { noteDice } from './fightDice';
import { appendLog, isRunning } from './encounter';
import type { Combatant } from './encounter';
import { distanceBetween } from './encounter';
import { spendMonsterReaction, spendMonsterUse, usesLeft } from './monsterInstance';
import { blocksOn, payForCast, spellsFor, wastedCast, waysToPay } from './casting';
import type { Payment } from './casting';
import { sourceForSpell } from './engine/spellcasting';
import { rollD20 } from './engine/dice';
import type { Rng } from './engine/dice';
import { CANNOT_REACT } from './engine/reactions';
import type { Spell } from './data/spells';
import type { Ability, Ruleset } from './types';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowIn, noReactionYet, reactionSpentOf, rulesetOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { canSeeFrom, lightSees } from './fightSight';
import { setHeld } from './fightAfflictions';
import { badCheckOn } from './fightGrapple';
import { rollSave, saveOddsFor } from './fightSaves';
import { castersOf } from './monsterSpells';
import type { StrikeContext } from './fightStrike';

/**
 * §205: Counterspell, from either side of the table.
 *
 * SRD 5.1: a spell no higher than the slot fails. A higher one takes an ability
 * check against 10 + its level. SRD 5.2: whoever is casting makes a Constitution
 * save, and on a failure the spell is lost with the action but not the slot.
 * Which of the two is asked of whoever does the countering. Both editions ask for
 * a caster they can see within 60 feet (§257, from the published PDFs).
 *
 * §214: a Counterspell is a spell being cast too, so the other side may stop it
 * in turn. One level deep: nobody is asked about the answer to the answer.
 */
const REACH = 60;

interface Counter {
  id: string;
  label: string;
  slotLevel: number;
  /** For 5.1's check, and 5.2's save. */
  mod: number;
  /** What the check is made with. */
  ability?: Ability;
  dc: number;
  spell: Spell;
  pay: (roster: Roster) => Roster;
}

export interface Cast {
  caster: Combatant;
  spell: Spell;
  level: number;
  /** "Requiring no spell components": nothing there to see being cast. */
  unseen?: boolean;
  /** §245: the stat block's ability it came off, to be found there again. */
  ability?: string;
  /** §245: put off last turn, and being finished now. */
  finishing?: boolean;
}

export const calledSlot = (pay: Payment) =>
  pay.kind === 'free' ? `level ${pay.level}, without a slot` : pay.kind === 'pact' ? `pact slot, level ${pay.level}` : `level ${pay.level} slot`;

const say = (roster: Roster, line: string) => updateEncounter(roster, appendLog(activeEncounter(roster), line));

function countersOf(view: FightView, roster: Roster, c: Combatant, level: number): Counter[] {
  const old = rulesetOf(view, c) === '2014';
  // 5.1 has a reason to spend a bigger slot on it, and 5.2 has none.
  const worth = <T extends { level: number }>(ways: T[]): T[] => {
    const least = ways[0];
    const sure = old && least && level > least.level ? ways.find((w) => w.level >= level) : undefined;
    return [...(least ? [least] : []), ...(sure ? [sure] : [])];
  };
  const chance = (slot: number) => (old && level > slot ? `, DC ${10 + level} check` : '');
  if (c.kind === 'monster') {
    const block = view.monsterById(c.monsterId);
    const caster = block && castersOf(block, view.ruleset).find((one) => one.spells.some((s) => s.spell.id === 'counterspell'));
    const own = caster?.spells.find((s) => s.spell.id === 'counterspell');
    if (!caster || !own) return [];
    // A list by the slot can put a bigger slot into it, as a character can.
    const ways = [...new Map((own.uses?.key.endsWith('slots') ? caster.spells : [own]).map((s) => [s.level, s])).values()]
      .filter((s) => s.level >= own.level && (!s.uses || usesLeft(c, s.uses.key, s.uses.times) > 0))
      .sort((a, b) => a.level - b.level);
    return worth(ways).map(({ level: slot, uses }) => ({
      id: `counterspell-${slot}`,
      label: `Counterspell${uses ? `, ${uses.key.endsWith('slots') ? `level ${slot}, ` : ''}${usesLeft(c, uses.key, uses.times)} left` : ''}${chance(slot)}`,
      slotLevel: slot,
      mod: caster.mod,
      ability: caster.casting,
      dc: caster.dc ?? 10,
      spell: own.spell,
      pay: (r) => {
        const enc = spendMonsterReaction(activeEncounter(r), c.id);
        return updateEncounter(r, uses ? spendMonsterUse(enc, c.id, uses.key) : enc);
      },
    }));
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  const ctx = view.buildOf(c.rosterId);
  const spell = ctx && spellsFor(ctx, 'reaction').find((s) => s.id === 'counterspell');
  if (!entry || !ctx || !spell || blocksOn(ctx, entry.play, spell).length) return [];
  const { source } = sourceForSpell(spell, ctx.spellcasting.sources, ctx.build.spellSources?.[spell.id]);
  if (!source) return [];
  // 5.1's Improved Abjuration names Counterspell's check.
  const abjurer = old && ctx.slices.some(({ entry: { level: at }, subclass }) => subclass?.id === 'abjuration' && at >= 10);
  return worth(waysToPay(ctx, entry.play, spell)).map((pay) => ({
    id: `counterspell-${pay.kind}-${pay.level}`,
    label: `Counterspell, ${calledSlot(pay)}${chance(pay.level)}`,
    slotLevel: pay.level,
    ability: source.ability,
    mod: source.mod + (abjurer ? ctx.proficiency : 0),
    dc: source.saveDc,
    spell,
    pay: (r) => updatePlay(r, entry.id, payForCast(ctx, r.entries.find((e) => e.id === entry.id)!.play, spell, pay).play),
  }));
}

/** Whoever on the other side is near enough, and sees it being cast. */
function watchers(view: FightView, roster: Roster, { caster, unseen }: Cast, field: StrikeContext): Combatant[] {
  const live = { ...view, roster, encounter: activeEncounter(roster) };
  if (unseen || caster.hidden !== undefined || conditionsOf(live, caster).includes('invisible')) return [];
  return live.encounter.combatants.filter((c) => {
    if (c.kind === caster.kind || noReactionYet(live, c) || reactionSpentOf(live, c) || hpNowIn(live, roster, c) <= 0) return false;
    if (c.kind === 'monster' && c.dormant) return false;
    const conditions = conditionsOf(live, c);
    if (conditions.includes('blinded') || conditions.some((id) => CANNOT_REACT.includes(id))) return false;
    // A fight with nobody placed has no distances to hold it to.
    if (!c.at || !caster.at) return true;
    return distanceBetween(c.at, caster.at) <= REACH &&
      canSeeFrom(live, field.sight, c)(caster.id) && lightSees(live, c, caster.at, field.litAt);
  });
}

/** Whether the party can see who is stopping it, since they are told. */
function shows(view: FightView, roster: Roster, c: Combatant, field: StrikeContext): boolean {
  if (c.kind === 'character') return true;
  const live = { ...view, roster, encounter: activeEncounter(roster) };
  if (c.hidden !== undefined || conditionsOf(live, c).includes('invisible')) return false;
  if (!c.at) return true;
  return live.encounter.combatants.some((one) =>
    one.kind === 'character' && canSeeFrom(live, field.sight, one)(c.id) && lightSees(live, one, c.at!, field.litAt));
}

/**
 * §240: 2024's Slow spoils gestures, a quarter of the time. The slot is spent
 * and so is the action, since only Counterspell says it is given back.
 */
function fumbled(roster: Roster, { caster, spell, unseen }: Cast, rng: Rng, tell?: (line: string) => void): Roster | null {
  const slow = !unseen && spell.components?.s && activeEncounter(roster).afflictions?.find((a) => a.on === caster.id && a.fumbles);
  if (!slow || rng() >= 0.25) return null;
  const line = `${combatantName(caster, roster)} fumbles the gestures under ${slow.label}, and ${spell.name} fails.`;
  tell?.(line);
  return say(roster, line);
}

/**
 * §245: 2014's Slow puts off a spell of 1 action on a d20 of 11 or more. What
 * it cost stays spent. Whoever would counter it waits as well, since it has
 * not been cast until it is finished.
 */
function putOff(roster: Roster, { caster, spell, level, ability, finishing }: Cast, rng: Rng, tell?: (line: string) => void): { roster: Roster; waits?: true } {
  const enc = activeEncounter(roster);
  const slow = !finishing && spell.castingTime === 'action' && isRunning(enc) && enc.afflictions?.find((a) => a.on === caster.id && a.delays);
  if (!slow) return { roster };
  const d20 = rollD20(0, 'normal', rng);
  noteDice(caster.id, slow.label, d20);
  if (d20.total < 11) return { roster: say(roster, `${combatantName(caster, roster)} rolls ${d20.total} under ${slow.label}, and ${spell.name} is not held up.`) };
  const line = `${slow.label} holds up ${combatantName(caster, roster)}, and ${spell.name} has to be finished with an action next turn.`;
  tell?.(line);
  const held = { id: spell.id, name: spell.name, level, ...(ability ? { ability } : {}) };
  return { roster: setHeld(say(roster, `${line} The d20 was ${d20.total}.`), caster.id, held), waits: true };
}

/**
 * Whether the spell is stopped, and by which edition's rule: 5.2 gives the slot
 * back. The caller has paid for the casting already and lands it if it stands.
 *
 * Nobody is asked about a cantrip. The rules allow it, and a question for every
 * Fire Bolt near a mage would cost the table more than it is worth.
 */
export function counters(
  view: FightView,
  roster: Roster,
  cast: Cast,
  field: StrikeContext,
  rng: Rng,
  tell?: (line: string) => void,
  answering = false,
): { roster: Roster; stopped?: Ruleset } {
  const { react } = field;
  const spoiled = fumbled(roster, cast, rng, tell);
  if (spoiled) return { roster: spoiled, stopped: '2014' };
  const slowed = putOff(roster, cast, rng, tell);
  if (slowed.waits) return { roster: slowed.roster, stopped: '2014' };
  let out = slowed.roster;
  if (!react || cast.level === 0) return { roster: out };
  const { caster, spell, level } = cast;
  const by = combatantName(caster, roster);
  for (const c of watchers(view, out, cast, field)) {
    const ways = countersOf(view, out, c, level);
    if (!ways.length) continue;
    const said = react(c, { by, label: spell.name, level }, ways.map(({ id, label }) => ({ id, label })));
    const way = ways.find((w) => w.id === said);
    if (!way) continue;
    const name = combatantName(c, out);
    const edition = rulesetOf(view, c);
    const heard = (line: string, plain = line) => {
      out = say(out, line);
      tell?.(plain);
      field.reacted?.(plain);
    };
    const before = out;
    out = way.pay(out);
    const paid = out;
    heard(
      `${name} casts Counterspell on ${by}’s ${spell.name}.`,
      `${shows(view, out, c, field) ? name : 'Something'} casts Counterspell on ${by}’s ${spell.name}.`,
    );
    if (!answering) {
      const back = counters(view, out, { caster: c, spell: way.spell, level: way.slotLevel }, field, rng, tell, true);
      out = back.roster;
      if (back.stopped) {
        // §214: 5.2 gives the slot back here too. A stat block's use stays spent, as for any spell of its own.
        // Only the other side has spent anything since, so theirs is still as it was paid.
        if (c.kind === 'character') {
          const playIn = (r: Roster) => r.entries.find((e) => e.id === c.rosterId)!.play;
          out = updatePlay(out, c.rosterId, wastedCast(playIn(before), playIn(paid), way.spell, back.stopped === '2024'));
        }
        continue;
      }
    }
    let stopped = true;
    if (edition === '2014' && level > way.slotLevel) {
      const live = { ...view, roster: out, encounter: activeEncounter(out) };
      const d20 = rollD20(way.mod, way.ability && badCheckOn(live, c, way.ability) ? 'disadvantage' : 'normal', rng);
      noteDice(c.id, `${way.spell.name} check`, d20);
      const check = d20.total;
      stopped = check >= 10 + level;
      heard(
        `${name} — ability check ${check} vs DC ${10 + level}: ${stopped ? 'pass' : 'FAIL'}.`,
        stopped ? 'It is strong enough.' : `It is not enough, and ${by}’s ${spell.name} stands.`,
      );
    } else if (edition === '2024') {
      const odds = saveOddsFor({ ...view, roster: out, encounter: activeEncounter(out) }, out, caster, 'con', { spell: true });
      const save = odds && rollSave(odds, 'con', way.dc, rng);
      stopped = !save?.pass;
      if (save) heard(`${by} — ${save.text}.`, `${by} ${save.pass ? 'holds on to the spell' : 'loses hold of the spell'}.`);
    }
    if (stopped) {
      heard(`${by}’s ${spell.name} fails.`);
      return { roster: out, stopped: edition };
    }
  }
  return { roster: out };
}
