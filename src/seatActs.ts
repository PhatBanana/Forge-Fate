import type { Act, ActAsk, AttackOption, CastWay, GroundOption, SeatTurn, SpellOption } from './seatTurn';
import type { Combatant, Square } from './encounter';
import { appendLog, currentCombatant, distanceBetween, isRunning, turnKeyOf } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { BuildContext } from './engine/character';
import type { PlayState } from './play';
import { maySwing, setTurnSlot } from './play';
import { caughtIn, isRooted, mayPlace, placeOf } from './castGround';
import { sheetOf } from './sheet';
import { deedsFor, doDeed } from './seatDeeds';
import { drink, drinksFor } from './seatItems';
import type { FightEvent } from './fightEvents';
import { keyOf } from './terrain';
import type { Spell } from './data/spells';
import { cannotAct } from './engine/advantage';
import { defaultRng } from './engine/dice';
import type { Rng } from './engine/dice';
import { clearLine, lineOfSight } from './engine/sight';
import { spellReach } from './engine/spellEffects';
import { fromHere, isFar, isShot } from './engine/aim';
import { maxReach } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { blocksOn, castingOf, isFinishing, mayCast, payForCast, spellsFor, wastedCast, waysToPay } from './casting';
import { choicesOf, withChoice } from './spellChoice';
import type { SpellChoice } from './spellChoice';
import { counters } from './fightCounter';
import { layCast, noStep } from './fightLays';
import { rebukes } from './fightRebuke';
import type { Payment } from './casting';
import { combatantName } from './hitPoints';
import { offHandCost, swingOffHand } from './nick';
import { frenzyAttack, frenzyStrike, strikeFor } from './rage';
import { conditionsOf, hpNowOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { hampersOf, now, settleAfflictions } from './fightAfflictions';
import { movementLeftFor } from './fightMovement';
import { sneakGone, tradesOf, withTrades } from './cunningPick';
import { crowding, silencedAt } from './fightSight';
import { arrive, helps } from './fightSpells';
import type { Casting } from './fightSpells';
import { mayTarget, strikesInto } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import { isKnownTo, knownFor } from './playersView';
import { movingMark } from './fightMarks';
import { handlingCost } from './seatDoors';
import { placeGuardians } from './fightGuardians';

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
  /** What the party sees now, or this character where they keep their own map
      (§218). Null with the fog off. */
  visible: ReadonlySet<string> | null;
}

/** One name for one turn: the same character next round is another. */
export const turnKey = (view: FightView): string => turnKeyOf(view.encounter);

const spellOf = (ctx: BuildContext, id: string): Spell =>
  [...spellsFor(ctx, 'action'), ...spellsFor(ctx, 'bonus')].find((s) => s.id === id)!;

/** What it asks of the ground: in the players' sight, in line, in reach. */
function within(view: FightView, { sight, visible }: Field, me: Combatant, feet: number): Combatant[] {
  return view.encounter.combatants.filter(
    (c) =>
      !!me.at &&
      !!c.at &&
      isKnownTo(c, visible) &&
      distanceBetween(me.at, c.at) <= feet &&
      (c.id === me.id || clearLine(sight, me.at, c.at)),
  );
}

/** Three failed saves is past what healing answers. */
const mendable = (view: FightView, c: Combatant): boolean =>
  c.kind === 'character' &&
  (view.roster.entries.find((e) => e.id === c.rosterId)?.play.deathSaves.failures ?? 3) < 3;

const feetOf = (spell: Spell): number => {
  const range = spellReach(spell);
  return range?.ranged?.normal ?? range?.reach ?? Infinity;
};

/** §176: the ground this one is put on. What is thrown at somebody is still
    thrown at somebody, whatever it does where it lands. */
const groundFor = ({ effect, area, range: own }: Casting, spell: Spell): GroundOption | null => {
  if (!area || !['save', 'hp', 'zone'].includes(effect.kind)) return null;
  const range = own ?? feetOf(spell);
  return { ...area, ...(Number.isFinite(range) ? { range } : {}) };
};

/**
 * How many this casting is pointed at, Infinity for "each creature you choose",
 * or null for one a seat cannot aim: a wall, or ten cubes put anywhere, that the
 * grid cannot draw. Those have damage and no count.
 */
function picksOf({ effect, area }: Casting): number | null {
  if (area && effect.kind !== 'strikes') return ['save', 'hp', 'zone'].includes(effect.kind) ? 1 : null;
  switch (effect.kind) {
    case 'strikes':
      return effect.strikes.length;
    case 'mark':
      return 1;
    case 'sure':
      return effect.times;
    case 'hp':
      return effect.rule.word === 'divine' ? Infinity : 1;
    case 'zone':
      return null;
    case 'heal':
      return effect.targets;
    case 'save':
      return effect.limit ?? (!effect.many ? 1 : effect.rolls.length ? null : Infinity);
  }
}

/** §248: these have a button of their own among the deeds. */
const HAS_A_DEED = new Set(['divine-smite', 'spare-the-dying']);

const slotOf = (pay: Payment | null): CastWay['slot'] =>
  !pay || pay.kind === 'held' ? 0 : pay.kind === 'slot' ? pay.level : pay.kind;

function spellOption(
  view: FightView,
  field: Field,
  me: Combatant,
  ctx: BuildContext,
  play: PlayState,
  spell: Spell,
  crowded: boolean,
): SpellOption | 'unaimed' | null {
  if (!mayCast(ctx, play, spell)) return null;
  const pays: (Payment | null)[] = spell.level === 0 ? [null] : waysToPay(ctx, play, spell);
  let kind: Casting['effect']['kind'] | undefined;
  let mends = false;
  let area: GroundOption | null = null;
  let near: number | undefined;
  let unaimed = false;
  let known = false;
  let guardians: true | undefined;
  let hard = false;
  let choices: SpellChoice[] = [];
  const ways = pays.flatMap((pay): CastWay[] => {
    const level = pay?.level ?? 0;
    const casting = castingOf(ctx, play, spell, level);
    const picks = casting && picksOf(casting);
    if (casting) known = true;
    if (casting && picks === null) unaimed = true;
    if (!casting || !picks) return [];
    near = casting.near;
    kind = casting.effect.kind;
    mends = helps(casting.effect);
    choices = choicesOf(casting.effect);
    hard = crowded && casting.effect.kind === 'strikes' && casting.effect.strikes.some((s) => isShot(s) && !s.closeOk);
    area = groundFor(casting, spell);
    if (casting.guardians) guardians = true;
    return [{ slot: slotOf(pay), level, picks, ...(casting.sculpt ? { sculpt: casting.sculpt } : {}) }];
  });
  if (!known && pays.length && !HAS_A_DEED.has(spell.id)) {
    // Who it is for is only a word to the DM, so anybody they know of in range will do.
    const for_ = /^Self/.test(spell.range) ? [] : within(view, field, me, feetOf(spell)).map((c) => c.id);
    return {
      id: spell.id,
      label: spell.name,
      level: spell.level,
      told: true,
      ...(spell.castingTime === 'bonus' ? { bonus: true } : {}),
      ...(isFinishing(play, spell) ? { finish: true } : {}),
      ways: pays.map((pay) => ({ slot: slotOf(pay), level: pay?.level ?? 0, picks: Math.max(1, for_.length) })),
      targets: for_,
    };
  }
  if (!ways.length) return unaimed ? 'unaimed' : null;
  const targets = (guardians ? within(view, field, me, Infinity) : area ? [] : within(view, field, me, feetOf(spell)))
    .filter((c) => guardians ? c.id !== me.id : kind === 'mark' ? c.id !== me.id && hpNowOf(view, c) > 0 : mends ? mendable(view, c) : mayTarget(view, field.visible, c))
    .map((c) => c.id);
  return {
    id: spell.id,
    label: spell.name,
    level: spell.level,
    ...(spell.castingTime === 'bonus' ? { bonus: true } : {}),
    ...(isFinishing(play, spell) ? { finish: true } : {}),
    ...(mends ? { mends: true } : {}),
    ...(kind === 'strikes' || kind === 'sure' ? { each: true } : {}),
    // "Each you choose" is as many as there are.
    ways: ways.map((w) => (Number.isFinite(w.picks) ? w : { ...w, picks: Math.max(1, targets.length) })),
    ...(area ? { area } : {}),
    ...(guardians ? { guardians } : {}),
    ...(hard ? { crowded: true } : {}),
    ...(near ? { near } : {}),
    ...(choices.length ? { choices } : {}),
    targets,
  };
}

/** One shot an action, whoever has Extra Attack. */
const loads = (ctx: BuildContext, { weapon }: BuildContext['attacks'][number]): boolean =>
  weapon.properties.includes('loading') &&
  !(ctx.featIds.has('crossbow-expert') && weapon.id.endsWith('crossbow'));

/** What whoever is up can do, or null when that is nobody's to play. */
export function turnFor(view: FightView, field: Field): SeatTurn | null {
  const me = currentCombatant(view.encounter);
  if (!isRunning(view.encounter) || me?.kind !== 'character') return null;
  const play = view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const ctx = view.buildOf(me.rosterId);
  if (!play || !ctx) return null;

  const left = { action: !play.turn.action, bonus: !play.turn.bonusAction };
  const swings = play.turn.action ? (play.turn.swings ?? 0) : 0;
  const turn = {
    combatantId: me.id,
    key: turnKey(view),
    feet: movementLeftFor(view, me),
    left,
    ...(swings ? { swings } : {}),
    attacks: [],
    spells: [],
    deeds: [],
    items: [],
  };
  const held = hpNowOf(view, me) <= 0 ? 'Down' : cannotAct(conditionsOf(view, me));
  if (held) return { ...turn, held };

  const door = handlingCost(play);
  const slots = [...(left.action ? ['action' as const] : []), ...(left.bonus ? ['bonus' as const] : [])];
  // A spell granted and prepared both is one spell.
  const listed = new Map(slots.flatMap((slot) => spellsFor(ctx, slot)).map((s) => [s.id, s]));
  const spells: SpellOption[] = [];
  // §233: only somebody they know is there. One who is hiding is the DM's to mention.
  const crowded = crowding(view, field, me).some((c) => isKnownTo(c, field.visible));
  // §213: what no condition on their card will tell them.
  const blocked: { label: string; why: string }[] = (view.encounter.afflictions ?? [])
    .flatMap((a) => {
      const why = [...(a.attached ? ['it is clinging to you'] : []), ...hampersOf(a)];
      return a.on === me.id && why.length ? [{ label: a.label, why: why.join(', ') }] : [];
    });
  const silenced = me.at ? silencedAt(view.encounter, me.at) : undefined;
  for (const spell of listed.values()) {
    const option = spellOption(view, field, me, ctx, play, spell, crowded);
    if (!option) continue;
    if (option === 'unaimed') {
      blocked.push({ label: spell.name, why: 'the DM has to lay this one out' });
      continue;
    }
    // Said rather than left out, as the DM's menu does: hands can be emptied.
    const blocks = blocksOn(ctx, play, spell, silenced);
    if (blocks.length) blocked.push({ label: spell.name, why: blocks.map((b) => b.why).join('; and ') });
    else spells.push(option);
  }
  const does = deedsFor(view, field, me, ctx, left, maySwing(play.turn));
  const mark = movingMark(view, view.roster, me);
  if (mark) does.deeds.push({
    id: 'move-mark', label: `Move ${mark.spell}`, bonus: true,
    targets: within(view, field, me, 90).filter((c) => c.id !== me.id && c.id !== mark.on && hpNowOf(view, c) > 0).map((c) => c.id),
  });
  blocked.push(...does.blocked);
  const sheet = sheetOf(ctx, play);
  return {
    ...turn,
    ...(door ? { door } : {}),
    deeds: does.deeds,
    items: drinksFor(ctx, left, within(view, field, me, 5).filter((c) => mendable(view, c)).map((c) => c.id)),
    attacks: ctx.attacks.flatMap((line, i): AttackOption[] => {
      const off = line.hand === 'off';
      const offer = (id: string, label: string, strike: Strike, bonus: boolean): AttackOption => {
        const at = within(view, field, me, maxReach(strike)).filter((c) => mayTarget(view, field.visible, c));
        const far = at.filter((c) => isFar(fromHere(strike, distanceBetween(me.at!, c.at!)), distanceBetween(me.at!, c.at!))).map((c) => c.id);
        const thrown = strike.thrown ? at.filter((c) => isShot(strike, distanceBetween(me.at!, c.at!))).map((c) => c.id) : [];
        const open = tradesOf(strike, sneakGone(play, view.encounter));
        return {
          id, label, ...(bonus ? { bonus: true } : {}),
          ...(open ? { cunning: { ...open, trades: open.trades.map(({ id, name, cost }) => ({ id, name, cost })) } } : {}),
          targets: at.map((c) => c.id),
          ...(far.length ? { far } : {}),
          ...(thrown.length ? { thrown } : {}),
          ...(crowded && (thrown.length || isShot(strike)) && !strike.closeOk ? { crowded: true } : {}),
        };
      };
      const attacks: AttackOption[] = [];
      // §236: with Nick the off hand comes with the Attack action.
      const cost = off ? offHandCost(ctx, play) : null;
      if ((off ? cost : maySwing(play.turn)) && (left.action || !play.turn.shot || !loads(ctx, line))) {
        attacks.push(offer(String(i), `${line.weapon.name}${cost === 'nick' ? ' (Nick)' : ''}`, strikeFor(ctx, play, line), cost === 'bonus'));
      }
      if (left.bonus && frenzyAttack(ctx, play, line)) {
        attacks.push(offer(`frenzy-${i}`, `${line.weapon.name} (Frenzy)`, frenzyStrike(ctx, play, line), true));
      }
      return attacks;
    }),
    spells,
    // §195: how many of each are left, for the list's headings.
    ...(spells.length
      ? {
          slots: sheet.slots.flatMap(({ level, total, left }) => (total ? [{ level, left }] : [])),
          ...(sheet.pact ? { pact: { level: sheet.pact.level, left: sheet.pact.left } } : {}),
        }
      : {}),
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
  /** Bodies that moved, for the board to slide. */
  events?: FightEvent[];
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
  ask: Pick<ActAsk, 'rosterId'> & { act: Exclude<Act, { type: 'end' | 'react' }> },
  rng: Rng = defaultRng,
): Done | { why: string } {
  const turn = turnFor(view, field);
  const me = currentCombatant(view.encounter);
  const ctx = view.buildOf(ask.rosterId);
  const entry = view.roster.entries.find((e) => e.id === ask.rosterId);
  if (!turn || !me || !ctx || !entry) return { why: 'It is not your turn.' };
  const { act } = ask;
  const cannot = () => {
    if (turn.held) return { why: `You cannot act: ${turn.held.toLowerCase()}.` };
    return { why: turn.left.action ? 'You cannot do that now.' : 'Your action is spent.' };
  };
  if (act.type === 'deed') {
    const deed = turn.deeds.find((d) => d.id === act.deed && !!d.bonus === !!act.bonus);
    if (!deed || me.kind !== 'character') return cannot();
    const against = view.encounter.combatants.find((c) => c.id === act.target);
    if (deed.targets && !(against && deed.targets.includes(against.id))) {
      return { why: 'You cannot reach them from here.' };
    }
    const { area } = deed;
    if (area) {
      if (!act.at || !me.at) return { why: 'Say where it goes first.' };
      const ground = knownFor(view.encounter, field.sight.dungeon, field.visible, entry.id);
      if (ground && !ground.has(keyOf(act.at))) return { why: 'You do not know that ground yet.' };
      if (!mayPlace(field.sight, area, me.at, area.range ?? Infinity, act.at)) return { why: `${deed.label} cannot be put there from here.` };
    }
    return doDeed(view, field, me, deed, deed.targets && against, rng, act.at);
  }
  if (act.type === 'use') {
    const item = turn.items.find((i) => i.id === act.itemId);
    if (!item || me.kind !== 'character') return cannot();
    const drinker = view.encounter.combatants.find((c) => c.id === act.target);
    if (drinker?.kind !== 'character' || !item.targets.includes(drinker.id)) return { why: 'You cannot reach them from here.' };
    return drink(view, ctx, me, item.id, drinker, rng);
  }
  if (act.type === 'place') return layGround(view, field, { turn, me, ctx, entry }, act, rng);
  const option =
    act.type === 'attack'
      ? turn.attacks.find((a) => a.id === act.attackId)
      : turn.spells.find((s) => s.id === act.spellId && !s.area);
  if (!option) return cannot();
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
    const frenzy = act.attackId.startsWith('frenzy-');
    const line = ctx.attacks[Number(act.attackId.replace(/^frenzy-/, ''))];
    const off = frenzy || line.hand === 'off';
    const plain = frenzy ? frenzyStrike(ctx, entry.play, line) : strikeFor(ctx, entry.play, line);
    const strike = withTrades(plain, act.cunning ?? []);
    if (!strike) return { why: 'You cannot do that with this attack.' };
    let roster = strikesInto(view, field, view.roster, who, [strike], targets[0], { spendAction: !off, tell }, rng);
    const after = roster.entries.find((e) => e.id === entry.id)!.play;
    if (off) roster = updatePlay(roster, entry.id, frenzy ? setTurnSlot(after, 'bonusAction', true) : swingOffHand(ctx, after));
    else if (loads(ctx, line)) roster = updatePlay(roster, entry.id, { ...after, turn: { ...after.turn, shot: true } });
    return { roster, lines, toward };
  }

  const spell = spellOf(ctx, act.spellId);
  const way = (option as SpellOption).ways.find((w) => w.slot === act.slot);
  if (!way) return { why: 'You have no slot like that left.' };
  const { each, told } = option as SpellOption;
  if (!targets.length && !told) return { why: 'Choose who it is for first.' };
  if (each ? targets.length !== way.picks : targets.length > way.picks || new Set(targetIds).size !== targets.length) {
    return { why: `${spell.name} is aimed at ${way.picks} with that slot.` };
  }
  const { near } = option as SpellOption;
  const first = targets[0]?.at;
  if (near && first && targets.some((c) => c.at && distanceBetween(first, c.at) > near)) {
    return { why: `The others have to be within ${near} feet of the first.` };
  }
  if (told) {
    const { roster, stopped } = castInto(view, field, { ctx, entry, me }, spell, way, rng, tell);
    if (stopped) return { roster, lines };
    const on = targets.map((c) => combatantName(c, view.roster)).join(', ');
    const line = `${spell.name}${on ? ` on ${on}` : ''}: the app has no rules for this one, so the DM settles it.`;
    tell(line);
    return { roster: updateEncounter(roster, appendLog(activeEncounter(roster), line)), lines, toward };
  }
  const plain = castingOf(ctx, entry.play, spell, way.level)!.effect;
  // §241: a phone from before this says nothing, and gets the first of them.
  const effect = act.choice === undefined ? plain : withChoice(plain, act.choice);
  if (!effect) return { why: `${spell.name} cannot do that.` };
  const cast = castInto(view, field, { ctx, entry, me }, spell, way, rng, tell);
  if (cast.stopped) return { roster: cast.roster, lines };
  let { roster } = cast;

  if (effect.kind === 'zone') return { why: 'Place that spell on the map.' };
  if (effect.kind === 'strikes') {
    let empowered = false;
    effect.strikes.forEach((strike, i) => {
      const ray = empowered ? { ...strike, evocationBonus: undefined } : strike;
      roster = strikesInto(now(view, roster), field, roster, who, [ray], targets[i], { tell, onEvocation: () => { empowered = true; } }, rng);
    });
    return { roster, lines, toward };
  }
  const coverAt = (at: Square) => (me.at ? lineOfSight(field.sight, me.at, at).cover : 'none');
  const unhurt = roster;
  // §204: once a casting is enough to ask about a Shield, however many darts.
  const asked = new Set<string>();
  const land = (ids: string[], what: typeof effect) => {
    roster = arrive(now(view, roster), roster, { by: who, label: spell.name, effect: what, spell: true, coverAt, tell, ...(asked.has(ids[0]) ? {} : { asks: field }) }, ids, rng);
    asked.add(ids[0]);
  };
  if (effect.kind === 'sure') targetIds.forEach((id, i) =>
    land([id], { ...effect, rolls: i ? effect.laterRolls ?? effect.rolls : effect.rolls, times: 1 }),
  );
  else land(targetIds, effect);
  // §214: a friend caught in it may answer too.
  return { roster: rebukes(view, unhurt, roster, me.id, field, rng, tell), lines, toward };
}

/** §205: paid for, and then whoever would stop it has had their say. */
function castInto(
  view: FightView,
  field: Field,
  { ctx, entry, me }: { ctx: BuildContext; entry: Roster['entries'][number]; me: Combatant },
  spell: Spell,
  way: CastWay,
  rng: Rng,
  tell: (line: string) => void,
): { roster: Roster; stopped?: true } {
  const paid = payInto(view, { ctx, entry, who: combatantName(me, view.roster) }, spell, way, rng);
  const { roster, stopped } = counters(now(view, paid), paid, {
    caster: me, spell, level: spell.level === 0 ? 0 : way.level, finishing: isFinishing(entry.play, spell),
  }, field, rng, tell);
  if (!stopped) return { roster };
  const playIn = (r: Roster) => r.entries.find((e) => e.id === entry.id)!.play;
  return { roster: updatePlay(roster, entry.id, wastedCast(entry.play, playIn(paid), spell, stopped === '2024', playIn(roster))), stopped: true };
}

/** Paid for first and settled, as it is off the menu: a concentration given up
    for this one lets go of its victims before this one lands. */
function payInto(
  view: FightView,
  { ctx, entry, who }: { ctx: BuildContext; entry: Roster['entries'][number]; who: string },
  spell: Spell,
  way: CastWay,
  rng: Rng,
): Roster {
  const pay =
    way.slot === 0 ? null : { kind: typeof way.slot === 'number' ? ('slot' as const) : way.slot, level: way.level };
  const paid = payForCast(ctx, entry.play, spell, pay);
  const said = updateEncounter(view.roster, appendLog(view.encounter, `${who} ${paid.log}`));
  return settleAfflictions(view, view.roster, updatePlay(said, entry.id, paid.play), rng);
}

/**
 * §176: a spell put on the ground.
 *
 * It lands on whoever is standing there, seen or not, because a fire does not
 * ask. The player hears only of the ones they know about, so a cloud that
 * finds somebody hiding in it says nothing to them. The DM's log does.
 */
function layGround(
  view: FightView,
  field: Field,
  { turn, me, ctx, entry }: { turn: SeatTurn; me: Combatant; ctx: BuildContext; entry: Roster['entries'][number] },
  act: Extract<Act, { type: 'place' }>,
  rng: Rng,
): Done | { why: string } {
  const option = turn.spells.find((s) => s.id === act.spellId);
  if (!option?.area || !me.at) return { why: 'You cannot do that now.' };
  const way = option.ways.find((w) => w.slot === act.slot);
  if (!way) return { why: 'You have no slot like that left.' };
  const { area } = option;
  const placed = placeOf(area, me.at, act.at, act.toward);
  if (!placed) return { why: 'Point it somewhere first.' };
  const ground = knownFor(view.encounter, field.sight.dungeon, field.visible, entry.id);
  const known = !ground || ground.has(keyOf(placed.at));
  if (!isRooted(area) && !known) return { why: 'You do not know that ground yet.' };
  if (!mayPlace(field.sight, area, me.at, area.range ?? Infinity, placed.at)) {
    return { why: `${option.label} cannot be put there from here.` };
  }

  const who = { name: combatantName(me, view.roster), id: me.id };
  const spell = spellOf(ctx, option.id);
  const casting = castingOf(ctx, entry.play, spell, way.level)!;
  const { effect } = casting;
  const lays = effect.kind === 'zone' && 'lays' in effect ? effect.lays : undefined;
  const stuck = lays === 'step' ? noStep(view, field, me, placed.at) : null;
  if (stuck) return { why: stuck };
  if (effect.kind !== 'save' && effect.kind !== 'hp' && effect.kind !== 'zone') return { why: 'You cannot do that now.' };
  const caught = caughtIn(field.sight, area, placed, me.id, view.encounter.combatants).filter((c) =>
    c.kind === 'monster' ? c.hp > 0 : mendable(view, c),
  );
  const seen = new Set(caught.filter((c) => isKnownTo(c, field.visible)).map((c) => c.id));
  const spared = act.spared ?? [];
  // Sculpt Spells is for the others in it, never the caster.
  const eligible = casting.guardians ? new Set(option.targets) : new Set([...seen].filter((id) => id !== me.id));
  if ((!casting.guardians && spared.length > (casting.sculpt ?? 0)) ||
      new Set(spared).size !== spared.length || spared.some((id) => !eligible.has(id))) {
    return { why: 'You cannot spare those targets.' };
  }
  const lines: string[] = [];
  const { roster: paid, stopped } = castInto(view, field, { ctx, entry, me }, spell, way, rng, (line) => void lines.push(line));
  if (stopped) return { roster: paid, lines: [`${who.name} casts ${spell.name}.`, ...lines] };
  if (casting.guardians) return {
    roster: placeGuardians(paid, me.id, casting, spared),
    lines: [`${who.name} casts ${spell.name}.`],
  };
  const ids = caught.map((c) => c.id);
  const roster = effect.kind === 'zone'
    ? layCast(view, paid, who.id, spell.name, effect, placed, ids, rng,
        (line, about) => void (about && seen.has(about) && lines.push(line)), field)
    : arrive(
    now(view, paid),
    paid,
    {
      by: who,
      label: spell.name,
      effect,
      spared,
      spell: true,
      asks: field,
      coverAt: (at) => lineOfSight(field.sight, placed.at, at).cover,
      // Said the same whether it caught nobody or somebody they cannot see.
      tell: (line, about) => void (about && seen.has(about) && lines.push(line)),
    },
    ids,
    rng,
  );
  const answered = rebukes(view, paid, roster, who.id, field, rng, (line) => void lines.push(line));
  return {
    roster: answered,
    lines: [`${who.name} casts ${spell.name}.`, ...(lines.length || lays ? lines : ['It catches nobody you can see.'])],
    toward: act.toward ?? (isRooted(area) ? undefined : placed.at),
  };
}
