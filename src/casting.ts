import { agonizingBonus } from './engine/agonizingBlast';
import { potentBonus } from './engine/blessedStrikes';
import { spellAim } from './engine/aim';
import type { BuildContext } from './engine/character';
import type { PlayState } from './play';
import type { Spell } from './data/spells';
import type { Casting } from './fightSpells';
import type { Monster } from './data/monsters';
import type { MonsterCaster, MonsterSpell } from './monsterSpells';
import type { Ruleset } from './types';
import { resourcesOf, sheetOf } from './sheet';
import { landSpellIds } from './data/landSpells';
import { bornSpellsOf } from './engine/bornSpells';
import { maySpend, recordRoll, recordSpellCast, resourceLeft, setTurnSlot, spendPact, spendResource, spendSlot, startConcentration } from './play';
import { castingBlocks, handsOf } from './engine/components';
import type { CastingBlock } from './engine/components';
import { sourceForSpell } from './engine/spellcasting';
import { damageRolls, effectOf } from './engine/spellEffects';
import { discipleOfLife } from './engine/healing';
import { isInnate } from './innateSorcery';
import { isRaging } from './rage';
import { areaOf, clusterOf, fromCaster } from './data/spellAreas';
import { inflictsOf, onHitOf } from './data/spellConditions';
import { hitPointSpellOf } from './data/hitPointSpells';
import { zoneConditionOf } from './data/zoneConditions';

/**
 * §173: what a cast is offered, costs and does, out of the command menu.
 *
 * It lived inside `CommandMenu` while the menu was the only thing that cast. A
 * player casting from their seat has to be offered the same spells and charged
 * the same slots, so the menu and `seatActs.ts` both ask here.
 */

/** A slot that can carry a spell, or something that lets them do without one:
    §247's 'free'. `level` is what it is cast at. */
export type Payment = { kind: 'slot' | 'pact' | 'held' | 'free'; level: number };

/** §247: the features that cast one spell for nothing, by the resource that counts them. */
const FREE: Record<string, string> = {
  'favored-enemy': 'hunters-mark',
  'faithful-steed': 'find-steed',
  'contact-patron': 'contact-other-plane',
};

/** What would let them cast it without a slot, if they have any of it left. */
function freeCast(ctx: BuildContext, play: PlayState, spell: Spell): { key: string; max: number; level: number } | undefined {
  if (spell.level === 0) return undefined;
  const pool = resourcesOf(ctx).find(({ key, max, resource: { id } }) =>
    resourceLeft(play, key, max) > 0 && (
      FREE[id] === spell.id || id === `born-${spell.id}` ||
      (id === 'natural-recovery-spell' && landSpellIds(ctx.slices, ctx.build.ruleset, play.landCircle).includes(spell.id))));
  const born = pool && bornSpellsOf(ctx).find(({ free }) => free?.key === pool.key);
  return pool && { key: pool.key, max: pool.max, level: born?.free?.level ?? spell.level };
}

/** `maySpend`, for somebody who may not need a slot. */
export const mayCast = (ctx: BuildContext, play: PlayState, spell: Spell) =>
  maySpend(play, spell, ctx.build.ruleset, !!freeCast(ctx, play, spell));

/** What their classes have taught them and they have ready. */
function classSpells({ spellcasting: casting }: BuildContext): Spell[] {
  if (!casting.casts) return [];
  return casting.preparesFromBook
    ? [
        // A book caster's cantrips are not "prepared" - they are simply
        // known, and dropping them would take Fire Bolt off the menu.
        ...casting.chosen.filter((s) => s.level === 0),
        ...casting.granted,
        ...casting.prepared,
      ]
    : casting.castable;
}

/** §247: their race's, where no class of theirs has it as well. */
const bornOnly = (ctx: BuildContext) => {
  const known = new Set(classSpells(ctx).map((s) => s.id));
  return bornSpellsOf(ctx).filter(({ spell }) => !known.has(spell.id));
};

/** §257: everything they could say they will cast, a race's own spells among it. */
export function plannable(ctx: BuildContext): Spell[] {
  const { castable } = ctx.spellcasting;
  const known = new Set(castable.map((s) => s.id));
  return [...castable, ...bornSpellsOf(ctx).map(({ spell }) => spell).filter((s) => !known.has(s.id))];
}

/** §245: put off by a 2014 Slow last turn, paid for then, and theirs to finish now. */
export const isFinishing = (play: PlayState, spell: Spell) => !!play.held?.ready && play.held.id === spell.id;

/** The spells one pip can pay for, cantrips first. */
export function spellsFor(ctx: BuildContext, slot: 'action' | 'bonus' | 'reaction'): Spell[] {
  return (
    [...classSpells(ctx), ...bornOnly(ctx).map(({ spell }) => spell)]
      // Only what this pip can pay for: the casting time names the slot.
      .filter((s) => s.castingTime === slot)
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
  );
}

/** What costs no slot, then every slot left that can carry it, cheapest first and the pact slot last.
    A cantrip wants none, so it has none. */
export function waysToPay(ctx: BuildContext, play: PlayState, spell: Spell): Payment[] {
  if (spell.level === 0) return [];
  if (isFinishing(play, spell)) return [{ kind: 'held', level: play.held!.level }];
  const { pact } = ctx.spellcasting;
  const free = freeCast(ctx, play, spell);
  const without: Payment[] = free ? [{ kind: 'free', level: free.level }] : [];
  // 5.1's innate magic is never cast with a slot, and 5.2 allows one slot a turn.
  if (bornOnly(ctx).some((born) => born.spell.id === spell.id && !born.slots) || !maySpend(play, spell, ctx.build.ruleset)) return without;
  return [
    ...without,
    ...sheetOf(ctx, play).slots.flatMap(({ left }, i): Payment[] =>
      i + 1 >= spell.level && left > 0 ? [{ kind: 'slot', level: i + 1 }] : [],
    ),
    ...(pact && pact.level >= spell.level && play.pactSpent < pact.count
      ? [{ kind: 'pact', level: pact.level } as const]
      : []),
  ];
}

/**
 * What is stopping this spell right now, §64.
 *
 * Read from the *live* loadout rather than from the build's plan, because a
 * character who stowed their shield this turn can cast what they could not a
 * moment ago. `silenced` is left out where nobody knows.
 */
export const blocksOn = (ctx: BuildContext, play: PlayState, spell: Spell, silenced?: boolean): CastingBlock[] =>
  isRaging(ctx, play)
    ? [{ component: 'rage', why: 'you cannot cast while you rage' }]
    : castingBlocks(spell, {
        held: handsOf(ctx.build),
        warCaster: ctx.featIds.has('war-caster'),
        subtleSpell: (ctx.build.classOptionIds ?? []).includes('subtle-spell'),
        ...(silenced === undefined ? {} : { canSpeak: !silenced }),
      });

/** What a casting is worked out from, whoever is doing it. */
interface CastFrom {
  slotLevel: number;
  characterLevel: number;
  castingMod: number;
  perRay?: number;
  toHit: number | null;
  saveDc: number | null;
  healBonus?: number;
  evil: boolean;
}

/** §250: put on the map, with nobody to roll for it. */
const LAID: Record<string, Pick<Casting, 'area' | 'effect' | 'range'>> = {
  darkness: { area: { shape: 'sphere', feet: 15, self: false }, effect: { kind: 'zone', lays: 'darkness', feet: 15 } },
  silence: { area: { shape: 'sphere', feet: 20, self: false }, effect: { kind: 'zone', lays: 'silence', feet: 20 } },
  // "Self" is who goes. Where to is up to 30 feet off.
  'misty-step': { area: { shape: 'sphere', feet: 0, self: false, empty: true }, range: 30, effect: { kind: 'zone', lays: 'step', feet: 30 } },
};

/** The part of it that is the spell's: dice, save, ground and conditions. */
function castingFrom(spell: Spell, ruleset: Ruleset, { evil, ...from }: CastFrom): Casting | null {
  const { slotLevel, saveDc: dc } = from;
  if (Object.hasOwn(LAID, spell.id)) return { label: spell.name, spell: true, ...LAID[spell.id] };
  const inflicts = inflictsOf(spell, ruleset);
  const onHit = onHitOf(spell, ruleset);
  const hp = hitPointSpellOf(spell.id, ruleset, slotLevel, dc);
  const zone = zoneConditionOf(spell.id, ruleset);
  const at = { healBonus: 0, ...(inflicts ? { inflicts } : {}), ...(onHit ? { onHit } : {}), ...from };
  const spiritGuardians = spell.id === 'spirit-guardians';
  const woodland = spell.id === 'conjure-woodland-beings' && ruleset === '2024';
  if ((spiritGuardians || woodland) && dc !== null) {
    const roll = damageRolls(spell, at)[0];
    return {
      label: spell.name, spell: true, guardians: ruleset,
      area: { shape: 'sphere', feet: woodland ? 10 : 15, self: true },
      effect: {
        kind: 'save', ability: 'wis', dc, half: true, many: true,
        rolls: [spiritGuardians ? { ...roll, type: evil ? 'necrotic' : 'radiant' } : roll],
      },
    };
  }
  const found = hp ? { kind: 'hp' as const, rule: hp }
    : zone && dc !== null ? { kind: 'zone' as const, rule: zone, dc }
    : effectOf(spell, at);
  if (!found) return null;
  const area = zone ? { shape: zone.shape, feet: zone.feet } : areaOf(spell, ruleset);
  const cluster = clusterOf(spell, ruleset);
  return {
    label: spell.name,
    effect: cluster && found.kind === 'save'
      ? { ...found, limit: cluster.limit + (cluster.perSlot ?? 0) * Math.max(0, slotLevel - spell.level) }
      : found,
    spell: true,
    ...(area ? { area: { ...area, self: fromCaster(spell) } } : {}),
    ...(cluster ? { near: cluster.near } : {}),
  };
}

/** §205: the same spell off a stat block, with the block's own numbers. */
export const monsterCastingOf = (monster: Monster, caster: MonsterCaster, { spell, level }: MonsterSpell, ruleset: Ruleset): Casting | null =>
  spell.id === 'hex' || spell.id === 'hunters-mark'
    ? null
    : castingFrom(spell, ruleset, {
        slotLevel: level, characterLevel: caster.casterLevel, castingMod: caster.mod,
        toHit: caster.toHit, saveDc: caster.dc, evil: /\bevil\b/i.test(monster.alignment),
      });

/** What this casting does to somebody, when the battle can resolve it. */
export function castingOf(ctx: BuildContext, play: PlayState, spell: Spell, slotLevel: number): Casting | null {
  const { source: taught } = sourceForSpell(spell, ctx.spellcasting.sources, ctx.build.spellSources?.[spell.id]);
  const born = bornOnly(ctx).find((one) => one.spell.id === spell.id)?.source;
  const source = born ? { ...born, classId: undefined } : taught;
  const innate = !born && isInnate(play, spell, taught);
  if (spell.id === 'hex' || spell.id === 'hunters-mark') {
    return { label: spell.name, spell: true, effect: spell.id === 'hex' ? { kind: 'mark', mark: 'Hex', ability: 'str' } : { kind: 'mark', mark: "Hunter's Mark" } };
  }
  const base = castingFrom(spell, ctx.build.ruleset, {
    slotLevel,
    characterLevel: ctx.totalLevel,
    castingMod: source?.mod ?? 0,
    // What a class adds to its own spells is not for these.
    perRay: born ? 0 : agonizingBonus(spell, ctx.build, ctx.mods.cha, ctx.spellcasting.sources) +
      potentBonus(spell, ctx, ctx.spellcasting.sources),
    toHit: source?.attackBonus ?? null,
    saveDc: source ? source.saveDc + (innate ? 1 : 0) : null,
    healBonus: discipleOfLife(ctx.subclassIds, spell.level === 0 ? 0 : slotLevel),
    evil: /\bevil\b/i.test(ctx.build.details.alignment),
  });
  if (!base || base.guardians) return base;
  let { effect } = base;
  if (innate && effect.kind === 'strikes') {
    effect = { ...effect, strikes: effect.strikes.map((s) => ({ ...s, favoured: 'Innate Sorcery' })) };
  }
  if (effect.kind === 'strikes') effect = { ...effect, strikes: effect.strikes.map((s) => ({ ...s, ...spellAim(ctx) })) };
  // §267: 2024 has them pick a cantrip for it. Nothing here asks which, so it is the one everybody picks.
  if (spell.id === 'eldritch-blast' && effect.kind === 'strikes') {
    const hauls = ([['repelling-blast', 'repel'], ['grasp-of-hadar', 'hadar']] as const)
      .filter(([option]) => ctx.build.classOptionIds.includes(option)).map(([, kind]) => kind);
    if (hauls.length) effect = { ...effect, strikes: effect.strikes.map((s) => ({ ...s, hauls })) };
  }
  const evoker = ctx.slices.find(({ klass, subclass }) => klass.id === 'wizard' && subclass?.id === 'evocation');
  const evokerLevel = spell.school === 'evocation' ? evoker?.entry.level ?? 0 : 0;
  const empowered = evokerLevel >= 10 && source?.classId === 'wizard' ? ctx.mods.int : 0;
  if (empowered && effect.kind === 'strikes') {
    effect = { ...effect, strikes: effect.strikes.map((strike) => ({ ...strike, evocationBonus: empowered })) };
  } else if (empowered && (effect.kind === 'save' || effect.kind === 'sure') && effect.rolls.length) {
    const [first, ...rest] = effect.rolls;
    effect = {
      ...effect, rolls: [{ ...first, dice: `${first.dice}${empowered > 0 ? '+' : ''}${empowered}` }, ...rest],
      ...(effect.kind === 'sure' ? { laterRolls: effect.rolls } : {}),
    };
  }
  return {
    ...base,
    effect,
    ...(base.area && effect.kind === 'save' && evokerLevel >= (ctx.build.ruleset === '2014' ? 2 : 6)
      ? { sculpt: 1 + slotLevel }
      : {}),
  };
}

/** The slot, the pip and the concentration a casting takes, and the words for
    it. `pay` is null for a cantrip. */
export function payForCast(
  ctx: BuildContext,
  play: PlayState,
  spell: Spell,
  pay: Payment | null,
): { play: PlayState; log: string } {
  let next = play;
  let cost = 'cantrip';
  const free = pay?.kind === 'free' && freeCast(ctx, play, spell);
  if (isFinishing(play, spell)) {
    next = { ...next, held: undefined };
    cost = 'finishing it, at no further cost';
  } else if (free) {
    next = spendResource(next, free.key, free.max);
    cost = `level ${free.level}, without a slot`;
  } else if (pay?.kind === 'pact') {
    next = spendPact(next, ctx.spellcasting.pact?.count ?? 0);
    cost = 'pact slot';
  } else if (pay && pay.kind !== 'free') {
    next = spendSlot(next, pay.level, sheetOf(ctx, play).slots[pay.level - 1]?.fromTable ?? 0);
    cost = pay.level > spell.level ? `level ${pay.level} slot, upcast` : `level ${pay.level} slot`;
  }
  if (spell.castingTime === 'action') next = setTurnSlot(next, 'action', true);
  if (spell.castingTime === 'bonus') next = setTurnSlot(next, 'bonusAction', true);
  if (spell.castingTime === 'reaction') next = setTurnSlot(next, 'reaction', true);
  // Remembered so the next cast this turn can be judged against it - see
  // `maySpend`, which has each edition's rule.
  next = recordSpellCast(next, spell.castingTime, pay?.kind === 'slot' || pay?.kind === 'pact');

  let note = cost;
  if (spell.concentration) {
    const taken = startConcentration(next, spell.name);
    next = taken.play;
    note = taken.dropped
      ? `${cost}; concentration — dropped ${taken.dropped}`
      : `${cost}; concentration`;
  }
  return {
    play: recordRoll(next, { kind: 'check', label: `Cast ${spell.name}`, total: 0, working: note }),
    log: `casts ${spell.name} (${note}).`,
  };
}

/**
 * §205: a casting that came to nothing. The pip is gone and the spell never
 * took hold, so there is nothing to concentrate on. `slotBack` is 5.2's: "the
 * slot isn't expended".
 */
export const wastedCast = (before: PlayState, paid: PlayState, spell: Spell, slotBack: boolean, now = paid): PlayState => ({
  ...now,
  ...(slotBack ? slotGivenBack(before, paid, now) : {}),
  ...(spell.concentration ? { concentratingOn: undefined } : {}),
});

/** §214: only what this casting took. A Counterspell of theirs, cast to save it,
    may have spent another slot since. */
const slotGivenBack = (before: PlayState, paid: PlayState, now: PlayState) => ({
  slotsSpent: now.slotsSpent === paid.slotsSpent
    ? before.slotsSpent
    : now.slotsSpent.map((spent, i) => (spent ?? 0) - ((paid.slotsSpent[i] ?? 0) - (before.slotsSpent[i] ?? 0))),
  pactSpent: now.pactSpent - (paid.pactSpent - before.pactSpent),
  // §234: a slot that was never expended leaves the turn's one still to spend.
  turn: { ...now.turn, slotCast: before.turn.slotCast },
});
