import { answers, besides, hasFeature, namersOf } from './callFacts';
import { noteDice } from './fightDice';
import type { Combatant } from './encounter';
import { activeEncounter } from './storage';
import type { Roster } from './storage';
import { concentrationAdvantageOf } from './engine/concentration';
import { concentrationDc } from './play';
import type { Ability } from './types';
import { rollD20 } from './engine/dice';
import type { D20Mode, Rng } from './engine/dice';
import { INCAPACITATING } from './data/conditions';
import { exhaustionEffect } from './engine/exhaustion';
import { COVER_AC } from './engine/sight';
import type { Cover } from './engine/sight';
import { grantsUnder, sideOf } from './zones';
import { conditionsOf, exhaustionOf, hpNowIn, ragingAs, rulesetOf, sanctuariesOver, saveBonusFor, stanceOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { rollSwings, swingsOn } from './fightSwings';
import type { Swing } from './fightSwings';

/**
 * §166: a saving throw, asked once.
 *
 * Three places rolled one - ground that bites, the DM's group save, and now a
 * spell - and each added up the bonus and threw a straight die. So a stunned
 * ogre dodged Fireballs, and Magic Resistance was a line of prose on
 * thirty-odd stat blocks that no roll had ever read. This is the one place
 * that knows what stands behind a save, the way `advantage.ts` is for attacks.
 *
 * Cover is handed in rather than measured, because it needs to know where the
 * effect came from. A spell can say. Ground you are standing in has no far
 * side to hide behind, and a group save was never told.
 */

/** What is being saved against, as far as the caller knows. */
export interface SaveAsk {
  /** Whether a spell asks for it, which is what Magic Resistance answers. */
  spell: boolean;
  /** What stands between them and where it came from. */
  cover?: Cover;
  /** §269: it gives cover no benefit, so the druid's trees are none either. */
  pastCover?: boolean;
  /** The conditions at stake, for whoever is hard to frighten or to charm. */
  against?: string[];
  /** Something about this one casting that tilts it, named for the log. */
  up?: string;
  down?: string;
  /** §253: whose doing it is, for whoever is ready for them. */
  by?: string;
}

export interface SaveOdds {
  bonus: number;
  mode: D20Mode;
  /** It fails without a roll: nobody dodges while paralyzed. */
  fails: boolean;
  /** What tilted it, for the log. Empty for a plain roll. */
  notes: string[];
  /**
   * Evasion answers this one: nothing on a passed Dexterity save for half, and
   * half on a failed one. Never while helpless - an unconscious Rogue is not
   * evading anything - and in 2024 not while incapacitated at all.
   */
  evasion: boolean;
  /** §258: the save they roll, where they had the choice of two. */
  as?: Ability;
  /** §249: the d4s of Bless and Bane, rolled with it. */
  swings?: Swing[];
  /** Whose it is, so their dice can be shown (§226). */
  who?: string;
}

const HELPLESS = ['paralyzed', 'petrified', 'stunned', 'unconscious'];

/** Every trait on them, from the stat block or from the species. */
const traitsOf = (view: FightView, c: Combatant): { name: string; text: string }[] =>
  c.kind === 'monster'
    ? (view.monsterById(c.monsterId)?.traits ?? []).map((t) => ({ name: t.name, text: t.desc }))
    : (view.buildOf(c.rosterId)?.race.traits ?? []);

/**
 * Traits that name the condition they resist, read from their own words:
 * Brave, Fey Ancestry, a hydra's Multiple Heads. The species list writes it
 * short, "Advantage vs charm", and "poison" is how the books say it when they
 * mean being poisoned, so three of them are looked for by their stems.
 */
const STEMS: Record<string, string> = { charmed: 'charm', frightened: 'frighten', poisoned: 'poison' };

function steadyAgainst(traits: { name: string; text: string }[], conditions: string[]): string | undefined {
  return traits.find(({ text }) => {
    const [, what] = /(?<!dis)advantage (?:on sav(?:es|ing throws) )?(?:against|vs) ([^.]*)/i.exec(text) ?? [];
    return what && conditions.some((id) => what.toLowerCase().includes(STEMS[id] ?? id));
  })?.name;
}

function hasEvasion(view: FightView, c: Combatant): boolean {
  if (c.kind === 'monster') return traitsOf(view, c).some((t) => t.name === 'Evasion');
  return (view.buildOf(c.rosterId)?.features ?? []).some((f) => f.name === 'Evasion');
}

/** §230: whatever has cursed or gripped them out of this kind of save, by name. */
export const badSaveOn = (roster: Roster, c: Combatant, ability: Ability): string | undefined =>
  activeEncounter(roster).afflictions?.find((a) => a.on === c.id && a.badSaves?.includes(ability))?.label;

/** Null when there is no record to roll from, as `saveBonusFor` has it. */
export function saveOddsFor(
  view: FightView,
  roster: Roster,
  c: Combatant,
  ability: Ability,
  { spell, cover: from = 'none', pastCover, against = [], up: helps, down: hinders, by }: SaveAsk,
): SaveOdds | null {
  const base = saveBonusFor(view, c, ability);
  if (base === null) return null;

  const cover = from === 'none' && !pastCover && sanctuariesOver({ ...view, encounter: activeEncounter(roster) }, c).length ? 'half' : from;
  const conditions = conditionsOf(view, c);
  const traits = traitsOf(view, c);
  const tired = exhaustionEffect(exhaustionOf(view, c), rulesetOf(view, c));
  const physical = ability === 'str' || ability === 'dex';
  // Somebody at 0 hit points is unconscious whether or not anyone ticked it.
  const helpless =
    HELPLESS.find((id) => conditions.includes(id)) ??
    (hpNowIn(view, roster, c) <= 0 ? 'unconscious' : undefined);

  const up: string[] = [];
  const down: string[] = [];
  if (spell && traits.some((t) => /^(Greater )?Magic Resistance/.test(t.name))) up.push('Magic Resistance');
  // 2014's works against magic alone; 2024's against everything.
  const cunning = traits.find((t) => /^Gnom(e|ish) Cunning/.test(t.name))?.name;
  if (cunning && !physical && ability !== 'con' && (spell || cunning.startsWith('Gnomish'))) up.push(cunning);
  const steady = steadyAgainst(traits, against);
  if (steady) up.push(steady);
  // §266.
  const scared = against.includes('frightened');
  if ((scared || against.includes('charmed')) && hasFeature(view, c, 'Shielded Mind')) up.push('Shielded Mind');
  if (against.some((id) => ['moved', 'prone', 'restrained'].includes(id)) && hasFeature(view, c, 'Unmoved')) up.push('Unmoved');
  // Of two Marshals, the better one. It does not add up.
  const presence = scared && c.kind === 'character' && !conditions.includes('blinded')
    ? Math.max(0, ...besides(view, c, 'Presence', 30).map((m) => view.buildOf(m.rosterId)!.mods.cha)) : 0;
  if (helps) up.push(helps);
  if (hinders) down.push(hinders);
  if (against.some((id) => ['frightened', 'restrained', 'prone'].includes(id)) && namersOf(view, c.id, 'quarry', 'Exhaust the Prey').length) {
    down.push('Exhaust the Prey');
  }
  const ready = by && answers(view, c, by, 'quarry', 'Anticipate') && c.kind === 'character' ? view.buildOf(c.rosterId)!.mods.wis : 0;
  if (ability === 'str' && ragingAs(view, c)) up.push('Rage');
  if (ability === 'dex' && stanceOf(view, c) === 'dodge' && !helpless) up.push('dodging');
  if (ability === 'dex' && activeEncounter(roster).afflictions?.some((a) => a.on === c.id && a.hasted === true)) up.push('Haste');
  if (ability === 'dex' && conditions.includes('restrained')) down.push('restrained');
  const cursed = badSaveOn(roster, c, ability);
  if (cursed) down.push(cursed);
  if (tired.disadvantage) down.push('exhausted');

  const mode: D20Mode =
    up.length && !down.length ? 'advantage' : down.length && !up.length ? 'disadvantage' : 'normal';
  const fails = physical && helpless !== undefined;
  const sheltered = ability === 'dex' ? COVER_AC[cover] : 0;
  const swings = swingsOn(activeEncounter(roster), c.id);
  return {
    who: c.id,
    ...(swings.length && !fails ? { swings } : {}),
    bonus:
      base + grantsUnder(activeEncounter(roster).zones, c.at, sideOf(c.kind)).saves - tired.d20Penalty + sheltered + ready + presence,
    mode,
    fails,
    notes: fails
      ? [helpless!]
      : [
          ...(up.length ? [`advantage: ${up.join(', ')}`] : []),
          ...(down.length ? [`disadvantage: ${down.join(', ')}`] : []),
          ...(ready ? [`Anticipate ${ready > 0 ? '+' : ''}${ready}`] : []),
          ...(presence ? [`Presence +${presence}`] : []),
          ...(sheltered ? [`${cover} cover +${sheltered}`] : []),
        ],
    evasion:
      ability === 'dex' &&
      !fails &&
      !(rulesetOf(view, c) === '2024' && conditions.some((id) => INCAPACITATING.includes(id))) &&
      hasEvasion(view, c),
  };
}

export interface SaveResult {
  /** Null when it failed without a roll. */
  total: number | null;
  pass: boolean;
  /** `DEX save 12 vs DC 15: FAIL`, with what tilted it. */
  text: string;
}

const because = (notes: string[]) => (notes.length ? ` (${notes.join('; ')})` : '');

function thrown(odds: Pick<SaveOdds, 'who' | 'bonus' | 'mode' | 'swings'>, name: string, rng: Rng) {
  const d20 = rollD20(odds.bonus, odds.mode, rng);
  noteDice(odds.who, name, d20);
  const swing = rollSwings(odds.swings ?? [], odds.who, name, rng);
  return { total: d20.total + swing.total, notes: swing.notes };
}

export function rollSave(odds: SaveOdds, ability: Ability, dc: number, rng: Rng): SaveResult {
  const name = `${ability.toUpperCase()} save`;
  if (odds.fails) return { total: null, pass: false, text: `${name} vs DC ${dc}${because(odds.notes)}: FAIL` };
  const { total, notes } = thrown(odds, name, rng);
  const why = because([...odds.notes, ...notes]);
  const pass = total >= dc;
  return { total, pass, text: `${name} ${total} vs DC ${dc}${why}: ${pass ? 'pass' : 'FAIL'}` };
}

export function rollConcentration(
  view: FightView,
  roster: Roster,
  target: Combatant,
  damage: number,
  spell: string,
  rng: Rng,
): { held: boolean; text: string } {
  const ctx = target.kind === 'character' ? view.buildOf(target.rosterId) : undefined;
  const up = ctx && concentrationAdvantageOf(ctx);
  const odds = saveOddsFor({ ...view, roster }, roster, target, 'con', { spell: false, up });
  const dc = concentrationDc(damage);
  const { total: roll, notes } = thrown(odds ?? { who: target.id, bonus: 0, mode: 'normal' }, 'CON save', rng);
  const held = roll >= dc;
  const why = because([...(odds?.notes ?? []), ...notes]);
  return { held, text: `CON save ${roll} vs DC ${dc}${why} to hold ${spell}: ${held ? 'holds' : 'LOST'}.` };
}

/** How likely they are to fail, for the number under the crosshair. */
export function failChanceOf(odds: SaveOdds, dc: number): number {
  if (odds.fails) return 1;
  const [swing, ...swings] = odds.swings ?? [];
  if (swing) {
    return [1, 2, 3, 4].reduce((sum, n) => sum + failChanceOf({ ...odds, swings, bonus: odds.bonus + swing.sign * n }, dc), 0) / 4;
  }
  const fail = Math.min(1, Math.max(0, (dc - odds.bonus - 1) / 20));
  if (odds.mode === 'advantage') return fail * fail;
  return odds.mode === 'disadvantage' ? 1 - (1 - fail) * (1 - fail) : fail;
}

/** How much of the damage gets through, once the save is known. */
export function shareTaken(evasion: boolean, pass: boolean, half: boolean): 0 | 0.5 | 1 {
  if (!half) return pass ? 0 : 1;
  if (evasion) return pass ? 0 : 0.5;
  return pass ? 0.5 : 1;
}
