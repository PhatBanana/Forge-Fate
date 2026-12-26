import { hasFeature } from './callFacts';
import { appendLog, currentCombatant, distanceBetween, isRunning, turnKeyOf } from './encounter';
import type { Combatant, Square } from './encounter';
import { mayPlace } from './castGround';
import { laySanctuary, SANCTUARY, sanctuaryGround } from './fightSanctuary';
import type { GroundOption } from './seatTurn';
import { cannotAct } from './engine/advantage';
import type { BuildContext } from './engine/character';
import { applyDefences } from './engine/defences';
import { parseNotation, rollDamage } from './engine/dice';
import type { Rng } from './engine/dice';
import { calledDice, psionicDice } from './engine/forgeDice';
import { sizeRank } from './engine/shove';
import type { SpellHold } from './engine/spellEffects';
import { afflict, now, sparedBy } from './fightAfflictions';
import { callable, callDice } from './fightCalls';
import { defencesAgainst } from './fightClassHits';
import { landDamage } from './fightDamage';
import { noteDice } from './fightDice';
import type { FightEvent } from './fightEvents';
import { conditionsOf, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { knockProne, pushAway } from './fightGrapple';
import { rollSave, saveOddsFor } from './fightSaves';
import type { StrikeContext } from './fightStrike';
import { combatantName } from './hitPoints';
import { without } from './masteryHits';
import { canFall } from './pactHit';
import { resourceLeft, restoreResource, setTurnSlot, spendResource } from './play';
import type { Nudge, PlayState } from './play';
import { isKnownTo } from './playersView';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

/**
 * §267: what a class does that somebody has to press.
 *
 * Four are added to a hit already made, and wait on the turn until they are used
 * or it ends. The rest are done on their own turn and cost what each one says.
 */
export type ClassDeed = Nudge['kind'] | 'shove-mind' | 'pull-mind' | 'hold-mind' | 'blood-price' | 'catch' | 'sanctuary' | 'move-sanctuary';
export interface ClassOffer {
  id: ClassDeed;
  label: string;
  /** What it takes, in words. */
  cost: string;
  /** Added to a hit, so asked before anything else. */
  after?: true;
  action?: true;
  bonus?: true;
  targets?: string[];
  /** §269: ground to put it on. */
  area?: GroundOption;
}
interface Field extends StrikeContext {
  /** What the party can see. Null when nothing is hidden from whoever asks. */
  visible: ReadonlySet<string> | null;
}
type Done = { roster: Roster; lines: string[]; events?: FightEvent[] };

const NUDGES: Record<Nudge['kind'], string> = {
  reel: 'Reel', fell: 'Fell the Giant', repel: 'Repelling Blast', hadar: 'Grasp of Hadar',
};
const poolOf = (ctx: BuildContext, play: PlayState, id: string) => {
  const pool = resourcesOf(ctx).find((r) => r.resource.id === id);
  return pool && { ...pool, left: resourceLeft(play, pool.key, pool.max) };
};
const say = (roster: Roster, line: string) => updateEncounter(roster, appendLog(activeEncounter(roster), line));

/** Whoever is asking, while they can do anything at all. */
function standing(view: FightView, me: Combatant) {
  if (me.kind !== 'character' || !isRunning(view.encounter)) return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  if (!play || !ctx || hpNowIn(view, view.roster, me) <= 0 || cannotAct(conditionsOf(view, me))) return null;
  return { play, ctx, on: turnKeyOf(view.encounter) };
}

/** Ten feet toward them or away, or as much of it as there is room for. */
const moved = (view: FightView, field: Field, roster: Roster, me: Combatant, target: Combatant, pull: boolean, rng: Rng, squares = 2) =>
  me.at ? pushAway(view, roster, me.at, target, squares, field.sight, rng, pull) : null;

const moves = (pushed: { feet: number; drop: number }, pull: boolean) =>
  `goes ${pushed.feet} feet ${pull ? 'toward them' : 'back'}${pushed.drop > 0 ? `, off a ${pushed.drop} ft drop` : ''}`;

function nudgeOffers(view: FightView, field: Field, me: Combatant): ClassOffer[] {
  const open = standing(view, me);
  if (!open) return [];
  const made = (open.play.turn.nudges ?? []).filter((n) => n.on === open.on);
  return (Object.keys(NUDGES) as Nudge['kind'][]).flatMap((kind) => {
    const targets = [...new Set(made.filter((n) => n.kind === kind).map((n) => n.id))].filter((id) => {
      const target = view.encounter.combatants.find((c) => c.id === id);
      if (!target || hpNowIn(view, view.roster, target) <= 0 || !isKnownTo(target, field.visible)) return false;
      // 2024's Repelling Blast moves nobody bigger than Large.
      if (kind === 'repel' && open.ctx.build.ruleset === '2024' && sizeRank(sizeOf(view, target)) > sizeRank('Large')) return false;
      return kind === 'fell' || !!moved(view, field, view.roster, me, target, kind !== 'repel', () => 0);
    });
    return targets.length ? [{ id: kind, label: NUDGES[kind], after: true as const, targets, cost: kind === 'fell' ? 'once a fight' : 'costs nothing' }] : [];
  });
}

export function classOffers(view: FightView, field: Field, me: Combatant): ClassOffer[] {
  const out = nudgeOffers(view, field, me);
  const open = standing(view, me);
  if (!open || currentCombatant(view.encounter)?.id !== me.id) return out;
  const { play, ctx, on } = open;
  const has = (name: string) => hasFeature(view, me, name);
  const psi = poolOf(ctx, play, 'psi-dice');
  if (psi && psi.left > 0 && !play.turn.action && me.at) {
    const far = has('Far Hand');
    const seen = callable(view, field, me, []).filter((c) => c.at && isKnownTo(c, field.visible));
    const within = (feet: number) => seen.filter((c) => distanceBetween(me.at!, c.at!) <= feet);
    const add = (id: ClassDeed, label: string, who: Combatant[]) => {
      if (who.length) out.push({ id, label, cost: 'takes the action and a psi die', action: true, targets: who.map((c) => c.id) });
    };
    if (has('Telekinetic Hand')) {
      const reach = within(far ? 60 : 30);
      for (const pull of [false, true]) {
        add(pull ? 'pull-mind' : 'shove-mind', `Telekinetic Hand, ${pull ? 'pull' : 'push'}`,
          reach.filter((c) => moved(view, field, view.roster, me, c, pull, () => 0)));
      }
    }
    if (has('Hold')) add('hold-mind', 'Hold', within(60).filter((c) => !sparedBy(view, c, held(ctx, has('Crush')))));
  }
  const reckonings = poolOf(ctx, play, 'reckonings');
  const level = levelOf(ctx, 'reckoner');
  // Never offered when the price would put them on the floor.
  if (reckonings && reckonings.left < reckonings.max && has('Blood Price') && !play.turn.bonusAction && hpNowIn(view, view.roster, me) > level) {
    out.push({ id: 'blood-price', label: 'Blood Price', cost: `takes the bonus action and ${level} hit points`, bonus: true });
  }
  if (reckonings && reckonings.left > 0 && has('Catch') && play.turn.justCalled?.on === on && caught(view, field, me, play).length) {
    out.push({ id: 'catch', label: 'Catch', cost: 'takes a second Reckoning' });
  }
  // §269: the trees stay a minute, and may be moved every turn of it.
  const lay = !play.turn.action && (poolOf(ctx, play, 'wild-shape')?.left ?? 0) > 0 && sanctuaryGround(view, me, ctx, false);
  if (lay) out.push({ id: 'sanctuary', label: SANCTUARY, cost: 'takes the action and a Wild Shape', action: true, area: lay });
  const shift = !play.turn.bonusAction && sanctuaryGround(view, me, ctx, true);
  if (shift) out.push({ id: 'move-sanctuary', label: `Move ${SANCTUARY}`, cost: 'takes the bonus action', bonus: true, area: shift });
  return out;
}

const levelOf = (ctx: BuildContext, id: string) => ctx.slices.find((s) => s.klass.id === id)?.entry.level ?? 0;

/** Who else a reckoning just called would reach: everybody within 10 feet of the first. */
function caught(view: FightView, field: Field, me: Combatant, play: PlayState): Combatant[] {
  const first = view.encounter.combatants.find((c) => c.id === play.turn.justCalled?.id);
  if (!first?.at) return [];
  const already = (view.encounter.called ?? []).filter((c) => c.by === me.id && c.kind === 'reckoning' && !c.dropped).map((c) => c.on);
  return callable(view, field, me, already).filter((c) => c.at && distanceBetween(first.at!, c.at) <= 10 && isKnownTo(c, field.visible));
}

/** A Far Hand's Hold, with a Crush in it from 11th. */
function held(ctx: BuildContext, crush: boolean): SpellHold {
  const strike = crush && psionicDice(ctx);
  return {
    conditions: ['restrained'], save: 'str', concentration: false, repeat: 'end', lasts: 'your next turn ends', upTo: 'Large',
    ...(strike ? { harms: { dice: `${strike.dice}d${strike.die}`, type: 'force', at: 'start' as const } } : {}),
  };
}

/** Do one that is on offer. `lines` are what the players hear. */
export function doClass(
  view: FightView, field: Field, me: Combatant & { kind: 'character' }, id: ClassDeed, onto: string | undefined, rng: Rng, at?: Square,
): Done | null {
  const offer = classOffers(view, field, me).find((o) => o.id === id);
  const open = standing(view, me);
  if (!offer || !open || (offer.targets && !offer.targets.includes(onto ?? ''))) return null;
  const { play, ctx, on } = open;
  const who = combatantName(me, view.roster);
  const target = view.encounter.combatants.find((c) => c.id === onto);
  const them = target ? combatantName(target, view.roster) : '';
  const write = (next: PlayState) => updatePlay(view.roster, me.rosterId, next);

  if (id === 'blood-price') {
    const level = levelOf(ctx, 'reckoner');
    const pool = poolOf(ctx, play, 'reckonings')!;
    const paid = write(setTurnSlot(restoreResource(play, pool.key), 'bonusAction', true));
    const line = `${who} — Blood Price: ${level} hit points for a Reckoning.`;
    return { roster: say(landDamage(now(view, paid), paid, me, level, undefined, rng), line), lines: [line] };
  }
  if (id === 'catch') {
    const pool = poolOf(ctx, play, 'reckonings')!;
    const more = caught(view, field, me, play);
    const spent = write({ ...spendResource(play, pool.key, pool.max), turn: { ...play.turn, justCalled: undefined } });
    const line = `${who} — Catch: the reckoning is on ${more.map((c) => combatantName(c, view.roster)).join(', ')} as well.`;
    const enc = activeEncounter(spent);
    const called = [...(enc.called ?? []), ...more.map((c) => ({ by: me.id, on: c.id, kind: 'reckoning' as const }))];
    return { roster: say(updateEncounter(spent, { ...enc, called }), line), lines: [line] };
  }
  if (id === 'sanctuary' || id === 'move-sanctuary') {
    if (!at || !me.at || !offer.area || !mayPlace(field.sight, offer.area, me.at, offer.area.range ?? Infinity, at)) return null;
    const move = id === 'move-sanctuary';
    const pool = poolOf(ctx, play, 'wild-shape')!;
    const paid = write(move ? setTurnSlot(play, 'bonusAction', true) : setTurnSlot(spendResource(play, pool.key, pool.max), 'action', true));
    const out = laySanctuary(paid, me, at, move);
    return { roster: out.roster, lines: [out.line] };
  }
  if (!target) return null;

  if (offer.after) {
    const kind = id as Nudge['kind'];
    // One hit buys one of them. Hadar's is once a turn however many beams landed.
    const all = play.turn.nudges ?? [];
    const used = all.findIndex((n) => n.on === on && n.kind === kind && n.id === target.id);
    const nudges = all.filter((n, i) => (kind === 'hadar' || kind === 'fell' ? n.kind !== kind : i !== used));
    let spent = write({
      ...play,
      turn: { ...play.turn, nudges, ...(kind === 'hadar' ? { onceUsed: { ...play.turn.onceUsed, [NUDGES.hadar]: on } } : {}) },
    });
    if (kind !== 'fell') {
      const pushed = moved(view, field, spent, me, target, kind !== 'repel', rng);
      if (!pushed) return null;
      const line = `${who} — ${NUDGES[kind]}: ${them} ${moves(pushed, kind !== 'repel')}.`;
      return { roster: pushed.then(say(spent, line)), lines: [line], events: pushed.events };
    }
    const enc = activeEncounter(spent);
    spent = updateEncounter(spent, { ...enc, usedOnce: [...(enc.usedOnce ?? []), `${me.id}:${NUDGES.fell}`] });
    const dc = ctx.spellcasting.sources.find((s) => s.classId === 'harrier')?.saveDc;
    const odds = saveOddsFor(view, spent, target, 'str', { spell: false, against: ['prone'], by: me.id });
    if (!dc || !odds) return null;
    const save = rollSave(odds, 'str', dc, rng);
    const die = calledDice(ctx).find((d) => d.call === 'quarry');
    const dice = die && parseNotation(callDice(view, spent, me, target, die, 0));
    if (save.pass || !dice) {
      return { roster: say(spent, `${who} — ${NUDGES.fell}: ${them} — ${save.text}.`), lines: [`${who} — ${NUDGES.fell}: ${them} stays up.`] };
    }
    const falls = canFall(view, target);
    // The die goes in with the blow, so it is the blow's kind of damage.
    const { type = 'bludgeoning', magical } = all[used];
    const rolled = rollDamage(dice, false, rng);
    noteDice(me.id, `${NUDGES.fell} damage`, rolled);
    const { dealt } = applyDefences(rolled.total, { type, magical }, defencesAgainst(view, me, target));
    const does = `${falls ? 'is knocked prone and ' : ''}takes ${dealt} ${type}`;
    const down = falls ? knockProne(spent, target.id) : spent;
    const roster = say(landDamage(now(view, down), down, target, dealt, me.id, rng), `${who} — ${NUDGES.fell}: ${them} — ${save.text}, ${does}.`);
    return { roster, lines: [`${who} — ${NUDGES.fell}: ${them} ${does}.`] };
  }

  const pool = poolOf(ctx, play, 'psi-dice')!;
  const spent = write(setTurnSlot(spendResource(play, pool.key, pool.max), 'action', true));
  const holding = id === 'hold-mind';
  const what = holding ? 'Hold' : 'Telekinetic Hand';
  const dc = 8 + ctx.proficiency + ctx.mods.int;
  const odds = saveOddsFor(view, spent, target, 'str', { spell: false, against: [holding ? 'restrained' : 'moved'], by: me.id });
  if (!odds) return null;
  const save = rollSave(odds, 'str', dc, rng);
  const told = say(spent, `${who} — ${what}: ${them} — ${save.text}.`);
  if (save.pass) return { roster: told, lines: [`${who} — ${what}: ${them} resists.`] };
  if (holding) {
    // The same one again starts over. It does not pile up.
    const old = (activeEncounter(told).afflictions ?? []).filter((a) => a.by === me.id && a.on === target.id && a.label === what);
    const clear = without(told, old.map((a) => a.id));
    const { roster } = afflict(now(view, clear), clear, target, { by: me.id, label: what, dc, spell: false, hold: held(ctx, hasFeature(view, me, 'Crush')) });
    return { roster, lines: [`${who} — ${what}: ${them} is restrained.`] };
  }
  const pushed = moved(view, field, told, me, target, id === 'pull-mind', rng, hasFeature(view, me, 'Far Hand') ? 4 : 2);
  if (!pushed) return null;
  const line = `${who} — ${what}: ${them} ${moves(pushed, id === 'pull-mind')}.`;
  return { roster: pushed.then(say(told, line)), lines: [line], events: pushed.events };
}
