import { agonizingBonus } from './engine/agonizingBlast';
import type { BuildContext } from './engine/character';
import type { PlayState } from './play';
import type { Spell } from './data/spells';
import type { Casting } from './fightSpells';
import { sheetOf } from './sheet';
import { recordRoll, recordSpellCast, setTurnSlot, spendPact, spendSlot, startConcentration } from './play';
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

/** A slot that can carry a spell. `level` is what it is cast at. */
export type Payment = { kind: 'slot' | 'pact'; level: number };

/** The spells one pip can pay for, cantrips first. */
export function spellsFor(ctx: BuildContext, slot: 'action' | 'bonus'): Spell[] {
  const casting = ctx.spellcasting;
  if (!casting.casts) return [];
  const list = casting.preparesFromBook
    ? [
        // A book caster's cantrips are not "prepared" - they are simply
        // known, and dropping them would take Fire Bolt off the menu.
        ...casting.chosen.filter((s) => s.level === 0),
        ...casting.granted,
        ...casting.prepared,
      ]
    : casting.castable;
  return (
    list
      .slice()
      // Only what this pip can pay for: the casting time names the slot.
      .filter((s) => s.castingTime === (slot === 'bonus' ? 'bonus' : 'action'))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
  );
}

/** Every slot left that can carry it, cheapest first and the pact slot last.
    A cantrip wants none, so it has none. */
export function waysToPay(ctx: BuildContext, play: PlayState, spell: Spell): Payment[] {
  if (spell.level === 0) return [];
  const { pact } = ctx.spellcasting;
  return [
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

/** What this casting does to somebody, when the battle can resolve it. */
export function castingOf(ctx: BuildContext, play: PlayState, spell: Spell, slotLevel: number): Casting | null {
  const { source } = sourceForSpell(spell, ctx.spellcasting.sources, ctx.build.spellSources?.[spell.id]);
  const innate = isInnate(play, spell, source);
  const castingMod = source?.mod ?? 0;
  const inflicts = inflictsOf(spell, ctx.build.ruleset);
  const onHit = onHitOf(spell, ctx.build.ruleset);
  const dc = source ? source.saveDc + (innate ? 1 : 0) : null;
  const hp = hitPointSpellOf(spell.id, ctx.build.ruleset, slotLevel, dc);
  const zone = zoneConditionOf(spell.id, ctx.build.ruleset);
  const at = {
    ...(inflicts ? { inflicts } : {}),
    ...(onHit ? { onHit } : {}),
    slotLevel,
    characterLevel: ctx.totalLevel,
    castingMod,
    perRay: agonizingBonus(spell, ctx.build, ctx.mods.cha, ctx.spellcasting.sources),
    toHit: source?.attackBonus ?? null,
    saveDc: dc,
    healBonus: discipleOfLife(ctx.subclassIds, spell.level === 0 ? 0 : slotLevel),
  };
  if (spell.id === 'hex' || spell.id === 'hunters-mark') {
    return { label: spell.name, spell: true, effect: { kind: 'mark', mark: spell.id === 'hex' ? 'Hex' : "Hunter's Mark" } };
  }
  const spiritGuardians = spell.id === 'spirit-guardians';
  const woodland = spell.id === 'conjure-woodland-beings' && ctx.build.ruleset === '2024';
  if ((spiritGuardians || woodland) && at.saveDc !== null) {
    const roll = damageRolls(spell, at)[0];
    const evil = /\bevil\b/i.test(ctx.build.details.alignment);
    return {
      label: spell.name, spell: true, guardians: ctx.build.ruleset,
      area: { shape: 'sphere', feet: woodland ? 10 : 15, self: true },
      effect: {
        kind: 'save', ability: 'wis', dc: at.saveDc, half: true, many: true,
        rolls: [spiritGuardians ? { ...roll, type: evil ? 'necrotic' : 'radiant' } : roll],
      },
    };
  }
  const found = hp ? { kind: 'hp' as const, rule: hp }
    : zone && dc !== null ? { kind: 'zone' as const, rule: zone, dc }
    : effectOf(spell, at);
  if (!found) return null;
  const area = zone ? { shape: zone.shape, feet: zone.feet } : areaOf(spell, ctx.build.ruleset);
  const cluster = clusterOf(spell, ctx.build.ruleset);
  let effect =
    cluster && found.kind === 'save'
      ? { ...found, limit: cluster.limit + (cluster.perSlot ?? 0) * Math.max(0, slotLevel - spell.level) }
      : innate && found.kind === 'strikes'
        ? { ...found, strikes: found.strikes.map((s) => ({ ...s, favoured: 'Innate Sorcery' })) }
        : found;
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
    label: spell.name,
    effect,
    spell: true,
    ...(area ? { area: { ...area, self: fromCaster(spell) } } : {}),
    ...(cluster ? { near: cluster.near } : {}),
    ...(area && effect.kind === 'save' && evokerLevel >= (ctx.build.ruleset === '2014' ? 2 : 6)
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
  if (pay?.kind === 'pact') {
    next = spendPact(next, ctx.spellcasting.pact?.count ?? 0);
    cost = 'pact slot';
  } else if (pay) {
    next = spendSlot(next, pay.level, sheetOf(ctx, play).slots[pay.level - 1]?.fromTable ?? 0);
    cost = pay.level > spell.level ? `level ${pay.level} slot, upcast` : `level ${pay.level} slot`;
  }
  if (spell.castingTime === 'action') next = setTurnSlot(next, 'action', true);
  if (spell.castingTime === 'bonus') next = setTurnSlot(next, 'bonusAction', true);
  if (spell.castingTime === 'reaction') next = setTurnSlot(next, 'reaction', true);
  // Remembered so the next cast this turn can be judged against it - see
  // `maySpend`, which is the 2014 bonus-action spell rule in one predicate.
  next = recordSpellCast(next, spell.castingTime);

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
