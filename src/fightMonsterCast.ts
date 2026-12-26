import type { Hampers } from './data/spellConditions';
import { appendLog, distanceBetween } from './encounter';
import type { Combatant, MonsterCombatant, Square } from './encounter';
import { rechargeReady, setMonsterRecharge, setMonsterTurnSlot, spendMonsterAbilityUse, spendMonsterUse, usesLeft } from './monsterInstance';
import type { MonsterTurnSlot } from './monsterInstance';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { parseUsage } from './data/monsters';
import type { Monster } from './data/monsters';
import type { Spell } from './data/spells';
import { caughtIn, groundOf, isAimed, isRooted, mayPlace } from './castGround';
import type { CastArea, Placed } from './castGround';
import { monsterCastingOf } from './casting';
import { castersOf } from './monsterSpells';
import { expectedDamage } from './engine/enemyTurn';
import type { Alongside, CastPlan, Left, Spot } from './engine/enemyTurn';
import { cannotAct } from './engine/advantage';
import { isShot } from './engine/aim';
import { routineOptions } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { swapsOf } from './engine/swaps';
import type { Wants } from './engine/wants';
import { SIZES } from './engine/shove';
import { expectedTotal, parseNotation } from './engine/dice';
import { rollDie } from './engine/dice';
import type { Rng } from './engine/dice';
import { clearLine, lineOfSight, walkable } from './engine/sight';
import type { SightContext } from './engine/sight';
import { spellReach } from './engine/spellEffects';
import type { SpellHold, SpellRoll } from './engine/spellEffects';
import { arrive, oddsAgainst } from './fightSpells';
import type { Casting } from './fightSpells';
import { failChanceOf, saveOddsFor, shareTaken } from './fightSaves';
import { breathsOf, saveAttackOf } from './engine/saveAttack';
import { hitChance } from './engine/dpr';
import { webStrikeOf } from './engine/webs';
import { withRider } from './fightHits';
import { acOf, conditionsOf, heldBy, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { silencedAt } from './fightSight';
import { dropConcentration, isShaken, lacks, landing, now, refusal, setHeld, sparedBy } from './fightAfflictions';
import { isShielded } from './fightReact';
import { counters } from './fightCounter';
import { rebukes } from './fightRebuke';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { combatantName } from './hitPoints';
import { keyOf, TERRAIN_BY_KIND } from './terrain';

/**
 * A monster's own spells: paid for and answered (§205), and since §206 chosen.
 *
 * `bestCast` is what "Run it" would cast. It weighs damage with the same
 * plainness as `planTurn`: the average, by the chance of it. Since §207 it
 * weighs a breath or a burst too, and since §246 a save against one creature,
 * and any of them in place of an attack. §252: holding somebody is worth the
 * damage they would have done meanwhile, and healing is worth what it heals.
 */

/** What is said, spent and let go of, and then whoever would stop it. */
export function payMonsterCast(
  view: FightView,
  roster: Roster,
  { id, ability, spellId, slot }: { id: string; ability: string; spellId: string; slot: MonsterTurnSlot },
  field: StrikeContext,
  rng: Rng,
): { roster: Roster; casting: Casting | null; stopped: boolean } | null {
  const enc = activeEncounter(roster);
  const caster = enc.combatants.find((c) => c.id === id);
  const block = caster?.kind === 'monster' ? view.monsterById(caster.monsterId) : undefined;
  const list = block && castersOf(block, view.ruleset).find((c) => c.ability.name === ability);
  const one = list?.spells.find((s) => s.spell.id === spellId);
  if (caster?.kind !== 'monster' || !block || !list || !one) return null;
  const { spell, level, uses } = one;
  // §245: what a Slow put off was paid for on its last turn.
  const finishing = !!caster.held?.ready && caster.held.id === spellId && caster.held.ability === ability;
  if (!finishing && uses && usesLeft(caster, uses.key, uses.times) <= 0) return null;
  // §214: a golem's Slow is a spell that recharges.
  const charged = !finishing && parseUsage(list.ability.usage)?.kind === 'recharge';
  if (charged && !rechargeReady(caster, ability)) return null;
  let paid = setMonsterTurnSlot(enc, id, slot);
  if (uses && !finishing) paid = spendMonsterUse(paid, id, uses.key);
  if (charged) paid = setMonsterRecharge(paid, id, ability, false);
  paid = appendLog(paid, `${combatantName(caster, roster)} ${finishing ? 'finishes casting' : 'casts'} ${spell.name}${level ? ` (level ${level})` : ''}.`);
  let next = updateEncounter(roster, paid);
  if (finishing) next = setHeld(next, id, undefined);
  // Beginning the next one is what lets go of the last.
  if (spell.concentration) next = dropConcentration(next, caster);
  const met = counters(
    now(view, next), next, { caster, spell, level, ability, finishing, unseen: /requiring no (?:spell )?components/i.test(list.ability.desc) }, field, rng,
  );
  if (met.stopped) return { roster: met.roster, casting: null, stopped: true };
  let out = met.roster;
  if (spell.concentration) {
    const held = activeEncounter(out);
    out = updateEncounter(out, {
      ...held, combatants: held.combatants.map((c) => (c.id === id && c.kind === 'monster' ? { ...c, concentratingOn: spell.name } : c)),
    });
  }
  return { roster: out, casting: monsterCastingOf(block, list, one, view.ruleset), stopped: false };
}

interface Option {
  /** The ability on the block, and the spell when it is a list of them. */
  ability: string;
  spellId?: string;
  level: number;
  /** Whether it has to be said aloud. */
  spoken: boolean;
  casting: Casting;
  /** Feet to whoever or wherever it is pointed at. */
  range: number;
  /** Uses left, and absent for what it can do all day. */
  left?: number;
  recharge?: string;
  /** "Each enemy": its own side may stand in it. */
  spares?: boolean;
  /** §246: "one Large or smaller creature". */
  upTo?: string;
  /** §252: done with its bonus action. */
  bonus?: true;
  /** §264: everybody it likes within its range, with no area to draw. */
  all?: true;
  /** §264: feet between any two of them, where a cube has to hold them all. */
  spread?: number;
}

/** §252: concentration spells over an area that do their work as they are cast.
    The rest stay on the ground, and where is the DM's to say. */
const AT_ONCE = new Set(['fear', 'hypnotic-pattern', 'sleep']);

/** §252: what a failed save leaves on them that costs them part of a turn. */
const holding = (hold: SpellHold | undefined): boolean =>
  !!hold && !hold.boon && !hold.web && !hold.gripped &&
  (slowing(hold) > 0 || [...hold.conditions, ...(hold.worsens ?? [])].some((id) => turnLost([id]) > 0));

const rangeOf = (spell: Spell): number => {
  const reach = spellReach(spell);
  // "1 mile" and "Sight" are further than any map here.
  return reach ? reach.ranged?.normal ?? reach.reach ?? 5 : Infinity;
};

/** The spells it could cast with its action now, that hurt, hold or heal at once.
    §264: or, with `bonus`, the one a stone golem's bonus action has in it. */
function spellOptions(view: FightView, caster: MonsterCombatant, bonus = false): Option[] {
  const block = view.monsterById(caster.monsterId);
  if (!block) return [];
  // §245: one put off is finished before another is begun, which could be put off too.
  const { held } = caster;
  const paidFor = new Set(bonus ? block.bonusActions : [...block.traits, ...block.actions]);
  return castersOf(block, view.ruleset).flatMap((list) => {
    // An action that recharges stays the DM's: an ice devil's wall, or a pit
    // fiend's two spells at once. So does a bonus action that does not: they
    // are blessings, and steps through the mist.
    const recharges = parseUsage(list.ability.usage)?.kind === 'recharge';
    if (!paidFor.has(list.ability) || recharges !== bonus || (recharges && !rechargeReady(caster, list.ability.name))) return [];
    return list.spells.flatMap((one): Option[] => {
      const { spell, uses } = one;
      if (spell.castingTime !== 'action' || (spell.concentration && caster.concentratingOn)) return [];
      if (held?.ready && (held.id !== spell.id || held.ability !== list.ability.name)) return [];
      const left = held?.ready ? undefined : uses && usesLeft(caster, uses.key, uses.times);
      if (left === 0) return [];
      const casting = monsterCastingOf(block, list, one, view.ruleset);
      const effect = casting?.effect;
      // Nobody here knows who is wearing metal.
      if (!casting || casting.guardians || spell.id === 'heat-metal') return [];
      if (effect?.kind !== 'strikes' && effect?.kind !== 'sure' && effect?.kind !== 'heal'
        && !(effect?.kind === 'save' && !effect.rollOnly && (effect.rolls.length || holding(effect.inflicts)))) return [];
      if (bonus && effect.kind !== 'save') return [];
      // A wall wants two clicks and a reason.
      if (casting.area && isAimed(casting.area) && !casting.area.self) return [];
      // One that stays burns whoever is in it later on, and where is the DM's to say.
      if (casting.area && spell.concentration && !AT_ONCE.has(spell.id)) return [];
      return [{
        ability: list.ability.name, spellId: spell.id, level: one.level, spoken: spell.components?.v !== false,
        casting, range: rangeOf(spell), ...(left === undefined ? {} : { left }),
        ...(recharges ? { recharge: list.ability.usage } : {}), ...(bonus ? { bonus: true as const } : {}),
        // "up to six creatures of your choice in a 40-foot Cube": eight squares.
        ...(spell.id === 'slow' ? { spread: 35 } : {}),
      }];
    });
  });
}

/** What the plan cannot do by standing somewhere: walk through them, throw
    somebody it holds, or pick three. */
const BY_HAND = /\bspaces?\b|three bolts/i;
/** Nor count its roars: which one comes next is the DM's to remember. */
const IN_ORDER = /^(?:First|Second|Third) /;

/** §246: a save against one creature it can point at. Not one it has to be
    holding already, and not one it has to be standing on. */
const ONE = /Saving Throw: DC \d+, one (?:(\w+) or smaller )?creature (?:the [\w -]+? can see )?within (\d+) feet(?: that the [\w -]+? can see)?\./;

/** §264: 5.1's stone golem, which picks as many as it likes. */
const SOME = /targets one or more creatures it can see within (\d+) (?:ft|feet)\b/;

/**
 * §207: a breath, or a burst of its own, for its action. `spent` counts those
 * still to come back, for the danger wash: they may, before its next turn.
 */
const longestReach = (block: Monster): number =>
  Math.max(5, ...block.actions.map((a) => Number(/reach (\d+) (?:ft|feet)/i.exec(a.desc)?.[1] ?? 0)));

function burstOptions(view: FightView, caster: MonsterCombatant, spent: boolean, bonus = false): Option[] {
  const block = view.monsterById(caster.monsterId);
  return ((bonus ? block?.bonusActions : block?.actions) ?? []).flatMap((ability) => {
    const usage = parseUsage(ability.usage);
    const left = usage?.kind === 'perDay' ? usesLeft(caster, ability.name, usage.times) : undefined;
    if (left === 0 || (usage?.kind === 'recharge' && !spent && !rechargeReady(caster, ability.name))) return [];
    return breathsOf(ability).flatMap((one): Option[] => {
      const read = saveAttackOf(one);
      const { desc } = one;
      const [, upTo, single] = (!read?.area && ONE.exec(desc)) || [];
      const some = read?.area ? undefined : SOME.exec(desc)?.[1];
      const feet = single ?? some;
      const wants = read?.effect.wants;
      // §258: "one creature grappled by it" has no distance, being in its arms.
      const reach = feet ?? (wants && !read.area ? /within (\d+) (?:feet|ft)/i.exec(desc.split(/Failure:/)[0])?.[1] ?? longestReach(block!) : undefined);
      if (!read || !(read.area || reach) || BY_HAND.test(desc) || IN_ORDER.test(one.name)) return [];
      if (!read.effect.rolls.length && read.effect.downs === undefined && !holding(read.effect.inflicts)) return [];
      // A web waits for nobody to be in reach (§209).
      if (read.effect.inflicts?.web) return [];
      if (/no creature grappled/.test(desc) && heldBy(view, caster)) return [];
      // §258: singing again would let go of everybody who is listening.
      if (read.effect.inflicts?.concentration && caster.concentratingOn && (caster.concentratingOn !== one.name ||
        view.encounter.afflictions?.some((a) => a.by === caster.id && a.concentration))) return [];
      return [{
        ability: ability.name, level: 0, spoken: false,
        casting: { label: one.name, spell: false, ...read },
        range: Number(reach ?? /\bpoint\b[^.]*?within (\d+) (?:ft\.|feet)/i.exec(desc)?.[1] ?? 0),
        ...(upTo ? { upTo } : {}),
        ...(some ? { all: true as const } : {}),
        ...(left === undefined ? {} : { left }),
        ...(usage?.kind === 'recharge' ? { recharge: ability.usage } : {}),
        ...(/\beach enemy\b|\beach creature of the [\w -]+?'s choice\b/i.test(desc) ? { spares: true } : {}),
        ...(bonus ? { bonus: true as const } : {}),
      }];
    });
  });
}

/** §209: a web it has ready. Both editions', an attack roll in one and a save in the other. */
function webOptions(view: FightView, caster: MonsterCombatant): Option[] {
  return (view.monsterById(caster.monsterId)?.actions ?? []).flatMap((ability): Option[] => {
    const usage = parseUsage(ability.usage);
    if (usage?.kind === 'recharge' && !rechargeReady(caster, ability.name)) return [];
    const strike = webStrikeOf(ability);
    const save = strike ? null : saveAttackOf(ability);
    const effect = strike ? { kind: 'strikes' as const, strikes: [strike] } : save?.effect;
    if (!effect || (effect.kind === 'save' && (!effect.inflicts?.web || save?.area))) return [];
    return [{
      ability: ability.name, level: 0, spoken: false,
      casting: { label: ability.name, spell: false, effect },
      range: strike?.range?.ranged?.normal ?? Number(/within (\d+) feet/i.exec(ability.desc)?.[1] ?? 0),
      ...(usage?.kind === 'recharge' ? { recharge: ability.usage } : {}),
    }];
  });
}

/** The likeliest of them to be caught, from the nearest square that will do.
    Never somebody who is held already, or whom it cannot hold. */
export function bestWeb(view: FightView, sight: SightContext, caster: MonsterCombatant, foes: readonly string[], squares: readonly Spot[]): CastPlan | null {
  const block = view.monsterById(caster.monsterId);
  let best: { chance: number; plan: CastPlan } | undefined;
  for (const { ability, casting, range, recharge } of block ? webOptions(view, caster) : []) {
    const { effect, label } = casting;
    const strike = effect.kind === 'strikes' ? withRider(block!, effect.strikes[0]) : undefined;
    const hold = strike ? strike.inflicts?.hold : effect.kind === 'save' ? effect.inflicts : undefined;
    if (!hold) continue;
    for (const c of view.encounter.combatants) {
      if (!foes.includes(c.id) || !c.at || conditionsOf(view, c).includes('restrained') || sparedBy(view, c, hold)) continue;
      let chance = strike ? hitChance(strike.toHit, acOf(view, c) ?? 10) : 0;
      if (effect.kind === 'save') {
        const odds = oddsAgainst(view, view.roster, c, { effect, spell: false, foe: true });
        if (!odds || typeof odds === 'string') continue;
        chance = failChanceOf(odds, effect.dc);
      }
      for (const { at, cost } of squares) {
        if (best && (chance < best.chance || (chance === best.chance && cost >= best.plan.cost))) continue;
        if (chance <= 0 || distanceBetween(at, c.at) > range || !clearLine(sight, at, c.at)) continue;
        best = {
          chance,
          plan: { ability, label, at, cost, ...(recharge ? { recharge } : {}), targetIds: [c.id], expected: {}, kills: 0, dealt: 0 },
        };
      }
    }
  }
  return best?.plan ?? null;
}

const optionsFor = (view: FightView, caster: MonsterCombatant, spent = false): Option[] =>
  [...spellOptions(view, caster), ...burstOptions(view, caster, spent)];

/** SRD: "roll a d6 at the start of each of the monster's turns". What came
    back, and what did not, said in the log. */
export function rechargeAtStart(view: FightView, roster: Roster, id: string, rng: Rng): Roster {
  let enc = activeEncounter(roster);
  const c = enc.combatants.find((one) => one.id === id);
  if (c?.kind !== 'monster' || c.hp <= 0) return roster;
  const block = view.monsterById(c.monsterId);
  for (const { name, usage: said } of [...(block?.actions ?? []), ...(block?.bonusActions ?? []), ...(block?.reactions ?? []), ...(block?.traits ?? [])]) {
    const usage = parseUsage(said);
    if (usage?.kind !== 'recharge' || rechargeReady(c, name)) continue;
    const rolled = rollDie(6, rng);
    const back = rolled >= usage.min;
    if (back) enc = setMonsterRecharge(enc, id, name, true);
    enc = appendLog(enc, `${combatantName(c, roster)} rolls recharge for ${name}: ${rolled} — ${back ? 'it is back' : 'not yet'}.`);
  }
  return enc === activeEncounter(roster) ? roster : updateEncounter(roster, enc);
}

/** How far from where it stands one of those can hurt somebody, for the wash. */
export const castReach = (view: FightView, caster: MonsterCombatant): number =>
  Math.max(0, ...optionsFor(view, caster, true).filter(({ casting: { effect } }) => effect.kind !== 'heal' && (effect.kind !== 'save' || !!effect.rolls.length)
    // §258: nobody is in danger from a stomp until somebody is down.
    && (effect.kind !== 'save' || !effect.wants || view.encounter.combatants.some((c) => c.kind === 'character' && !lacks(view, c, caster.id, effect.wants, true)))).map(({ casting: { area }, range }) =>
    area?.self ? area.feet : range + (area?.shape === 'sphere' ? area.feet : area ? area.feet / 2 : 0)));

const average = (rolls: SpellRoll[]): number =>
  rolls.reduce((sum, { dice }) => {
    const parsed = parseNotation(dice);
    return sum + (parsed ? expectedTotal(parsed) : 0);
  }, 0);

/** §252: how much of a turn one of these costs whoever has it. Disadvantage on
    every attack is about a third of the damage. Being prone, grappled or charmed
    is worth something too, and nobody here can say how much. */
const HAMPERED = ['restrained', 'blinded', 'frightened', 'poisoned'];
const turnLost = (conditions: readonly string[]): number =>
  cannotAct([...conditions]) ? 1 : conditions.some((id) => HAMPERED.includes(id)) ? 1 / 3 : 0;

/** §264: and being slowed. One attack in place of two is half a fighter's
    damage and none of a wizard's, and a bonus action lost is a quarter of a
    rogue's, so this is a third for everybody and only a guess. */
const slowing = (h: Hampers | undefined): number => (h?.oneAttack || h?.oneKind ? 1 / 3 : 0);

/** No fight is planned further off than this many rounds. */
const ROUNDS_AHEAD = 3;

/** §252: how many of their turns a save takes off them, given its chance of failing. */
export function turnsHeld(hold: SpellHold, conditions: readonly string[], had: readonly string[], fails: number, slowed = 0): number {
  const before = Math.max(turnLost(had), slowed);
  const each = (ids: readonly string[]) => Math.max(0, Math.max(turnLost(ids), slowing(hold)) - before);
  // Somebody will see to it that they are hit.
  const wakes = hold.onDamage === 'ends';
  const rounds = wakes || /^your next turn/.test(hold.lasts ?? '') ? 1 : Math.min(hold.rounds ?? ROUNDS_AHEAD, ROUNDS_AHEAD);
  // Fear has them run, and only out of its sight do they save again.
  const share = hold.repeatOutOfSight ? Math.max(0, 1 - before) : each(conditions);
  let odds = hold.repeat === 'start' ? fails * fails : fails;
  if (hold.worsens) {
    const later = Math.max(0, Math.min(hold.after?.rounds ?? ROUNDS_AHEAD, ROUNDS_AHEAD - 1));
    return odds * share + (wakes ? 0 : odds * fails * each(hold.worsens) * later);
  }
  let turns = 0;
  for (let i = 0; i < rounds; i++) {
    turns += odds * share;
    if (hold.repeat) odds *= fails;
  }
  return turns;
}

/** What somebody does in a round against this one, before it is spoiled. */
function theirRound(view: FightView, target: Combatant, caster: MonsterCombatant): number {
  const dpr = target.kind === 'character' ? view.buildOf(target.rosterId)?.dpr : undefined;
  const ac = acOf(view, caster) ?? 10;
  return dpr ? dpr.curve.find((p) => p.ac === ac)?.sustained ?? dpr.sustained : 0;
}

/** §252: what holding this one is worth, in damage they will not do. */
function holdWorth(view: FightView, target: Combatant, { effect, spell, label }: Casting, caster: MonsterCombatant): number {
  const hold = effect.kind === 'save' ? effect.inflicts : undefined;
  if (effect.kind !== 'save' || !hold || !holding(hold) || isShaken(view, target.id, caster.id, label, hold) || sparedBy(view, target, hold)) return 0;
  const odds = oddsAgainst(view, view.roster, target, { effect, spell, foe: true, by: caster.id, planning: true });
  if (!odds || typeof odds === 'string') return 0;
  const slowed = Math.max(0, ...(view.encounter.afflictions ?? []).filter((a) => a.on === target.id).map(slowing));
  return turnsHeld(hold, landing(view, target, hold), conditionsOf(view, target), failChanceOf(odds, effect.dc), slowed) * theirRound(view, target, caster);
}

/** What it can be expected to do to this one, before where it is cast from. */
function worthOf(view: FightView, target: Combatant, casting: Casting, by: string, crowded = false): number {
  const { effect, spell } = casting;
  if (effect.kind === 'strikes') return expectedDamage(effect.strikes, acOf(view, target) ?? 10, crowded ? (s) => !s.closeOk && isShot(s) : undefined);
  if (effect.kind === 'sure' && casting.label === 'Magic Missile' && isShielded(view.roster, target)) return 0;
  if (effect.kind === 'sure') return average(effect.rolls) * effect.times;
  if (effect.kind !== 'save' || (!spell && isShaken(view, target.id, by, casting.label, effect.inflicts))) return 0;
  const odds = oddsAgainst(view, view.roster, target, { effect, spell, foe: true, by, planning: true });
  if (!odds || typeof odds === 'string') return 0;
  const fails = failChanceOf(odds, effect.dc);
  const { evasion } = odds;
  // §258: a hag's glare is worth all they have left, where they have little enough.
  const left = effect.downs === undefined ? 0 : hpNowIn(view, view.roster, target);
  if (left && left <= effect.downs!) return fails * left;
  return average(effect.rolls) * (fails * shareTaken(evasion, false, effect.half) + (1 - fails) * shareTaken(evasion, true, effect.half));
}

/** More of them dropped, then more damage, then the smaller slot, then the shorter
    walk. A walk also takes a third of a percent a foot off the damage, so that
    nobody crosses the room past a fighter for one point more. */
const FAR = 300;
type Rank = [kills: number, dealt: number, level: number, cost: number];
const beats = (a: Rank, b: Rank | undefined): boolean => {
  if (!b) return true;
  // Averages of the same dice added up in another order are not quite equal.
  const i = a.findIndex((n, k) => Math.abs(n - b[k]) > 1e-9);
  return i >= 0 && a[i] > b[i];
};

/** Every square a burst might be centred on to catch one of them, coarser the
    bigger it is: a Fireball every ten feet, a Meteor Swarm every fifteen. A
    cube goes by its low corner. Never inside a wall, which would have it burst
    on both sides at once. */
function centres(sight: SightContext, area: CastArea, foes: Combatant[]): Square[] {
  const cube = area.shape === 'cube';
  const out = Math.floor(area.feet / 5) - (cube ? 1 : 0);
  const step = cube ? 1 : Math.max(1, Math.ceil(out / 3));
  const found = new Map<string, Square>();
  const add = (at: Square) => {
    const kind = sight.terrain[keyOf(at)];
    if (walkable(sight, at) && !(kind && TERRAIN_BY_KIND[kind].blocksSight)) found.set(keyOf(at), at);
  };
  for (const { at } of foes) {
    if (!at) continue;
    add(at);
    for (let x = at.x - out; x <= at.x + (cube ? 0 : out); x += step) {
      for (let y = at.y - out; y <= at.y + (cube ? 0 : out); y += step) add({ x, y });
    }
  }
  return [...found.values()];
}

/**
 * The best thing it could cast from any of these squares, or null.
 *
 * It never catches its own side, nor itself: whether a fireball is worth a
 * goblin is the DM's to say. `foes` are the ones it knows about. `only` is for
 * a use that takes the place of an attack, when not everything may (§246).
 */
export function bestCast(
  view: FightView, sight: SightContext, caster: MonsterCombatant, foes: readonly string[], squares: readonly Spot[],
  only?: (ability: string, label: string) => boolean,
  from: Option[] = optionsFor(view, caster),
  round?: { foeId: string; before: (ability: string, label: string) => Strike[] },
): CastPlan | null {
  const options = from.filter((o) => !only || only(o.ability, o.casting.label)).sort((a, b) => b.level - a.level);
  if (!options.length) return null;
  const { encounter, roster } = view;
  const enemies = encounter.combatants.filter((c) => c.at && foes.includes(c.id));
  // Down, or hidden from it: it does not aim at them, and the DM should know.
  const unknown = encounter.combatants.filter((c) => c.kind === 'character' && c.at && !foes.includes(c.id));
  const friends = encounter.combatants.filter((c): c is MonsterCombatant => c.kind === 'monster' && c.id !== caster.id && !!c.at && c.hp > 0);
  const hps = new Map(enemies.map((c) => [c.id, hpNowIn(view, roster, c)]));
  const spots = [...squares].sort((a, b) => a.cost - b.cost);
  // §246: as with an arrow (§233), and as `planTurn` counts it.
  const awake = enemies.filter((c) => !cannotAct(conditionsOf(view, c)));
  const pressed = (at: Square) => awake.some((c) => distanceBetween(at, c.at!) <= 5 && clearLine(sight, at, c.at!));
  const pressedHere = !!caster.at && pressed(caster.at);
  let best: { rank: Rank; plan: CastPlan } | undefined;

  for (const { ability, spellId, level, spoken, casting, range, left, recharge, spares, upTo, bonus, all, spread } of options) {
    const { area, effect } = casting;
    const said = {
      ability, label: casting.label, ...(spellId ? { spellId } : {}), ...(recharge ? { recharge } : {}), ...(level ? { level } : {}),
      ...(left === undefined ? {} : { left }), ...(bonus ? { bonus } : {}),
    };
    const fits = (c: Combatant) => !upTo || SIZES.indexOf(sizeOf(view, c)) <= SIZES.indexOf(upTo);
    // §258: a bite for whoever the claws will have hold of by then, if one lands.
    const wants = effect.kind === 'save' ? effect.wants : undefined;
    const grabbed = wants && round && enemies.find((c) => c.id === round.foeId && lacks(view, c, caster.id, wants, true));
    const grabs = grabbed ? grabbing(view, grabbed, wants, round!.before(ability, casting.label)) : [];
    const lands = grabbed ? 1 - grabs.reduce((miss, s) => miss * (1 - hitChance(s.toHit, acOf(view, grabbed) ?? 10)), 1) : 0;
    const ready = { ...casting, effect: { ...effect, wants: undefined } } as Casting;
    const once = (c: Combatant, worth: (of: Casting) => number) => (!fits(c) ? 0 : grabs.length && c === grabbed ? lands * worth(ready) : worth(casting));
    const worths = (crowded: boolean) => new Map(enemies.map((c) => [c.id, once(c, (of) => worthOf(view, c, of, caster.id, crowded))]));
    const free = worths(false);
    const crowded = effect.kind === 'strikes' ? worths(true) : free;
    const holds = new Map(enemies.map((c) => [c.id, once(c, (of) => holdWorth(view, c, of, caster))]));
    let worth = free;
    const speaks = (at: Square) => !spoken || !silencedAt(encounter, at);
    const sees = (from: Square, to: Square) => distanceBetween(from, to) <= range && clearLine(sight, from, to);

    const rank = (hit: Combatant[], cost: number): Rank => {
      const value = (c: Combatant) => worth.get(c.id)!;
      let kills = 0;
      let dealt = 0;
      for (const c of hit) {
        const hp = hps.get(c.id)!;
        const drops = value(c) >= hp;
        if (drops) kills += 1;
        // §252: nobody needs holding who is on the floor.
        dealt += drops ? hp : value(c) + holds.get(c.id)!;
      }
      return [kills, dealt * (1 - cost / FAR), -level, -cost];
    };
    const take = (r: Rank, hit: Combatant[], { at, cost }: Spot, placed?: Placed) => {
      const value = (c: Combatant) => worth.get(c.id)!;
      const also = area && placed ? caughtIn(sight, area, placed, caster.id, unknown).map((c) => c.id) : [];
      best = {
        rank: r,
        plan: {
          ...said, at, cost,
          kills: r[0], dealt: r[1] / (1 - cost / FAR),
          targetIds: hit.map((c) => c.id),
          expected: Object.fromEntries(hit.map((c) => [c.id, value(c)])),
          ...(placed ? { placed } : {}),
          ...(also.length ? { also } : {}),
          ...(grabs.length && hit.includes(grabbed!) ? { after: true as const } : {}),
          ...(effect.kind === 'save' && effect.inflicts?.conditions.length ? { holds: true as const } : {}),
          ...(effect.kind === 'save' && hit.some((c) => holds.get(c.id)! > 0) ? {
            held: Object.fromEntries(hit.map((c) => [c.id, holds.get(c.id)!])), leaves: [...effect.inflicts!.conditions, ...(slowing(effect.inflicts) ? ['slowed'] : [])],
          } : {}),
        },
      };
    };

    // §252: whoever on its own side is worst off, itself included.
    if (effect.kind === 'heal') {
      const parsed = parseNotation(effect.dice);
      const hurt = [caster, ...friends]
        .map((c) => ({ c, back: Math.min(c.maxHp - c.hp, parsed ? expectedTotal(parsed) : 0) }))
        .filter(({ c, back }) => back > 0 && c.hp * 2 <= c.maxHp)
        .sort((a, b) => b.back - a.back || a.c.hp - b.c.hp);
      for (const { c, back } of hurt) {
        const self = c.id === caster.id;
        const spot = spots.find((s) => speaks(s.at) && (self || sees(s.at, c.at!)));
        const r: Rank | undefined = spot && [0, back * (1 - spot.cost / FAR), -level, -spot.cost];
        if (!spot || !r || !beats(r, best?.rank)) continue;
        best = { rank: r, plan: { ...said, ...spot, kills: 0, dealt: back, targetIds: [c.id], expected: {}, held: { [c.id]: back } } };
      }
      continue;
    }

    if (!area) {
      // §258: an otyugh slams everybody it has hold of.
      const many = effect.kind === 'save' ? effect.limit ?? (all || (effect.many && wants) ? Infinity : 1) : 1;
      for (const spot of spots) {
        worth = crowded !== free && (pressedHere || pressed(spot.at)) ? crowded : free;
        const near = enemies
          .filter((c) => worth.get(c.id)! + holds.get(c.id)! > 0 && distanceBetween(spot.at, c.at!) <= range)
          .sort((a, b) => rank([b], 0)[0] - rank([a], 0)[0] || rank([b], 0)[1] - rank([a], 0)[1]);
        for (const first of near) {
          const others = many > 1
            ? near.reduce<Combatant[]>((so, c) => (
              c !== first && so.length < many - 1 && (!casting.near || distanceBetween(first.at!, c.at!) <= casting.near) &&
              (!spread || [first, ...so].every((o) => distanceBetween(o.at!, c.at!) <= spread)) ? [...so, c] : so), [])
            : [];
          if (!beats(rank([first, ...others], spot.cost), best?.rank) || !speaks(spot.at) || !sees(spot.at, first.at!)) continue;
          // Chain Lightning leaps from the first, and the rest are pointed at.
          const hit = [first, ...others.filter((c) => casting.near || sees(spot.at, c.at!))];
          const r = rank(hit, spot.cost);
          if (beats(r, best?.rank)) take(r, hit, spot);
        }
      }
      continue;
    }

    // Everybody it could be on, from here: when that would not do, none of it will.
    if (!beats(rank(enemies, 0), best?.rank)) continue;
    // §252: a vrock does not mind screeching at another demon.
    const minded = effect.kind === 'save' && !effect.rolls.length && effect.inflicts ? friends.filter((c) => !sparedBy(view, c, effect.inflicts!)) : friends;
    const catches = (placed: Placed): Combatant[] | null =>
      !spares && caughtIn(sight, area, placed, caster.id, minded).length ? null : caughtIn(sight, area, placed, caster.id, enemies);

    if (area.self) {
      // Out of its own hands, so every square it could stand on is another cone.
      const within = area.feet * (isRooted(area) ? 1 : 2);
      for (const spot of spots) {
        // A cone reaches only whom it can see, and drawing one is the dear part.
        const close = enemies.filter((c) => distanceBetween(c.at!, spot.at) <= within
          && (!isRooted(area) || clearLine(sight, spot.at, c.at!)));
        if (!close.length || !beats(rank(close, spot.cost), best?.rank) || !speaks(spot.at)) continue;
        const ways: Placed[] = !isRooted(area)
          ? centres(sight, area, close).filter((at) => mayPlace(sight, area, spot.at, range, at) && clearLine(sight, spot.at, at)).map((at) => ({ at, angle: 0 }))
          : isAimed(area)
            ? close.map((c) => ({ at: spot.at, angle: Math.atan2(c.at!.y - spot.at.y, c.at!.x - spot.at.x) }))
            : [{ at: spot.at, angle: 0 }];
        for (const placed of ways) {
          const hit = catches(placed);
          if (!hit?.length) continue;
          const r = rank(hit, spot.cost);
          if (r[1] > 0 && beats(r, best?.rank)) take(r, hit, spot, placed);
        }
      }
      continue;
    }

    for (const at of centres(sight, area, enemies)) {
      const placed = { at, angle: 0 };
      const hit = catches(placed);
      if (!hit?.length || !beats(rank(hit, 0), best?.rank) || rank(hit, 0)[1] <= 0) continue;
      const ground = area.notYou || spares ? null : new Set(groundOf(area, placed).map(keyOf));
      const spot = spots.find((s) => !ground?.has(keyOf(s.at)) && speaks(s.at) && sees(s.at, at));
      const r = spot && rank(hit, spot.cost);
      if (spot && r && beats(r, best?.rank)) take(r, hit, spot, placed);
    }
  }
  return best?.plan ?? null;
}

/** §252: a gaze or a burst for its bonus action, from where it ends up. */
export const bestBonus = (view: FightView, sight: SightContext, caster: MonsterCombatant, foes: readonly string[], spot: Spot): CastPlan | null =>
  bestCast(view, sight, caster, foes, [spot], undefined, [...burstOptions(view, caster, false, true), ...spellOptions(view, caster, true)]);

/** §246: what its Multiattack lets it use from here, each with the attacks it costs. */
export function bestAlongside(view: FightView, sight: SightContext, caster: MonsterCombatant, foes: readonly string[], spot: Spot, foeId?: string, left?: Left): Alongside[] {
  const block = view.monsterById(caster.monsterId);
  return (block ? swapsOf(block) : []).flatMap(({ uses, drop, from }) => {
    const cast = bestCast(view, sight, caster, foes, [spot], (ability, label) =>
      uses.some((u) => u.ability === ability && (!u.spell || u.spell === label)),
    undefined, foeId && left ? { foeId, before: () => left(drop, from) } : undefined);
    return cast ? [{ cast, drop, ...(from ? { from } : {}) }] : [];
  });
}

/** §246: the rounds it can throw, each swing with its poison on it. */
export const roundsOf = (monster: Monster, oneAttack = false): Strike[][] =>
  routineOptions(monster, oneAttack).map((round) => round.map((strike) => withRider(monster, strike)));

/** §258: which of these blows would leave them as a later one wants them. */
const grabbing = (view: FightView, target: Combatant, wants: Wants, before: readonly Strike[]): Strike[] =>
  before.filter((s) => s.inflicts?.hold.conditions.some((id) => wants.any.includes(id) || wants.mine.includes(id)) && !sparedBy(view, target, s.inflicts.hold));

/** §258: whether an attack may be used on them, or will be by the time the
    round comes to it: a claw that grabs, and then the bite. */
export const mayStrike = (view: FightView, by: string) => (strike: Strike, foeId: string, before: Strike[]): boolean => {
  const { wants, inflicts } = strike;
  const target = (wants || inflicts?.hold.attached || inflicts?.hold.alone) && view.encounter.combatants.find((c) => c.id === foeId);
  return !target || !refusal(view, target, by, strike, true) || (!!wants && grabbing(view, target, wants, before).length > 0);
};

/** §246: and what the poison of one is worth on somebody it hits. */
export function biteWorth(view: FightView, target: Combatant, strike: Strike): number {
  const { bites, dc, hold } = strike.inflicts ?? {};
  if (!bites || dc === undefined || !hold) return 0;
  const against = bites.type === 'poison' ? [...new Set([...hold.conditions, 'poisoned'])] : hold.conditions;
  const odds = saveOddsFor(view, view.roster, target, hold.save, { spell: !!strike.spell, against });
  if (!odds) return 0;
  const fails = failChanceOf(odds, dc);
  return average([bites]) * (fails + (bites.half ? (1 - fails) / 2 : 0));
}

/** §252: what the forecast counts of it: each attack's poison on a hit, averaged
    over the party. A block that lists it among the blow's own dice has it taken
    out of them, so that it is counted once. */
export function poisonOf(view: FightView, monster: Monster, party: readonly Combatant[]): { monster: Monster; poison?: Record<string, number> } {
  const poison: Record<string, number> = {};
  if (!party.length) return { monster };
  const actions = monster.actions.flatMap((action) => {
    if (action.toHit === undefined || !action.damage?.length) return action;
    const strike = withRider(monster, { label: action.name, toHit: action.toHit, damage: action.damage });
    // §258: a stomp waits for somebody prone, which nobody can forecast.
    if (strike.wants && !strike.wants.willing) return [];
    const worth = party.reduce((sum, c) => sum + biteWorth(view, c, strike), 0) / party.length;
    if (!worth) return action;
    poison[action.name] = worth;
    return strike.damage === action.damage ? action : { ...action, damage: strike.damage };
  });
  if (Object.keys(poison).length) return { monster: { ...monster, actions }, poison };
  return { monster: actions.length < monster.actions.length ? { ...monster, actions } : monster };
}

/** A breath spent, and what it is. Nobody counters one. */
function burstFor(view: FightView, roster: Roster, id: string, { ability, label, bonus }: CastPlan): Option | undefined {
  const c = activeEncounter(roster).combatants.find((one) => one.id === id);
  return c?.kind === 'monster' ? [...burstOptions(view, c, false, bonus), ...webOptions(view, c)].find((o) => o.ability === ability && o.casting.label === label) : undefined;
}

function payBurst(view: FightView, roster: Roster, id: string, plan: CastPlan): { roster: Roster; casting: Casting; spares?: boolean } | null {
  const { ability, label, bonus } = plan;
  const enc = activeEncounter(roster);
  const c = enc.combatants.find((one) => one.id === id);
  const found = burstFor(view, roster, id, plan);
  const block = c?.kind === 'monster' ? view.monsterById(c.monsterId) : undefined;
  const own = (bonus ? block?.bonusActions : block?.actions)?.find((a) => a.name === ability);
  if (!c || !found || !own) return null;
  const spent = spendMonsterAbilityUse(setMonsterTurnSlot(enc, id, bonus ? 'bonusActionSpent' : 'actionSpent'), id, own);
  return {
    roster: updateEncounter(roster, appendLog(spent, `${combatantName(c, roster)} uses ${label}.`)),
    casting: found.casting, ...(found.spares ? { spares: true } : {}),
  };
}

/**
 * The plan, done: from where it now stands, on whoever is still there. Null
 * when nobody is, and then nothing has been spent.
 */
export function castPlanned(view: FightView, roster: Roster, casterId: string, plan: CastPlan, field: StrikeContext, rng: Rng): Roster | null {
  const standing = (r: Roster) => {
    const live = now(view, r);
    return live.encounter.combatants.filter((c) => (c.kind === 'monster' ? c.hp > 0 : plan.placed || hpNowIn(live, r, c) > 0));
  };
  const caster = standing(roster).find((c) => c.id === casterId);
  const { placed } = plan;
  // §258: the claws may have missed, and then there is nobody to bite.
  const use = plan.spellId ? undefined : burstFor(view, roster, casterId, plan)?.casting.effect;
  const wants = use?.kind === 'save' ? use.wants : undefined;
  const wanted = (r: Roster) => standing(r).filter((c) => plan.targetIds.includes(c.id) && !lacks(now(view, r), c, casterId, wants, true));
  if (!caster?.at || !wanted(roster).length) return null;
  const { ability, spellId } = plan;
  const paid = spellId
    ? payMonsterCast(view, roster, { id: casterId, ability, spellId, slot: plan.bonus ? 'bonusActionSpent' : 'actionSpent' }, field, rng)
    : payBurst(view, roster, casterId, plan);
  if (!paid) return null;
  const { casting } = paid;
  let out = paid.roster;
  if (!casting) return out;
  const { effect, area, label } = casting;
  const by = { name: combatantName(caster, roster), id: casterId };
  // Whoever is in it, and not only the ones it was meant for.
  const inIt = area && placed ? caughtIn(field.sight, area, placed, casterId, standing(out)) : wanted(out);
  const hit = 'spares' in paid && paid.spares ? inIt.filter((c) => c.kind === 'character') : inIt;
  if (!hit.length) return out;
  if (effect.kind === 'strikes') return strikesInto(now(view, out), field, out, by, effect.strikes, hit[0], undefined, rng);
  if (effect.kind === 'heal') return arrive(now(view, out), out, { by, label, effect, spell: casting.spell }, hit.map((c) => c.id), rng);
  if (effect.kind !== 'save' && effect.kind !== 'sure') return out;
  const from = placed?.at ?? caster.at;
  const land = (what: typeof effect, asks: boolean) => {
    out = arrive(now(view, out), out, {
      by, label, effect: what, spell: casting.spell, coverAt: (at) => lineOfSight(field.sight, from, at).cover, ...(asks ? { asks: field } : {}),
    }, hit.map((c) => c.id), rng);
  };
  if (effect.kind === 'sure') {
    // Asked about once, however many darts, and none of them is for a body.
    for (let i = 0; i < effect.times && hpNowIn(now(view, out), out, hit[0]) > 0; i++) land({ ...effect, rolls: i ? effect.laterRolls ?? effect.rolls : effect.rolls, times: 1 }, i === 0);
  } else land(effect, true);
  // §214: after the last dart, like any other volley.
  return rebukes(now(view, out), paid.roster, out, casterId, field, rng);
}
