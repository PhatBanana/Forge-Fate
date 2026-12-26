import { appendLog, distanceBetween } from './encounter';
import type { Combatant } from './encounter';
import { answers, besides, hasFeature } from './callFacts';
import { rollDie } from './engine/dice';
import type { Rng } from './engine/dice';
import { psionicDice } from './engine/forgeDice';
import { asMelee, maxReach } from './engine/strikes';
import { now } from './fightAfflictions';
import { hpNowIn } from './fightFacts';
import type { FightView } from './fightFacts';
import { mayReact } from './fightReact';
import type { Answer, Choice, ReactContext } from './fightReact';
import type { StrikeContext, strikesInto } from './fightStrike';
import { signed } from './format';
import { combatantName } from './hitPoints';
import { resourceLeft, setTurnSlot, spendResource } from './play';
import { strikeFor } from './rage';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §268: what this app's own classes do about something happening to a friend.
 *
 * `fightReact.ts` asks the one who was hit. These ask whoever is standing near
 * them: a Warden before the roll, a Marshal or an Adept once it has landed, and
 * an Adept over a saving throw. Each is asked in turn until one of them says yes.
 */

type Friend = Combatant & { kind: 'character' };

const playIn = (roster: Roster, c: Friend) => roster.entries.find((e) => e.id === c.rosterId)!.play;

const reacted = (roster: Roster, c: Friend) => updatePlay(roster, c.rosterId, setTurnSlot(playIn(roster, c), 'reaction', true));

const levelOf = (ctx: NonNullable<ReturnType<FightView['buildOf']>>, id: string) =>
  ctx.slices.find(({ klass }) => klass.id === id)?.entry.level ?? 0;

/** What they have left of it, or null when that is nothing. */
export function poolLeft(view: FightView, roster: Roster, c: Friend, id: 'psi-dice' | 'commands') {
  const ctx = view.buildOf(c.rosterId);
  const found = ctx && resourcesOf(ctx).find((r) => r.resource.id === id);
  const left = found ? resourceLeft(playIn(roster, c), found.key, found.max) : 0;
  if (!ctx || !found || left <= 0) return null;
  return {
    ctx,
    left,
    die: psionicDice(ctx)?.die ?? 6,
    spend: (r: Roster, n = 1) => updatePlay(r, c.rosterId, spendResource(playIn(r, c), found.key, found.max, n)),
  };
}

/** A Warden's Interpose, asked before the die is thrown because it changes how. */
export function interpose(
  view: FightView,
  roster: Roster,
  attacker: Combatant | undefined,
  target: Combatant,
  by: string | undefined,
  { react }: ReactContext,
): { roster: Roster; by: string; line: string; plain: string } | null {
  if (!react || attacker?.kind !== 'monster' || target.kind !== 'character') return null;
  const live = now(view, roster);
  const them = combatantName(target, roster);
  for (const o of besides(live, target, 'Interpose', 5)) {
    if (!answers(live, o, attacker.id, 'quarry', 'Interpose') || !mayReact(live, roster, o)) continue;
    const label = `${by ?? 'Something'} swings at ${them}`;
    if (react(o, { label, then: 'aid' }, [{ id: 'interpose', label: 'Interpose' }]) !== 'interpose') continue;
    const name = combatantName(o, roster);
    return {
      roster: reacted(roster, o), by: o.id,
      line: `${name} gets in the way (Interpose): disadvantage on the roll at ${them}.`,
      plain: `${name} gets in the way.`,
    };
  }
  return null;
}

/** Turn It Back: one weapon attack when the blow a Warden stepped into missed. It costs nothing, so nobody is asked. */
export function turnBack(
  view: FightView,
  roster: Roster,
  wardenId: string | undefined,
  foeId: string,
  field: StrikeContext,
  swing: typeof strikesInto,
  rng: Rng,
  tell?: (line: string) => void,
): Roster {
  const live = now(view, roster);
  const c = live.encounter.combatants.find((one) => one.id === wardenId);
  const foe = live.encounter.combatants.find((one) => one.id === foeId);
  if (c?.kind !== 'character' || !foe || !hasFeature(live, c, 'Turn It Back')) return roster;
  if (hpNowIn(live, roster, foe) <= 0 || hpNowIn(live, roster, c) <= 0) return roster;
  const ctx = view.buildOf(c.rosterId)!;
  const feet = c.at && foe.at ? distanceBetween(c.at, foe.at) : undefined;
  const lines = ctx.attacks.filter((a) => a.hand !== 'off').map((a) => strikeFor(ctx, playIn(roster, c), a));
  const near = lines.flatMap((s) => asMelee(s) ?? []).find((s) => feet === undefined || feet <= maxReach(s));
  const far = lines.find((s) => s.range?.ranged && (feet === undefined || feet <= s.range.ranged.long));
  const weapon = near ?? far;
  if (!weapon) return roster;
  const name = combatantName(c, roster);
  const heard = (line: string) => {
    tell?.(line);
    field.reacted?.(line);
  };
  const line = `${name} turns it back on ${combatantName(foe, roster)} (Turn It Back).`;
  heard(line);
  const said = updateEncounter(roster, appendLog(activeEncounter(roster), line));
  return swing(now(view, said), { ...field, reacted: undefined }, said, { name, id: c.id }, [weapon], foe, { tell: heard }, rng);
}

/** Still, and a Marshal's Cover Them: less damage from a blow that has landed on a friend. */
export function coverFor(
  view: FightView,
  roster: Roster,
  target: Combatant,
  by: string | undefined,
  strike: string,
  types: string[],
  { react }: ReactContext,
  rng: Rng,
): Answer | null {
  if (!react || target.kind !== 'character' || !types.length) return null;
  const live = now(view, roster);
  const them = combatantName(target, roster);
  const still = besides(live, target, 'Still', 30);
  const cover = besides(live, target, 'Cover Them', 5);
  for (const o of new Set([...still, ...cover])) {
    if (!mayReact(live, roster, o)) continue;
    const psi = still.includes(o) ? poolLeft(live, roster, o, 'psi-dice') : null;
    const command = cover.includes(o) ? poolLeft(live, roster, o, 'commands') : null;
    const choices: Choice[] = [
      ...(psi ? [{ id: 'still', label: `Still, a psi die (${psi.left} left)` }] : []),
      ...(command ? [{ id: 'cover-them', label: `Cover Them, a Command (${command.left} left)` }] : []),
    ];
    if (!choices.length) continue;
    const took = react(o, { label: `${by ?? 'Something'} hits ${them} with ${strike}`, then: 'aid' }, choices);
    const name = combatantName(o, roster);
    if (took === 'still' && psi) return { roster: psi.spend(reacted(roster, o)), ...stilled(name, psi, them, rng) };
    if (took === 'cover-them' && command) {
      const level = levelOf(command.ctx, 'marshal');
      const { cha } = command.ctx.mods;
      const less = Math.max(0, level + cha);
      return {
        roster: command.spend(reacted(roster, o)), less, aid: true,
        line: `${name} covers ${them} (Cover Them): ${less} less damage (Marshal ${level}, Cha ${signed(cha)}).`,
        plain: `${name} covers ${them}.`,
      };
    }
  }
  return null;
}

/** What one psi die takes off a blow, theirs or a friend's. */
export function stilled(name: string, { ctx, die }: Pick<NonNullable<ReturnType<typeof poolLeft>>, 'ctx' | 'die'>, them: string | null, rng: Rng) {
  const face = rollDie(die, rng);
  const { int } = ctx.mods;
  const less = Math.max(0, face + int);
  return {
    less,
    aid: true as const,
    line: `${name} uses Still${them ? ` for ${them}` : ''}: ${less} less damage (d${die} ${face}, Int ${signed(int)}).`,
    plain: `${name} uses Still${them ? ` for ${them}` : ''}.`,
  };
}

/** Nobody Falls: a Command, and they are on 1 instead of the floor. */
export function nobodyFalls(view: FightView, roster: Roster, target: Combatant, { react }: ReactContext): { roster: Roster; line: string; plain: string } | null {
  if (!react || target.kind !== 'character') return null;
  const live = now(view, roster);
  const them = combatantName(target, roster);
  for (const o of besides(live, target, 'Nobody Falls', 30)) {
    const command = mayReact(live, roster, o) && poolLeft(live, roster, o, 'commands');
    if (!command) continue;
    const label = `Nobody Falls, a Command (${command.left} left)`;
    if (react(o, { label: `${them} is about to drop`, then: 'aid' }, [{ id: 'nobody-falls', label }]) !== 'nobody-falls') continue;
    const name = combatantName(o, roster);
    return {
      roster: command.spend(reacted(roster, o)),
      line: `${name} will not have it (Nobody Falls): ${them} stays up on 1 hit point.`,
      plain: `${name} keeps ${them} up.`,
    };
  }
  return null;
}

export interface Saved {
  pass: boolean;
  text: string;
  /** Null when they failed without a roll. */
  total?: number | null;
}

/**
 * Second Thought and Nothing Reaches, over a save that has just failed. A die
 * that could not make up the difference is not offered, as with a Shield.
 */
export function secondThought(
  view: FightView,
  roster: Roster,
  target: Combatant,
  save: Saved,
  { dc, ability, label }: { dc: number; ability: string; label: string },
  { react }: ReactContext,
  rng: Rng,
): { roster: Roster; save: Saved; line: string; plain: string } | null {
  if (!react || save.pass || target.kind !== 'character') return null;
  const them = combatantName(target, roster);
  const what = `${them} fails a ${ability.toUpperCase()} save against ${label}`;
  const said: string[] = [];
  const heard: string[] = [];
  let out = roster;
  let result = save;
  const self = now(view, roster).encounter.combatants.find((c) => c.id === target.id);
  const near = besides(now(view, roster), target, 'Second Thought', 30);
  for (const o of [...(self?.kind === 'character' ? [self] : []), ...near]) {
    const live = now(view, out);
    const psi = !result.pass && mayReact(live, out, o) && poolLeft(live, out, o, 'psi-dice');
    if (!psi) continue;
    const short = result.total == null ? Infinity : dc - result.total;
    const once = `${o.id}:Nothing Reaches`;
    const choices: Choice[] = [
      ...(hasFeature(live, o, 'Second Thought') && short <= psi.die ? [{ id: 'second-thought', label: `Second Thought, a psi die (${psi.left} left)` }] : []),
      ...(o.id === target.id && psi.left >= 2 && hasFeature(live, o, 'Nothing Reaches') && !live.encounter.usedOnce?.includes(once)
        ? [{ id: 'nothing-reaches', label: `Nothing Reaches, two psi dice (${psi.left} left)` }] : []),
    ];
    const took = choices.length ? react(o, { label: what, then: 'aid' }, choices) : null;
    const name = combatantName(o, out);
    if (took === 'nothing-reaches') {
      out = psi.spend(reacted(out, o), 2);
      const enc = activeEncounter(out);
      out = updateEncounter(out, { ...enc, usedOnce: [...(enc.usedOnce ?? []), once] });
      result = { ...result, pass: true, text: `${result.text}, then PASS (Nothing Reaches)` };
      said.push(`${name} spends two psi dice (Nothing Reaches): the save succeeds.`);
      heard.push(`${name} uses Nothing Reaches: the save succeeds.`);
    } else if (took === 'second-thought') {
      out = psi.spend(reacted(out, o));
      const face = rollDie(psi.die, rng);
      const total = (result.total ?? 0) + face;
      const pass = total >= dc;
      result = { pass, total, text: `${result.text}, then ${total}: ${pass ? 'PASS' : 'FAIL'} (Second Thought)` };
      said.push(`${name} adds a psi die to ${o.id === target.id ? 'the' : `${them}'s`} save (Second Thought): +${face}, ${total} vs DC ${dc}.`);
      heard.push(`${name} uses Second Thought: +${face}, and the save ${pass ? 'succeeds' : 'still fails'}.`);
    }
  }
  return said.length ? { roster: out, save: result, line: said.join(' '), plain: heard.join(' ') } : null;
}
