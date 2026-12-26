import { answers, hasFeature, namersOf } from './callFacts';
import { appendLog, currentCombatant, distanceBetween, isRunning, sortCombatants, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import type { BuildContext } from './engine/character';
import { applyDefences, DAMAGE_TYPES, parseDefence } from './engine/defences';
import type { Defences } from './engine/defences';
import type { Rng } from './engine/dice';
import { calledDice } from './engine/forgeDice';
import { sizeRank } from './engine/shove';
import type { Cover } from './engine/sight';
import type { SpellHold } from './engine/spellEffects';
import type { Strike } from './engine/strikes';
import { afflict, clingsTo, now } from './fightAfflictions';
import { landDamage } from './fightDamage';
import { conditionsOf, defencesOf, hpNowIn, sanctuariesOver, sizeOf, sourcesOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { rollSave, saveOddsFor } from './fightSaves';
import { combatantName } from './hitPoints';
import { without } from './masteryHits';
import { resourceLeft } from './play';
import type { Nudge } from './play';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { ClassId } from './types';

/**
 * §253: what a Reckoner and a Harrier do with a hit, or make of a roll, besides
 * the die §244 gave them. All of it hangs on whom they have named, and none of
 * it is a choice, so nobody is asked.
 */

const STEEL = ['bludgeoning', 'piercing', 'slashing'];

const buildOf = (view: FightView, c: Combatant) => (c.kind === 'character' ? view.buildOf(c.rosterId) : undefined);
const dcOf = (ctx: BuildContext, classId: ClassId) => ctx.spellcasting.sources.find((s) => s.classId === classId)?.saveDc;
const near = (a: Combatant, b: Combatant, feet: number) => !!a.at && !!b.at && distanceBetween(a.at, b.at) <= feet;

/** The swings, as this one makes them at that one. `view` is the write so far. */
export function sharpened(view: FightView, attacker: Combatant | undefined, target: Combatant, strikes: Strike[]): Strike[] {
  if (!attacker) return strikes;
  const { encounter } = view;
  if (attacker.kind === 'monster') {
    const elsewhere = (name: string) => namersOf(view, attacker.id, 'quarry', name).filter((c) => c.id !== target.id);
    const hampered = elsewhere('Between').some((c) => near(c, target, 10)) ? 'Between'
      : elsewhere('Pinned').some((c) => encounter.afflictions?.some((a) => a.on === attacker.id && a.by === c.id && a.rooted)) ? 'Pinned'
      : undefined;
    // §258: a bugbear's morningstar on somebody it is holding.
    const holds = conditionsOf(view, target).includes('grappled') && sourcesOf(view, target).grappled === attacker.id;
    // §262: and a cloaker's bite on whoever it is wrapped round.
    const clings = clingsTo(view, attacker.id) === target.id;
    if (!hampered && !(holds && strikes.some((s) => s.grip)) && !(clings && strikes.some((s) => s.inflicts?.hold.attached))) return strikes;
    return strikes.map((s) => ({
      ...(hampered ? { hampered } : {}), ...(s.grip && holds ? { favoured: 'its grip' } : clings && s.inflicts?.hold.attached ? { favoured: 'holding on' } : {}), ...s,
      ...(s.grip?.dice && holds ? { damage: s.damage.map((d, i) => (i ? d : { ...d, dice: s.grip!.dice! })) } : {}),
    }));
  }
  let out = strikes;
  const mine = (name: string) => answers(view, attacker, target.id, 'quarry', name);
  const turn = view.roster.entries.find((e) => e.id === attacker.rosterId)?.play.turn;
  const current = currentCombatant(encounter)?.id;
  const steady = mine('Steady') && current === attacker.id && turn?.moved === 0;
  if (steady) out = out.map((s) => ({ ...s, critOn: Math.min(s.critOn ?? 20, 19) }));
  // §266: a Marshal's, at anything with more left than they have.
  if (hasFeature(view, attacker, 'Cut the Head Off') && hpNowIn(view, view.roster, target) > hpNowIn(view, view.roster, attacker)) {
    out = out.map((s) => ({ ...s, critOn: Math.min(s.critOn ?? 20, 19) }));
  }
  if (steady || mine('No Cover')) out = out.map((s) => ({ ...s, pastCover: true }));
  if (isRunning(encounter) && encounter.round === 1 && hasFeature(view, attacker, 'From Nowhere')) {
    const order = sortCombatants(encounter.combatants).map((c) => c.id);
    if (current && order.indexOf(target.id) > order.indexOf(current)) out = out.map((s) => ({ favoured: 'From Nowhere', ...s }));
  }
  return out;
}

/** Warded Ground: somebody beside a Warden has half cover from the Warden's quarry.
    §269: and anybody in their druid's trees has it from everybody. */
export const sheltered = (view: FightView, attacker: Combatant | undefined, target: Combatant, cover: Cover): Cover =>
  cover === 'none' && (sanctuariesOver(view, target).length > 0 || (!!attacker &&
  namersOf(view, attacker.id, 'quarry', 'Warded Ground').some((c) => c.id !== target.id && c.kind === target.kind && near(c, target, 10))))
    ? 'half' : cover;

/** What the target's defences come to against this attacker. */
export function defencesAgainst(view: FightView, attacker: Combatant | undefined, target: Combatant): Defences {
  const own = defencesOf(view, target);
  if (!attacker) return own;
  if (answers(view, attacker, target.id, 'quarry', 'Find the Seam')) {
    return { ...own, resist: own.resist?.filter((entry) => {
      const { types } = parseDefence(entry);
      return !types.length || types.some((type) => !STEEL.includes(type));
    }) };
  }
  if (!answers(view, target, attacker.id, 'reckoning', 'Standing Order')) return own;
  const ctx = buildOf(view, target)!;
  const pool = resourcesOf(ctx).find((r) => r.resource.id === 'reckonings');
  const play = target.kind === 'character' && view.roster.entries.find((e) => e.id === target.rosterId)?.play;
  return pool && play && resourceLeft(play, pool.key, pool.max) > 0
    ? { ...own, resist: [...new Set([...(own.resist ?? []), ...DAMAGE_TYPES.filter((type) => STEEL.includes(type))])] }
    : own;
}

/** Everything a hit leaves behind, once the blow itself is written. */
export function landCall(
  view: FightView,
  roster: Roster,
  attacker: Combatant,
  targetId: string,
  /** How many of the swings hit, and whether the Reckoning die was in one and hurt. */
  { struck, reckoned, blow }: { struck: number; reckoned: boolean; blow?: Strike },
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  const find = (r: Roster, id: string) => activeEncounter(r).combatants.find((c) => c.id === id);
  let out = roster;
  const say = (line: string) => {
    tell?.(line);
    out = updateEncounter(out, appendLog(activeEncounter(out), line));
  };
  const target = find(out, targetId);
  if (!struck || !target || !isRunning(activeEncounter(out))) return out;
  const name = combatantName(target, out);

  if (answers(now(view, out), target, attacker.id, 'reckoning', 'Blood Answers')) {
    const { total, through } = answered(now(view, out), target, attacker, struck);
    if (total > 0 && hpNowIn(now(view, out), out, attacker) > 0) {
      const line = `${combatantName(attacker, out)} — Blood Answers: ${through} necrotic for hitting ${name}.`;
      out = landDamage(now(view, out), out, find(out, attacker.id)!, through, target.id, rng);
      say(line);
    }
  }

  const ctx = buildOf(view, attacker);
  if (!ctx || hpNowIn(now(view, out), out, target) <= 0) return out;
  const marks = () => (activeEncounter(out).afflictions ?? []).filter((a) => a.by === attacker.id);
  /** The same one again starts over. It does not pile up. */
  const put = (label: string, hold: Partial<SpellHold>, line: string, dc = 0) => {
    out = without(out, marks().filter((a) => a.on === targetId && a.label === label).map((a) => a.id));
    out = afflict(now(view, out), out, find(out, targetId)!, {
      by: attacker.id, label, dc, spell: false,
      hold: { conditions: [], save: 'con', concentration: false, ...hold },
    }).roster;
    say(`${name} — ${label}: ${line}.`);
  };

  if (reckoned && hasFeature(view, attacker, 'Red Ink')) {
    put('Red Ink', { noHeal: true, lasts: 'your next turn ends' }, `no hit points back until ${combatantName(attacker, out)}'s next turn ends`);
  }
  if (reckoned && hasFeature(view, attacker, 'Kindling') && ctx.mods.cha > 0) {
    put('Kindling', { harms: { dice: `${ctx.mods.cha}`, type: 'fire', at: 'start' }, theirs: true }, `${ctx.mods.cha} fire as its next turn starts`);
  }

  const mine = (feature: string) => answers(now(view, out), attacker, targetId, 'quarry', feature);
  const dc = dcOf(ctx, 'harrier');
  if (mine('Hamstring') && sizeRank(sizeOf(view, target)) >= sizeRank('Large')) {
    put('Hamstring', { halfSpeed: true, theirs: true }, 'speed halved until its next turn ends');
  }
  if (dc && mine('Snare Shot') && !marks().some((a) => a.on === targetId && a.label === 'Snare Shot')) {
    const odds = saveOddsFor(now(view, out), out, find(out, targetId)!, 'str', { spell: false, by: attacker.id });
    const save = odds && rollSave(odds, 'str', dc, rng);
    if (save?.pass) {
      out = updateEncounter(out, appendLog(activeEncounter(out), `${name} — ${save.text} against Snare Shot.`));
      tell?.(`${name} saves against Snare Shot.`);
    } else if (save) {
      out = updateEncounter(out, appendLog(activeEncounter(out), `${name} — ${save.text} against Snare Shot.`));
      put('Snare Shot', { rooted: true, theirs: true }, 'speed 0 until its next turn ends');
    }
  }
  // §267: these are theirs to choose, so they wait on the turn until asked for.
  const entry = attacker.kind === 'character' && out.entries.find((e) => e.id === attacker.rosterId);
  const enc = activeEncounter(out);
  const once: Nudge['kind'][] = [
    ...(mine('Reel') ? ['reel' as const] : []),
    ...(blow?.hauls ?? []).filter((kind) => kind !== 'hadar' || !entry || entry.play.turn.onceUsed?.['Grasp of Hadar'] !== turnKeyOf(enc)),
  ];
  const fells = dc && mine('Fell the Giant') && sizeRank(sizeOf(view, target)) >= sizeRank('Large') &&
    !enc.usedOnce?.includes(`${attacker.id}:Fell the Giant`);
  if (entry && (once.length || fells)) {
    const on = turnKeyOf(enc);
    const type = blow?.damage[0]?.type.toLowerCase();
    const fresh: Nudge[] = [
      ...Array.from({ length: struck }, () => once.map((kind) => ({ on, id: targetId, kind }))).flat(),
      ...(fells ? [{ on, id: targetId, kind: 'fell' as const, ...(type ? { type } : {}), ...(blow?.magical ? { magical: true as const } : {}) }] : []),
    ];
    const nudges = [...(entry.play.turn.nudges ?? []).filter((n) => n.on === on), ...fresh];
    out = updatePlay(out, entry.id, { ...entry.play, turn: { ...entry.play.turn, nudges } });
  }
  const dice = calledDice(ctx).find((d) => d.call === 'quarry')?.dice;
  if (dc && dice && mine('Coat the Blade') &&
      applyDefences(100, { type: 'poison', magical: true }, defencesOf(now(view, out), target)).dealt > 0) {
    const label = 'Coat the Blade';
    // One creature at a time, or two from 11th. The oldest goes.
    const others = marks().filter((a) => a.label === label && a.on !== targetId);
    const over = others.slice(0, Math.max(0, others.length + 1 - (hasFeature(view, attacker, 'Two Doses') ? 2 : 1)));
    out = without(out, over.map((a) => a.id));
    put(label, { harms: { dice, type: 'poison', at: 'start' }, repeat: 'start' }, `${dice} poison at the start of each of its turns, until it saves`, dc);
  }
  return out;
}

/** §253: what a called creature takes for each hit on somebody whose Blood Answers. */
function answered(view: FightView, me: Combatant, foe: Combatant, times: number) {
  const total = Math.max(0, buildOf(view, me)?.mods.cha ?? 0) * times;
  return { total, through: applyDefences(total, { type: 'necrotic', magical: true }, defencesOf(view, foe)).dealt };
}
