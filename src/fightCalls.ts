import { appendLog, currentCombatant, isRunning, sortCombatants, turnKeyOf } from './encounter';
import type { Combatant } from './encounter';
import { hasCalled, hasFeature } from './callFacts';
import { defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import type { SpellHold } from './engine/spellEffects';
import { afflict, now, sparedBy } from './fightAfflictions';
import { rollSave, saveOddsFor } from './fightSaves';
import { cannotAct } from './engine/advantage';
import { ranAt } from './engine/charge';
import { callLimit, grown } from './engine/forgeDice';
import type { CallKind, Grow } from './engine/forgeDice';
import { sizeRank } from './engine/shove';
import type { OnceATurn } from './engine/strikes';
import { clearLine } from './engine/sight';
import { lightSees } from './fightSight';
import type { StrikeContext } from './fightStrike';
import { conditionsOf, hpIn, hpNowIn, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { combatantName } from './hitPoints';
import { resourceLeft, setTurnSlot, spendResource } from './play';
import type { PlayState } from './play';
import type { ClassDeed } from './classDeeds';
import { resourcesOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';

export interface CallOffer {
  kind: CallKind;
  label: string;
  /** What it takes, for the DM's menu. */
  cost: string;
  bonus?: true;
  /** Who is already named, and so is not to be named again. */
  held: string[];
}

/** §244: one of them on the DM's menu. */
export interface CallCommand extends Omit<CallOffer, 'held' | 'kind'> {
  kind: CallKind | ClassDeed;
  /** §267: not on the bonus action's menu either. */
  action?: true;
  /** None for one that is not done to anybody. */
  targets?: { id: string; name: string }[];
  act: (id?: string) => void;
}

const playIn = (roster: Roster, rosterId: string) => roster.entries.find((e) => e.id === rosterId)?.play;

/** What this one may name now, on their own turn. */
export function callOffers(view: FightView, me: Combatant): CallOffer[] {
  if (me.kind !== 'character' || !isRunning(view.encounter) || currentCombatant(view.encounter)?.id !== me.id) return [];
  const play = playIn(view.roster, me.rosterId);
  const ctx = view.buildOf(me.rosterId);
  if (!play || !ctx || hpNowIn(view, view.roster, me) <= 0 || cannotAct(conditionsOf(view, me))) return [];
  const mine = (kind: CallKind) => (view.encounter.called ?? []).filter((c) => c.by === me.id && c.kind === kind);
  const held = (kind: CallKind) => mine(kind).filter((c) => !c.dropped).map((c) => c.on);
  const out: CallOffer[] = [];
  const pool = resourcesOf(ctx).find((r) => r.resource.id === 'reckonings');
  if (pool && callLimit(ctx, 'reckoning') && resourceLeft(play, pool.key, pool.max) > 0) {
    out.push({ kind: 'reckoning', label: 'Call a reckoning', cost: 'takes a Reckoning', held: held('reckoning') });
  }
  if (callLimit(ctx, 'quarry')) {
    const free = mine('quarry').some((c) => c.dropped);
    if (free || !play.turn.bonusAction) {
      out.push({
        kind: 'quarry', label: 'Name a quarry', cost: free ? 'costs nothing' : 'takes the bonus action',
        ...(free ? {} : { bonus: true as const }), held: held('quarry'),
      });
    }
  }
  return out;
}

/** Who there is to name: up, in the open, and somewhere they can see. */
export const callable = (view: FightView, { sight, litAt }: Pick<StrikeContext, 'sight' | 'litAt'>, me: Combatant, held: string[]): Combatant[] =>
  view.encounter.combatants.filter((c) =>
    c.kind === 'monster' && c.hp > 0 && !c.dormant && !held.includes(c.id) &&
    (!me.at || !c.at || (clearLine(sight, me.at, c.at) && lightSees(view, me, c.at, litAt))));

/** Name them. One too many lets the oldest go. */
export function callOn(view: FightView, me: Combatant, kind: CallKind, on: string, rng: Rng = defaultRng): Roster | null {
  const offer = callOffers(view, me).find((one) => one.kind === kind);
  const target = view.encounter.combatants.find((c) => c.id === on);
  if (!offer || me.kind !== 'character' || !target || on === me.id || offer.held.includes(on)) return null;
  if (hpNowIn(view, view.roster, target) <= 0) return null;
  const ctx = view.buildOf(me.rosterId)!;
  const play = playIn(view.roster, me.rosterId)!;
  const pool = resourcesOf(ctx).find((r) => r.resource.id === 'reckonings');
  const priced: PlayState =
    kind === 'reckoning' && pool ? spendResource(play, pool.key, pool.max)
    : offer.bonus ? setTurnSlot(play, 'bonusAction', true) : play;
  // §267: a Catch goes out from this one.
  const paid = kind === 'reckoning' && hasFeature(view, me, 'Catch')
    ? { ...priced, turn: { ...priced.turn, justCalled: { on: turnKeyOf(view.encounter), id: on } } } : priced;

  const all = view.encounter.called ?? [];
  const mine = all.filter((c) => c.by === me.id && c.kind === kind && !c.dropped);
  // The dead one it takes the place of goes, which is what the free naming costs.
  const spent = offer.bonus ? undefined : all.find((c) => c.by === me.id && c.kind === kind && c.dropped);
  const gone = [...mine.slice(0, Math.max(0, mine.length + 1 - callLimit(ctx, kind))), ...(spent ? [spent] : [])];
  const name = combatantName(target, view.roster);
  const line = kind === 'reckoning' ? `calls a reckoning on ${name}` : `names ${name} as their quarry`;
  const named = updateEncounter(
    updatePlay(view.roster, me.rosterId, paid),
    appendLog(
      { ...view.encounter, called: [...all.filter((c) => !gone.includes(c)), { by: me.id, on, kind }] },
      `${combatantName(me, view.roster)} ${line}.`,
    ),
  );
  const dc = ctx.spellcasting.sources.find((s) => s.classId === 'harrier')?.saveDc;
  return kind === 'quarry' && dc && hasFeature(view, me, 'Sworn Hunter') ? dread(view, named, me, target, dc, rng) : named;
}

/** §253: a Harrier of 20th's Sworn Hunter. */
function dread(view: FightView, roster: Roster, me: Combatant, target: Combatant, dc: number, rng: Rng): Roster {
  const seen = now(view, roster);
  const hold: SpellHold = { conditions: ['frightened'], save: 'wis', concentration: false, lasts: 'your next turn ends' };
  const say = (out: Roster, line: string) => updateEncounter(out, appendLog(activeEncounter(out), `${combatantName(target, roster)} — ${line}`));
  const spared = sparedBy(seen, target, hold);
  if (spared) return say(roster, `${spared}.`);
  const odds = saveOddsFor(seen, roster, target, 'wis', { spell: false, against: hold.conditions, by: me.id });
  if (!odds) return roster;
  const save = rollSave(odds, 'wis', dc, rng);
  const out = say(roster, `${save.text} against Sworn Hunter.`);
  return save.pass ? out : afflict(now(view, out), out, target, { by: me.id, label: 'Sworn Hunter', dc, spell: false, hold }).roster;
}

/** The dice a hit on this one adds, with what makes them more. */
export function callDice(view: FightView, roster: Roster, me: Combatant, target: Combatant, once: OnceATurn, already: number): string {
  if (!once.grows) return once.dice;
  const encounter = activeEncounter(roster);
  const own = hpIn(view, roster, me);
  const theirs = hpIn(view, roster, target);
  const order = sortCombatants(encounter.combatants).map((c) => c.id);
  const now = (grow: Grow): boolean => {
    switch (grow) {
      case 'debt': return !!own && own.now * 2 < own.max;
      case 'large': return sizeRank(sizeOf(view, target)) >= sizeRank('Large');
      case 'bloodied': return !!theirs && (theirs.now - already) * 2 < theirs.max;
      case 'passing':
        return me.kind === 'character' && !!target.at && currentCombatant(encounter)?.id === me.id &&
          ranAt(roster.entries.find((e) => e.id === me.rosterId)?.play.turn.ran ?? [], target.at, 20);
      // Their own first turn, and the quarry's still to come.
      case 'first':
        return encounter.round === 1 && currentCombatant(encounter)?.id === me.id && order.indexOf(target.id) > order.indexOf(me.id);
    }
  };
  return grown(once.dice, once.grows.filter(now));
}

/** §244: a Reckoner of 7th's Arrears, by name, on saves against their spells. */
export function arrearsOn(view: FightView, by: string | undefined, target: Combatant): string | undefined {
  const caster = by && view.encounter.combatants.find((c) => c.id === by);
  if (!caster || caster.kind !== 'character' || !hasCalled(view.encounter, caster.id, target.id, 'reckoning')) return undefined;
  return view.buildOf(caster.rosterId)?.features.some((f) => f.name === 'Arrears') ? 'Arrears' : undefined;
}
