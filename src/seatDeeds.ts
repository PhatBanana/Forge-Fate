import type { Deed, DeedOption } from './seatTurn';
import type { Combatant, Square } from './encounter';
import { SANCTUARY } from './fightSanctuary';
import { appendLog, distanceBetween } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { BuildContext } from './engine/character';
import type { PlayState } from './play';
import { dash, helpAgainst, isStable, setStance, setTurnSlot } from './play';
import type { Rng } from './engine/dice';
import { movingMark, setMark } from './fightMarks';
import { handsFree, handsOf } from './engine/components';
import { canShove } from './engine/shove';
import type { GrabMode } from './engine/grapple';
import { shutSides, wallOnLine } from './engine/edges';
import { clearLine } from './engine/sight';
import { conditionsOf, grapplerOf, heldBy, sizeOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { lightSees } from './fightSight';
import { mayTarget } from './fightStrike';
import type { StrikeContext } from './fightStrike';
import type { FightEvent } from './fightEvents';
import { douse, escapeGrapple, firesBy, releaseGrapple, resolveGrab, rollHide, snareOn, standUpFrom } from './fightGrapple';
import { pullsFor, tearOut } from './fightWhirlwind';
import { steadiesFor, steady } from './fightSteady';
import { burnsFor, cutsFor, cutWeb } from './fightWebs';
import { combatantName } from './hitPoints';
import { innateLabel, innateSorcery, startInnate } from './innateSorcery';
import { isKnownTo } from './playersView';
import { doPact, pactOffers } from './pactHit';
import { divineSmite, smiteOffers } from './divineSmite';
import { HASTE, hasteOffers, hasten } from './haste';
import { doMastery, masteryOffers } from './mastery';
import { callable, callOffers, callOn } from './fightCalls';
import { classOffers, doClass } from './classDeeds';
import { doPsi, psiOffers } from './psionicHit';
import { isSmite, SMITE_COST } from './smiteCost';
import type { SmiteDeed } from './smiteCost';
import { canDeclareReckless, canStartFrenzy, declareReckless, keepRage, rageOf, startRage } from './rage';

/**
 * §176: what a turn is spent on that is neither a swing nor a spell.
 *
 * Every one of them is the command menu's, and lands in the same per-turn
 * state the menu writes, so what enforces a Dodge there enforces it here.
 */

interface Field extends StrikeContext {
  visible: ReadonlySet<string> | null;
}

const LABELS: Record<Deed, string> = {
  dash: 'Dash',
  disengage: 'Disengage',
  dodge: 'Dodge',
  hide: 'Hide',
  help: 'Help',
  ready: 'Ready an attack',
  escape: 'Break the hold',
  stand: 'Stand up',
  grapple: 'Grapple',
  shove: 'Shove back',
  trip: 'Knock down',
  release: 'Let go',
  innate: 'Innate Sorcery',
  rage: 'Rage',
  'frenzy-rage': 'Frenzied Rage',
  reckless: 'Reckless Attack',
  'keep-rage': 'Keep raging',
  smite: 'Eldritch Smite',
  'smite-prone': 'Eldritch Smite, knocked prone',
  drain: 'Lifedrinker',
  ...(Object.fromEntries(Object.keys(SMITE_COST).map((id) => [id, 'Divine Smite'])) as Record<SmiteDeed, string>),
  'push-hit': 'Push',
  topple: 'Topple',
  cleave: 'Cleave',
  horde: 'Horde Breaker',
  through: 'Through and Through',
  reckoning: 'Call a reckoning',
  quarry: 'Name a quarry',
  psi: 'Psionic Strike',
  'psi-crit': 'Make it a critical',
  reel: 'Reel',
  fell: 'Fell the Giant',
  repel: 'Repelling Blast',
  hadar: 'Grasp of Hadar',
  'shove-mind': 'Telekinetic Hand, push',
  'pull-mind': 'Telekinetic Hand, pull',
  'hold-mind': 'Hold',
  'blood-price': 'Blood Price',
  catch: 'Catch',
  sanctuary: SANCTUARY,
  'move-sanctuary': `Move ${SANCTUARY}`,
  'move-mark': 'Move the mark',
  ...HASTE,
  tear: 'Break free',
  'pull-free': 'Pull somebody free',
  cut: 'Cut a web',
  burn: 'Blast a web',
  douse: 'Put out the fire',
  steady: 'Steady the dying',
};

/** §180: hands on somebody, and what the contest calls it. */
const GRABS: Partial<Record<Deed, GrabMode>> = { grapple: 'grapple', shove: 'push', trip: 'prone' };

/** The ones this character may also do with the bonus action, at no cost. A
    monk's 2014 versions cost ki, so those stay with the DM. */
export function bonusDeeds(ctx: BuildContext): Set<Deed> {
  const has = (name: string) => ctx.features.some((f) => f.name === name);
  const out = new Set<Deed>();
  if (has('Cunning Action')) for (const d of ['dash', 'disengage', 'hide'] as const) out.add(d);
  if (ctx.race.traits.some((t) => t.name === 'Nimble Escape')) for (const d of ['disengage', 'hide'] as const) out.add(d);
  if (ctx.build.ruleset === '2024') {
    if (has('Patient Defense')) out.add('disengage');
    if (has('Step of the Wind')) out.add('dash');
  }
  return out;
}

/** A monster the players know of that has its eyes on them. One they do not
    know of is not mentioned: it will notice them in its own time. */
const watcher = (view: FightView, { sight, litAt, visible }: Field, me: Combatant): Combatant | undefined =>
  view.encounter.combatants.find((c) => {
    if (c.kind !== 'monster' || !c.at || !me.at || c.hp <= 0 || c.dormant || !isKnownTo(c, visible)) return false;
    const blind = conditionsOf(view, c).some((id) => id === 'blinded' || id === 'unconscious');
    return !blind && clearLine(sight, c.at, me.at) && lightSees(view, c, me.at, litAt);
  });

export function deedsFor(
  view: FightView,
  field: Field,
  me: Combatant,
  ctx: BuildContext,
  left: { action: boolean; bonus: boolean },
  /** Whether there is a swing to spend: each grab takes the place of one. */
  swing: boolean,
): { deeds: DeedOption[]; blocked: { label: string; why: string }[] } {
  const quick = left.bonus ? bonusDeeds(ctx) : new Set<Deed>();
  const deeds: DeedOption[] = [];
  const blocked: { label: string; why: string }[] = [];
  const offer = (id: Deed, more: Partial<DeedOption> = {}) => {
    if (left.action) deeds.push({ id, label: LABELS[id], ...more });
    if (quick.has(id)) deeds.push({ id, label: LABELS[id], bonus: true, ...more });
  };

  for (const offer of pactOffers(view, me)) deeds.push({ ...offer, free: true });
  for (const { id, label, bonus } of smiteOffers(view, me)) deeds.push({ id, label, ...(bonus ? { bonus } : { free: true }) });
  for (const { id, label } of psiOffers(view, me)) deeds.push({ id, label, free: true });
  for (const offer of masteryOffers(view, field, me)) deeds.push({ ...offer, free: true });
  const own = classOffers(view, field, me).filter((o) => (left.action || !o.action) && (left.bonus || !o.bonus));
  for (const { id, label, targets, area, action, bonus } of own) {
    deeds.push({ id, label, ...(targets ? { targets } : {}), ...(area ? { area } : {}), ...(bonus ? { bonus } : action ? {} : { free: true as const }) });
  }
  if (conditionsOf(view, me).includes('prone') && standUpFrom(view, view.roster, me)) {
    deeds.push({ id: 'stand', label: LABELS.stand, free: true });
  }
  if (left.action && grapplerOf(view, me)) deeds.push({ id: 'escape', label: LABELS.escape });
  const snare = left.action && snareOn(view, me);
  if (snare) deeds.push({ id: 'tear', label: `${LABELS.tear} of ${snare.label}` });
  const pulls = left.action ? pullsFor(view, me) : [];
  if (pulls.length) deeds.push({ id: 'pull-free', label: LABELS['pull-free'], targets: pulls.map(({ held }) => held.id) });
  const fires = left.action ? firesBy(view, me) : [];
  if (fires.length) deeds.push({ id: 'douse', label: LABELS.douse, targets: fires.map(({ held }) => held.id) });
  const dying = left.action ? steadiesFor(view, me, field.sight) : [];
  if (dying.length) deeds.push({ id: 'steady', label: LABELS.steady, targets: dying.map(({ held }) => held.id) });
  const { cuts, useless } = cutsFor(view, me, field);
  if (cuts.length) deeds.push({ id: 'cut', label: LABELS.cut, targets: cuts.map(({ held }) => held.id) });
  else if (useless.length) blocked.push({ label: LABELS.cut, why: 'you have no weapon in hand that would hurt it' });
  const burns = left.action ? burnsFor(view, me, field) : [];
  if (burns.length) deeds.push({ id: 'burn', label: `${LABELS.burn} with ${burns[0].spell!.spell.name}`, targets: burns.map(({ held }) => held.id) });
  const holds = heldBy(view, me);
  if (holds) deeds.push({ id: 'release', label: LABELS.release, free: true });
  if (swing) {
    const near = view.encounter.combatants.filter(
      (c) =>
        !!me.at &&
        !!c.at &&
        distanceBetween(me.at, c.at) <= 5 &&
        mayTarget(view, field.visible, c) &&
        clearLine(field.sight, me.at, c.at) &&
        canShove(sizeOf(view, me), sizeOf(view, c)),
    );
    const grab = (id: Deed, who: Combatant[]) =>
      who.length && deeds.push({ id, label: LABELS[id], targets: who.map((c) => c.id) });
    if (near.length && !holds) {
      if (handsFree(handsOf(ctx.build))) grab('grapple', near);
      else blocked.push({ label: LABELS.grapple, why: 'both hands are full, and it takes a free one' });
    }
    grab('shove', near);
    grab('trip', near.filter((c) => !conditionsOf(view, c).includes('prone')));
  }
  const play = me.kind === 'character' && view.roster.entries.find((e) => e.id === me.rosterId)?.play;
  const innate = play && innateSorcery(ctx, play);
  if (left.bonus && innate && innate.cost && !innate.rounds) {
    deeds.push({ id: 'innate', label: innateLabel(innate), bonus: true });
  }
  const rage = play && left.bonus ? rageOf(ctx, play) : null;
  if (rage?.why) blocked.push({ label: LABELS.rage, why: rage.why });
  else if (rage && !rage.on) {
    deeds.push({ id: 'rage', label: LABELS.rage, bonus: true });
    if (canStartFrenzy(ctx)) deeds.push({ id: 'frenzy-rage', label: LABELS['frenzy-rage'], bonus: true });
  }
  if (play && canDeclareReckless(ctx, play)) deeds.push({ id: 'reckless', label: LABELS.reckless });
  if (rage?.slipping) deeds.push({ id: 'keep-rage', label: LABELS['keep-rage'], bonus: true });
  offer('dash');
  offer('disengage');
  offer('dodge');
  const hasty = hasteOffers(view, me);
  const slink = hasty.find((one) => one.id === 'haste-hide');
  if (me.at && me.hidden === undefined && (left.action || quick.has('hide') || slink)) {
    const eyes = watcher(view, field, me);
    if (eyes && slink) hasty.splice(hasty.indexOf(slink), 1);
    if (eyes) blocked.push({ label: LABELS.hide, why: `${combatantName(eyes, view.roster)} can see you` });
    else offer('hide');
  }
  deeds.push(...hasty);
  offer('help', {
    targets: view.encounter.combatants
      .filter(
        (c) =>
          !!me.at && !!c.at && distanceBetween(me.at, c.at) <= 5 &&
          !wallOnLine(shutSides(field.sight.dungeon), me.at, c.at) && mayTarget(view, field.visible, c),
      )
      .map((c) => c.id),
  });
  offer('ready');
  // §244: naming nobody is not a thing to offer.
  for (const { kind, label, bonus, held } of callOffers(view, me)) {
    const targets = callable(view, field, me, held).filter((c) => isKnownTo(c, field.visible)).map((c) => c.id);
    if (targets.length) deeds.push({ id: kind, label, targets, ...(bonus ? { bonus } : { free: true }) });
  }
  return { deeds, blocked };
}

/** Do one that was offered. The last line of the log is what it came to. */
export function doDeed(
  view: FightView,
  field: Field,
  me: Combatant & { kind: 'character' },
  { id, bonus }: DeedOption,
  target: Combatant | undefined,
  rng: Rng,
  at?: Square,
): { roster: Roster; lines: string[]; events?: FightEvent[] } | { why: string } {
  const name = combatantName(me, view.roster);
  const slot = bonus ? 'bonusAction' : 'action';
  const change = (roster: Roster, by: (play: PlayState) => PlayState) =>
    updatePlay(roster, me.rosterId, by(roster.entries.find((e) => e.id === me.rosterId)!.play));
  const said = (roster: Roster) => ({ roster, lines: [activeEncounter(roster).log![0].text] });
  const take = (words: string, by: (play: PlayState) => PlayState) =>
    said(
      change(updateEncounter(view.roster, appendLog(view.encounter, `${name} ${words}.`)), (play) =>
        by(setTurnSlot(play, slot, true)),
      ),
    );

  if (isSmite(id)) {
    const out = divineSmite(view, me, id, rng);
    return out ? { roster: out.roster, lines: [out.line] } : { why: 'You cannot do that now.' };
  }

  switch (id) {
    case 'move-mark': {
      const mark = movingMark(view, view.roster, me);
      if (!mark || !target) return { why: 'You cannot do that now.' };
      return said(setMark(view, view.roster, me.id, target.id, mark.spell, true));
    }
    case 'reckoning':
    case 'quarry': {
      const out = target && callOn(view, me, id, target.id, rng);
      return out ? said(out) : { why: 'You cannot do that now.' };
    }
    case 'psi':
    case 'psi-crit': {
      const out = doPsi(view, me, id, rng);
      return out ? { roster: out.roster, lines: [out.line] } : { why: 'You cannot do that now.' };
    }
    case 'grapple':
    case 'shove':
    case 'trip': {
      const out = target && resolveGrab(view, view.roster, me.id, target.id, GRABS[id]!, field.sight, rng);
      if (!out?.said) return { why: 'You cannot reach them from here.' };
      return { roster: out.roster, lines: [out.said], events: out.events };
    }
    case 'smite':
    case 'smite-prone':
    case 'drain': {
      const out = doPact(view, me, id, rng);
      return out ? { roster: out.roster, lines: [out.line] } : { why: 'You cannot do that now.' };
    }
    case 'push-hit':
    case 'topple':
    case 'cleave':
    case 'horde':
    case 'through':
      return doMastery(view, field, me, id, target?.id, rng) ?? { why: 'You cannot do that now.' };
    case 'reel':
    case 'fell':
    case 'repel':
    case 'hadar':
    case 'shove-mind':
    case 'pull-mind':
    case 'hold-mind':
    case 'blood-price':
    case 'catch':
    case 'sanctuary':
    case 'move-sanctuary':
      return doClass(view, field, me, id, target?.id, rng, at) ?? { why: 'You cannot do that now.' };
    case 'release':
      return said(releaseGrapple(view, view.roster, me) ?? view.roster);
    case 'stand':
      return said(standUpFrom(view, view.roster, me) ?? view.roster);
    case 'escape': {
      const out = escapeGrapple(view, view.roster, me, rng);
      const free = !conditionsOf({ ...view, roster: out }, me).includes('grappled');
      // The log has the number to beat in it.
      return { roster: out, lines: [`${name} ${free ? 'breaks free' : 'cannot break the hold'}.`] };
    }
    case 'pull-free': {
      const found = pullsFor(view, me).find(({ held }) => held.id === target?.id);
      if (!found) return { why: 'You cannot reach them from here.' };
      const out = tearOut(view, view.roster, me, found.held, rng, field.sight);
      const free = !activeEncounter(out).afflictions?.some((a) => a.id === found.snare.id);
      return { roster: out, lines: [`${name} ${free ? 'pulls' : 'cannot pull'} ${combatantName(found.held, view.roster)} out of ${found.snare.label}.`] };
    }
    case 'tear': {
      const snare = snareOn(view, me);
      if (!snare) return { why: 'You cannot do that now.' };
      const out = tearOut(view, view.roster, me, me, rng, field.sight);
      const free = !activeEncounter(out).afflictions?.some((a) => a.id === snare.id);
      return { roster: out, lines: [`${name} ${free ? 'breaks free of' : 'cannot break free of'} ${snare.label}.`] };
    }
    case 'douse': {
      const found = firesBy(view, me).find(({ held }) => held.id === target?.id);
      if (!found) return { why: 'You cannot reach them from here.' };
      const whose = found.held.id === me.id ? '' : ` on ${combatantName(found.held, view.roster)}`;
      const down = found.fire.douse === 'prone' ? ', rolling on the ground' : '';
      return { roster: douse(view, view.roster, me, found.fire), lines: [`${name} puts out the fire${whose}${down}.`] };
    }
    case 'steady': {
      const found = steadiesFor(view, me, field.sight).find(({ held }) => held.id === target?.id);
      if (!found) return { why: 'You cannot reach them from here.' };
      const out = steady(view, view.roster, me, found, rng);
      const whom = combatantName(found.held, view.roster);
      const safe = out.entries.some((e) => e.id === found.held.rosterId && isStable(e.play));
      return { roster: out, lines: [safe ? `${name} steadies ${whom}, who is stable.` : `${name} cannot steady ${whom}.`] };
    }
    case 'cut':
    case 'burn': {
      const cut = (id === 'burn' ? burnsFor(view, me, field) : cutsFor(view, me, field).cuts).find(({ held }) => held.id === target?.id);
      if (!cut) return { why: 'You cannot reach them from here.' };
      const out = cutWeb(view, view.roster, me, cut, field, rng);
      const left = activeEncounter(out).afflictions?.find((a) => a.id === cut.web.id)?.web?.hp;
      const whose = cut.held.id === me.id ? '' : ` holding ${combatantName(cut.held, view.roster)}`;
      // Not the number it had to beat, nor how much of it there is.
      const did = cut.spell
        ? `casts ${cut.spell.spell.name} and ${left === undefined ? 'destroys' : left < cut.web.web.hp ? 'damages' : 'does nothing to'}`
        : left === undefined ? 'cuts through' : left < cut.web.web.hp ? 'cuts into' : 'swings and does nothing to';
      return { roster: out, lines: [`${name} ${did} the ${cut.web.label}${whose}.`] };
    }
    case 'haste-attack':
    case 'haste-dash':
    case 'haste-disengage':
    case 'haste-hide':
      return said(hasten(view, me, id, rng));
    case 'hide':
      return said(change(rollHide(view, view.roster, me, false, rng), (play) => setTurnSlot(play, slot, true)));
    case 'dash':
      return take('dashes', dash);
    case 'help':
      return take(`helps against ${target ? combatantName(target, view.roster) : 'them'}`, (play) =>
        target ? helpAgainst(play, target.id) : play,
      );
    case 'innate': {
      const ctx = view.buildOf(me.rosterId);
      return take('calls on Innate Sorcery', (play) => (ctx ? startInnate(ctx, play) : play));
    }
    case 'reckless':
      return said(change(updateEncounter(view.roster, appendLog(view.encounter, `${name} prepares a Reckless Attack.`)), declareReckless));
    case 'frenzy-rage':
    case 'rage': {
      const ctx = view.buildOf(me.rosterId);
      const frenzy = id === 'frenzy-rage';
      return take(frenzy ? 'flies into a frenzy' : 'flies into a rage', (play) => (ctx ? startRage(ctx, play, frenzy) : play));
    }
    case 'keep-rage':
      return take('keeps their rage going', keepRage);
    case 'disengage':
      return take('disengages', (play) => setStance(play, 'disengage'));
    case 'dodge':
      return take('dodges', (play) => setStance(play, 'dodge'));
    case 'ready':
      return take('readies an attack', (play) => setStance(play, 'ready'));
  }
}
