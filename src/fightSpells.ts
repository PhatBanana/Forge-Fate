import { arrearsOn } from './fightCalls';
import { noteDice } from './fightDice';
import { appendLog, distanceBetween } from './encounter';
import { damageMonster } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { heal } from './play';
import { defaultRng, parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import { applyDefences } from './engine/defences';
import type { SpellEffect, SpellRoll } from './engine/spellEffects';
import { combatantName } from './hitPoints';
import { sayIfSplit } from './fightSplit';
import { conditionsOf, defencesOf, hpNowIn, isLit, maxHpOf, sealedOff } from './fightFacts';
import type { FightView } from './fightFacts';
import { drain, dropToZero, feedOn, landDamage, takenOf } from './fightDamage';
import {
  afflictFor,
  dropConcentration,
  endFleeting,
  heldBack,
  landedAs,
  now,
  releaseHeldBy,
  shakeOff,
  shatter,
  sparedBy,
  weakTo,
  isShaken,
  lacks,
} from './fightAfflictions';
import { failChanceOf, rollSave, saveOddsFor, shareTaken } from './fightSaves';
import { pushAway } from './fightGrapple';
import type { Ability } from './types';
import type { SaveOdds } from './fightSaves';
import type { Combatant, Square } from './encounter';
import type { Cover } from './engine/sight';
import { landHitPointSpell } from './fightHitPointSpells';
import { hexes, setMark } from './fightMarks';
import { secondThought } from './fightCover';
import type { Saved } from './fightCover';
import { isShielded, shieldFrom } from './fightReact';
import type { ReactContext } from './fightReact';
import type { StrikeContext } from './fightStrike';
import { canSeeFrom, lightSees } from './fightSight';

/**
 * §166: a spell arriving.
 *
 * Until this, casting Fireball in a fight spent the slot, wrote "casts
 * Fireball" and left the table to do the rest by hand - on a screen that had
 * resolved every sword since §18. The dice, the DC and everybody's saves were
 * all already in the app.
 *
 * A spell that rolls to hit is a strike and goes through `strikesInto`, which
 * knows about cover, advantage and crits. This is the other three: a save, a
 * spell that simply lands, and healing. A dragon's breath is a save as well,
 * so it comes through here too.
 *
 * Damage is rolled **once** and every target faces the same number, which is
 * the rule and not a shortcut. All of it is one write.
 */

/** Everything but the strikes, which have a resolver of their own. */
export type ArrivingEffect = Exclude<SpellEffect, { kind: 'strikes' }>
  | { kind: 'hp'; rule: import('./data/hitPointSpells').HitPointSpell };

export type ZoneCasting = { kind: 'zone'; rule: import('./data/zoneConditions').ZoneCondition; dc: number }
  /** §250: ones that ask for no save. `fightLays.ts` puts them down. */
  | { kind: 'zone'; lays: 'darkness' | 'silence' | 'step' | 'sanctuary' | 'move-sanctuary'; feet: number };

/** §249: whether it is for your own side: healing, or something good to have on you. */
export const helps = (effect: Casting['effect']): boolean =>
  effect.kind === 'heal' || (effect.kind === 'save' && !!effect.inflicts?.boon);

/** A casting on its way to the battle screen, before anybody is chosen. */
export interface Casting {
  /** "Fireball", "Fire Breath". */
  label: string;
  effect: Extract<SpellEffect, { kind: 'strikes' }> | ArrivingEffect | ZoneCasting;
  /** False for a breath weapon, which Magic Resistance does not answer. */
  spell: boolean;
  /** The ground it covers; `self` when that ground starts at the caster. */
  area?: import('./castGround').CastArea & { self: boolean };
  /** §180: feet the others have to be within of the first one chosen. */
  near?: number;
  sculpt?: number;
  guardians?: '2014' | '2024';
  range?: number;
  excludesUndead?: true;
}

export interface Arrival {
  /** Who cast it; the id is whose tally it goes on. */
  by: { name: string; id: string };
  label: string;
  effect: ArrivingEffect;
  spell: boolean;
  /** What stands between a square and where this came from. */
  coverAt?: (at: Square) => Cover;
  spared?: readonly string[];
  /** §173: what came of it, said for the players: who saved, but not by how
      much, and no reason why something shrugged it off. `about` is whose line
      it is, so one about somebody the players cannot see can be kept back. */
  tell?: (line: string, about?: string) => void;
  /** §204: who may answer it, and how they are asked. */
  asks?: ReactContext & Partial<Pick<StrikeContext, 'sight' | 'litAt'>>;
}

/**
 * What a target rolls against this, for the dice and for the percentage.
 * A string when there is nothing to roll: why the spell passes them by.
 */
export const oddsAgainst = (
  view: FightView,
  roster: Roster,
  target: Combatant,
  { effect, spell, coverAt, foe, by, planning }: Pick<Arrival, 'spell' | 'coverAt'> & {
    /** §258: weighing it up, so nobody is taken to be willing. */
    planning?: boolean;
    /** Whose it is, for what they have on the target. */
    by?: string;
    /** Whether they are on the other side from whoever cast it. */
    foe?: boolean;
    effect: Extract<ArrivingEffect, { kind: 'save' }>;
  },
): SaveOdds | string | null => {
  const arrears = spell ? arrearsOn(view, by, target) : undefined;
  const hold = effect.inflicts;
  // §258: a stomp is for somebody who is already down.
  const unmet = lacks(view, target, by, effect.wants, planning);
  if (unmet) return unmet;
  if (effect.heard && conditionsOf(view, target).includes('deafened')) return 'cannot hear it';
  const spared = hold && !effect.rolls.length ? sparedBy(view, target, hold) : null;
  if (spared) return spared;
  const odds = (ability: Ability) => saveOddsFor(view, roster, target, ability, {
    spell,
    ...(by ? { by } : {}),
    ...(hold || effect.push || effect.pull ? { against: [...(hold?.conditions ?? []), ...(effect.push || effect.pull ? ['moved'] : [])] } : {}),
    ...(hold?.wary && foe ? { up: 'fighting you' } : {}),
    ...(weakTo(view, target, hold) ? { down: 'its nature' } : arrears ? { down: arrears } : {}),
    cover: target.at && coverAt && !effect.ignoresCover ? coverAt(target.at) : 'none',
    ...(effect.ignoresCover ? { pastCover: true } : {}),
  });
  const first = odds(effect.ability);
  const other = effect.or && odds(effect.or);
  // §258: the target's choice, so they take the likelier one.
  return first && other && failChanceOf(other, effect.dc) < failChanceOf(first, effect.dc) ? { ...other, as: effect.or } : first;
};

const say = (roster: Roster, line: string): Roster =>
  updateEncounter(roster, appendLog(activeEncounter(roster), line));

/**
 * Each type's share after halving, so that the shares add up to half the
 * whole. Halving 13 fire and 14 radiant apart gives 13; half of 27 is 13 too,
 * but 13 and 13 apart gives 12 where the table would say 13.
 */
export const halfOf = (before: number, n: number): number => Math.floor((before + n) / 2) - Math.floor(before / 2);

export function halved(amounts: number[]): number[] {
  let before = 0;
  return amounts.map((n) => {
    const share = halfOf(before, n);
    before += n;
    return share;
  });
}

const rollAll = (rolls: SpellRoll[], rng: Rng, by: string, label: string) =>
  rolls.flatMap((roll, i) => {
    const parsed = parseNotation(roll.dice);
    if (!parsed) return [];
    const dice = rollNotation(parsed, rng);
    noteDice(by, `${label} damage`, dice, i > 0);
    return [{ type: roll.type, amount: Math.max(0, dice.total) }];
  });

const concentrates = (roster: Roster, c: Combatant) =>
  c.kind === 'monster' ? !!c.concentratingOn : !!roster.entries.find((e) => e.id === c.rosterId)?.play.concentratingOn;

/** Whether they can put a name to whoever cast it, as `strikeInto` asks of a blow. */
export function knows(view: FightView, roster: Roster, target: Combatant, casterId: string, { sight, litAt }: NonNullable<Arrival['asks']>): boolean {
  const live = { ...view, roster, encounter: activeEncounter(roster) };
  const caster = live.encounter.combatants.find((c) => c.id === casterId);
  if (!caster || caster.hidden !== undefined || conditionsOf(live, caster).includes('invisible') && !isLit(live, casterId)) return false;
  if (conditionsOf(live, target).includes('blinded')) return false;
  if (!sight || !litAt || !caster.at || !target.at) return true;
  return canSeeFrom(live, sight, target)(caster.id) && lightSees(live, target, caster.at, litAt);
}

/** §258: a monster's own ability can be concentrated on, as a harpy's song is.
    A spell's caster has begun already, by the time it lands. */
function concentrateOn(roster: Roster, id: string, label: string): Roster {
  const caster = activeEncounter(roster).combatants.find((c) => c.id === id);
  if (caster?.kind !== 'monster' || caster.concentratingOn === label) return roster;
  const out = caster.concentratingOn ? dropConcentration(roster, caster) : roster;
  const enc = activeEncounter(out);
  return updateEncounter(out, {
    ...enc, combatants: enc.combatants.map((c) => (c.id === id && c.kind === 'monster' ? { ...c, concentratingOn: label } : c)),
  });
}

export function arrive(
  view: FightView,
  roster: Roster,
  { by, label, effect, spell, coverAt, tell, spared, asks }: Arrival,
  targetIds: string[],
  rng: Rng = defaultRng,
): Roster {
  if (effect.kind === 'mark') {
    const next = setMark(view, roster, by.id, targetIds[0], effect.mark, !!effect.move, effect.ability);
    if (next !== roster) tell?.(`${by.name} ${effect.move ? 'moves' : 'places'} ${effect.mark}${effect.ability ? `: ${hexes(effect.ability)}` : ''}.`);
    return next;
  }
  const standing = (r: Roster, id: string) => activeEncounter(r).combatants.find((c) => c.id === id);
  if (spell) roster = targetIds.reduce((r, id) => shatter(view, r, id), roster);
  const aimed = targetIds.flatMap((id) => standing(roster, id) ?? []);
  // §239: a stomach wall stops everything.
  const walled = aimed.filter((c) => sealedOff({ encounter: activeEncounter(roster) }, by.id, c.id));
  for (const c of walled) {
    roster = say(roster, `${combatantName(c, roster)} — total cover from ${label}: swallowed, or shut out by it.`);
  }
  const targets = aimed.filter((c) => !walled.includes(c));
  if (!targets.length) return say(roster, `${by.name} — ${label} catches nobody.`);

  if (effect.kind === 'hp') return landHitPointSpell(view, roster, { by, label, effect, spell, tell }, targets, rng);

  if (effect.kind === 'heal') {
    const parsed = parseNotation(effect.dice);
    if (!parsed) return roster;
    const dice = rollNotation(parsed, rng);
    noteDice(by.id, `${label} healing`, dice);
    const amount = Math.max(0, dice.total);
    const names = targets.map((c) => combatantName(c, roster)).join(', ');
    const line = `${by.name} — ${label}: ${amount} back to ${names}.`;
    tell?.(line);
    let out = say(roster, line);
    for (const c of targets) {
      if (c.kind === 'monster') {
        // Negative damage, which is how the rail's own healing works.
        out = updateEncounter(out, damageMonster(activeEncounter(out), c.id, -amount));
        continue;
      }
      const entry = out.entries.find((e) => e.id === c.rosterId);
      if (entry) out = updatePlay(out, entry.id, heal(entry.play, amount, maxHpOf(view)(c.rosterId)));
    }
    return out;
  }

  const rolled = rollAll(effect.rolls, rng, by.id, label);
  const hold = effect.kind === 'save' ? effect.inflicts : undefined;
  // One held spell at a time: casting it afresh lets go of the last ones.
  let out = hold?.concentration ? releaseHeldBy(view, roster, by.id) : roster;
  if (!spell && hold?.concentration) out = concentrateOn(out, by.id, label);
  // §249: before this lands, or a caster's own Invisibility would end itself.
  if (spell || rolled.length) out = endFleeting(view, out, by.id, spell ? 'they cast a spell' : 'they did harm');
  const opening = rolled.length
    ? `${by.name} — ${label}: ${rolled.map((r) => `${r.amount} ${r.type}`).join(' + ')}.`
    : `${by.name} — ${label}.`;
  tell?.(opening);
  out = say(out, opening);
  const side = activeEncounter(roster).combatants.find((c) => c.id === by.id)?.kind;
  let caught = false;
  // §264: a wave clears the back row first, or the front would have nowhere to go.
  const source = standing(roster, by.id)?.at;
  const inTurn = effect.kind === 'save' && effect.push && source
    ? [...targets].sort((a, b) => (b.at ? distanceBetween(source, b.at) : 0) - (a.at ? distanceBetween(source, a.at) : 0)) : targets;

  for (const { id } of inTurn) {
    // §258: before anything that would pass over somebody too big to fall.
    if (hold?.jolts === 'always') out = dropConcentration(out, standing(out, id)!);
    // Read again each time: letting go of the last casting has already changed
    // them, and a target remembered from before would still be paralyzed.
    const target = standing(out, id)!;
    const seen = now(view, out);
    const name = combatantName(target, out);
    let amounts = rolled.map((r) => r.amount);
    const notes: string[] = [];
    let verdict = '';
    let failed = false;
    let total: number | null = null;

    // §200: a stat block's own condition may have been had, or got over.
    const back = !spell && hold ? heldBack(seen, target, { by: by.id, label, hold }) : null;
    if (back && (!rolled.length || hold!.gripped || isShaken(seen, id, by.id, label, hold))) {
      out = say(out, `${name} — ${back}.`);
      tell?.(`${name} is unaffected.`, id);
      continue;
    }

    if (effect.kind === 'save') {
      if (spared?.includes(id)) {
        out = say(out, `${name} — automatically saves, no damage (Sculpt Spells).`);
        tell?.(`${name} automatically saves and takes no damage (Sculpt Spells).`, id);
        continue;
      }
      const odds = oddsAgainst(seen, out, target, { effect, spell, coverAt, by: by.id, foe: side !== undefined && side !== target.kind });
      if (typeof odds === 'string') out = say(out, `${name} — ${odds}.`);
      if (!odds || typeof odds === 'string') {
        tell?.(`${name} is unaffected.`, id);
        continue;
      }
      caught = true;
      // §239: nothing to roll for somebody already in its mouth.
      let save: Saved = effect.noSave ? { pass: false, text: '' } : rollSave(odds, odds.as ?? effect.ability, effect.dc, rng);
      // §268: an Adept may have something to say about a save that failed.
      const helped = effect.noSave || !asks ? null
        : secondThought(seen, out, target, save, { dc: effect.dc, ability: odds.as ?? effect.ability, label }, asks, rng);
      if (helped) {
        save = helped.save;
        out = say(helped.roster, helped.line);
        tell?.(helped.plain, id);
        asks?.reacted?.(helped.plain);
      }
      verdict = effect.noSave ? '' : ` ${save.text},`;
      failed = !save.pass;
      if (save.total !== undefined) total = save.total;
      if (!failed && hold?.once) out = shakeOff(out, id, by.id, label);
      if (hold?.jolts === 'with the save' && failed) out = dropConcentration(out, target);
      if (hold?.jolts === 'con save' && concentrates(out, target)) {
        const grip = saveOddsFor(seen, out, target, 'con', { spell });
        const kept = grip && rollSave(grip, 'con', effect.dc, rng);
        if (kept) out = say(out, `${name} — ${kept.text} to keep concentrating.`);
        if (kept && !kept.pass) out = dropConcentration(out, target);
      }
      if (effect.half && odds.evasion) notes.push('Evasion');
      const share = shareTaken(odds.evasion, save.pass, effect.half);
      if (share === 0) amounts = amounts.map(() => 0);
      else if (share === 0.5) amounts = halved(amounts);
    }

    // §255: put to sleep, or hurt, by how much they have left.
    const spent = hold?.frail !== undefined && hpNowIn(seen, out, target) <= hold.frail;
    if (spent && failed) amounts = amounts.map(() => 0);

    // §204: "you take no damage from Magic Missile", whichever of them came first.
    if (spell && label === 'Magic Missile') {
      const raised = isShielded(out, target) ? out : asks && shieldFrom(seen, out, target, knows(seen, out, target, by.id, asks) ? by.name : undefined, asks);
      if (raised) {
        out = say(raised, `${name} — Shield: no damage from Magic Missile.`);
        tell?.(`${name} has a Shield up, and takes nothing.`, id);
        asks?.reacted?.(`${name}’s Shield stops the Magic Missile.`);
        continue;
      }
    }

    // Resistance comes after the save, which is the order the rules give.
    let dealt = 0;
    const took: Record<string, number> = {};
    amounts.forEach((amount, i) => {
      const through = applyDefences(
        amount,
        { type: rolled[i].type.toLowerCase(), magical: spell, ...(spell ? { spell } : {}) },
        defencesOf(seen, target),
      );
      dealt += through.dealt;
      took[rolled[i].type] = (took[rolled[i].type] ?? 0) + through.dealt;
      for (const note of through.notes) if (!notes.includes(note)) notes.push(note);
    });

    // §258: no dice for it. They are simply at 0, whatever was propping them up.
    const now0 = hpNowIn(seen, out, target);
    // Somebody there already takes none of the damage it does to the hale.
    const downed = effect.kind === 'save' && effect.downs !== undefined && failed && now0 <= effect.downs;
    if (downed) {
      dealt = 0;
      notes.length = 0;
    }
    const reeled = effect.kind === 'save' && effect.pull && by.id && asks?.sight && standing(out, by.id)?.at
      ? pushAway(seen, out, standing(out, by.id)!.at!, target, effect.pull / 5, asks.sight, rng, true) : null;

    const falls = target.kind === 'monster' && (downed || now0 <= dealt);
    // §264: a corpse lies where it dropped.
    const away = effect.kind === 'save' && failed && !falls && effect.push && by.id && asks?.sight && standing(out, by.id)?.at
      ? pushAway(seen, out, standing(out, by.id)!.at!, target, effect.push / 5, asks.sight, rng, effect.toward) : null;
    const toward = effect.kind === 'save' && effect.toward;

    const aside = notes.length ? ` (${notes.join('; ')})` : '';
    // Everything on one line, so the condition is decided before it is said and
    // put on after the damage: a corpse is not blinded.
    const held =
      failed && hold && effect.kind === 'save' && !falls && !back && !sparedBy(seen, target, hold) &&
        (hold.frail === undefined || spent)
        ? afflictFor(seen, out, target, { by: by.id, label, dc: effect.dc, spell, hold }, total, rng)
        : null;
    const does = [
      ...(downed ? [now0 > 0 ? 'drops to 0 hit points' : 'is already at 0 hit points'] : []),
      ...(effect.kind === 'save' && effect.pull ? [reeled ? `is hauled ${reeled.feet} feet closer` : 'cannot be hauled any closer'] : []),
      ...(!downed && rolled.length && !(spent && held) ? [dealt > 0 ? `takes ${dealt}` : 'no damage'] : []),
      ...(away ? [`is ${toward ? `pulled ${away.feet} feet closer` : `pushed back ${away.feet} feet`}${away.drop > 0 ? `, off a ${away.drop} ft drop` : ''}`] : []),
      // §213: a slowing has landed without any condition to show for it.
      ...(held && (held.landed.length || held.roster !== out) ? [landedAs(hold!, held.landed)] : effect.kind === 'save' && effect.rollOnly
        ? [failed ? 'fails the save' : 'passes the save'] : rolled.length || downed || away || (effect.kind === 'save' && effect.pull) ? [] : ['unaffected']),
    ].join(', ');
    out = say(held?.roster ?? out, `${name} —${verdict} ${does}${aside}.`);
    tell?.(`${name} — ${verdict ? (failed ? 'fails the save, ' : 'saves, ') : ''}${does}.`, id);
    out = downed ? dropToZero(view, out, target, by.id, rng) : landDamage(view, out, target, dealt, by.id, rng);
    out = sayIfSplit(view, out, id, Object.keys(took), now0);
    if (reeled) out = reeled.then(out);
    if (away) out = away.then(out);
    if (effect.kind === 'save' && effect.feeds === true && dealt > 0) out = feedOn(out, by.id, dealt, tell);
    const drains = effect.kind === 'save' ? effect.drains : undefined;
    if (drains && (failed || drains.always)) {
      const say = tell && ((line: string) => tell(line, id));
      out = drain(view, out, standing(out, id) ?? target, by.id, takenOf(drains, took), drains, say);
    }
  }
  // §258: the aboleth's own share is dice, whatever its victims made of it, as
  // long as it had one.
  const share = caught && effect.kind === 'save' && typeof effect.feeds === 'string' ? parseNotation(effect.feeds) : null;
  if (share) out = feedOn(out, by.id, rollNotation(share, rng).total, tell);
  return out;
}
