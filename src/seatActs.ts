import type { Act, ActAsk, AttackOption, CastWay, SeatTurn, SpellOption } from './seatTurn';
import type { Combatant, Square } from './encounter';
import { appendLog, currentCombatant, distanceBetween, isRunning } from './encounter';
import { updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { BuildContext } from './engine/character';
import type { PlayState } from './play';
import { maySpend, setTurnSlot } from './play';
import type { Spell } from './data/spells';
import { cannotAct } from './engine/advantage';
import { defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import { lineOfSight } from './engine/sight';
import { reachOf } from './engine/spellEffects';
import { preferredReach, strikeOfLine } from './engine/strikes';
import { blocksOn, castingOf, payForCast, spellsFor, waysToPay } from './casting';
import type { Payment } from './casting';
import { combatantName } from './hitPoints';
import { conditionsOf, hpNowOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { now, settleAfflictions } from './fightAfflictions';
import { silencedAt } from './fightSight';
import { arrive } from './fightSpells';
import type { Casting } from './fightSpells';
import { mayTarget, strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { isKnownTo } from './playersView';

/**
 * §173: a player's turn, on the DM's side.
 *
 * `turnFor` lists what whoever is up can do, and `takeAct` does one of them.
 * The second starts by asking the first, so nothing can be done that was not
 * on the list, and the phone has no rule of its own to disagree with.
 *
 * The list is stricter than the DM's own click in two ways. A DM who clicks on
 * a goblin sixty feet off with a sword has decided to allow it; nobody has
 * decided anything when an ask arrives, so reach and a clear line are asked
 * for. And it names nobody the players cannot see.
 */

/** Where the fight is happening, for the rules that need the ground. */
export interface Field extends StrikeContext {
  /** What the party sees now, or null with the fog off. */
  visible: ReadonlySet<string> | null;
}

/** One name for one turn: the same character next round is another. */
export const turnKey = (view: FightView): string =>
  `${view.encounter.round}:${currentCombatant(view.encounter)?.id ?? ''}`;

/** What it asks of the ground: in the players' sight, in line, in reach. */
function within(view: FightView, { sight, visible }: Field, me: Combatant, feet: number): Combatant[] {
  return view.encounter.combatants.filter(
    (c) =>
      !!me.at &&
      !!c.at &&
      isKnownTo(c, visible) &&
      distanceBetween(me.at, c.at) <= feet &&
      (c.id === me.id || lineOfSight(sight, me.at, c.at).visible),
  );
}

/** Three failed saves is past what healing answers. */
const mendable = (view: FightView, c: Combatant): boolean =>
  c.kind === 'character' &&
  (view.roster.entries.find((e) => e.id === c.rosterId)?.play.deathSaves.failures ?? 3) < 3;

const feetOf = (spell: Spell): number => {
  const range = reachOf(spell.range);
  return range?.ranged?.normal ?? range?.reach ?? Infinity;
};

/**
 * How many this casting is pointed at, or null for one a seat cannot aim:
 * ground has to be put down on a map, and "everyone in it" is that too.
 */
function picksOf({ effect, area }: Casting): number | null {
  if (area) return null;
  switch (effect.kind) {
    case 'strikes':
      return effect.strikes.length;
    case 'sure':
      return effect.times;
    case 'heal':
      return effect.targets;
    case 'save':
      return effect.limit ?? (effect.many ? null : 1);
  }
}

function spellOption(
  view: FightView,
  field: Field,
  me: Combatant,
  ctx: BuildContext,
  play: PlayState,
  spell: Spell,
): SpellOption | null {
  if (!maySpend(play, spell)) return null;
  const pays: (Payment | null)[] = spell.level === 0 ? [null] : waysToPay(ctx, play, spell);
  let kind: Casting['effect']['kind'] | undefined;
  const ways = pays.flatMap((pay): CastWay[] => {
    const level = pay?.level ?? 0;
    const casting = castingOf(ctx, spell, level);
    const picks = casting && picksOf(casting);
    if (!casting || !picks) return [];
    kind = casting.effect.kind;
    return [{ slot: pay?.kind === 'pact' ? 'pact' : level, level, picks }];
  });
  if (!ways.length) return null;
  const mends = kind === 'heal';
  return {
    id: spell.id,
    label: spell.name,
    level: spell.level,
    ...(spell.castingTime === 'bonus' ? { bonus: true } : {}),
    ...(mends ? { mends: true } : {}),
    ...(kind === 'strikes' || kind === 'sure' ? { each: true } : {}),
    ways,
    targets: within(view, field, me, feetOf(spell))
      .filter((c) => (mends ? mendable(view, c) : mayTarget(view, field.visible, c)))
      .map((c) => c.id),
  };
}

/** What whoever is up can do, or null when that is nobody's to play. */
export function turnFor(view: FightView, field: Field): SeatTurn | null {
  const me = currentCombatant(view.encounter);
  if (!isRunning(view.encounter) || me?.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  if (!play || !ctx) return null;

  const left = { action: !play.turn.action, bonus: !play.turn.bonusAction };
  const turn = { combatantId: me.id, key: turnKey(view), left, attacks: [], spells: [] };
  const held = hpNowOf(view, me) <= 0 ? 'Down' : cannotAct(conditionsOf(view, me));
  if (held) return { ...turn, held };

  const slots = [...(left.action ? ['action' as const] : []), ...(left.bonus ? ['bonus' as const] : [])];
  // A spell granted and prepared both is one spell.
  const listed = new Map(slots.flatMap((slot) => spellsFor(ctx, slot)).map((s) => [s.id, s]));
  const spells: SpellOption[] = [];
  const blocked: { label: string; why: string }[] = [];
  const silenced = me.at ? silencedAt(view.encounter, me.at) : undefined;
  for (const spell of listed.values()) {
    const option = spellOption(view, field, me, ctx, play, spell);
    if (!option) continue;
    // Said rather than left out, as the DM's menu does: hands can be emptied.
    const blocks = blocksOn(ctx, spell, silenced);
    if (blocks.length) blocked.push({ label: spell.name, why: blocks.map((b) => b.why).join('; and ') });
    else spells.push(option);
  }
  return {
    ...turn,
    attacks: ctx.attacks.flatMap((line, i): AttackOption[] => {
      const off = line.hand === 'off';
      if (off ? !left.bonus : !left.action) return [];
      const feet = preferredReach(strikeOfLine(line));
      return [
        {
          id: String(i),
          label: line.weapon.name,
          ...(off ? { bonus: true } : {}),
          targets: within(view, field, me, feet)
            .filter((c) => mayTarget(view, field.visible, c))
            .map((c) => c.id),
        },
      ];
    }),
    spells,
    ...(blocked.length ? { blocked } : {}),
  };
}

// ------------------------------------------------------------- an act asked

/** Whose act this is, or why it is nobody's. */
export function whoActs(
  view: FightView,
  ask: ActAsk,
  allowed: boolean,
): { me: Combatant & { kind: 'character' } } | { why: string } {
  if (!allowed) return { why: 'The DM is taking the turns just now.' };
  if (!isRunning(view.encounter)) return { why: 'The fight has not started.' };
  const me = currentCombatant(view.encounter);
  if (me?.kind !== 'character' || me.rosterId !== ask.rosterId) return { why: 'It is not your turn.' };
  if (ask.turn !== turnKey(view)) return { why: 'That turn is over.' };
  return { me };
}

export interface Done {
  roster: Roster;
  /** For the players: no armour class, no save bonus, no hit points. */
  lines: string[];
  /** Who was swung at, for the board to lean towards. */
  toward?: Square;
}

/**
 * Do it, or say why not. Everything it costs and everything it does comes back
 * as one roster, so it is one step for the DM's Undo.
 *
 * Whoever the target is, a target that is not on the list gets the one answer.
 * Saying "you cannot see that" of a real id would confirm there is one.
 */
export function takeAct(
  view: FightView,
  field: Field,
  ask: Pick<ActAsk, 'rosterId'> & { act: Exclude<Act, { type: 'end' }> },
  rng: Rng = defaultRng,
): Done | { why: string } {
  const turn = turnFor(view, field);
  const me = currentCombatant(view.encounter);
  const ctx = view.buildOf(ask.rosterId);
  const entry = view.roster.entries.find((e) => e.id === ask.rosterId);
  if (!turn || !me || !ctx || !entry) return { why: 'It is not your turn.' };
  const { act } = ask;
  const option =
    act.type === 'attack'
      ? turn.attacks.find((a) => a.id === act.attackId)
      : turn.spells.find((s) => s.id === act.spellId);
  if (!option) {
    if (turn.held) return { why: `You cannot act: ${turn.held.toLowerCase()}.` };
    return { why: turn.left.action ? 'You cannot do that now.' : 'Your action is spent.' };
  }
  const targetIds = act.type === 'attack' ? [act.target] : act.targets;
  const who = { name: combatantName(me, view.roster), id: me.id };
  const targets = targetIds.map((id) =>
    option.targets.includes(id) ? view.encounter.combatants.find((c) => c.id === id) : undefined,
  );
  if (!targets.every((c) => c !== undefined)) return { why: 'You cannot reach them with that from here.' };

  const lines: string[] = [];
  const tell = (line: string) => void lines.push(line);
  const toward = targets.find((c) => c.id !== me.id)?.at;

  if (act.type === 'attack') {
    const line = ctx.attacks[Number(act.attackId)];
    const off = line.hand === 'off';
    let roster = strikesInto(view, field, view.roster, who, [strikeOfLine(line)], targets[0], { spendAction: !off, tell }, rng);
    if (off) {
      const after = roster.entries.find((e) => e.id === entry.id)!;
      roster = updatePlay(roster, entry.id, setTurnSlot(after.play, 'bonusAction', true));
    }
    return { roster, lines, toward };
  }

  const spell = [...spellsFor(ctx, 'action'), ...spellsFor(ctx, 'bonus')].find((s) => s.id === act.spellId)!;
  const way = (option as SpellOption).ways.find((w) => w.slot === act.slot);
  if (!way) return { why: 'You have no slot like that left.' };
  const { each } = option as SpellOption;
  if (each ? targets.length !== way.picks : targets.length > way.picks || new Set(targetIds).size !== targets.length) {
    return { why: `${spell.name} is aimed at ${way.picks} with that slot.` };
  }
  const pay =
    way.slot === 0 ? null : { kind: way.slot === 'pact' ? ('pact' as const) : ('slot' as const), level: way.level };
  const { effect } = castingOf(ctx, spell, way.level)!;

  // Paid for first and settled, as it is off the menu: a concentration given
  // up for this one lets go of its victims before this one lands.
  const paid = payForCast(ctx, entry.play, spell, pay);
  let roster = updateEncounter(view.roster, appendLog(view.encounter, `${who.name} ${paid.log}`));
  roster = settleAfflictions(view, view.roster, updatePlay(roster, entry.id, paid.play), rng);

  if (effect.kind === 'strikes') {
    effect.strikes.forEach((strike, i) => {
      roster = strikesInto(now(view, roster), field, roster, who, [strike], targets[i], { tell }, rng);
    });
    return { roster, lines, toward };
  }
  const coverAt = (at: Square) => (me.at ? lineOfSight(field.sight, me.at, at).cover : 'none');
  const land = (ids: string[], what: typeof effect) => {
    roster = arrive(now(view, roster), roster, { by: who, label: spell.name, effect: what, spell: true, coverAt, tell }, ids, rng);
  };
  if (effect.kind === 'sure') for (const id of targetIds) land([id], { ...effect, times: 1 });
  else land(targetIds, effect);
  return { roster, lines, toward };
}
