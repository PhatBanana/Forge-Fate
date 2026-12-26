import { CANNOT_REACT } from './engine/reactions';
import { castersOf } from './monsterSpells';
import { rechargeReady, setMonsterRecharge, usesLeft, spendMonsterReaction, spendMonsterUse } from './monsterInstance';
import { blocksOn, payForCast, spellsFor, waysToPay } from './casting';
import { parseNotation, rollDie, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import type { Payment } from './casting';
import { setTurnSlot } from './play';
import type { PlayState } from './play';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Combatant } from './encounter';
import { combatantName } from './hitPoints';
import { signed } from './format';
import { conditionsOf, hpNowIn, noReactionYet, reactionSpentOf, rulesetOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { deflectOf } from './engine/deflect';
import { silencedAt } from './fightSight';
import { answers, hasFeature } from './callFacts';
import { poolLeft, stilled } from './fightCover';

/**
 * §204: what somebody can do about a blow that has just landed on them.
 *
 * Shield and Uncanny Dodge are asked about, because each costs something its
 * owner may be saving. Parry costs a monster the reaction and nothing else, so
 * it takes itself, as a monster's opportunity attack does.
 *
 * §211: a monk's deflecting and Defensive Duelist are asked about too, since a
 * character has one reaction and may want it for something else.
 *
 * Who is asked, and how the answer comes, is the caller's: see `React`.
 */
export const SHIELD_AC = 5;

export interface Choice {
  id: string;
  /** "Shield, level 1 slot". */
  label: string;
}

/** What a player may be told about it: the roll, never the armour class. */
export interface Blow {
  /** Whose, or absent when they cannot see who it is. */
  by?: string;
  label: string;
  /** Absent for Magic Missile, which does not roll. */
  total?: number;
  /** §205: it is a spell being cast, at this level, and has hit nobody yet. */
  level?: number;
  /** §214: the damage is done, and this is about answering it. */
  hurt?: boolean;
  /** §247: the volley is over and this is about hitting back, or about
      sending on what they caught, which the reaction has already paid for.
      §268: or it is about a friend, and `label` says what happened to them. */
  then?: 'swung' | 'caught' | 'aid';
}

/**
 * Ask, and answer with the id of what they chose or null for nothing.
 *
 * It may not return: a caller with nobody's answer yet throws `Unanswered`,
 * which leaves everything unwritten. `taped` keeps the dice for the next go.
 */
export type React = (target: Combatant, blow: Blow, choices: Choice[]) => string | null;

export interface ReactContext {
  react?: React;
  /** What came of it, in words fit for whoever was asked. */
  reacted?: (line: string) => void;
}

/** Whoever this is about has not said yet. */
export class Unanswered extends Error {
  readonly target: Combatant;
  readonly blow: Blow;
  readonly choices: Choice[];
  constructor(target: Combatant, blow: Blow, choices: Choice[]) {
    super('waiting for a reaction');
    this.target = target;
    this.blow = blow;
    this.choices = choices;
  }
}

export const isShielded = (roster: Roster, c: Combatant): boolean => {
  if (c.kind === 'character') return !!roster.entries.find((e) => e.id === c.rosterId)?.play.turn.shield;
  const now = activeEncounter(roster).combatants.find((one) => one.id === c.id);
  return now?.kind === 'monster' && !!now.shield;
};

/** Whether they have a reaction and are in a state to take one. Read off `roster`. */
export function mayReact(view: FightView, roster: Roster, c: Combatant): boolean {
  if (noReactionYet(view, c) || reactionSpentOf(view, c) || hpNowIn(view, roster, c) <= 0) return false;
  return !conditionsOf(view, c).some((id) => CANNOT_REACT.includes(id));
}

type Pay = (roster: Roster) => Roster;
interface Costed extends Choice {
  pay: Pay;
  /** §211: what it does to the blow. Worked out once chosen, as it may roll. */
  does: (rng: Rng) => Omit<Answer, 'roster'>;
}

/** What this blow is open to, going by the blow alone. */
interface Open {
  shield: boolean;
  dodge: boolean;
  /** §211: whether that much more armour class would stop this melee attack. */
  parried?: (bonus: number) => boolean;
  /** §211: a ranged weapon attack. */
  missile?: boolean;
  /** §211: an attack roll's kinds of damage. */
  types?: string[];
  /** §268: whoever swung is one a Reckoner of 13th has a reckoning on. */
  free?: boolean;
}

const SOLID = ['bludgeoning', 'piercing', 'slashing'];

/** §211: 2024's Defensive Duelist, still up against melee attacks. */
export const duellingAc = (view: FightView, roster: Roster, c: Combatant): number =>
  c.kind === 'character' && roster.entries.find((e) => e.id === c.rosterId)?.play.turn.duelist
    ? view.buildOf(c.rosterId)?.proficiency ?? 0
    : 0;

const shieldUses = (view: FightView, c: Extract<Combatant, { kind: 'monster' }>) => {
  const monster = view.monsterById(c.monsterId);
  const found = monster && castersOf(monster, view.ruleset).flatMap((caster) => caster.spells).find((s) => s.spell.id === 'shield');
  if (!found) return null;
  const left = found.uses ? usesLeft(c, found.uses.key, found.uses.times) : Infinity;
  return left > 0 ? { key: found.uses?.key, left } : null;
};

const paidWith = (pay: Payment) => (pay.kind === 'pact' ? 'a pact slot' : `level ${pay.level} slot`);

/** What they could do, with what each costs. Read off `roster`, which an
    earlier blow in the same volley may already have changed. */
function costed(view: FightView, roster: Roster, target: Combatant, want: Open): Costed[] {
  const seen = { ...view, roster, encounter: activeEncounter(roster) };
  const c = seen.encounter.combatants.find((one) => one.id === target.id);
  if (!c) return [];
  const out: Costed[] = [];
  const name = combatantName(c, roster);
  // §268: it is no reaction, so having spent theirs does not stop it.
  const once = `${c.id}:Nothing Is Free`;
  if (want.free && hpNowIn(seen, roster, c) > 0 && !seen.encounter.usedOnce?.includes(once)) {
    out.push({
      id: 'nothing-is-free',
      label: 'Nothing Is Free, once a fight',
      pay: (r) => updateEncounter(r, { ...activeEncounter(r), usedOnce: [...(activeEncounter(r).usedOnce ?? []), once] }),
      does: () => ({ less: 'half', line: `${name} uses Nothing Is Free: half damage from this one.`, plain: `${name} uses Nothing Is Free.` }),
    });
  }
  if (!mayReact(seen, roster, c)) return out;
  // Shield has a word in it, on either side of the table.
  const silenced = !!c.at && silencedAt(seen.encounter, c.at);
  const shielded = (how: string) => () => ({
    ac: SHIELD_AC,
    lasts: true,
    line: `${name} casts Shield (${how}): +${SHIELD_AC} AC until their next turn.`,
    plain: `${name} casts Shield.`,
  });
  if (c.kind === 'monster') {
    const uses = want.shield && !silenced && shieldUses(view, c);
    if (uses) {
      out.push({
        id: 'shield',
        label: uses.left === Infinity ? 'Shield' : `Shield, ${uses.left} left`,
        does: shielded(uses.left === Infinity ? 'at will' : `${uses.left} left`),
        pay: (r) => {
          let enc = spendMonsterReaction(activeEncounter(r), c.id);
          if (uses.key) enc = spendMonsterUse(enc, c.id, uses.key);
          return updateEncounter(r, {
            ...enc,
            combatants: enc.combatants.map((one) => (one.id === c.id && one.kind === 'monster' ? { ...one, shield: true } : one)),
          });
        },
      });
    }
    return out;
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  const ctx = view.buildOf(c.rosterId);
  if (!entry || !ctx) return out;
  const change = (r: Roster, to: (play: PlayState) => PlayState) =>
    updatePlay(r, c.rosterId, to(r.entries.find((e) => e.id === c.rosterId)!.play));
  const shield = want.shield && spellsFor(ctx, 'reaction').find((s) => s.id === 'shield');
  const pay = shield && waysToPay(ctx, entry.play, shield)[0];
  if (shield && pay && !blocksOn(ctx, entry.play, shield, silenced).length) {
    out.push({
      id: 'shield',
      label: `Shield, ${paidWith(pay)}`,
      does: shielded(paidWith(pay)),
      pay: (r) => change(r, (play) => {
        const paid = payForCast(ctx, play, shield, pay).play;
        return { ...paid, turn: { ...paid.turn, shield: true } };
      }),
    });
  }
  const react = (r: Roster) => change(r, (play) => setTurnSlot(play, 'reaction', true));
  const levelOf = (id: string) => ctx.slices.find(({ klass }) => klass.id === id)?.entry.level ?? 0;
  if (want.dodge && levelOf('rogue') >= 5) {
    out.push({
      id: 'uncanny-dodge',
      label: 'Uncanny Dodge',
      pay: react,
      does: () => ({ less: 'half', line: `${name} uses Uncanny Dodge: half damage from this one.`, plain: `${name} uses Uncanny Dodge.` }),
    });
  }
  const psi = want.types?.length && hasFeature(seen, c, 'Still') ? poolLeft(seen, roster, c, 'psi-dice') : null;
  if (psi) {
    out.push({
      id: 'still',
      label: `Still, a psi die (${psi.left} left)`,
      pay: (r) => psi.spend(react(r)),
      does: (rng) => stilled(name, psi, null, rng),
    });
  }
  const old = rulesetOf(seen, c) === '2014';
  // §211: 5.2's Deflect Energy takes any kind of damage from 13th level.
  const monk = levelOf('monk');
  const deflects = old ? want.missile : want.types && (monk >= 13 || want.types.some((type) => SOLID.includes(type)));
  if (monk >= 3 && deflects) {
    const id = old ? 'deflect-missiles' : 'deflect-attacks';
    const label = old ? 'Deflect Missiles' : 'Deflect Attacks';
    out.push({
      id,
      label,
      pay: react,
      does: (rng) => {
        const die = rollDie(10, rng);
        const less = Math.max(0, die + ctx.mods.dex + monk);
        return {
          less,
          line: `${name} uses ${label}: ${less} less damage (d10 ${die}, Dex ${signed(ctx.mods.dex)}, monk ${monk}).`,
          plain: `${name} uses ${label}.`,
        };
      },
    });
  }
  const bonus = ctx.proficiency;
  if (ctx.featIds.has('defensive-duelist') && want.parried?.(bonus) &&
      ctx.attacks.some((a) => (a.proficient || !old) && a.weapon.properties.includes('finesse'))) {
    out.push({
      id: 'defensive-duelist',
      label: 'Defensive Duelist',
      // §211: 5.2 keeps the bonus up, so it is written down as a Shield is.
      pay: (r) => (old ? react(r) : change(react(r), (play) => ({ ...play, turn: { ...play.turn, duelist: true } }))),
      does: () => ({
        ac: bonus,
        line: `${name} uses Defensive Duelist: +${bonus} AC against ${old ? 'this one' : 'melee attacks until their next turn'}.`,
        plain: `${name} uses Defensive Duelist.`,
      }),
    });
  }
  return out;
}

/** SRD 5.1: "adds 2 to its AC against one melee attack that would hit it. To do
    so, the captain must see the attacker". 5.2 says the same of a hit. */
function parryOf(view: FightView, roster: Roster, target: Combatant): { ac: number; back?: string } | null {
  const desc = readyBlock(view, roster, target)?.reactions.find((a) => a.name === 'Parry' || a.name === 'Riposte')?.desc ?? '';
  const ac = Number(/adds (\d+) to its AC/.exec(desc)?.[1] ?? 0);
  // §247: 5.2's pirate captain swings back when it works.
  const back = /On a miss, .*? makes one (.+?) attack/.exec(desc)?.[1];
  return ac ? { ac, ...(back ? { back } : {}) } : null;
}

/** The stat block of a monster with a reaction to spend. */
function readyBlock(view: FightView, roster: Roster, target: Combatant) {
  const c = activeEncounter(roster).combatants.find((one) => one.id === target.id);
  if (c?.kind !== 'monster' || noReactionYet(view, c) || c.reactionSpent || c.hp <= 0 || c.conditions.some((id) => CANNOT_REACT.includes(id))) return undefined;
  return view.monsterById(c.monsterId);
}

export interface Landed extends Blow {
  /** What it had to beat, and whether it was a natural 20, which nothing turns. */
  ac: number;
  crit: boolean;
  melee: boolean;
  /** Whether the target can see who swung. */
  seen: boolean;
  /** §211: a spell attack, and the kinds of damage it would do. None, for a web (§209). */
  spell: boolean;
  types: string[];
  /** §268: the combatant who swung. */
  from?: string;
}

export interface Answer {
  roster: Roster;
  /** On top of the armour class: for this blow, or for all of them till their turn. */
  ac?: number;
  lasts?: boolean;
  /** §211: what comes off the whole blow's damage, before resistances. */
  less?: number | 'half';
  /** §268: nobody caught it, so there is nothing to throw back. */
  aid?: true;
  /** §247: what it swings if that made the blow miss. */
  back?: string;
  /** For the log, which the DM reads. */
  line: string;
  /** For the phones, which are not told what a monster has left. */
  plain: string;
}

/**
 * What the target does about it, already paid for. Null when nothing, or when
 * nothing they have would help: a Shield that leaves the blow landing is not
 * offered, so a slot is never spent on finding that out.
 */
export function answerTo(
  view: FightView,
  roster: Roster,
  target: Combatant,
  blow: Landed,
  { react }: ReactContext,
  rng: Rng,
): Answer | null {
  const name = combatantName(target, roster);
  const turns = (bonus: number) => !blow.crit && blow.total! < blow.ac + bonus;
  const spent = () => updateEncounter(roster, spendMonsterReaction(activeEncounter(roster), target.id));
  const parry = blow.melee && blow.seen ? parryOf(view, roster, target) : null;
  if (parry && turns(parry.ac)) {
    return {
      roster: spent(),
      ...parry,
      line: `${name} parries: +${parry.ac} AC against this one.`,
      plain: `${name} parries.`,
    };
  }
  // §247: 5.2's stone giant, which costs it nothing it would save either.
  // It has to be recharged first, on a 5 or a 6.
  const hands = !blow.melee && blow.types.some((type) => SOLID.includes(type))
    ? readyBlock(view, roster, target)?.reactions.find((r) => deflectOf(r.desc)) : undefined;
  const up = hands && activeEncounter(roster).combatants.find((one) => one.id === target.id);
  const catches = hands && up?.kind === 'monster' && rechargeReady(up, hands.name) && deflectOf(hands.desc);
  const dice = catches && parseNotation(catches.less);
  if (hands && catches && dice) {
    const less = rollNotation(dice, rng).total;
    const paid = spent();
    return {
      roster: updateEncounter(paid, setMonsterRecharge(activeEncounter(paid), target.id, hands.name, false)), less,
      line: `${name} deflects it: ${less} less damage (${catches.less}).`,
      plain: `${name} deflects it.`,
    };
  }
  if (!react) return null;
  const choices = costed(view, roster, target, {
    shield: turns(SHIELD_AC),
    dodge: blow.seen && !!blow.types.length,
    parried: blow.melee ? turns : undefined,
    missile: !blow.melee && !blow.spell && !!blow.types.length,
    types: blow.types,
    free: !!blow.from && !!blow.types.length &&
      answers({ ...view, roster, encounter: activeEncounter(roster) }, target, blow.from, 'reckoning', 'Nothing Is Free'),
  });
  const took = choose(react, target, { by: blow.by, label: blow.label, total: blow.total }, choices);
  return took ? { roster: took.pay(roster), ...took.does(rng) } : null;
}

/** Shield against Magic Missile, which hits without a roll. */
export function shieldFrom(view: FightView, roster: Roster, target: Combatant, by: string | undefined, { react }: ReactContext): Roster | null {
  if (!react) return null;
  const choices = costed(view, roster, target, { shield: true, dodge: false });
  return choose(react, target, { by, label: 'Magic Missile' }, choices)?.pay(roster) ?? null;
}

function choose(react: React, target: Combatant, blow: Blow, choices: Costed[]): Costed | undefined {
  if (!choices.length) return undefined;
  const said = react(target, blow, choices.map(({ id, label }) => ({ id, label })));
  return choices.find((c) => c.id === said);
}
