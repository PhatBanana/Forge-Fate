import { appendLog, distanceBetween } from './encounter';
import type { Combatant, MonsterCombatant, Square } from './encounter';
import { setMonsterTurnSlot, spendMonsterUse, usesLeft } from './monsterInstance';
import type { MonsterTurnSlot } from './monsterInstance';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { parseUsage } from './data/monsters';
import type { Spell } from './data/spells';
import { caughtIn, groundOf, isAimed, isRooted, mayPlace } from './castGround';
import type { CastArea, Placed } from './castGround';
import { monsterCastingOf } from './casting';
import { castersOf } from './monsterSpells';
import type { MonsterCaster, MonsterSpell } from './monsterSpells';
import { expectedDamage } from './engine/enemyTurn';
import type { CastPlan, Spot } from './engine/enemyTurn';
import { expectedTotal, parseNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import { lineOfSight, walkable } from './engine/sight';
import type { SightContext } from './engine/sight';
import { reachOf } from './engine/spellEffects';
import type { SpellRoll } from './engine/spellEffects';
import { arrive, oddsAgainst } from './fightSpells';
import type { Casting } from './fightSpells';
import { failChanceOf, shareTaken } from './fightSaves';
import { acOf, hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { silencedAt } from './fightSight';
import { dropConcentration, now } from './fightAfflictions';
import { isShielded } from './fightReact';
import { counters } from './fightCounter';
import { strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { combatantName } from './hitPoints';
import { keyOf, TERRAIN_BY_KIND } from './terrain';

/**
 * A monster's own spells: paid for and answered (§205), and since §206 chosen.
 *
 * `bestCast` is what "Run it" would cast. It weighs damage and nothing else,
 * with the same plainness as `planTurn`: the average, by the chance of it. What
 * a Hold Person or a Fear is worth is a judgement about this table, so those
 * stay on the menu for the DM.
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
  if (uses && usesLeft(caster, uses.key, uses.times) <= 0) return null;
  let paid = setMonsterTurnSlot(enc, id, slot);
  if (uses) paid = spendMonsterUse(paid, id, uses.key);
  paid = appendLog(paid, `${combatantName(caster, roster)} casts ${spell.name}${level ? ` (level ${level})` : ''}.`);
  let next = updateEncounter(roster, paid);
  // Beginning the next one is what lets go of the last.
  if (spell.concentration) next = dropConcentration(next, caster);
  const met = counters(
    now(view, next), next, { caster, spell, level, unseen: /requiring no (?:spell )?components/i.test(list.ability.desc) }, field, rng,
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
  list: MonsterCaster;
  one: MonsterSpell;
  casting: Casting;
  /** Feet to whoever or wherever it is pointed at. */
  range: number;
  /** Uses left, and absent for what it can do all day. */
  left?: number;
}

const rangeOf = (spell: Spell): number => {
  const reach = reachOf(spell.range);
  // "1 mile" and "Sight" are further than any map here.
  return reach ? reach.ranged?.normal ?? reach.reach ?? 5 : Infinity;
};

/** The spells it could cast with its action now, that hurt somebody at once. */
function optionsFor(view: FightView, caster: MonsterCombatant): Option[] {
  const block = view.monsterById(caster.monsterId);
  if (!block) return [];
  const paidByAction = new Set([...block.traits, ...block.actions]);
  return castersOf(block, view.ruleset).flatMap((list) => {
    // One that recharges stays the DM's, as it does on the menu.
    if (!paidByAction.has(list.ability) || parseUsage(list.ability.usage)?.kind === 'recharge') return [];
    return list.spells.flatMap((one): Option[] => {
      const { spell, uses } = one;
      if (spell.castingTime !== 'action' || (spell.concentration && caster.concentratingOn)) return [];
      const left = uses && usesLeft(caster, uses.key, uses.times);
      if (left === 0) return [];
      const casting = monsterCastingOf(block, list, one, view.ruleset);
      const effect = casting?.effect;
      // Nobody here knows who is wearing metal.
      if (!casting || casting.guardians || spell.id === 'heat-metal') return [];
      if (effect?.kind !== 'strikes' && effect?.kind !== 'sure' && !(effect?.kind === 'save' && effect.rolls.length && !effect.rollOnly)) return [];
      // A wall wants two clicks and a reason.
      if (casting.area && isAimed(casting.area) && !casting.area.self) return [];
      // One that stays burns whoever is in it later on, and where is the DM's to say.
      if (casting.area && spell.concentration) return [];
      return [{ list, one, casting, range: rangeOf(spell), ...(left === undefined ? {} : { left }) }];
    });
  });
}

/** How far from where it stands one of those can hurt somebody, for the wash. */
export const castReach = (view: FightView, caster: MonsterCombatant): number =>
  Math.max(0, ...optionsFor(view, caster).map(({ casting: { area }, range }) =>
    area?.self ? area.feet : range + (area?.shape === 'sphere' ? area.feet : area ? area.feet / 2 : 0)));

const average = (rolls: SpellRoll[]): number =>
  rolls.reduce((sum, { dice }) => {
    const parsed = parseNotation(dice);
    return sum + (parsed ? expectedTotal(parsed) : 0);
  }, 0);

/** What it can be expected to do to this one, before where it is cast from. */
function worthOf(view: FightView, target: Combatant, casting: Casting): number {
  const { effect, spell } = casting;
  if (effect.kind === 'strikes') return expectedDamage(effect.strikes, acOf(view, target) ?? 10);
  if (effect.kind === 'sure' && casting.label === 'Magic Missile' && isShielded(view.roster, target)) return 0;
  if (effect.kind === 'sure') return average(effect.rolls) * effect.times;
  if (effect.kind !== 'save') return 0;
  const odds = oddsAgainst(view, view.roster, target, { effect, spell, foe: true });
  if (!odds || typeof odds === 'string') return 0;
  const fails = failChanceOf(odds, effect.dc);
  const { evasion } = odds;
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
 * goblin is the DM's to say. `foes` are the ones it knows about.
 */
export function bestCast(view: FightView, sight: SightContext, caster: MonsterCombatant, foes: readonly string[], squares: readonly Spot[]): CastPlan | null {
  const options = optionsFor(view, caster).sort((a, b) => b.one.level - a.one.level);
  if (!options.length) return null;
  const { encounter, roster } = view;
  const enemies = encounter.combatants.filter((c) => c.at && foes.includes(c.id));
  // Down, or hidden from it: it does not aim at them, and the DM should know.
  const unknown = encounter.combatants.filter((c) => c.kind === 'character' && c.at && !foes.includes(c.id));
  const friends = encounter.combatants.filter((c) => c.kind === 'monster' && c.id !== caster.id && c.at && c.hp > 0);
  const hps = new Map(enemies.map((c) => [c.id, hpNowIn(view, roster, c)]));
  const spots = [...squares].sort((a, b) => a.cost - b.cost);
  let best: { rank: Rank; plan: CastPlan } | undefined;

  for (const { list, one, casting, range, left } of options) {
    const { area, effect } = casting;
    const { spell, level } = one;
    const worth = new Map(enemies.map((c) => [c.id, worthOf(view, c, casting)]));
    const heard = spell.components?.v !== false;
    const speaks = (at: Square) => !heard || !silencedAt(encounter, at);
    const sees = (from: Square, to: Square) => distanceBetween(from, to) <= range && lineOfSight(sight, from, to).visible;

    const rank = (hit: Combatant[], cost: number): Rank => {
      const value = (c: Combatant) => worth.get(c.id)!;
      let kills = 0;
      let dealt = 0;
      for (const c of hit) {
        const hp = hps.get(c.id)!;
        if (value(c) >= hp) kills += 1;
        dealt += Math.min(hp, value(c));
      }
      return [kills, dealt * (1 - cost / FAR), -level, -cost];
    };
    const take = (r: Rank, hit: Combatant[], { at, cost }: Spot, placed?: Placed) => {
      const value = (c: Combatant) => worth.get(c.id)!;
      const also = area && placed ? caughtIn(sight, area, placed, caster.id, unknown).map((c) => c.id) : [];
      best = {
        rank: r,
        plan: {
          ability: list.ability.name, spellId: spell.id, label: spell.name, at, cost,
          kills: r[0], dealt: r[1] / (1 - cost / FAR),
          targetIds: hit.map((c) => c.id),
          expected: Object.fromEntries(hit.map((c) => [c.id, value(c)])),
          ...(placed ? { placed } : {}),
          ...(also.length ? { also } : {}),
          ...(level ? { level } : {}),
          ...(left === undefined ? {} : { left }),
        },
      };
    };

    if (!area) {
      const many = effect.kind === 'save' ? effect.limit ?? 1 : 1;
      for (const spot of spots) {
        const near = enemies
          .filter((c) => worth.get(c.id)! > 0 && distanceBetween(spot.at, c.at!) <= range)
          .sort((a, b) => rank([b], 0)[0] - rank([a], 0)[0] || rank([b], 0)[1] - rank([a], 0)[1]);
        for (const first of near) {
          const others = many > 1
            ? near.filter((c) => c !== first && (!casting.near || distanceBetween(first.at!, c.at!) <= casting.near)).slice(0, many - 1)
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
    const catches = (placed: Placed): Combatant[] | null =>
      caughtIn(sight, area, placed, caster.id, friends).length ? null : caughtIn(sight, area, placed, caster.id, enemies);

    if (area.self) {
      // Out of its own hands, so every square it could stand on is another cone.
      const within = area.feet * (isRooted(area) ? 1 : 2);
      for (const spot of spots) {
        const close = enemies.filter((c) => distanceBetween(c.at!, spot.at) <= within);
        if (!close.length || !beats(rank(close, spot.cost), best?.rank) || !speaks(spot.at)) continue;
        const ways: Placed[] = !isRooted(area)
          ? centres(sight, area, close).filter((at) => mayPlace(sight, area, spot.at, range, at) && lineOfSight(sight, spot.at, at).visible).map((at) => ({ at, angle: 0 }))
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
      const ground = area.notYou ? null : new Set(groundOf(area, placed).map(keyOf));
      const spot = spots.find((s) => !ground?.has(keyOf(s.at)) && speaks(s.at) && sees(s.at, at));
      const r = spot && rank(hit, spot.cost);
      if (spot && r && beats(r, best?.rank)) take(r, hit, spot, placed);
    }
  }
  return best?.plan ?? null;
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
  const wanted = (r: Roster) => standing(r).filter((c) => plan.targetIds.includes(c.id));
  if (!caster?.at || !wanted(roster).length) return null;
  const paid = payMonsterCast(view, roster, { id: casterId, ability: plan.ability, spellId: plan.spellId, slot: 'actionSpent' }, field, rng);
  if (!paid) return null;
  const { casting } = paid;
  let out = paid.roster;
  if (!casting) return out;
  const { effect, area, label } = casting;
  const by = { name: combatantName(caster, roster), id: casterId };
  // Whoever is in it, and not only the ones it was meant for.
  const hit = area && placed ? caughtIn(field.sight, area, placed, casterId, standing(out)) : wanted(out);
  if (!hit.length) return out;
  if (effect.kind === 'strikes') return strikesInto(now(view, out), field, out, by, effect.strikes, hit[0]);
  if (effect.kind !== 'save' && effect.kind !== 'sure') return out;
  const from = placed?.at ?? caster.at;
  const land = (what: typeof effect, asks: boolean) => {
    out = arrive(now(view, out), out, {
      by, label, effect: what, spell: true, coverAt: (at) => lineOfSight(field.sight, from, at).cover, ...(asks ? { asks: field } : {}),
    }, hit.map((c) => c.id), rng);
  };
  if (effect.kind === 'sure') {
    // Asked about once, however many darts, and none of them is for a body.
    for (let i = 0; i < effect.times && hpNowIn(now(view, out), out, hit[0]) > 0; i++) land({ ...effect, rolls: i ? effect.laterRolls ?? effect.rolls : effect.rolls, times: 1 }, i === 0);
  } else land(effect, true);
  return out;
}
