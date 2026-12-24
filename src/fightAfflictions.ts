import { appendLog, currentCombatant } from './encounter';
import type { Affliction, Combatant } from './encounter';
import { setConditionSource, toggleMonsterCondition } from './monsterInstance';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { setPlayConditionSource, toggleCondition } from './play';
import { parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import type { SpellHold } from './engine/spellEffects';
import { CONDITIONS_BY_ID, INCAPACITATING } from './data/conditions';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { landDamage } from './fightDamage';
import { rollSave, saveOddsFor } from './fightSaves';

/**
 * §167: a condition a spell put on somebody, and everything that takes it off.
 *
 * The condition itself goes where conditions have always lived, so every rule
 * that reads one already works. What is new is the *reason* for it, kept on
 * the fight: whose spell, against what DC, when they save again and what ends
 * it early. Without that, Hold Person was a tag somebody had to remember to
 * remove.
 *
 * Three things can end one. A turn's edge (`turnEdge`): a clock runs out or a
 * save is made. And after any write at all (`settleAfflictions`): the caster
 * stopped concentrating, or the creature was hurt. The second compares the
 * roster before with the roster after instead of asking every door that deals
 * damage to report in, so a hit point typed by hand counts too.
 *
 * Removing the condition by hand is always allowed, and forgets the reason.
 */

const says = (id: string) => (CONDITIONS_BY_ID[id]?.name ?? id).toLowerCase();
export const listed = (ids: string[]) => ids.map(says).join(' and ');

const say = (roster: Roster, line: string): Roster =>
  updateEncounter(roster, appendLog(activeEncounter(roster), line));

/** The view with its two stores moved on to the roster being built. */
const now = (view: FightView, roster: Roster): FightView => ({
  ...view,
  roster,
  encounter: activeEncounter(roster),
});

const find = (roster: Roster, id: string) =>
  activeEncounter(roster).combatants.find((c) => c.id === id);

const withAfflictions = (roster: Roster, next: Affliction[]): Roster =>
  updateEncounter(roster, { ...activeEncounter(roster), afflictions: next.length ? next : undefined });

const afflictionsIn = (roster: Roster): Affliction[] => activeEncounter(roster).afflictions ?? [];

/** On or off, in whichever store owns it, with who caused it. */
function setCondition(view: FightView, roster: Roster, c: Combatant, id: string, by: string | undefined): Roster {
  const on = by !== undefined;
  const has = conditionsOf(now(view, roster), c).includes(id);
  if (c.kind === 'monster') {
    const enc = activeEncounter(roster);
    return updateEncounter(
      roster,
      setConditionSource(has === on ? enc : toggleMonsterCondition(enc, c.id, id), c.id, id, by),
    );
  }
  const entry = roster.entries.find((e) => e.id === c.rosterId);
  if (!entry) return roster;
  return updatePlay(
    roster,
    entry.id,
    setPlayConditionSource(has === on ? entry.play : toggleCondition(entry.play, id), id, by),
  );
}

/** Why a spell does nothing to this one, before any die is rolled. */
export function sparedBy(view: FightView, c: Combatant, hold: SpellHold): string | null {
  if (c.kind === 'character') {
    if (hold.only === 'beast') return 'not a beast';
    // Every species in either edition is a humanoid, and only elves are sleepless.
    return hold.sleepless && /^elf\b/.test(view.buildOf(c.rosterId)?.race.id ?? '') ? 'does not sleep' : null;
  }
  const monster = view.monsterById(c.monsterId);
  if (!monster) return null;
  const type = monster.type.toLowerCase();
  if (hold.only && !type.includes(hold.only)) return `not a ${hold.only}`;
  const spared = hold.spares?.find((t) => type.includes(t));
  if (spared) return `${spared === 'undead' ? spared : `${spared}s`} are unaffected`;
  if (hold.mindless !== undefined && monster.scores.int <= hold.mindless) return 'too mindless';
  if (hold.sleepless && monster.conditionImmunities.includes('exhaustion')) return 'does not sleep';
  return landing(view, c, hold).length ? null : `immune to being ${listed(hold.conditions.slice(0, 1))}`;
}

/** Which of its conditions can land on this one at all. */
function landing(view: FightView, c: Combatant, hold: Pick<SpellHold, 'conditions' | 'together'>): string[] {
  if (c.kind !== 'monster') return hold.conditions;
  const immune = view.monsterById(c.monsterId)?.conditionImmunities ?? [];
  if (hold.together && immune.includes(hold.conditions[0])) return [];
  return hold.conditions.filter((id) => !immune.includes(id));
}

/** Whether a creature type has a harder time of it: undead, against sunlight. */
export function weakTo(view: FightView, c: Combatant, hold: SpellHold | undefined): boolean {
  const type = c.kind === 'monster' ? view.monsterById(c.monsterId)?.type.toLowerCase() : undefined;
  return !!type && !!hold?.weak?.some((t) => type.includes(t));
}

/** Put them on, and whatever being incapacitated costs a caster. */
function applyConditions(view: FightView, roster: Roster, c: Combatant, ids: string[], by: string): Roster {
  let out = ids.reduce((r, id) => setCondition(view, r, c, id, by), roster);
  if (c.kind !== 'character' || !ids.some((id) => INCAPACITATING.includes(id))) return out;
  const entry = out.entries.find((e) => e.id === c.rosterId);
  if (entry?.play.concentratingOn) {
    const lost = entry.play.concentratingOn;
    out = updatePlay(out, entry.id, { ...entry.play, concentratingOn: undefined });
    out = say(out, `${combatantName(c, out)} loses concentration on ${lost}.`);
  }
  return out;
}

/**
 * A save has been failed: the conditions go on, and the reason is written down.
 *
 * Prone is put on and let go of. Nothing about a spell ending stands anybody
 * up, so there is nothing to keep.
 */
export function afflict(
  view: FightView,
  roster: Roster,
  target: Combatant,
  { by, label, dc, spell, hold }: { by: string; label: string; dc: number; spell: boolean; hold: SpellHold },
): { roster: Roster; landed: string[] } {
  const landed = landing(view, target, hold);
  if (!landed.length) return { roster, landed };
  const had = conditionsOf(now(view, roster), target);
  let out = applyConditions(view, roster, target, landed, by);
  // What they already had from something else is not this spell's to take off.
  const mine = landed.filter((id) => id !== 'prone' && !had.includes(id));
  if (!mine.length) return { roster: out, landed };

  const enc = activeEncounter(out);
  const casterUp = currentCombatant(enc)?.id === by;
  const clock =
    hold.lasts === 'your next turn starts'
      ? { at: 'start' as const, left: 1 }
      : hold.lasts === 'your next turn ends'
        ? { at: 'end' as const, left: casterUp ? 2 : 1 }
        : hold.rounds
          ? { at: 'start' as const, left: hold.rounds }
          : undefined;
  const made: Affliction = {
    id: `aff${enc.nextSeq}`,
    on: target.id,
    by,
    label,
    conditions: mine,
    save: { ability: hold.save, dc, spell },
    passes: 0,
    fails: 0,
    ...(hold.repeat ? { repeat: hold.repeat } : {}),
    ...(hold.hurts ? { hurts: { dice: hold.hurts.dice, type: hold.hurts.type } } : {}),
    ...(hold.need ? { need: hold.need } : {}),
    ...(hold.worsens ? { worsens: hold.worsens } : {}),
    ...(hold.onDamage ? { onDamage: hold.onDamage } : {}),
    ...(hold.concentration ? { concentration: true as const } : {}),
    ...(clock ? { clock } : {}),
  };
  out = updateEncounter(out, { ...enc, nextSeq: enc.nextSeq + 1 });
  return { roster: withAfflictions(out, [...afflictionsIn(out), made]), landed };
}

/** It ends: off come the conditions, unless another spell is holding them on. */
function end(view: FightView, roster: Roster, a: Affliction, why: string): Roster {
  const rest = afflictionsIn(roster).filter((x) => x.id !== a.id);
  let out = withAfflictions(roster, rest);
  const c = find(out, a.on);
  if (!c) return out;
  for (const id of a.conditions) {
    const other = rest.find((x) => x.on === a.on && x.conditions.includes(id));
    out = setCondition(view, out, c, id, other?.by);
  }
  return say(out, `${combatantName(c, out)} is no longer ${listed(a.conditions)} — ${a.label}, ${why}.`);
}

/** Another save against it, and whatever that settles. */
function saveAgain(view: FightView, roster: Roster, a: Affliction, rng: Rng, advantage = false): Roster {
  const c = find(roster, a.on);
  const odds =
    c &&
    saveOddsFor(now(view, roster), roster, c, a.save.ability, {
      spell: a.save.spell,
      against: a.conditions,
      ...(advantage ? { up: 'just hurt' } : {}),
    });
  if (!c || !odds) return roster;
  const save = rollSave(odds, a.save.ability, a.save.dc, rng);
  let out = say(roster, `${combatantName(c, roster)} — ${save.text} against ${a.label}.`);
  const next = { ...a, passes: a.passes + (save.pass ? 1 : 0), fails: a.fails + (save.pass ? 0 : 1) };
  const need = a.need ?? 1;
  if (next.passes >= need) return end(view, out, a, 'the save is made');

  const put = (made: Affliction) =>
    withAfflictions(out, afflictionsIn(out).map((x) => (x.id === a.id ? made : x)));
  if (a.need && next.fails >= need) {
    // Settled the other way: no more saves, and it may have got worse.
    const { repeat: _repeat, worsens, ...settled } = next;
    if (!worsens) return put(settled);
    const worse = landing(view, c, { conditions: worsens });
    if (!worse.length) return end(view, out, a, `immune to being ${listed(worsens)}`);
    for (const id of a.conditions) out = setCondition(view, out, c, id, undefined);
    out = applyConditions(view, out, c, worse, a.by);
    return say(put({ ...settled, conditions: worse }), `${combatantName(c, roster)} is ${listed(worse)}.`);
  }
  out = put(next);
  if (!save.pass && a.hurts) {
    const parsed = parseNotation(a.hurts.dice);
    const dealt = parsed ? rollNotation(parsed, rng).total : 0;
    out = say(out, `${a.label} deals ${dealt} ${a.hurts.type}.`);
    out = landDamage(now(view, out), out, c, dealt, a.by, rng);
  }
  return out;
}

/** One combatant's turn starts or ends: their saves, and the clocks on it. */
export function turnEdge(
  view: FightView,
  roster: Roster,
  id: string,
  edge: 'start' | 'end',
  rng: Rng,
): Roster {
  let out = roster;
  for (const { id: which } of afflictionsIn(roster)) {
    const a = afflictionsIn(out).find((x) => x.id === which);
    if (!a) continue;
    if (a.by === id && a.clock?.at === edge) {
      if (a.clock.left <= 1) {
        out = end(view, out, a, 'it has run its course');
        continue;
      }
      const ticked = { ...a, clock: { ...a.clock, left: a.clock.left - 1 } };
      out = withAfflictions(out, afflictionsIn(out).map((x) => (x.id === which ? ticked : x)));
    }
    const fresh = afflictionsIn(out).find((x) => x.id === which)!;
    if (fresh.on === id && fresh.repeat === edge) {
      const c = find(out, id);
      // Nobody rolls for a corpse.
      if (c && (c.kind === 'character' || hpNowIn(now(view, out), out, c) > 0)) {
        out = saveAgain(view, out, fresh, rng);
      }
    }
  }
  return out;
}

const hpAt = (view: FightView, roster: Roster, id: string): number | null => {
  const c = find(roster, id);
  if (!c) return null;
  // Temporary hit points are lost to damage as well.
  const temp = c.kind === 'character' ? (roster.entries.find((e) => e.id === c.rosterId)?.play.tempHp ?? 0) : 0;
  return hpNowIn(now(view, roster), roster, c) + temp;
};

/** After any write: what the change has ended. */
export function settleAfflictions(view: FightView, before: Roster, after: Roster, rng: Rng): Roster {
  if (!afflictionsIn(after).length) return after;
  const old = new Map(afflictionsIn(before).map((a) => [a.id, a]));
  let out = after;
  for (const { id } of afflictionsIn(after)) {
    const a = afflictionsIn(out).find((x) => x.id === id);
    if (!a) continue;
    const c = find(out, a.on);
    // The creature left, or somebody took the condition off by hand.
    const still = c ? conditionsOf(now(view, out), c).filter((x) => a.conditions.includes(x)) : [];
    if (!still.length) {
      out = withAfflictions(out, afflictionsIn(out).filter((x) => x.id !== id));
      continue;
    }
    if (a.concentration) {
      const caster = find(out, a.by);
      const holding =
        caster?.kind === 'monster' ||
        (caster && out.entries.find((e) => e.id === caster.rosterId)?.play.concentratingOn === a.label);
      if (!holding) {
        out = end(view, out, a, 'concentration ended');
        continue;
      }
    }
    if (a.onDamage && old.has(id)) {
      const [was, is] = [hpAt(view, before, a.on), hpAt(view, after, a.on)];
      if (was !== null && is !== null && is < was) {
        out =
          a.onDamage === 'ends'
            ? end(view, out, a, 'they were hurt')
            : saveAgain(view, out, a, rng, a.onDamage === 'saves with advantage');
      }
    }
  }
  return out;
}

/** A new casting of a held spell lets go of whoever the last one held. */
export function releaseHeldBy(view: FightView, roster: Roster, by: string): Roster {
  return afflictionsIn(roster)
    .filter((a) => a.by === by && a.concentration)
    .reduce((out, a) => end(view, out, a, 'cast again'), roster);
}
