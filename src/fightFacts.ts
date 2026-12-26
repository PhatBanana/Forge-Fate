import { LAND_RESISTANCE, land2024Of, landDruidLevel } from './data/landSpells';
import { GRAPPLED } from './engine/grapple';
import { monsterMod } from './data/monsters';
import type { Monster } from './data/monsters';
import { distanceBetween } from './encounter';
import type { Combatant, EncounterState } from './encounter';
import type { Roster } from './storage';
import { saveBonusOf } from './engine/character';
import type { BuildContext } from './engine/character';
import type { Defences } from './engine/defences';
import { hitPointsOf } from './hitPoints';
import type { MaxHpOf } from './hitPoints';
import type { Ruleset } from './types';
import { inZone } from './zones';
import { RAGE_RESISTS, isRaging } from './rage';
import { primalModifier } from './engine/proficiency';
import { resourceLeft } from './play';
import type { PlayState } from './play';
import { resourcesOf } from './sheet';

/**
 * §110: what is true of one combatant right now.
 *
 * Twelve questions the fight asks constantly - what conditions are on
 * them, who put them there, how big they are, who has hold of them, what
 * they notice without looking, how exhausted they are, which edition
 * they play under, what they resist, whether they are dodging, whether
 * their reaction is gone, what a skill is worth to them. Every one of
 * them answers from **whichever store owns the fact**, which is the same
 * two-store rule §106 named: a monster carries its truth on the
 * combatant because it exists only for this fight, a character's lives
 * on the roster because they outlive it.
 *
 * These were twelve closures inside the battle screen. They are pure -
 * no state is written by any of them - and they depended on no other
 * helper in that file, which is why they are the first step of ROADMAP
 * §9 and the proof that the `FightView` shape carries.
 */

/**
 * The read-side of a fight, bundled so a rules module learns one thing
 * rather than four. `buildOf` is a function rather than a map because
 * deriving a character is expensive and the caller already memoises it
 * per render; this module never asks twice for the same one.
 */
export interface FightView {
  encounter: EncounterState;
  roster: Roster;
  /** The stat block behind a monster combatant. */
  monsterById: (id: string) => Monster | undefined;
  /** The derived character behind a character combatant. */
  buildOf: (rosterId: string) => BuildContext | undefined;
  /** The table's edition - what a monster is played under (§60). */
  ruleset: Ruleset;
}

/** §201: Retching spends the action without stopping a creature's movement. */
export function losesActionInZone(view: FightView, id: string) {
  const effects = view.encounter.afflictions?.filter((a) => a.on === id && a.noAction);
  return effects?.some((a) => a.noAction === 'both') ? 'both' : effects?.length ? 'action' : undefined;
}

const playOf = (view: FightView, rosterId: string) =>
  view.roster.entries.find((e) => e.id === rosterId)?.play;

/** Conditions on them, from whichever store owns the list. */
export const conditionsOf = (view: FightView, c: Combatant): string[] =>
  c.kind === 'monster' ? c.conditions : (playOf(view, c.rosterId)?.conditions ?? []);

/** And who caused them, for the conditions that turn on it. */
export const sourcesOf = (view: FightView, c: Combatant): Record<string, string> =>
  (c.kind === 'monster' ? c.conditionSources : playOf(view, c.rosterId)?.conditionSources) ?? {};

/**
 * A creature's size, for the rules that compare two of them. A
 * character's comes off their species - a halfling is Small, and Small
 * cannot grapple Large - rather than a flat 'Medium' that made every
 * party mid-sized.
 */
export const sizeOf = (view: FightView, c: Combatant): string =>
  c.kind === 'monster'
    ? (c.size ?? view.monsterById(c.monsterId)?.size ?? 'Medium')
    : (view.buildOf(c.rosterId)?.race.size ?? 'Medium');

/**
 * The two ends of a grapple, read off the condition and its source.
 *
 * No new store: a hold IS the grappled condition plus the source field
 * conditions grew in §27.2. That is what makes it survive a refresh, an
 * undo and a save without a line of migration.
 */
export function grapplerOf(view: FightView, c: Combatant): Combatant | undefined {
  if (!conditionsOf(view, c).includes(GRAPPLED)) return undefined;
  const by = sourcesOf(view, c)[GRAPPLED];
  return by ? view.encounter.combatants.find((x) => x.id === by) : undefined;
}

/** §239: whose stomach they are in. */
export const swallowerOf = (view: Pick<FightView, 'encounter'>, id: string): string | undefined =>
  view.encounter.afflictions?.find((a) => a.within && a.on === id)?.by;

/**
 * §239: whether a stomach wall stands between the two, which is total cover.
 * It goes both ways, but for whoever is in there cutting at whoever they are in.
 */
export function sealedOff(view: Pick<FightView, 'encounter'>, from: string, to: string): boolean {
  if (from === to) return false;
  const inside = swallowerOf(view, from);
  return inside !== swallowerOf(view, to) && inside !== to;
}

/** Whoever this one has hold of, if anybody. */
export const heldBy = (view: FightView, c: Combatant): Combatant | undefined =>
  view.encounter.combatants.find(
    (x) =>
      x.id !== c.id &&
      conditionsOf(view, x).includes(GRAPPLED) &&
      sourcesOf(view, x)[GRAPPLED] === c.id,
  );

/**
 * What somebody notices without looking, from whichever side owns it.
 *
 * The stat block states it; a character's is derived. Ten is the floor
 * for a monster with neither, which is a plain unmodified passive - the
 * honest default rather than a zero that would make every ambush work.
 */
export function passivePerceptionOf(view: FightView, c: Combatant): number {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    return monster?.passivePerception ?? (monster ? 10 + monsterMod(monster.scores.wis) : 10);
  }
  return view.buildOf(c.rosterId)?.proficiencies.passivePerception ?? 10;
}

/** Exhaustion, which only a character carries - a stat block has no
    track for it, so a monster reads as rested. */
export const exhaustionOf = (view: FightView, c: Combatant): number =>
  c.kind === 'character' ? (playOf(view, c.rosterId)?.exhaustion ?? 0) : 0;

/**
 * Which edition this combatant is played under. Exhaustion is the first
 * rule where the two disagree *in play* rather than at build time, so
 * the fight has to ask.
 *
 * §60 changed what a *monster* answers. It used to be a flat `'2014'`,
 * on the reasoning that a monster has no edition of its own - true, and
 * the wrong conclusion. A table runs one edition; the DM who built a
 * 2024 party is running 2024, and their monsters were reading the 2014
 * exhaustion ladder. So a monster reads the table's edition.
 */
export const rulesetOf = (view: FightView, c: Combatant): Ruleset =>
  (c.kind === 'character'
    ? view.roster.entries.find((e) => e.id === c.rosterId)?.build.ruleset
    : view.ruleset) ?? '2014';

/** §183: the character behind this one, while they are raging. */
export function ragingAs(view: FightView, c: Combatant): BuildContext | null {
  if (c.kind !== 'character') return null;
  const play = playOf(view, c.rosterId);
  const ctx = play?.rage && view.buildOf(c.rosterId);
  return ctx && isRaging(ctx, play) ? ctx : null;
}

/** What a skill is worth to them: the stat block's number, or the
    derived one, falling back to a raw ability modifier. `up` is Rage's
    advantage, on the ones that are Strength checks. */
export function skillFor(
  view: FightView,
  c: Combatant,
  skill: string,
  fallback: 'str' | 'dex' | 'wis',
): { bonus: number; up: boolean } {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    if (!monster) return { bonus: 0, up: false };
    return { bonus: monster.skills?.[skill] ?? monsterMod(monster.scores[fallback]), up: false };
  }
  const ctx = view.buildOf(c.rosterId);
  if (!ctx) return { bonus: 0, up: false };
  const line = ctx.proficiencies.skills.find((s) => s.skill === skill);
  const raging = !!ragingAs(view, c);
  // Primal Knowledge makes a Strength check of a few that are not.
  const primal = raging && line ? primalModifier(line, ctx) : null;
  // §208: 2024's Remarkable Athlete. 2014's has the name and not the advantage.
  const athlete = skill === 'athletics' && ctx.build.ruleset === '2024' && ctx.features.some((f) => f.name === 'Remarkable Athlete');
  return {
    bonus: primal ?? line?.modifier ?? ctx.mods[fallback],
    up: athlete || (raging && (primal !== null || (line?.ability ?? fallback) === 'str')),
  };
}

/**
 * Disengage or Dodge, from whichever store holds it. Both trays have
 * offered both actions since the command menu existed and neither ever
 * wrote anything down, which made Disengage an action spent on a rule
 * nothing enforced.
 */
export const stanceOf = (view: FightView, c: Combatant): 'disengage' | 'dodge' | 'ready' | undefined =>
  c.kind === 'monster' ? c.stance : playOf(view, c.rosterId)?.turn.stance;

/** §176: whether they slip away unanswered, whatever else they are doing. */
export const isDisengaged = (view: FightView, c: Combatant): boolean =>
  stanceOf(view, c) === 'disengage' || (c.kind === 'character' && !!playOf(view, c.rosterId)?.turn.disengaged);

/** §213: the worst under each name, since a spell does not stack with itself, and the names summed. */
const penaltyOn = (view: FightView, id: string, of: 'acPenalty' | 'dexPenalty' | 'acBonus'): number => {
  const worst = new Map<string, number>();
  for (const a of view.encounter.afflictions ?? []) {
    if (a.on === id && a[of]) worst.set(a.label, Math.max(worst.get(a.label) ?? 0, a[of]!));
  }
  return [...worst.values()].reduce((sum, n) => sum + n, 0);
};
export const acPenaltyOn = (view: FightView, id: string): number => penaltyOn(view, id, 'acPenalty');
export const acBonusOn = (view: FightView, id: string): number => penaltyOn(view, id, 'acBonus');

/** §249: outlined by Faerie Fire, so nothing is gained by being invisible. */
export const isLit = (view: FightView, id: string): boolean => !!view.encounter.afflictions?.some((a) => a.on === id && a.lit);

/** §249: 13 and Dexterity instead of whatever going without armor gave them, if that is better. */
function mageArmored(view: FightView, c: Combatant, ac: number): number {
  const base = Math.max(0, ...(view.encounter.afflictions ?? []).map((a) => (a.on === c.id ? a.acBase ?? 0 : 0)));
  if (!base) return ac;
  if (c.kind === 'monster') return Math.max(ac, base + monsterMod(view.monsterById(c.monsterId)?.scores.dex ?? 10));
  const built = view.buildOf(c.rosterId)?.ac;
  if (built?.category !== 'none') return ac;
  // The lines run base, Dexterity, then a second ability if the class adds one.
  const [bare, , extra] = built.lines;
  const second = extra && /^[A-Z]{3} modifier$/.test(extra.label) ? extra.value : 0;
  return ac + Math.max(0, base - bare.value - second);
}

/** The armour class they brought, before anything that comes and goes but Mage Armor. */
export const baseAcOf = (view: FightView, c: Combatant): number | undefined => {
  const ac = c.kind === 'monster' ? view.monsterById(c.monsterId)?.ac : view.buildOf(c.rosterId)?.ac.total;
  return ac === undefined ? undefined : mageArmored(view, c, ac);
};

/** Armour class as it stands, §204's Shield and §213's penalties included. */
export const acOf = (view: FightView, c: Combatant): number | undefined => {
  const ac = baseAcOf(view, c);
  const shield = c.kind === 'monster' ? c.shield : playOf(view, c.rosterId)?.turn.shield;
  return ac === undefined ? undefined : ac + (shield ? 5 : 0) + acBonusOn(view, c.id) - acPenaltyOn(view, c.id) + shieldwallOf(view, c);
};

/**
 * §266: a Marshal's Shieldwall, for the Marshal and for whoever is beside them.
 * Two Marshals side by side have the better of the two and not both.
 */
export function shieldwallOf(view: FightView, c: Combatant): number {
  if (c.kind !== 'character' || !c.at) return 0;
  const worth = (o: Combatant) => {
    const ctx = o.kind === 'character' ? view.buildOf(o.rosterId) : undefined;
    if (!ctx?.features.some((f) => f.name === 'Shieldwall')) return 0;
    return (ctx.slices.find((s) => s.klass.id === 'marshal')?.entry.level ?? 0) >= 10 ? 2 : 1;
  };
  const own = worth(c);
  return view.encounter.combatants.reduce((best, o) => {
    if (o.kind !== 'character' || o.id === c.id || !o.at || distanceBetween(o.at, c.at!) > 5) return best;
    const now = Math.max(own, worth(o));
    return now > best && hpNowOf(view, o) > 0 ? now : best;
  }, 0);
}

/** §266: whether an Adept has a psi die left. */
export function psiLeft(ctx: BuildContext, play: PlayState | undefined): boolean {
  const pool = play && resourcesOf(ctx).find((r) => r.resource.id === 'psi-dice');
  return !!pool && resourceLeft(play, pool.key, pool.max) > 0;
}

/** Whether their one reaction is already gone. */
export const reactionSpentOf = (view: FightView, c: Combatant): boolean =>
  c.kind === 'monster' ? !!c.reactionSpent : !!playOf(view, c.rosterId)?.turn.reaction;

/** SRD 5.1: surprised, "you can't take a reaction until that turn ends". §213: or something says they can't. */
export const noReactionYet = (view: FightView, c: Combatant): boolean =>
  (!!c.surprised && rulesetOf(view, c) === '2014') || !!view.encounter.afflictions?.some((a) => a.on === c.id && a.noReactions);

export function hasNaturesWard(view: FightView, c: Combatant): boolean {
  const ctx = c.kind === 'character' ? view.buildOf(c.rosterId) : undefined;
  return !!ctx && landDruidLevel(ctx.slices, ctx.build.ruleset) >= 10;
}

/** §269: the druids whose Nature's Sanctuary this one is in, on their own side. */
export function sanctuariesOver(view: FightView, c: Combatant): Combatant[] {
  const { zones, combatants } = view.encounter;
  if (!c.at || !zones?.some((z) => z.sanctuary)) return [];
  const by = new Set(zones.filter((z) => z.sanctuary && inZone(z, c.at!)).map((z) => z.sanctuary!.by));
  return combatants.filter((druid) => by.has(druid.id) && druid.kind === c.kind);
}

/** What they resist, ignore or take double from. */
export function defencesOf(view: FightView, c: Combatant): Defences {
  if (c.kind !== 'monster') {
    const ctx = view.buildOf(c.rosterId);
    // §253: a Reckoner of Ash's Cinder Step, and a Poisoner's Immune.
    const has = (name: string) => ctx?.features.some((f) => f.name === name);
    const rage: Defences = {
      ...(ragingAs(view, c) ? RAGE_RESISTS : {}),
      ...(has('Immune') ? { immune: ['poison'] } : {}),
    };
    if (has('Cinder Step')) rage.resist = [...(rage.resist ?? []), 'fire'];
    // §266: only while there is a psi die left.
    if (ctx && has('Held Together') && psiLeft(ctx, playOf(view, c.rosterId))) rage.resist = [...(rage.resist ?? []), 'psychic', 'force'];
    // §269: "your allies gain the current Resistance of your Nature's Ward".
    for (const druid of sanctuariesOver(view, c)) {
      if (druid.id === c.id || druid.kind !== 'character') continue;
      rage.resist = [...(rage.resist ?? []), LAND_RESISTANCE[land2024Of(playOf(view, druid.rosterId)?.landCircle)]];
    }
    if (!ctx || landDruidLevel(ctx.slices, ctx.build.ruleset) < 10) return rage;
    if (ctx.build.ruleset === '2014') return { ...rage, immune: ['poison'] };
    const land = land2024Of(playOf(view, c.rosterId)?.landCircle);
    return { ...rage, resist: [...(rage.resist ?? []), LAND_RESISTANCE[land]] };
  }
  const monster = view.monsterById(c.monsterId);
  return monster
    ? { resist: monster.resist, immune: monster.immune, vulnerable: monster.vulnerable }
    : {};
}

/**
 * What they add to a saving throw, from whichever side owns it - the
 * stat block's number, or proficiency and items off the derived build.
 * Null where the record is missing entirely, which the callers read as
 * "this one does not roll" rather than as a zero.
 */
export function saveBonusFor(
  view: FightView,
  c: Combatant,
  ability: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha',
): number | null {
  const slowed = ability === 'dex' ? penaltyOn(view, c.id, 'dexPenalty') : 0;
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    if (!monster) return null;
    return (monster.saves[ability] ?? monsterMod(monster.scores[ability])) - slowed;
  }
  const ctx = view.buildOf(c.rosterId);
  if (!ctx) return null;
  // §128: the character half of this is a build fact, and it is answered
  // where the build lives - the sheet and the play card ask the same one.
  return saveBonusOf(ctx, ability) - slowed;
}

/**
 * A character's hit point maximum, in the shape `hitPointsOf` wants it.
 * Five modules were each writing this lambda out; it belongs beside the
 * view that answers it.
 */
export const maxHpOf = (view: FightView): MaxHpOf => (rosterId) =>
  view.buildOf(rosterId)?.hp.total ?? 0;

/**
 * §128: what this combatant is on, and out of what.
 *
 * `hitPointsOf(c, roster, maxHpOf(view))` was written out eight times across
 * four modules, twice inside a loop that rebuilt the lambda per element -
 * and `maxHpOf` was *still* hand-inlined twice more despite the comment
 * above it saying that was the thing it existed to stop.
 *
 * **Two of these, and the difference matters (§132).** `hpIn` reads a roster
 * you hand it, which is the one a composed write is building; `hpOf` reads
 * the view's, which is this render's. They differ only inside a write that
 * changes hit points and then asks about them - a walk through fire and then
 * a swing - and that is exactly what these modules are for. Ask `hpIn` when
 * you are mid-write and have the roster in hand; ask `hpOf` when you are
 * only looking.
 */
export const hpIn = (view: FightView, roster: Roster, c: Combatant) =>
  hitPointsOf(c, roster, maxHpOf(view));

/** The same, as a number, for the very common "are they still up" test. */
export const hpNowIn = (view: FightView, roster: Roster, c: Combatant): number =>
  hpIn(view, roster, c)?.now ?? 0;

/** This render's roster - for the reads that are not part of a write. */
export const hpOf = (view: FightView, c: Combatant) => hpIn(view, view.roster, c);

export const hpNowOf = (view: FightView, c: Combatant): number => hpNowIn(view, view.roster, c);
