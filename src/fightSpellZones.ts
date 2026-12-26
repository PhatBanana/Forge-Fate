import { noteDice } from './fightDice';
import { appendLog, currentCombatant, isRunning, placeCombatant, turnKeyOf } from './encounter';
import type { Combatant, Square } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { defaultRng, parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';
import { applyDefences } from './engine/defences';
import { zoneConditionOf } from './data/zoneConditions';
import type { ZoneTrigger } from './data/zoneConditions';
import { combatantsIn, inZone } from './zones';
import type { Zone } from './zones';
import { bitByAnother, sameSpell, strongestFirst } from './spellStack';
import type { Placed } from './castGround';
import type { ZoneCasting } from './fightSpells';
import { dropZone } from './fightZones';
import { combatantName } from './hitPoints';
import { conditionsOf, defencesOf, hpNowIn, swallowerOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { afflict, concentrateOn, dropConcentration, listed, now, settleSpellZones, sparedBy } from './fightAfflictions';
import { rollSave, saveOddsFor } from './fightSaves';
import { landDamage } from './fightDamage';
import { setTurnSlot } from './play';

const HOW: Record<ZoneTrigger, string> = {
  place: 'is caught by', start: 'starts their turn in', enter: 'walks into', end: 'ends their turn in',
};
type Tell = (line: string, about?: string) => void;
const say = (r: Roster, line: string) => updateEncounter(r, appendLog(activeEncounter(r), line));

function refusesPoison(view: FightView, c: Combatant): boolean {
  const monster = c.kind === 'monster' ? view.monsterById(c.monsterId) : undefined;
  const traits = c.kind === 'character' ? view.buildOf(c.rosterId)?.race.traits.map((t) => t.text)
    : monster?.traits.map((t) => t.desc);
  return !!monster?.conditionImmunities.includes('poisoned') ||
    defencesOf(view, c).immune?.some((s) => /^poison$/i.test(s)) ||
    !!traits?.some((t) => /(?:does not|doesn't|don't|no need to|need not) (?:need to )?breathe/i.test(t));
}

/** §201: a save at the moment ground gets hold of somebody. */
function conditionBite(
  view: FightView, roster: Roster, id: string, zone: Zone, when: ZoneTrigger, rng: Rng, tell?: Tell,
): Roster {
  const enc = activeEncounter(roster);
  const source = enc.zones?.find((z) => z.id === zone.id)?.condition;
  const rule = source && zoneConditionOf(source.id, source.ruleset);
  if (!source || !rule?.triggers.includes(when)) return roster;
  const c = enc.combatants.find((x) => x.id === id);
  if (!c || hpNowIn(view, roster, c) <= 0 || swallowerOf({ encounter: enc }, id)) return roster;
  // §270: any creature but the djinni.
  if (rule.moves && source.by === id) return roster;
  if (when === 'enter' && rule.ownTurn && isRunning(enc) && currentCombatant(enc)?.id !== id) return roster;

  const turn = isRunning(enc) ? turnKeyOf(enc) : undefined;
  const seen = source.seen?.turn === turn ? source.seen?.targets ?? [] : [];
  const limited = rule.once === 'turn' || (rule.once === 'entry' && when === 'enter');
  if (limited && turn && seen.includes(id)) return roster;
  if (turn && bitByAnother(enc.zones, zone, id, turn)) return roster;
  // §212: held by another casting they still stand in is held by this spell.
  const mine = enc.zones?.filter((z) => z.id === zone.id || (sameSpell(z, zone) && !!c.at && inZone(z, c.at)));
  const held = enc.afflictions?.some((a) => a.on === id && mine?.some((z) => z.id === a.zone?.id));
  if ((rule.id === 'web' || rule.moves) && held) return roster;
  let out = turn ? updateEncounter(roster, {
    ...enc,
    zones: enc.zones?.map((z) => z.id === zone.id ? {
      ...z, bit: { ...z.bit, [id]: turn },
      ...(limited ? { condition: { ...source, seen: { turn, targets: [...seen, id] } } } : {}),
    } : z),
  }) : roster;
  const live = now(view, out);
  const fetid = rule.id === 'fetid-cloud';
  const spell = !rule.natural;
  const hold = {
    save: rule.ability, conditions: rule.conditions, concentration: false, ...(rule.tear ? { tear: rule.tear } : {}),
    ...(rule.harms ? { harms: rule.harms } : {}), ...(rule.repeat ? { repeat: rule.repeat } : {}),
    ...(fetid ? { oneKind: true as const, noReactions: true as const, theirs: 'start' as const } : {}),
  };
  const text = `${combatantName(c, out)} ${HOW[when]} ${zone.label}`;
  const cloud = rule.id === 'stinking-cloud';
  const sleet = rule.id === 'sleet-storm';
  const tentacles = rule.id === 'evards-black-tentacles';
  const old = rule.ruleset === '2014';
  const spared = cloud && old ? (refusesPoison(live, c) ? 'unaffected by the poison' : null)
    : !tentacles && !sleet ? sparedBy(live, c, hold) : null;
  if (spared) return say(out, `${text} — ${spared}.`);

  const alreadyCaught = tentacles && old && when === 'start' && held;
  const against = cloud ? ['poisoned'] : rule.conditions;
  const odds = saveOddsFor(live, out, c, rule.ability, { spell, against });
  const save = !alreadyCaught && odds ? rollSave(odds, rule.ability, source.dc, rng) : undefined;
  const failed = save !== undefined && !save.pass;
  const notes: string[] = [];
  if (tentacles && (alreadyCaught || failed)) {
    const dice = rollNotation(parseNotation('3d6')!, rng);
    noteDice(undefined, `${zone.label} damage`, dice);
    const rolled = dice.total;
    const through = applyDefences(rolled, { type: 'bludgeoning', spell: true, magical: true }, defencesOf(live, c));
    const damage = through.dealt;
    notes.push(`takes ${damage} bludgeoning${through.notes.length ? ` (${through.notes.join('; ')})` : ''}`);
    out = landDamage(live, out, c, damage, source.by, rng);
  }
  const survivor = activeEncounter(out).combatants.find((x) => x.id === id)!;
  // A second failure hurts again; the one hold is enough.
  if (failed && !held && hpNowIn(now(view, out), out, survivor) > 0) {
    const held = afflict(now(view, out), out, survivor, {
      by: source.by, label: zone.label, dc: source.dc, spell, hold,
      ...(rule.id === 'web' || tentacles || rule.moves ? { zone: { id: zone.id, ...(!tentacles ? { whileInside: true as const } : {}) } } : {}),
      ...(cloud ? { noAction: old ? 'action' as const : 'both' as const, untilTurnEnd: true as const } : {}),
    });
    out = held.roster;
    if (held.landed.length) notes.push(listed(held.landed));
    if (cloud && (old || held.landed.length)) {
      notes.push(old ? 'spends their action retching' : 'cannot take an action or bonus action this turn');
      const entry = c.kind === 'character' ? out.entries.find((e) => e.id === c.rosterId) : undefined;
      if (entry) {
        const play = setTurnSlot(entry.play, 'action', true);
        out = updatePlay(out, entry.id, old ? play : setTurnSlot(play, 'bonusAction', true));
      }
    }
    if (sleet && !old) out = dropConcentration(out, c);
  }
  if (sleet && old && c.kind === 'character' && out.entries.find((e) => e.id === c.rosterId)?.play.concentratingOn) {
    const grip = saveOddsFor(now(view, out), out, c, 'con', { spell: true });
    if (grip) {
      const kept = rollSave(grip, 'con', source.dc, rng);
      out = say(out, `${combatantName(c, out)} — ${kept.text} to keep concentrating.`);
      if (!kept.pass) out = dropConcentration(out, c);
    }
  }
  const verdict = notes.join(', ') || 'unaffected';
  tell?.(`${text} — ${save ? (save.pass ? 'saves, ' : 'fails the save, ') : ''}${verdict}.`, id);
  return say(out, `${text} — ${save ? `${save.text}, ` : ''}${verdict}.`);
}

export function placeSpellZone(
  view: FightView, roster: Roster, by: string, label: string, effect: Exclude<ZoneCasting, { lays: string }>,
  placed: Placed, caught: string[], rng = defaultRng, tell?: Tell,
): Roster {
  const { rule, dc } = effect;
  const enc = activeEncounter(roster);
  const zone: Zone = {
    id: `z${enc.nextSeq}`, label, ...placed, shape: rule.shape, feet: rule.feet,
    rounds: rule.rounds, tint: (enc.zones?.length ?? 0) % 4,
    effect: { difficult: rule.difficult, ...(rule.natural ? {} : { spell: true }), ...(rule.surface ? { surface: rule.surface } : {}) },
    condition: { id: rule.id, ruleset: rule.ruleset, by, dc, ...(rule.moves && isRunning(enc) ? { moved: turnKeyOf(enc) } : {}) },
  };
  const zones = enc.zones?.filter((z) => z.condition?.by !== by || !zoneConditionOf(z.condition.id, z.condition.ruleset)?.concentration);
  const cleared = rule.concentration && zones?.length !== enc.zones?.length
    ? updateEncounter(roster, { ...enc, zones }) : roster;
  // §270: a spell's caster has begun already. A monster's own starts here.
  const begun = rule.natural && rule.concentration ? concentrateOn(cleared, by, label) : cleared;
  let out = dropZone(now(view, begun), begun, zone, rng);
  const opening = rule.moves ? `${label} rises, ${rule.feet} ft around a point.` : `${label} spreads across the ground.`;
  tell?.(opening);
  out = say(out, opening);
  return caught.reduce((r, id) => settleSpellZones(view, conditionBite(view, r, id, zone, 'place', rng, tell)), out);
}

/** §270: ground that moved onto somebody. Nobody is let go here for being
    outside it, since whoever it holds has not been carried along yet. */
export const sweepOver = (view: FightView, roster: Roster, id: string, zone: Zone, rng: Rng): Roster =>
  conditionBite(view, roster, id, zone, 'place', rng);

export function spellZoneEdge(
  view: FightView, roster: Roster, id: string, when: 'start' | 'end', rng = defaultRng,
): Roster {
  let out = roster;
  for (const { id: zoneId } of strongestFirst(activeEncounter(roster).zones ?? [])) {
    const enc = activeEncounter(out);
    const zone = enc.zones?.find((z) => z.id === zoneId);
    if (!zone?.condition || !combatantsIn(zone, enc.combatants).some((c) => c.id === id)) continue;
    const bitten = conditionBite(view, out, id, zone, when, rng);
    out = settleSpellZones(view, bitten);
  }
  return out;
}

/** Work along the route so a web can stop the creature at its first square. */
export function crossSpellZones(
  view: FightView, roster: Roster, id: string, route: Square[], rng = defaultRng,
): { roster: Roster; route: Square[] } {
  let out = roster;
  const zones = strongestFirst(activeEncounter(roster).zones ?? []).filter((z) => z.condition &&
    zoneConditionOf(z.condition.id, z.condition.ruleset)?.triggers.includes('enter'));
  if (!zones.length) return { roster, route };
  for (let i = 1; i < route.length; i++) {
    const step = route[i];
    for (const { id: zoneId } of zones) {
      const enc = activeEncounter(out);
      const c = enc.combatants.find((x) => x.id === id);
      const zone = enc.zones?.find((z) => z.id === zoneId);
      if (!c || !zone || !inZone(zone, step) || inZone(zone, route[i - 1])) continue;
      const before = conditionsOf(now(view, out), c);
      const staged = updateEncounter(out, placeCombatant(enc, id, step));
      const bitten = conditionBite(view, staged, id, zone, 'enter', rng);
      out = settleSpellZones(view, bitten);
      const live = now(view, out);
      const moved = live.encounter.combatants.find((x) => x.id === id)!;
      const after = conditionsOf(live, moved);
      if (hpNowIn(live, out, moved) <= 0 || ['restrained', 'prone'].some((key) => after.includes(key) && !before.includes(key))) {
        return { roster: out, route: route.slice(0, i + 1) };
      }
    }
  }
  return { roster: out, route };
}
