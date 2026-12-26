import { noteDice } from './fightDice';
import { appendLog, currentCombatant, distanceBetween, isRunning, recordDamage, turnKeyOf } from './encounter';
import { damageMonster, setDormant, setHidden, setMonsterStance, spendMonsterReaction } from './monsterInstance';
import type { Combatant, Square } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { speedOf } from './fightMovement';
import { answers, hasCalled } from './callFacts';
import { callDice } from './fightCalls';
import { defencesAgainst, landCall, sharpened, sheltered } from './fightClassHits';
import { sustained } from './psionicHit';
import type { TurnState } from './play';
import { damage, maxNow, pressOn, setTurnSlot, spendAmmo, takeSwing } from './play';
import { sayIfSplit } from './fightSplit';
import { rollConcentration } from './fightSaves';
import { landShare, relentless, shakeMonster, sharing } from './fightDamage';
import { canDeclareReckless, frenzyDice } from './rage';
import { drainInto } from './pactHit';
import { landPair, landRider, withRider } from './fightHits';
import { chargeOn, landCharge } from './fightCharge';
import { chargedDice } from './engine/charge';
import type { Charge } from './engine/charge';
import { endFleeting, heldBack, now, refusal, sparedBy } from './fightAfflictions';
import { rollSwings, swingsOn } from './fightSwings';
import { landMastery, openingsFor, without } from './masteryHits';
import { attacksPerAction } from './engine/features';
import { defaultRng, parseNotation, rollD20, rollDamage } from './engine/dice';
import type { Rng } from './engine/dice';
import { applyDefences } from './engine/defences';
import { exhaustionEffect } from './engine/exhaustion';
import { COVER_AC, lineOfSight } from './engine/sight';
import type { Cover, SightContext } from './engine/sight';
import { cannotAct, describeOdds, mayAttack, oddsFor } from './engine/advantage';
import type { Exchange } from './engine/advantage';
import { grantsUnder, sideOf } from './zones';
import { keyOf } from './terrain';
import { flanked, heightAdvantage } from './engine/tactics';
import { highGroundBonus } from './houseRules';
import type { HouseRules } from './houseRules';
import { ammunitionCarried } from './engine/inventory';
import { asMelee, singleStrikes } from './engine/strikes';
import { opportunityStrike } from './engine/reactions';
import type { Strike } from './engine/strikes';
import type { LightLevel } from './engine/light';
import { combatantName } from './hitPoints';
import {
  acBonusOn,
  acPenaltyOn,
  baseAcOf,
  shieldwallOf,
  conditionsOf,
  exhaustionOf,
  isLit,
  rulesetOf,
  sealedOff,
  sourcesOf,
  stanceOf,
  hpIn,
  hpNowIn,
  maxHpOf,
} from './fightFacts';
import type { FightView } from './fightFacts';
import { canSeeFrom, crowding, lightSees, sensesPast } from './fightSight';
import { fromHere, isFar, isShot } from './engine/aim';
import { markOf, settleMarks } from './fightMarks';
import { rebukes } from './fightRebuke';
import { turnedAway } from './fightSanctuary';
import { coverFor, interpose, nobodyFalls, turnBack } from './fightCover';
import { mayHitBack, replies } from './fightReply';
import type { Swung } from './fightReply';
import { answerTo, duellingAc, isShielded, SHIELD_AC } from './fightReact';
import type { ReactContext } from './fightReact';
import { halfOf } from './fightSpells';

/**
 * §115: the swing - the last and largest step of ROADMAP §9.
 *
 * Everything a 5e attack has to ask before a die is thrown, in one
 * place: the target's armour and the cover between them, the ground
 * both are standing on, the high ground if the table counts it, the
 * advantage the conditions on *both* sides add up to, whether either can
 * see the other and whether there is light to see by, the roll, the
 * crit, the resistances, the concentration check the damage forces, the
 * ammunition it spends and the tally it all lands in.
 *
 * It was 290 lines in the middle of the battle screen and it reads
 * thirteen sibling helpers - which is why the review that started this
 * work said extracting it as a *component* would trade one fused region
 * for a thirteen-prop interface. As a rules module taking the fight as
 * an argument it needs three things and a roster.
 *
 * **It was already pure.** Not one setter in the whole function: the
 * animation fires in the thin wrapper above it, and the screen keeps
 * that. So this step is a move rather than a rewrite - which, after two
 * near-misses this session where a rewritten helper changed a rule
 * (§107, §114), was done by scripted substitution and left to the
 * compiler and 2,455 tests to check.
 */

/**
 * What a swing needs of the world beyond the fight itself: the map it is
 * traced across, how dark each square is, and whether this table counts
 * high ground. Separate from `FightView` because the modules below the
 * strike do not need any of it, and widening the view for one caller
 * makes every test fixture pay.
 */
export interface StrikeContext extends ReactContext {
  sight: SightContext;
  litAt: (at: Square) => LightLevel;
  houseRules: HouseRules;
}

/**
 * §173: whether whoever is up may aim at this one, by the rules every way of
 * attacking shares: the token click, the queued plan and a player's own ask.
 */
export const mayTarget = (
  view: FightView,
  visible: ReadonlySet<string> | null,
  target: Combatant | undefined,
): target is Combatant => {
  const active = currentCombatant(view.encounter);
  return (
    !!target &&
    isRunning(view.encounter) &&
    active?.kind === 'character' &&
    target.kind === 'monster' &&
    target.hp > 0 &&
    !cannotAct(conditionsOf(view, active)) &&
    !sealedOff(view, active.id, target.id) &&
    // A charmed creature cannot attack whoever charmed it.
    mayAttack(
      { conditions: conditionsOf(view, active), conditionSources: sourcesOf(view, active) },
      target.id,
    ) &&
    // The fog's rule, same as the aim chips: no attacking what the party
    // cannot see, nor what is hidden in plain sight.
    !(visible && (!target.at || !visible.has(keyOf(target.at)) || target.hidden))
  );
};

export function strikesInto(
  view: FightView,
  ctx: StrikeContext,
  updated: Roster,
  who: { name: string; id?: string },
  strikes: Strike[],
  targetRef: Combatant,
  opts?: Parameters<typeof blowsInto>[6],
  rng: Rng = defaultRng,
): Roster {
  // §260: the reaction is to a blow, not to the volley, so it comes before the next one.
  if (strikes.length > 1 && who.id && mayHitBack(view, updated, targetRef.id, ctx)) {
    let out = updated;
    let declined: Swung = {};
    const landed: string[] = [];
    for (const [i, strike] of strikes.entries()) {
      const swinger = activeEncounter(out).combatants.find((c) => c.id === who.id);
      if (!swinger || hpNowIn(now(view, out), out, swinger) <= 0) break;
      const swung: Swung = { ...declined };
      const paid = i ? { ...opts, spendAction: false } : opts;
      out = blowsInto(now(view, out), ctx, out, who, [strike], targetRef, { ...paid, swung }, rng);
      out = replies(now(view, out), out, swung, targetRef.id, who.id, ctx, strikesInto, rng, opts?.tell);
      out = turnBack(view, out, swung.interposed, who.id, ctx, strikesInto, rng, opts?.tell);
      if (swung.declined) declined = { declined: true };
      landed.push(...(swung.landed ?? []));
    }
    out = landPair(view, out, targetRef.id, who.id, landed, rng, opts?.tell);
    return rebukes(view, updated, out, who.id, ctx, rng, opts?.tell);
  }
  const swung: Swung = {};
  let out = blowsInto(view, ctx, updated, who, strikes, targetRef, { ...opts, swung }, rng);
  out = landPair(view, out, targetRef.id, who.id, swung.landed ?? [], rng, opts?.tell);
  // §214: once the whole volley is in, as its damage lands in one write.
  const burnt = rebukes(view, updated, out, who.id, ctx, rng, opts?.tell);
  const replied = replies(view, burnt, swung, targetRef.id, who.id, ctx, strikesInto, rng, opts?.tell);
  return who.id ? turnBack(view, replied, swung.interposed, who.id, ctx, strikesInto, rng, opts?.tell) : replied;
}

function blowsInto(
  view: FightView,
  ctx: StrikeContext,
  updated: Roster,
  who: { name: string; id?: string },
  strikes: Strike[],
  targetRef: Combatant,
  opts?: {
    spendAction?: boolean;
    /** §173: each blow said for the players, who are not told what armour
        class it had to beat or what the target shrugged off. */
    tell?: (line: string) => void;
    onEvocation?: () => void;
    /** §247: filled in as the blows are rolled, for whoever may answer them. */
    swung?: Swung;
  },
  rng: Rng = defaultRng,
): Roster {
  // §239: not through a stomach wall, whoever says so.
  if (who.id && sealedOff({ encounter: activeEncounter(updated) }, who.id, targetRef.id)) {
    const line = `${who.name} cannot reach ${combatantName(targetRef, updated)}: total cover, with one of them swallowed.`;
    return updateEncounter(updated, appendLog(activeEncounter(updated), line));
  }
  const up = activeEncounter(updated).combatants.find((c) => c.id === who.id);
  const block = up?.kind === 'monster' ? view.monsterById(up.monsterId) : undefined;
  if (block) strikes = strikes.map((s) => withRider(block, s));
  // §258: a stomp for somebody prone, a bite for somebody in its arms. In a
  // volley, one that will do by the time it comes to it is left in.
  const them = activeEncounter(updated).combatants.find((c) => c.id === targetRef.id) ?? targetRef;
  const [first] = strikes;
  const unmet = first && refusal(now(view, updated), them, who.id, first);
  if (unmet) {
    const line = `${who.name} — ${first.label}: ${combatantName(them, updated)} is ${unmet}.`;
    opts?.tell?.(`${who.name} has no use of its ${first.label} on ${combatantName(them, updated)}.`);
    const out = updateEncounter(updated, appendLog(activeEncounter(updated), line));
    return strikes.length > 1 ? blowsInto(now(view, out), ctx, out, who, strikes.slice(1), targetRef, opts, rng) : out;
  }
  // §200: one blow at a time where one can put a condition on, so the next meets it.
  // §236: the same for a mastery, as Vex helps the very next roll.
  // §256: and for a charge, which the first hit uses up.
  const charging = (s: Strike) => chargeOn(view, updated, up, activeEncounter(updated).combatants.find((c) => c.id === targetRef.id) ?? targetRef, s.label);
  if (strikes.length > 1 && strikes.some((s) => s.inflicts || s.wants || s.mastery || charging(s))) {
    // The one Attack action is paid for once, however many blows it has.
    const after = opts && { ...opts, spendAction: false };
    return strikes.reduce(
      (out, strike, i) => blowsInto(now(view, out), ctx, out, who, [strike], targetRef, i ? after : opts, rng),
      updated,
    );
  }
  const maxOf = maxHpOf(view);
  /*
    §132: hit points come off `updated` - the roster this composed write is
    building - not off the render's.

    §115's scripted move changed this by accident and §116 changed it back,
    on the principle that a refactor is not where a rule gets decided. This
    is where it gets decided. Positions were already read off `updated` six
    lines below, so a walk composed just before this swing was visible in
    where the creature stood and not in what it had left: a goblin that
    walked through a wall of fire and then swung was hit against its
    pre-fire hit points, which capped the tally too high and missed the
    knockdown. The two halves of the same creature now agree.
  */
  let enc = activeEncounter(updated);
  // Re-read both ends off the roster we were handed: a walk composed just
  // before this one is already in it, and the old objects are stale.
  const target = enc.combatants.find((c) => c.id === targetRef.id) ?? targetRef;
  const targetName = combatantName(target, view.roster);
  const targetAc = baseAcOf(now(view, updated), target);
  if (targetAc === undefined) return updated;

  // Cover the way 12.4 computes it, when both ends stand on the map: half
  // cover is +2 AC, said in the log so the ruling is visible. Flanking and
  // high ground ride the same parenthesis - noted, never applied.
  const attacker = who.id ? enc.combatants.find((c) => c.id === who.id) : undefined;
  const attackerAt = attacker?.at;
  const cover: Cover = sheltered(now(view, updated), attacker, target,
    attackerAt && target.at
      ? lineOfSight(ctx.sight, attackerAt, target.at).cover
      : 'none');
  /*
    The ground both of them are standing on. A paladin's aura raises the
    target's AC; standing somewhere that steadies your hand raises the
    roll. Both are the same `grants` field read from two squares.
  */
  const targetGround = grantsUnder(enc.zones, target.at, sideOf(target.kind));
  const attackerGround = attacker
    ? grantsUnder(enc.zones, attackerAt, sideOf(attacker.kind))
    : { toHit: 0, notes: [] as string[] };
  // §204: a Shield put up a moment ago is still up, and one may go up below.
  const wasShielded = isShielded(updated, target);
  // §213: slowed, or choking on a dragon's breath, they are easier to hit.
  const penalty = acPenaltyOn(now(view, updated), target.id);
  const warded = acBonusOn(now(view, updated), target.id);
  const wall = shieldwallOf(now(view, updated), target);
  let effectiveAc = targetAc + targetGround.ac + (wasShielded ? SHIELD_AC : 0) + warded + wall - penalty;
  /*
    High ground, applied only if the table said so. The steps come from the
    one function that decides who is uphill; whether they are worth anything
    is `ctx.houseRules`. The log says which - "(high ground +2)" when it counts,
    "(high ground)" when it is merely noticed - so a player reading back can
    always tell what the dice actually faced.
  */
  const uphill =
    attackerAt && target.at
      ? heightAdvantage(enc.elevation ?? {}, attackerAt, target.at)
      : 0;
  const highGround = highGroundBonus(ctx.houseRules, uphill);

  /*
    Advantage, at last actually rolled. This app has announced "unseen
    attacker — advantage" since §19.3 and rolled a straight die every time,
    and §26.2 made it worse by creating prone that nothing read. The odds
    come from the conditions on both sides plus how far apart they are,
    since prone helps in reach and hinders beyond it.
  */
  /*
    §145: whether the attacker is flanking - the geometry only, before any
    question of whether this table plays the rule. Computed once here
    because both the odds and the log line want it, and it used to be
    written out inline in the rulings list where the odds could not see it.
  */
  const isFlanking =
    !!attacker &&
    !!attackerAt &&
    !!target.at &&
    target.kind !== attacker.kind &&
    flanked(
      attackerAt,
      target.at,
      enc.combatants
        .filter(
          (ally) =>
            ally.kind === attacker.kind &&
            ally.id !== attacker.id &&
            ally.at &&
            hpNowIn(view, updated, ally) > 0,
        )
        .map((ally) => ally.at!),
    );

  const attackerPlay = attacker?.kind === 'character'
    ? updated.entries.find((e) => e.id === attacker.rosterId)?.play
    : undefined;
  const attackerBuild = attacker?.kind === 'character' ? view.buildOf(attacker.rosterId) : undefined;
  const ownTurn = isRunning(enc) && currentCombatant(enc)?.id === attacker?.id;
  const declared = ownTurn && attackerPlay?.turn.reckless === 'armed' && !attackerPlay.turn.attacked;
  // §257: SRD 5.1 gives the advantage "during this turn", 5.2 "until the start of your next turn".
  const reckless = declared || (attackerPlay?.turn.reckless === 'active' &&
    (ownTurn || !isRunning(enc) || attackerBuild?.build.ruleset === '2024'));
  const targetReckless = target.kind === 'character' &&
    updated.entries.find((e) => e.id === target.rosterId)?.play.turn.reckless === 'active';
  const frenzy = reckless && ownTurn && attackerPlay && attackerBuild ? frenzyDice(attackerBuild, attackerPlay) : 0;
  let frenzyHit = false;

  // §233: how far off they are, and what being invisible is worth from there.
  const feet = attackerAt && target.at ? distanceBetween(attackerAt, target.at) : undefined;
  // §253: and what their own class makes of the swing, or of the one being swung at.
  strikes = sharpened(now(view, updated), attacker, target, strikes.map((s) => fromHere(s, feet)));
  const shields = defencesAgainst(now(view, updated), attacker, target);
  let struck = 0;
  let blow: Strike | undefined;
  let reckoned = false;
  let charge: Charge | undefined;
  const felled = target.kind === 'character' && hpNowIn(view, updated, target) <= 0;
  const targetHas = new Set([...conditionsOf(view, target), ...(felled ? ['unconscious', 'prone'] : [])]);
  const attackerHas = new Set(attacker ? conditionsOf(view, attacker) : []);
  const lit = isLit(now(view, updated), target.id);
  const tallied = answers(now(view, updated), attacker, target.id, 'reckoning', 'The Long Account');
  if (lit || tallied || (attacker && sensesPast(view, attacker, target.at))) targetHas.delete('invisible');
  if ((attacker && isLit(now(view, updated), attacker.id)) || sensesPast(view, target, attackerAt)) attackerHas.delete('invisible');
  const helpless = ['paralyzed', 'unconscious'].some((id) => targetHas.has(id));
  const crowded = !!attacker && strikes.some((s) => isShot(s, feet)) && crowding(now(view, updated), ctx, attacker).length > 0;

  // §249: Invisibility is gone after the first of these, unless something else hides them too.
  const own = (enc.afflictions ?? []).filter((a) => a.on === attacker?.id && a.conditions.includes('invisible'));
  const fades = own.length > 0 && own.every((a) => a.fleeting);
  const swings = swingsOn(enc, attacker?.id);

  const exchange: Exchange = {
    targetReckless,
    lit,
    attacker: {
      conditions: [...attackerHas],
      hidden: attacker?.hidden !== undefined,
      ...(attacker ? { conditionSources: sourcesOf(view, attacker) } : {}),
      ...(attacker ? { exhaustion: exhaustionOf(view, attacker) } : {}),
    },
    // Which edition decides what that exhaustion does: disadvantage in
    // 2014, a flat penalty in 2024 that is applied to the bonus instead.
    ...(attacker ? { ruleset: rulesetOf(view, attacker) } : {}),
    // Dodging is the target's own doing rather than something done to them,
    // which is why it rides beside the conditions instead of inside them.
    target: { conditions: [...targetHas], dodging: stanceOf(view, target) === 'dodge' },
    ...(attacker ? { canSee: canSeeFrom(view, ctx.sight, attacker) } : {}),
    /*
      The dark, both ways round: disadvantage swinging at what you cannot
      see, advantage on somebody who cannot see you, and in mutual darkness
      the two cancel to a straight roll. Both halves are omitted rather than
      guessed at when either side is off the map, which leaves the rule
      unapplied rather than applied wrongly.
    */
    ...(attacker && attackerAt && target.at
      ? {
          attackerSeesTarget: lightSees(view, attacker, target.at, ctx.litAt),
          targetSeesAttacker: lightSees(view, target, attackerAt, ctx.litAt),
        }
      : {}),
    adjacent:
      !attackerAt || !target.at
        ? true
        : Math.max(Math.abs(attackerAt.x - target.at.x), Math.abs(attackerAt.y - target.at.y)) <= 1,
    /*
      §145: the DMG's optional flanking rule, applied rather than only
      noticed. The geometry is checked whatever the table plays - the log
      says "flanked" either way, which is how a DM sees what the rule would
      have done - and the switch decides whether the advantage is taken.
    */
    ...(isFlanking && ctx.houseRules.flanking ? { flanking: true } : {}),
  };
  // §176: Help is good for the next attack roll and no more, so only the first
  // of these has it.
  const helper =
    attacker?.kind === 'character' &&
    updated.entries.find(
      (e) =>
        e.play.turn.helping === target.id &&
        e.id !== attacker.rosterId &&
        enc.combatants.some((c) => c.kind === 'character' && c.rosterId === e.id),
    );

  // §236: a Sap on the attacker and a Vex on the target, for the next roll only.
  const openings = openingsFor(updated, attacker?.id, target.id);

  const rulings = [
    isFlanking ? 'flanked' : '',
    uphill > 0 ? (highGround ? `high ground +${highGround}` : 'high ground') : '',
    targetGround.ac ? `+${targetGround.ac} AC from the ground` : '',
    wasShielded ? `Shield +${SHIELD_AC}` : '',
    warded ? `+${warded} AC from a spell` : '',
    wall ? `Shieldwall +${wall}` : '',
    penalty ? `−${penalty} AC` : '',
    attackerGround.toHit ? `+${attackerGround.toHit} to hit from the ground` : '',
    ...targetGround.notes,
  ].filter(Boolean);

  let totalDamage = 0;
  /*
    Whether any attack in this volley crit, which only matters if the target
    is already down: a critical hit on a creature at 0 hit points is *two*
    death save failures rather than one, and the app applied one either way
    until §48 checked. Tracked across the loop because a Fighter's three
    attacks resolve as one damage write.
  */
  let anyCrit = false;
  let hits = 0;
  // §200: the blows that landed and bring something with them.
  const touched: string[] = [];
  const riders: { strike: Strike; took: Record<string, number>; keen?: boolean }[] = [];
  // §236: and a mastered weapon's hit, with what it dealt. Never two in a volley.
  let mastered: { strike: Strike; dealt: number } | undefined;
  // §185: a hit with the pact weapon, for Lifedrinker now and a smite after.
  const nowUp = turnKeyOf(enc);
  const blade = attacker?.kind === 'character' ? view.buildOf(attacker.rosterId)?.pactBlade : undefined;
  let mayDrain =
    blade?.lifedrinker === 'once' &&
    attacker?.kind === 'character' &&
    updated.entries.find((e) => e.id === attacker.rosterId)?.play.turn.drained !== nowUp;
  let drained = false;
  // §235: Sneak Attack and Divine Strike, by name, and a hit a Paladin may smite on.
  const onceUsed = { ...attackerPlay?.turn.onceUsed };
  const standing = hpIn(view, updated, target);
  const wholeBefore = !standing || standing.now >= standing.max;
  let slips = false;
  let smiteHit: { on: string; id: string; crit?: true } | undefined;
  let psiHit: TurnState['psiHit'];
  let pactHit = false;
  let pactCrit = false;
  const mark = attacker && markOf(updated, attacker);
  const marked = mark?.on === target.id;
  const oldHunter = mark?.spell === "Hunter's Mark" && !!attacker && rulesetOf(view, attacker) === '2014';
  let empowered = false;
  const lines: string[] = [];
  /*
    What the defences had to say, gathered once rather than repeated per
    swing - a dragon's three claws against one resistance is one sentence.
  */
  const rulingNotes = new Set<string>();

  /*
    2024's exhaustion is a flat penalty rather than disadvantage, so it goes
    into the bonus rather than into `odds.mode`. `circumstances` deliberately
    leaves it alone under 2024 - asking both would apply it twice.
  */
  const wornDown = attacker
    ? exhaustionEffect(exhaustionOf(view, attacker), rulesetOf(view, attacker)).d20Penalty
    : 0;
  if (wornDown) rulingNotes.add(`exhaustion −${wornDown} to the roll`);

  for (const [i, strike] of strikes.entries()) {
    const melee = !isShot(strike, feet);
    const swinger = i > 0 && fades
      ? { ...exchange.attacker, conditions: exchange.attacker.conditions.filter((id) => id !== 'invisible') }
      : exchange.attacker;
    const seen = !!attacker && attacker.hidden === undefined && exchange.targetSeesAttacker !== false &&
      !exchange.target.conditions.includes('blinded') && !swinger.conditions.includes('invisible');
    // Nobody spends anything on a blow after the one that dropped them.
    const down = totalDamage > 0 && totalDamage >= hpNowIn(view, updated, target) +
      (target.kind === 'character' ? updated.entries.find((e) => e.id === target.rosterId)?.play.tempHp ?? 0 : 0);
    const facing: Exchange = {
      ...exchange,
      attacker: swinger,
      helped: !!helper && i === 0,
      vexed: openings.vexed && i === 0,
      sapped: openings.sapped && i === 0,
      favoured: strike.favoured,
      hampered: strike.hampered,
      reckless: reckless && strike.strength,
      far: feet !== undefined && isFar(strike, feet),
      crowded: crowded && !melee && !strike.closeOk,
    };
    let odds = oddsFor(facing);
    // §269: a beast or a plant that cannot bring itself to attack throws no die at all.
    const warded = down ? null : turnedAway(view, updated, attacker, target, seen ? who.name : undefined, rng);
    if (warded) {
      updated = warded.roster;
      enc = activeEncounter(updated);
      lines.push(warded.line);
      if (warded.plain) {
        opts?.tell?.(warded.plain);
        ctx.reacted?.(warded.plain);
      }
      if (warded.stops) {
        if (opts?.swung) Object.assign(opts.swung, { attacked: true }, melee ? { missed: true } : {});
        continue;
      }
    }
    // §268: before the die is thrown, and only while it would change how.
    const blocked = down || odds.mode === 'disadvantage' ? null
      : interpose(view, updated, attacker, target, seen ? who.name : undefined, ctx);
    if (blocked) {
      updated = blocked.roster;
      enc = activeEncounter(updated);
      odds = oddsFor({ ...facing, hampered: 'Interpose' });
      lines.push(blocked.line);
      opts?.tell?.(blocked.plain);
      ctx.reacted?.(blocked.plain);
    }
    const ducked = strike.pastCover ? 0 : COVER_AC[cover];
    // §211: a Defensive Duelist's bonus stands against melee attacks only.
    const duel = melee ? duellingAc(view, updated, target) : 0;
    // Names every circumstance, including the ones that cancelled, and the die
    // that follows is the die it describes.
    const covered = cover === 'none' ? '' : `${cover === 'half' ? 'half' : 'three-quarters'} cover ${ducked ? `+${ducked}` : 'ignored'}`;
    const rolled = rollD20(
      strike.toHit + highGround + attackerGround.toHit - wornDown,
      odds.mode,
      rng,
    );
    noteDice(attacker?.id, `${strike.label} to hit`, rolled);
    const swing = rollSwings(swings, attacker?.id, `${strike.label} to hit`, rng);
    const d20 = { ...rolled, total: rolled.total + swing.total };
    const said = [covered, ...rulings, duel ? `Defensive Duelist +${duel}` : '', ...swing.notes, describeOdds(odds)].filter(Boolean);
    const ruling = said.length ? ` (${said.join(', ')})` : '';
    // The face of the die that *counted*. This read `d20.rolls[d20.kept]` until
    // §165, but `kept` is a face and not a position: under advantage a dropped 1
    // made a miss of a kept 20, and under disadvantage a dropped 20 was a crit.
    const sure = d20.natural === 20;
    let ac = effectiveAc + ducked + duel;
    let hit = d20.natural !== 1 && (sure || d20.total >= ac);
    let tell = opts?.tell;
    const { swung = {} } = opts ?? {};
    swung.attacked = true;

    // §204: before the damage is rolled, which is when the rule asks.
    const types = strike.damage.map((part) => part.type.toLowerCase());
    let answer = !hit || down ? null : answerTo(view, updated, target, {
      ...(seen ? { by: who.name } : {}), label: strike.label, total: d20.total, ac, crit: sure, seen, melee,
      // §211: a stat block's own spell attacks say so only in their words.
      spell: !!strike.spell || /Spell Attack/.test(block?.actions.find((a) => a.name === strike.label)?.desc ?? ''),
      types, ...(attacker ? { from: attacker.id } : {}),
    }, ctx, rng);
    // §268: then whoever is standing near them, if they did nothing themselves.
    if (hit && !down) answer ??= coverFor(view, updated, target, seen ? who.name : undefined, strike.label, types, ctx, rng);
    if (answer) {
      updated = answer.roster;
      enc = activeEncounter(updated);
      ac += answer.ac ?? 0;
      if (answer.lasts) effectiveAc += answer.ac ?? 0;
      hit = sure || d20.total >= ac;
      lines.push(answer.line);
      tell = (line) => {
        opts?.tell?.(line);
        ctx.reacted?.(seen ? line : line.replace(who.name, 'Something'));
      };
      tell(answer.plain);
    }

    if (!hit && blocked) swung.interposed = blocked.by;
    if (!hit && melee) {
      swung.missed = true;
      if (answer?.back) swung.parried = answer.back;
    }

    // §233: a wider range crits only what it hits, and so does standing over somebody helpless.
    const crit = hit && (d20.kept >= (strike.critOn ?? 20) || (helpless && (feet === undefined ? melee : feet <= 5)));

    // Acid Arrow splashes on a miss, for half and never doubled.
    if (!hit && !strike.halfOnMiss) {
      // §236: Graze is the bare modifier, which nothing else adds to.
      const { mastery } = strike;
      const grazed = mastery?.kind === 'graze' && mastery.mod > 0 && !down && strike.damage[0];
      if (grazed) {
        const { type } = grazed;
        const { dealt, notes } = applyDefences(mastery.mod, { type: type.toLowerCase(), magical: strike.magical }, shields);
        totalDamage += dealt;
        if (dealt > 0) hits += 1;
        for (const note of notes) rulingNotes.add(note);
        const worth = dealt === mastery.mod ? `${dealt}` : `${mastery.mod} → ${dealt}`;
        lines.push(`${who.name} — ${strike.label} ${d20.total} vs AC ${ac}${ruling}: miss, but still ${worth} ${type} to ${targetName} (Graze).`);
        tell?.(`${who.name} — ${strike.label} ${d20.total}: miss, but still ${dealt > 0 ? `${dealt} ${type}` : 'no damage'} to ${targetName} (Graze).`);
        continue;
      }
      lines.push(
        `${who.name} — ${strike.label} ${d20.total} vs AC ${ac}${ruling}: miss.`,
      );
      tell?.(`${who.name} — ${strike.label} ${d20.total}: misses ${targetName}.`);
      continue;
    }
    const firstStrengthHit = hit && strike.strength && reckless && ownTurn && !frenzyHit;
    if (firstStrengthHit) frenzyHit = true;
    let dealt = 0;
    let before = 0;
    const took: Record<string, number> = {};
    const parts: string[] = [];
    const felt: string[] = [];
    const markType = mark?.spell === 'Hex' ? 'necrotic' : oldHunter ? strike.damage[0]?.type : 'force';
    const markedPart = hit && marked && (!oldHunter || !strike.spell) && markType;
    const ran = hit ? charging(strike) : null;
    if (ran) charge = ran;
    const behind = ran && chargedDice(strike.damage, ran);
    // §262: a rug wraps them up in place of hurting them, wherever it can.
    const wraps = hit && who.id && strike.inflicts?.hold.instead ? { by: who.id, label: strike.label, hold: strike.inflicts.hold } : null;
    const sees = wraps && now(view, updated);
    const wrapped = !!wraps && !!sees && !sparedBy(sees, target, wraps.hold) && !heldBack(sees, target, wraps);
    const damage = wrapped ? [] : (behind?.damage ?? strike.damage).map((part) => ({ ...part }));
    if (markedPart) {
      const same = damage.find((part) => part.type === markedPart);
      if (same) same.dice += '+1d6';
      else damage.push({ dice: '1d6', type: markedPart });
    }
    /*
      §235: before the dice, so that a crit doubles these and a resistance
      halves them with the rest of their type.
    */
    const added = new Map<number, string[]>();
    if (ran && behind && behind.at >= 0) added.set(behind.at, [ran.extra ? `${ran.name} ${ran.extra.dice}` : ran.name]);
    for (const once of hit ? strike.onceATurn ?? [] : []) {
      // §244: "the first time you hit it", so each one they have named has its own.
      const key = once.call ? `${once.name}:${target.id}` : once.name;
      if (once.call && !(attacker && hasCalled(enc, attacker.id, target.id, once.call))) continue;
      if (isRunning(enc) && (onceUsed[key] === nowUp || (once.own && !ownTurn))) continue;
      // §243: an earlier hit in the same volley counts.
      if (once.hurt && !totalDamage && wholeBefore) continue;
      if (once.sneak && !sneaks(view, updated, attacker, target, odds.mode, once.sneak)) continue;
      onceUsed[key] = nowUp;
      // §242: given up before they are rolled, and what for lands with the other riders.
      const traded = (once.trades ?? []).filter((t) => once.picked?.includes(t.id));
      const dice = traded.length ? `${parseInt(once.dice, 10) - traded.reduce((n, t) => n + t.cost, 0)}d6`
        : attacker ? callDice(view, updated, attacker, target, once, totalDamage) : once.dice;
      for (const { name, inflicts, withdraw } of traded) {
        if (withdraw) slips = true;
        else riders.push({ strike: { label: name, toHit: strike.toHit, damage: [], inflicts }, took: {} });
      }
      const worth = (type: string) => applyDefences(100, { type, magical: true }, shields).dealt;
      const type = once.types?.reduce((best, one) => (worth(one) > worth(best) ? one : best)) ?? strike.damage[0]?.type;
      if (!type) continue;
      let at = damage.findIndex((part) => part.type === type);
      if (at < 0) at = damage.push({ dice, type }) - 1;
      else if (!dice.startsWith('0')) damage[at].dice += `+${dice}`;
      if (once.call === 'reckoning' && worth(type) > 0) reckoned = true;
      added.set(at, [...(added.get(at) ?? []), [`${once.name} ${dice}`, ...traded.map((t) => t.name)].join(' + ')]);
    }
    for (const [index, part] of damage.entries()) {
      const rider = index === 0 && firstStrengthHit ? frenzy : 0;
      const parsed = parseNotation(rider ? `${part.dice}+${rider}d6` : part.dice);
      if (!parsed) continue;
      const add = !empowered && index === 0 ? strike.evocationBonus ?? 0 : 0;
      if (add) {
        empowered = true;
        opts?.onEvocation?.();
      }
      const full = rollDamage({ ...parsed, modifier: parsed.modifier + add }, crit, rng);
      full.total = Math.max(0, full.total);
      noteDice(attacker?.id, `${strike.label} damage`, full, index > 0);
      let rolled = hit ? full : { ...full, total: Math.floor(full.total / 2) };
      if (answer?.less) {
        const whole = rolled.total;
        // §211: half of the whole blow, or a flat sum off its parts in turn.
        const total = answer.less === 'half' ? halfOf(before, whole) : Math.max(0, whole - Math.max(0, answer.less - before));
        rolled = { ...rolled, total };
        before += whole;
      }
      /*
        Through the target's defences, per damage part - a strike that deals
        slashing and fire against something that only resists fire has to
        split, which is why this is inside the loop rather than applied to
        the total.
      */
      const through = applyDefences(
        rolled.total,
        { type: part.type.toLowerCase(), magical: strike.magical, spell: strike.spell },
        shields,
      );
      dealt += through.dealt;
      took[part.type] = (took[part.type] ?? 0) + through.dealt;
      if (through.dealt > 0) felt.push(`${through.dealt} ${part.type}`);
      parts.push(
        through.dealt === rolled.total
          ? `${rolled.total} ${part.type}`
          : `${rolled.total} → ${through.dealt} ${part.type}`,
      );
      const extras = [...(rider ? [`Frenzy ${rider}d6`] : []), ...(added.get(index) ?? [])];
      if (extras.length) parts[parts.length - 1] += ` (${extras.join(', ')})`;
      if (added.has(index) && through.dealt > 0) felt[felt.length - 1] += ` (${added.get(index)!.join(', ')})`;
      for (const note of through.notes) rulingNotes.add(note);
    }
    if (hit && typeof answer?.less === 'number' && !answer.aid && before <= answer.less) {
      swung.stopped = { label: strike.label, type: strike.damage[0]?.type.toLowerCase() ?? 'bludgeoning', melee };
    }
    if (hit && strike.psionic) {
      psiHit = {
        on: nowUp, id: target.id, damage,
        ...(crit ? { crit: true as const } : {}), ...(strike.magical ? { magical: true as const } : {}),
      };
    }
    if (hit && strike.smites) smiteHit = { on: nowUp, id: target.id, ...(crit ? { crit: true as const } : {}) };
    if (hit && strike.pact) {
      pactHit = true;
      pactCrit ||= crit;
      if (mayDrain) {
        const { rolled, type, through } = drainInto(view, target, crit, rng, attacker?.id);
        mayDrain = false;
        drained = true;
        dealt += through.dealt;
        if (through.dealt > 0) felt.push(`${through.dealt} ${type}`);
        parts.push(`${through.dealt === rolled ? rolled : `${rolled} → ${through.dealt}`} ${type} (Lifedrinker)`);
        for (const note of through.notes) rulingNotes.add(note);
      }
    }
    totalDamage += dealt;
    if (hit) struck += 1;
    if (hit) blow = strike;
    if (hit) (swung.landed ??= []).push(strike.label);
    if (hit) touched.push(...Object.keys(took));
    if (hit && strike.inflicts && (!wraps || wrapped)) riders.push({ strike, took, keen: odds.mode === 'advantage' });
    if (hit && strike.mastery) mastered = { strike, dealt };
    if (dealt > 0) hits += 1;
    if (crit && dealt > 0) anyCrit = true;
    // §209: a web that lands hurts nobody, and what it does is the next line.
    const bare = hit && !parts.length;
    lines.push(
      `${who.name} — ${strike.label} ${d20.total} vs AC ${ac}${ruling}: ${bare ? `hits ${targetName}` : `${!hit ? 'miss, but still ' : crit ? 'CRIT, ' : 'hit, '}${parts.join(' + ')} to ${targetName}`}.`,
    );
    tell?.(
      `${who.name} — ${strike.label} ${d20.total}: ${bare ? `hits ${targetName}` : `${!hit ? 'miss, but still ' : crit ? 'CRIT, ' : 'hit, '}${felt.join(' + ') || 'no damage'} to ${targetName}`}.`,
    );
  }

  // Damage into whichever store owns it; the log onto the fight; the
  // score onto the tally - kill marked when this blow is what dropped them.
  const share = sharing(view, updated, target, totalDamage);
  if (share) totalDamage = share.own;
  const hpBefore = hpNowIn(view, updated, target);
  let grit = relentless(view, updated, target, totalDamage, rng);
  // §268: Nobody Falls, short of a blow that would have killed them outright.
  const falling = target.kind === 'character' && !grit?.stands && hpBefore > 0 ? updated.entries.find((e) => e.id === target.rosterId) : undefined;
  if (falling && target.kind === 'character') {
    const { play } = falling;
    const max = maxOf(target.rosterId);
    const over = totalDamage - hpBefore - play.tempHp;
    const kept = over >= 0 && over < maxNow(play, max) ? nobodyFalls(view, updated, target, ctx) : null;
    if (kept) {
      updated = kept.roster;
      enc = activeEncounter(updated);
      grit = { stands: true, play: damage(play, hpBefore + play.tempHp - 1, max), line: grit ? `${grit.line} ${kept.line}` : kept.line };
      opts?.tell?.(kept.plain);
      ctx.reacted?.(kept.plain);
    }
  }
  // §268: read here, while the mark on a quarry this drops is still there to read.
  const dropped = ownTurn && struck > 0 && target.kind === 'monster' && hpBefore > 0 && totalDamage >= hpBefore &&
    hasCalled(enc, attacker!.id, target.id, 'quarry');
  if (target.kind === 'monster' && totalDamage > 0) {
    enc = damageMonster(enc, target.id, totalDamage);
  }
  if (totalDamage > 0) {
    // Capped at what actually came off: overkill pads no one's report.
    enc = recordDamage(enc, {
      by: who.id,
      to: target.id,
      amount: Math.min(totalDamage, hpBefore),
      downed: hpBefore > 0 && hpBefore - totalDamage <= 0 && !grit?.stands,
      hits,
    });
  }
  // Attacking gives you away, hit or miss - the swing is the reveal. And
  // an attack on a dormant monster is the loudest possible introduction.
  if (attacker?.hidden !== undefined) {
    enc = appendLog(
      setHidden(enc, attacker.id, undefined),
      `${who.name} attacks from hiding and is revealed.`,
    );
  }
  if (target.kind === 'monster' && target.dormant) {
    enc = appendLog(setDormant(enc, target.id, false), `${targetName} activates!`);
  }
  if (rulingNotes.size) {
    enc = appendLog(enc, `${targetName} — ${[...rulingNotes].join('; ')}.`);
  }
  for (const line of lines.reverse()) enc = appendLog(enc, line);
  if (grit) enc = appendLog(enc, grit.line);
  // The concentration reminder rides with the damage, because that is the
  // moment the rule fires: CON save, DC 10 or half the damage.
  /*
    Concentration, rolled rather than announced. The DC has been printed
    correctly since §2.8 and nobody ever made the save: the spell stayed up
    through any amount of punishment unless the DM remembered by hand.
  */
  let concentrationBroken: string | null = null;
  if (target.kind === 'character' && totalDamage > 0) {
    const entry = updated.entries.find((e) => e.id === target.rosterId);
    if (entry?.play.concentratingOn && !(grit?.play ?? damage(entry.play, totalDamage, maxOf(target.rosterId))).concentratingOn) {
      // Dropped by the blow, and `damage` lets go of it below.
      enc = appendLog(enc, `${targetName} loses concentration on ${entry.play.concentratingOn}.`);
    } else if (entry?.play.concentratingOn) {
      const { held, text } = rollConcentration(view, updated, target, totalDamage, entry.play.concentratingOn, rng);
      enc = appendLog(enc, `${targetName} — ${text}`);
      if (!held) concentrationBroken = entry.id;
    }
  }
  let next = updateEncounter(updated, enc);
  if (target.kind === 'character' && totalDamage > 0) {
    const entry = next.entries.find((e) => e.id === target.rosterId);
    const max = maxOf(target.rosterId);
    if (entry) next = updatePlay(next, entry.id, grit?.play ?? damage(entry.play, totalDamage, max, anyCrit));
  }
  // The spell drops in the same write as the damage that broke it.
  if (concentrationBroken) {
    const entry = next.entries.find((e) => e.id === concentrationBroken);
    if (entry) next = updatePlay(next, entry.id, { ...entry.play, concentratingOn: undefined });
  }
  /*
    Arrows. §2.3 gave the sheet a quiver and the battle screen never took
    anything out of it, so a fighter could loose forty shots from an empty
    one. One per swing that fires, in the same composed write as the dice.
  */
  if (attacker?.kind === 'character') {
    const fired = strikes.filter((s) => s.ammo);
    if (fired.length) {
      const entry = next.entries.find((e) => e.id === attacker.rosterId);
      const stacks = entry ? ammunitionCarried(entry.build) : [];
      if (entry) {
        let play = entry.play;
        for (const strike of fired) {
          const stack = stacks.find((s) => s.gearId === strike.ammo);
          if (stack) play = spendAmmo(play, stack.gearId, stack.total);
        }
        if (play !== entry.play) next = updatePlay(next, entry.id, play);
      }
    }
  }

  // §183: any swing at an enemy keeps a rage going, whichever door it came by.
  if (attacker?.kind === 'character' && target.kind === 'monster' && strikes.length) {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    if (entry) next = updatePlay(next, entry.id, pressOn(entry.play));
  }
  if (attacker?.kind === 'character' && ownTurn && strikes.length &&
      (declared || frenzyHit || (attackerBuild && attackerPlay && canDeclareReckless(attackerBuild, attackerPlay)))) {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    if (entry) {
      const turn = {
        ...entry.play.turn, attacked: true as const,
        ...(declared ? { reckless: 'active' as const } : {}),
        ...(frenzyHit ? { frenzyHit: true as const } : {}),
      };
      next = updatePlay(next, entry.id, { ...entry.play, turn });
    }
  }
  if (attacker?.kind === 'character' && pactHit) {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    const turn = { pactHit: { on: nowUp, id: target.id, ...(pactCrit ? { crit: true as const } : {}) }, ...(drained ? { drained: nowUp } : {}) };
    if (entry) next = updatePlay(next, entry.id, { ...entry.play, turn: { ...entry.play.turn, ...turn } });
  }

  if (attacker?.kind === 'character' && (smiteHit || psiHit || Object.keys(onceUsed).length)) {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    if (entry) {
      const turn = { ...entry.play.turn, onceUsed, ...(smiteHit ? { smiteHit } : {}), ...(psiHit ? { psiHit } : {}) };
      next = updatePlay(next, entry.id, { ...entry.play, turn });
    }
  }
  // §243: hit or miss, for one more at somebody beside them.
  const horde = ownTurn && strikes.find((s) => s.horde)?.horde;
  if (horde && attacker?.kind === 'character') {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    if (entry && entry.play.turn.horded !== nowUp) {
      next = updatePlay(next, entry.id, { ...entry.play, turn: { ...entry.play.turn, hordeSwing: { on: nowUp, id: target.id, weapon: horde } } });
    }
  }
  // §268: and a Long Shot's, for one more past the quarry they have just dropped.
  const through = dropped && strikes.find((s) => s.through && isShot(s, feet))?.through;
  if (through && attacker?.kind === 'character') {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    if (entry) next = updatePlay(next, entry.id, { ...entry.play, turn: { ...entry.play.turn, throughShot: { on: nowUp, id: target.id, weapon: through } } });
  }
  // §242: at once, so the feet a Withdraw gave are gone by the next swing.
  if (attacker?.kind === 'character' && strikes.length && (slips || attackerPlay?.turn.withdraw)) {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    const withdraw = slips && ownTurn ? Math.floor(speedOf(view, attacker) / 10) * 5 : 0;
    if (entry) next = updatePlay(next, entry.id, { ...entry.play, turn: { ...entry.play.turn, withdraw: withdraw || undefined } });
    if (withdraw) {
      const line = `${who.name} may move ${withdraw} feet now, and nobody gets a swing at them for it.`;
      opts?.tell?.(line);
      next = updateEncounter(next, appendLog(activeEncounter(next), line));
    }
  }

  // A token-click attack is taking the Attack action: the pip rides the
  // same write as the dice - two onChange calls would erase each other.
  if (opts?.spendAction && attacker?.kind === 'character') {
    const entry = next.entries.find((e) => e.id === attacker.rosterId);
    const each = attacksPerAction(view.buildOf(attacker.rosterId)?.features ?? []);
    if (entry) next = updatePlay(next, entry.id, takeSwing(entry.play, each));
  }
  const helped = helper && next.entries.find((e) => e.id === helper.id);
  if (helped) {
    const { helping: _used, ...turn } = helped.play.turn;
    next = updatePlay(next, helped.id, { ...helped.play, turn });
  }
  if (who.id) {
    for (const { strike, took, keen } of riders) next = landRider(view, next, target.id, who.id, strike, rng, opts?.tell, took, hpBefore > 0 && hpNowIn(now(view, next), next, target) <= 0, keen, ctx.sight);
  }
  if (share) next = landShare(view, next, target, share, rng, opts?.tell);
  if (charge && attacker) next = landCharge(view, next, target.id, attacker, charge, ctx.sight, rng, opts?.tell);
  if (strikes.length) next = without(next, openings.ids);
  if (mastered && attacker) next = landMastery(view, next, attacker, target.id, mastered.strike, mastered.dealt, opts?.tell);
  if (attacker) next = landCall(view, next, attacker, target.id, { struck, reckoned, blow }, rng, opts?.tell);
  // §205: and a monster that was holding a spell may not be any more.
  if (target.kind === 'monster') next = shakeMonster(view, next, target.id, totalDamage, rng);
  next = sayIfSplit(view, next, target.id, touched, hpBefore);
  if (attacker && hpBefore > 0 && totalDamage > 0) next = sustained(view, next, attacker, target.id);
  if (strikes.length) next = endFleeting(view, next, attacker?.id, 'they attacked');
  // Last: a rider can cost somebody the concentration that held a mark.
  return settleMarks(view, next);
}

/**
 * §235: whether this hit is a sneaky one. Advantage does it, and so does a
 * friend of the attacker's within 5 feet of the target who could act, unless the
 * roll was at disadvantage. A Swashbuckler may also be alone with them.
 */
function sneaks(
  view: FightView,
  roster: Roster,
  attacker: Combatant | undefined,
  target: Combatant,
  mode: ReturnType<typeof oddsFor>['mode'],
  how: 'ally' | 'duel',
): boolean {
  if (mode === 'advantage') return true;
  if (mode === 'disadvantage' || !attacker) return false;
  const { at } = target;
  if (!at) return false;
  const near = (from: Square) =>
    activeEncounter(roster).combatants.filter(
      (c) => c.id !== attacker.id && c.id !== target.id && c.at && distanceBetween(c.at, from) <= 5 && hpNowIn(view, roster, c) > 0,
    );
  if (near(at).some((c) => c.kind === attacker.kind && !cannotAct(conditionsOf(view, c)))) return true;
  return how === 'duel' && !!attacker.at && distanceBetween(attacker.at, at) <= 5 && !near(attacker.at).length;
}

/** Everything they can swing, either side of the table, for the
    questions that are about reach rather than about choosing. */
export function allStrikesFor(
  view: FightView,
  c: Combatant,
  strikesForCharacter: (c: Combatant) => Strike[],
): Strike[] {
  if (c.kind !== 'monster') return strikesForCharacter(c);
  const monster = view.monsterById(c.monsterId);
  return monster ? singleStrikes(monster) : [];
}

/**
 * The one attack they get for reacting.
 *
 * One, and melee - an opportunity attack is a single melee attack, never
 * a Multiattack, and a dragon reacting with its whole routine would be
 * the biggest damage bug this app could ship. A character takes their
 * main hand, which is the first line the sheet lists.
 */
export function opportunitySwing(
  view: FightView,
  c: Combatant,
  strikesForCharacter: (c: Combatant) => Strike[],
  /** §258: who it would be at, for a blow that asks something of them. */
  target?: Combatant,
): Strike[] {
  if (c.kind === 'monster') {
    const monster = view.monsterById(c.monsterId);
    return monster ? opportunityStrike(monster, (s) => !target || !refusal(view, target, c.id, withRider(monster, s), true)) : [];
  }
  const melee = strikesForCharacter(c).flatMap((s) => asMelee(s) ?? []);
  return melee.length ? [melee[0]] : [];
}

/**
 * §146: put the readied action down, composed rather than written.
 *
 * A readied attack costs two things when it fires - the reaction, which
 * `spendReactionOf` takes, and the readied action itself, which is this.
 * Separate because they are separate: an opportunity attack spends only
 * the first, and a creature whose readied swing has gone is not holding
 * one any more even though its reaction is spent for the same reason.
 */
export function clearReadyOf(target: Roster, c: Combatant): Roster {
  if (c.kind === 'monster') {
    return updateEncounter(target, setMonsterStance(activeEncounter(target), c.id, undefined));
  }
  const entry = target.entries.find((e) => e.id === c.rosterId);
  return entry
    ? updatePlay(target, entry.id, {
        ...entry.play,
        turn: { ...entry.play.turn, stance: undefined },
      })
    : target;
}

/** Spend the reaction, composed onto the given roster rather than
    written - so an opportunity attack lands in one write with its own
    damage. */
export function spendReactionOf(target: Roster, c: Combatant): Roster {
  if (c.kind === 'monster') {
    return updateEncounter(target, spendMonsterReaction(activeEncounter(target), c.id));
  }
  const entry = target.entries.find((e) => e.id === c.rosterId);
  return entry ? updatePlay(target, entry.id, setTurnSlot(entry.play, 'reaction', true)) : target;
}
