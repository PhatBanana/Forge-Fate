import { useState } from 'react';
import type { Monster, MonsterAbility } from '../data/monsters';
import { parseUsage } from '../data/monsters';
import type { MonsterCombatant } from '../encounter';
import { rechargeReady, usesLeft, type MonsterTurnSlot } from '../monsterInstance';
import { defaultRng, rollDie } from '../engine/dice';
import { routinesFor, strikeOf } from '../engine/strikes';
import { bareStrikeOf } from '../engine/monsterHolds';
import type { Strike } from '../engine/strikes';
import type { GrabMode } from '../engine/grapple';
import { cannotAct, speedUnderConditions } from '../engine/advantage';
import { breathsOf, saveAttackOf } from '../engine/saveAttack';
import { asSwing } from '../engine/swallow';
import type { Casting } from '../fightSpells';
import { casterOf } from '../monsterSpells';
import type { MonsterSpell } from '../monsterSpells';
import { zoneAbilityOf } from '../zoneAbility';
import type { Ruleset } from '../types';

/**
 * The monster's command menu - the stat block behind Attack / Abilities,
 * the same box shape the characters get, because a DM running a goblin
 * deserves the same grammar as a DM running the fighter.
 *
 * Attack drills into the aimable rows: every strike with its to-hit, the
 * Multiattack as the whole routine, recharge dice rolled on request,
 * per-day uses counted on the *instance* - Goblin A's breath being spent
 * says nothing about Goblin B's. Attacks resolve through the same
 * aim-and-chips flow the characters use. A save for damage - a breath, a
 * burst - is resolved the way a spell is since §166; the rest are announced,
 * and the group-saves panel is where those answers land.
 *
 * The one-click commands (Dash, Dodge, Disengage, Help) write the log line.
 * A spent slot dims its commands and keeps them pressable.
 * Hide rolls the stat block's real Stealth through the battlefield.
 */

/*
  The strike shape and the Multiattack expansion moved to `engine/strikes.ts`
  in section 25: the turn planner wants a monster's routine without rendering
  a menu to get it, and two copies of "what does a dragon do in a round" would
  drift the first time one of them learned something. Re-exported here because
  this is where the rest of the app already imports it from.
*/
export type { Strike } from '../engine/strikes';

export function MonsterCommandMenu({
  monster,
  combatant,
  onAim,
  onCast,
  onSpell,
  ruleset = '2014',
  onUse,
  onRecharge,
  onLog,
  onMove,
  onHide,
  onGrab,
  onEscapeGrapple,
  snare,
  frees,
  onReleaseGrapple,
  onStance,
  moveSpent = false,
  running,
  onRefund,
  actionLost,
  oneAttack = false,
}: {
  monster: Monster;
  combatant: MonsterCombatant;
  /** Start aiming these strikes; the next click on a combatant resolves them. */
  onAim: (strikes: Strike[], slot: MonsterTurnSlot, ability?: MonsterAbility) => void;
  /** Resolve a breath or a burst: the save and dice are the stat block's. */
  onCast?: (casting: Casting) => void;
  /** §205: cast one of the spells an ability lists. */
  onSpell?: (ability: MonsterAbility, spell: MonsterSpell, slot: MonsterTurnSlot) => void;
  ruleset?: Ruleset;
  /** An ability was used: count it and say so. */
  onUse: (ability: MonsterAbility, note: string, slot: MonsterTurnSlot) => void;
  /** A recharge die came up; flip the ability back on (or log the miss). */
  onRecharge: (ability: MonsterAbility, ready: boolean, rolled: number) => void;
  /** Write a line to the fight's log: "takes the Dodge action." */
  onLog?: (text: string) => void;
  /** Arm move mode on the battlefield - walking is the monster's own
      per-turn budget, so this logs nothing and spends nothing. */
  onMove?: () => void;
  moveSpent?: boolean;
  running: boolean;
  onRefund: (slot: MonsterTurnSlot) => void;
  actionLost?: 'action' | 'both';
  /** §240: slowed, so its Multiattack is not on offer. */
  oneAttack?: boolean;
  /** Roll Stealth and hide, through the battlefield's own machinery. */
  onHide?: (slot: MonsterTurnSlot) => void;
  /** Arm a shove or a grapple; the next click on a combatant resolves the contest. */
  onGrab?: (mode: GrabMode) => void;
  /** Offered only while this monster is held: the action that gets it out. */
  onEscapeGrapple?: () => void;
  /** §208: what holds it that an action could tear it out of. */
  snare?: { label: string; act: () => void };
  /** §209: webs in reach that could be cut, and since §210 fires put out. */
  frees?: { label: string; hint: string; act: () => void; free?: true }[];
  /** Offered only while it is holding somebody: letting go is free. */
  onReleaseGrapple?: () => void;
  /**
   * Take the Disengage or the Dodge. Not `onLog`, which is what these two were
   * before §28: both are rules the app now enforces, so both have to be
   * recorded rather than narrated.
   */
  onStance?: (stance: 'disengage' | 'dodge' | 'ready', slot?: MonsterTurnSlot) => void;
}) {
  const [sub, setSub] = useState<null | 'attack' | 'abilities' | { spells: MonsterAbility }>(null);

  const routines = oneAttack ? [] : routinesFor(monster);
  const bonus = monster.bonusActions ?? [];
  const nimble = [...monster.traits, ...bonus].some((a) => a.name === 'Nimble Escape');
  // The older blocks list their spells in traits. Casting from that list is a DM call.
  const spellcasting = monster.traits.filter((a) => /^(Innate )?Spellcasting$/.test(a.name));
  const abilities = [...monster.actions.map((a) => asSwing(monster, a)), ...spellcasting, ...bonus.filter((a) => a.name !== 'Nimble Escape')];
  // §209, §230: a web or a tendril is aimed like a swing, though it hurts nobody.
  const swingOf = (a: MonsterAbility) => strikeOf(a) ?? bareStrikeOf(a);
  const strikes = abilities.filter((a) => swingOf(a) !== null);
  const announced = abilities.filter((a) => swingOf(a) === null && !a.multiattack?.length);
  const slotFor = (ability: MonsterAbility): MonsterTurnSlot =>
    bonus.includes(ability) ? 'bonusActionSpent' : 'actionSpent';
  const attackSlots = strikes.map(slotFor);
  if (routines.length) attackSlots.push('actionSpent');
  const abilitySlots = announced.map(slotFor);
  if (nimble) abilitySlots.push('bonusActionSpent');
  const sharedSlot = ([first, ...rest]: MonsterTurnSlot[]) =>
    first && rest.every((slot) => slot === first) ? first : null;
  const slotName = (slot: MonsterTurnSlot) => slot === 'actionSpent' ? 'Action' : 'Bonus action';
  const whySpent = (slot?: MonsterTurnSlot) =>
    running && slot && combatant[slot] === true ? slotName(slot) + ' spent' : undefined;
  const availability = (className: string, hint?: string, spent?: string) => ({
    className: className + (spent ? ' is-spent' : ''),
    title: spent && hint ? spent + '. ' + hint : spent ?? hint,
  });

  /** Whether a usage-limited ability can be used right now, and its badge. */
  const gate = (ability: MonsterAbility): { ok: boolean; badge?: string } => {
    const usage = parseUsage(ability.usage);
    if (!usage) return { ok: true };
    if (usage.kind === 'recharge') {
      return rechargeReady(combatant, ability.name)
        ? { ok: true, badge: ability.usage }
        : { ok: false, badge: 'spent' };
    }
    const left = usesLeft(combatant, ability.name, usage.times);
    return { ok: left > 0, badge: `${left}/${usage.times}` };
  };

  /** `whole` is the ability it is spent from, for one breath out of two (§207). */
  const use = (ability: MonsterAbility, whole = ability) => {
    const note =
      ability.save && ability.toHit === undefined
        ? `${combatant.label}: ${ability.name} — DC ${ability.save.dc} ${ability.save.ability.toUpperCase()}${
            ability.damage?.length
              ? `, ${ability.damage.map((d) => `${d.dice} ${d.type}`).join(' + ')}`
              : ''
          }`
        : `${combatant.label} uses ${ability.name}`;
    const ground = onCast ? zoneAbilityOf(ability) : null;
    const eruption = onCast && !ground ? saveAttackOf(ability) : null;
    if (ground) onCast?.(ground);
    else if (eruption) onCast?.({ label: ability.name, spell: false, ...eruption });
    onUse(whole, note, slotFor(whole));
  };

  /** What an ability can cast inside a turn. A pit fiend's two Fireballs for one
      charge stay a line in the log, since only the first could be paid for. */
  const spellsIn = (ability: MonsterAbility): MonsterSpell[] =>
    !onSpell || /\btwice\b/.test(ability.desc)
      ? []
      : (casterOf(monster, ability, ruleset)?.spells ?? []).filter(({ spell }) => spell.castingTime === 'action' || spell.castingTime === 'bonus');

  const rechargeRoll = (ability: MonsterAbility, min: number) => {
    const rolled = rollDie(6, defaultRng);
    onRecharge(ability, rolled >= min, rolled);
  };

  const item = (
    label: string,
    onPick: () => void,
    hint?: string,
    count?: number,
    slot: MonsterTurnSlot | null = 'actionSpent',
  ) => {
    const spent = label === 'Move' && moveSpent ? 'No movement left' : whySpent(slot ?? undefined);
    return (
      <button
        key={label}
        type="button"
        {...availability('cmd-item', hint, spent)}
        onClick={onPick}
      >
        {label}
        {count !== undefined && <em>{count}</em>}
      </button>
    );
  };

  /*
    §169: held fast, there is nothing on this menu to do. Said rather than
    shown empty, and the recharge die stays, because a breath comes back at the
    start of a turn whether or not anybody can breathe it.
  */
  const held = cannotAct(combatant.conditions);
  if (held || actionLost) {
    const walks = onMove && speedUnderConditions(1, combatant.conditions) > 0;
    const spent = announced.flatMap((ability) => {
      const usage = parseUsage(ability.usage);
      return usage?.kind === 'recharge' && !gate(ability).ok ? [{ ability, min: usage.min }] : [];
    });
    return (
      <div className="cmd-menu" role="menu" aria-label={`${combatant.label}'s actions`}>
        <p className="cmd-note">
          {held ? `${held}: no actions, bonus actions or reactions.`
            : actionLost === 'both' ? 'Stinking Cloud: no actions or bonus actions this turn.'
            : 'Stinking Cloud: retching takes the action this turn.'}
        </p>
        <div className="cmd-grid">
          {walks && item('Move', () => onMove(), 'It can still walk — it cannot do anything else', undefined, null)}
          {onReleaseGrapple && item('Let go', () => onReleaseGrapple(), 'Release whoever it is holding', undefined, null)}
          {!held && actionLost === 'action' && monster.bonusActions?.map((ability) =>
            gate(ability).ok && item(ability.name, () => use(ability), ability.desc, undefined, 'bonusActionSpent'),
          )}
          {spent.map(({ ability, min }) =>
            item(`${ability.name}: roll recharge`, () => rechargeRoll(ability, min), `${ability.usage} brings it back`, undefined, null),
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="cmd-menu"
      role="menu"
      aria-label={`${combatant.label}'s actions`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !sub) return;
        e.stopPropagation();
        setSub(null);
      }}
    >
      {(['actionSpent', 'bonusActionSpent'] as const).filter((slot) => whySpent(slot)).map((slot) => (
        <button
          key={slot}
          type="button"
          className="hud-pip is-spent"
          title={`Give the ${slotName(slot).toLowerCase()} back`}
          onClick={() => onRefund(slot)}
        >
          {whySpent(slot)} · Give back
        </button>
      ))}
      {sub === null && (
        <>
          <div className="cmd-grid">
            {onMove &&
              item('Move', () => onMove(), 'Walk the lit tiles — movement is its own budget', undefined, null)}
            {(strikes.length > 0 || routines.length > 0) &&
              item(
                'Attack', () => setSub('attack'), 'The stat block, aimable',
                strikes.length + routines.length, sharedSlot(attackSlots),
              )}
            {(announced.length > 0 || nimble) &&
              item(
                'Abilities', () => setSub('abilities'), 'Saves and everything announced',
                announced.length + Number(nimble), sharedSlot(abilitySlots),
              )}
          </div>
          <details className="cmd-more">
            <summary>More actions</summary>
            <div className="cmd-grid">
              {onLog &&
                item('Dash', () => onLog('Dashes.'), "The map's amber tier charges the feet; this says it out loud")}
              {onHide && item('Hide', () => onHide('actionSpent'), 'Roll the stat block Stealth and vanish from the fog')}
              {onGrab &&
                item(
                  'Shove',
                  () => onGrab('push'),
                  'Athletics against their Athletics or Acrobatics — five feet back, and off a ledge if one is behind them',
                )}
              {onGrab &&
                item('Trip', () => onGrab('prone'), 'The same contest, spent on putting them on the floor')}
              {onGrab &&
                item(
                  'Grapple',
                  () => onGrab('grapple'),
                  'The same contest again, spent on holding them: speed 0 until they break free or it lets go',
                )}
              {onEscapeGrapple &&
                item(
                  'Escape the grapple',
                  () => onEscapeGrapple(),
                  'Its Athletics or Acrobatics, whichever is better, against the grappler’s Athletics',
                )}
              {snare &&
                item(`Break free of ${snare.label}`, snare.act, 'A check against the DC it gives. The action is spent either way')}
              {frees?.map(({ label, act, hint, free }) => item(label, act, hint, undefined, free ? null : 'actionSpent'))}
              {onReleaseGrapple &&
                item('Let go', () => onReleaseGrapple(), 'Release whoever it is holding — free, and costs nothing', undefined, null)}
              {onStance &&
                item(
                  'Disengage',
                  () => onStance('disengage'),
                  'No opportunity attacks this turn — recorded, and the rule is enforced',
                )}
              {onStance &&
                item(
                  'Dodge',
                  () => onStance('dodge'),
                  'Attacks against it have disadvantage until its next turn',
                )}
              {/* §146: monsters hold a swing too - an ogre by a door is the
                  commonest readied attack at any table. */}
              {onStance &&
                item(
                  'Ready',
                  () => onStance('ready'),
                  'Hold an attack for the first enemy who comes within its reach',
                )}
              {onLog && item('Help', () => onLog('takes the Help action.'), 'An ally gets advantage')}
            </div>
          </details>
        </>
      )}

      {sub === 'attack' && (
        <div className="cmd-sub">
          {routines.map((routine) => (
            <button
              key={routine.map((s) => s.label).join()}
              type="button"
              {...availability('hud-act', `The whole routine: ${routine.map((s) => s.label).join(', ')} — then click a target`, whySpent('actionSpent'))}
              onClick={() => onAim(routine, 'actionSpent')}
            >
              Multiattack
              {routines.length > 1 && `: ${[...new Set(routine.map((s) => s.label))].join(' + ')}`}{' '}
              <em>{routine.length}</em>
            </button>
          ))}
          {strikes.map((ability) => {
            const strike = swingOf(ability);
            if (!strike) return null;
            const { ok, badge } = gate(ability);
            return (
              <button
                key={ability.name}
                type="button"
                {...availability('hud-act', ok ? `Aim ${ability.name}, then click a target` : `${ability.name} is spent`, whySpent(slotFor(ability)))}
                disabled={!ok}
                onClick={() => onAim([strike], slotFor(ability), ability)}
              >
                {ability.name} {ability.toHit !== undefined ? `+${ability.toHit}` : ''}
                {badge && <em>{badge}</em>}
              </button>
            );
          })}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}

      {sub !== null && typeof sub === 'object' && (
        <div className="cmd-sub">
          {spellsIn(sub.spells).map((one) => {
            const { spell, level, uses } = one;
            const { held } = combatant;
            const finishing = !!held?.ready && held.id === spell.id && held.ability === sub.spells.name;
            const left = uses && !finishing ? usesLeft(combatant, uses.key, uses.times) : null;
            const slot = spell.castingTime === 'bonus' ? 'bonusActionSpent' : slotFor(sub.spells);
            return (
              <button
                key={spell.id}
                type="button"
                {...availability('hud-act', spell.summary, whySpent(slot))}
                disabled={left === 0}
                onClick={() => {
                  onSpell?.(sub.spells, one, slot);
                  setSub(null);
                }}
              >
                {spell.name}
                <em>{level === 0 ? 'cantrip' : `level ${level}`}</em>
                {finishing ? <em>finish</em> : uses && <em>{left}/{uses.times}</em>}
              </button>
            );
          })}
          <button type="button" className="cmd-back" onClick={() => setSub('abilities')}>
            ‹ Back
          </button>
        </div>
      )}

      {sub === 'abilities' && (
        <div className="cmd-sub">
          {nimble && onStance && item(
            'Nimble Escape: Disengage', () => onStance('disengage', 'bonusActionSpent'),
            'Disengage as a bonus action', undefined, 'bonusActionSpent',
          )}
          {nimble && onHide && item(
            'Nimble Escape: Hide', () => onHide('bonusActionSpent'),
            'Hide as a bonus action', undefined, 'bonusActionSpent',
          )}
          {announced.map((ability) => {
            const usage = parseUsage(ability.usage);
            const { ok, badge } = gate(ability);
            if (usage?.kind === 'recharge' && !ok) {
              return (
                <button
                  key={ability.name}
                  type="button"
                  className="hud-act hud-act-sub"
                  title={`Rolled for as its turn starts. ${ability.usage} brings it back; press to roll again`}
                  onClick={() => rechargeRoll(ability, usage.min)}
                >
                  {ability.name}: roll recharge
                </button>
              );
            }
            const spells = spellsIn(ability);
            if (spells.length) {
              return item(ability.name, () => setSub({ spells: ability }), 'Its spells, cast with its own save DC and slots', spells.length, slotFor(ability));
            }
            return breathsOf(ability).map((one) => (
              <button
                key={one.name}
                type="button"
                {...availability('hud-act', one.desc, whySpent(slotFor(ability)))}
                disabled={!ok}
                onClick={() => use(one, ability)}
              >
                {one.name}
                {one.save && <em>DC {one.save.dc}</em>}
                {badge && <em>{badge}</em>}
              </button>
            ));
          })}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}
    </div>
  );
}
