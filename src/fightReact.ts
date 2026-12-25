import { CANNOT_REACT } from './engine/reactions';
import { castersOf } from './monsterSpells';
import { usesLeft, spendMonsterReaction, spendMonsterUse } from './monsterInstance';
import { blocksOn, payForCast, spellsFor, waysToPay } from './casting';
import type { Payment } from './casting';
import { setTurnSlot } from './play';
import type { PlayState } from './play';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { Combatant } from './encounter';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowIn, noReactionYet, reactionSpentOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { silencedAt } from './fightSight';

/**
 * §204: what somebody can do about a blow that has just landed on them.
 *
 * Shield and Uncanny Dodge are asked about, because each costs something its
 * owner may be saving. Parry costs a monster the reaction and nothing else, so
 * it takes itself, as a monster's opportunity attack does.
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

type Pay = (roster: Roster) => Roster;
interface Costed extends Choice {
  pay: Pay;
}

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
function costed(view: FightView, roster: Roster, target: Combatant, want: { shield: boolean; dodge: boolean }): Costed[] {
  const seen = { ...view, roster, encounter: activeEncounter(roster) };
  const c = seen.encounter.combatants.find((one) => one.id === target.id);
  if (!c || noReactionYet(seen, c) || reactionSpentOf(seen, c) || hpNowIn(view, roster, c) <= 0) return [];
  const conditions = conditionsOf(seen, c);
  if (conditions.some((id) => CANNOT_REACT.includes(id))) return [];
  // Shield has a word in it, on either side of the table.
  const silenced = !!c.at && silencedAt(seen.encounter, c.at);
  const out: Costed[] = [];
  if (c.kind === 'monster') {
    const uses = want.shield && !silenced && shieldUses(view, c);
    if (uses) {
      out.push({
        id: 'shield',
        label: uses.left === Infinity ? 'Shield' : `Shield, ${uses.left} left`,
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
      pay: (r) => change(r, (play) => {
        const paid = payForCast(ctx, play, shield, pay).play;
        return { ...paid, turn: { ...paid.turn, shield: true } };
      }),
    });
  }
  const rogue = ctx.slices.find(({ klass }) => klass.id === 'rogue')?.entry.level ?? 0;
  if (want.dodge && rogue >= 5) {
    out.push({
      id: 'uncanny-dodge',
      label: 'Uncanny Dodge',
      pay: (r) => change(r, (play) => setTurnSlot(play, 'reaction', true)),
    });
  }
  return out;
}

/** SRD 5.1: "adds 2 to its AC against one melee attack that would hit it. To do
    so, the captain must see the attacker". 5.2 says the same of a hit. */
function parryOf(view: FightView, roster: Roster, target: Combatant): number {
  const c = activeEncounter(roster).combatants.find((one) => one.id === target.id);
  if (c?.kind !== 'monster' || noReactionYet(view, c) || c.reactionSpent || c.hp <= 0 || c.conditions.some((id) => CANNOT_REACT.includes(id))) return 0;
  const parry = view.monsterById(c.monsterId)?.reactions.find((a) => a.name === 'Parry');
  return Number(/adds (\d+) to its AC/.exec(parry?.desc ?? '')?.[1] ?? 0);
}

export interface Landed extends Blow {
  /** What it had to beat, and whether it was a natural 20, which nothing turns. */
  ac: number;
  crit: boolean;
  melee: boolean;
  /** Whether the target can see who swung. */
  seen: boolean;
  /** §209: a web, with no damage in it to halve. */
  harmless?: true;
}

export interface Answer {
  roster: Roster;
  /** On top of the armour class: for this blow, or for all of them till their turn. */
  ac: number;
  lasts: boolean;
  halves: boolean;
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
): Answer | null {
  const name = combatantName(target, roster);
  const turns = (bonus: number) => !blow.crit && blow.total! < blow.ac + bonus;
  const parry = blow.melee && blow.seen ? parryOf(view, roster, target) : 0;
  if (parry && turns(parry)) {
    return {
      roster: updateEncounter(roster, spendMonsterReaction(activeEncounter(roster), target.id)),
      ac: parry, lasts: false, halves: false,
      line: `${name} parries: +${parry} AC against this one.`,
      plain: `${name} parries.`,
    };
  }
  if (!react) return null;
  const choices = costed(view, roster, target, { shield: turns(SHIELD_AC), dodge: blow.seen && !blow.harmless });
  const took = choose(react, target, { by: blow.by, label: blow.label, total: blow.total }, choices);
  if (!took) return null;
  const shield = took.id === 'shield';
  return {
    roster: took.pay(roster),
    ac: shield ? SHIELD_AC : 0,
    lasts: shield,
    halves: !shield,
    line: shield
      ? `${name} casts Shield (${took.label.replace(/^Shield(, )?/, '') || 'at will'}): +${SHIELD_AC} AC until their next turn.`
      : `${name} uses Uncanny Dodge: half damage from this one.`,
    plain: shield ? `${name} casts Shield.` : `${name} uses Uncanny Dodge.`,
  };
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
