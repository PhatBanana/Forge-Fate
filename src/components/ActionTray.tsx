import type { CallCommand } from '../fightCalls';
import { noteDice } from '../fightDice';
import { useState } from 'react';
import { signed } from '../format';
import type { Build } from '../types';
import type { BuildContext } from '../engine/character';
import type { PlayState } from '../play';
import {
  dash,
  heal,
  recordRoll,
  setStance,
  helpAgainst,
  setTurnSlot,
  takeSwing,
  pressOn,
  slotsLeft,
  movementLeft,
} from '../play';
import { defaultRng, parseNotation, rollD20, rollDamage, rollNotation } from '../engine/dice';
import type { Spell } from '../data/spells';
import { consumableSlot, consumeItem, isConsumable, quantityOf } from '../engine/items';
import type { ItemUseMark } from '../playMark';
import { gearById } from '../data/gear';
import { cannotAct, speedUnderConditions } from '../engine/advantage';
import type { GrabMode } from '../engine/grapple';
import { canDeclareReckless, canStartFrenzy, damageOf, declareReckless, frenzyAttack, frenzyStrike, isRaging, keepRage, rageOf, startRage, strikeFor } from '../rage';
import { attacksPerAction } from '../engine/features';
import { offHandCost, swingOffHand } from '../nick';
import type { Strike } from '../engine/strikes';
import type { Casting } from '../fightSpells';
import { bornSpellsOf } from '../engine/bornSpells';
import { blocksOn, castingOf, isFinishing, mayCast, payForCast, spellsFor, waysToPay } from '../casting';
import type { Payment } from '../casting';
import { innateLabel, innateNote, innateSorcery, startInnate } from '../innateSorcery';

/**
 * The command menu: what an action can be spent on, the way the old RPGs
 * asked - Attack / Cast / Item, Breath of Fire's box, Pokémon's grid.
 *
 * Opened from the cockpit's Action or Bonus pip. The top level is the PHB's
 * own list of actions; picking one either drills into a submenu (attacks,
 * spells, items) or resolves on the spot (Dash, Dodge, Hide). Everything in
 * it comes from the same derivation the sheet prints - the attack lines are
 * `ctx.attacks` with their real to-hit, the spells are the castable list
 * with the slot arithmetic `play.ts` does, the potions are the inventory
 * used through the same `consumeItem` the sheet uses. Nothing here is a
 * second model of a character - it is the character, with a menu.
 *
 * Spending is real: attacks and casts mark the pip their casting time names,
 * Dash adds speed to the budget, the one-click commands (Dodge, Disengage,
 * Help, Ready) spend the pip and write the log line a table would say out
 * loud. Hide rolls the character's actual Stealth onto the battlefield
 * through the same machinery the rail's Hide button uses.
 */


/** §186: what a spent pip leaves: free ones, and what an Attack action not yet
    used up can still pay for. */
const FREE = new Set(['Move', 'Stand up', 'Let go']);
const SWINGS = new Set(['Attack', 'Shove', 'Trip', 'Grapple']);

export function CommandMenu({
  ctx,
  play,
  speed = ctx.speed.total,
  spendOnly = false,
  slot,
  onAct,
  onAim,
  onCast,
  onSpell,
  onMoveCommand,
  onGrab,
  onEscapeGrapple,
  snare,
  frees,
  onStandUp,
  onReleaseGrapple,
  onHit,
  onMoveMark,
  calls = [],
  onHide,
  foesBeside = [],
  silenced,
  standing,
  ownTurn = true,
  onClose,
}: {
  ctx: BuildContext;
  play: PlayState;
  speed?: number;
  spendOnly?: boolean;
  /** Which pip opened the menu - the commands offered cost exactly it. */
  slot: 'action' | 'bonus';
  /*
    Everything a command changes, in ONE call. A command can touch three
    stores at once - a potion is an inventory write, a play write, and a log
    line - and the owner builds them from one snapshot, so two calls in a
    gesture would each start from the same state and the second would erase
    the first. The owner composes the fields into a single write.
  */
  onAct: (act: { play?: PlayState; build?: Build; log?: string; mark?: ItemUseMark }) => void;
  /** Aim these strikes; the shot chips take over from there. */
  onAim?: (strikes: Strike[]) => void;
  /**
   * Resolve this casting: the owner asks who it lands on. Absent on a card
   * with no battlefield behind it, where a cast spends and says so and the
   * table does the rest - as every cast did until §166.
   */
  onCast?: (casting: Casting) => void;
  /** §205: cast it, where somebody may have a Counterspell to say about it.
      Given, it does the paying as well, and `onCast` is not called. */
  onSpell?: (spell: Spell, pay: Payment | null) => void;
  /** Arm move mode - walking is its own budget, so this spends no pip. */
  onMoveCommand?: () => void;
  /**
   * Arm a shove or a grapple. Three entries rather than a submenu, because the
   * SRD leaves the choice to the attacker and "Shove" versus "Trip" versus
   * "Grapple" says which at a glance - a table does not need a menu level to
   * tell a push from a leg sweep from a headlock.
   */
  onGrab?: (mode: GrabMode) => void;
  /** Offered only while this character is held: the action that gets them out. */
  onEscapeGrapple?: () => void;
  /** §208: what holds them that an action could tear them out of. */
  snare?: { label: string; act: () => void };
  /** §209: webs in reach that could be cut, and since §210 fires put out. */
  frees?: { label: string; hint: string; act: () => void }[];
  /**
   * Getting up, when they are on the floor and can afford it. Absent means
   * either - which is why this is a prop rather than a `prone` flag: the
   * caller knows the speed, the budget and the grant, and a menu that offered
   * a command the rules refuse would be worse than one that hides it.
   */
  onStandUp?: { feet: number; act: () => void };
  /** §185: what a hit just made lets them add, which takes no action. */
  onHit?: { label: string; cost?: string; act: () => void }[];
  onMoveMark?: { label: string; act: () => void };
  /** §244: a reckoning or a quarry to name, and who there is. */
  calls?: CallCommand[];
  /** Offered only while they are holding somebody: letting go is free. */
  onReleaseGrapple?: () => void;
  /** Roll Stealth and hide, through the battlefield's own machinery. The
      owner spends the action in the same write as the roll. */
  onHide?: () => void;
  /** §176: who a Help can be spent against. Without any it is only said. */
  foesBeside?: { id: string; name: string }[];
  /**
   * Standing somewhere no sound carries, §64.
   *
   * Absent means the caller has no model for it - the sheet's own tray has
   * no battlefield - and the verbal rule is then left alone rather than
   * applied in either direction, the same refusal `castingBlocks` makes for
   * a spell whose components the SRD does not carry.
   */
  silenced?: boolean;
  /** A standing box never closes - the cockpit keeps it open the way the
      monster rail does. Acting collapses the submenu back to the grid. */
  standing?: boolean;
  ownTurn?: boolean;
  onClose: () => void;
}) {
  const [sub, setSub] = useState<null | 'attack' | 'cast' | 'item' | 'help' | CallCommand['kind']>(null);
  /** The last thing rolled, shown in the submenu beside the buttons. */
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  /**
   * The slot asked for, when somebody wants to upcast. Null takes the cheapest
   * that will do, which is all this menu ever did before §166 - harmless while
   * a casting was a sentence in the log, and not once it rolled dice.
   */
  const [castWith, setCastWith] = useState<number | 'pact' | null>(null);

  const slotKey = slot === 'bonus' ? 'bonusAction' : 'action';

  /** A command resolved: back to the grid, and the pop-from-pip box closes.
      (A standing owner's onClose is inert - the box stays, reset.) */
  const done = () => {
    setSub(null);
    setCastWith(null);
    onClose();
  };

  /** A roll into the character's own log - one play write, no log line. */
  const log = (
    next: PlayState,
    kind: 'attack' | 'damage' | 'check',
    label: string,
    result: { total: number; working: string; natural?: 20 | 1 | null },
  ) => {
    setLastRoll(`${label}: ${result.total}`);
    onAct({
      play: recordRoll(next, {
        kind,
        label,
        total: result.total,
        working: result.working,
        ...(result.natural ? { natural: result.natural } : {}),
      }),
    });
  };

  // ---------------------------------------------------------------- attacks

  // The Action menu attacks with the main hand; the Bonus menu is where the
  // off-hand swing lives, exactly as the two-weapon rule splits them.
  // §236: or the Action menu, where Nick makes it part of the Attack action.
  const nick = offHandCost(ctx, play) === 'nick';
  const isNick = (line: { hand?: string }) => slot === 'action' && nick && line.hand === 'off';
  const attackLines = ctx.attacks
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => (slot === 'bonus'
      ? line.hand === 'off' || (ownTurn && !play.turn.bonusAction && frenzyAttack(ctx, play, line))
      : line.hand !== 'off' || isNick(line)));

  const swung = (line: (typeof ctx.attacks)[number]) => {
    if (isNick(line)) return swingOffHand(ctx, play);
    if (slot === 'action') return takeSwing(play, attacksPerAction(ctx.features));
    // A swing off the bonus menu costs the bonus action, Nick or no Nick.
    const spent = pressOn(setTurnSlot(play, 'bonusAction', true));
    return line.hand === 'off' && ctx.build.ruleset === '2024' && !ctx.featIds.has('dual-wielder')
      ? { ...spent, turn: { ...spent.turn, nicked: true as const } }
      : spent;
  };

  const attack = (i: number) => {
    const line = ctx.attacks[i];
    const next = swung(line);
    const reckless = ownTurn && !!play.turn.reckless;
    const turn = reckless || (ownTurn && canDeclareReckless(ctx, play))
      ? { ...next.turn, attacked: true as const, ...(reckless ? { reckless: 'active' as const } : {}) }
      : next.turn;
    const label = `${line.weapon.name} to hit`;
    const d20 = rollD20(line.toHit, reckless && line.ability === 'str' ? 'advantage' : 'normal', defaultRng);
    noteDice(undefined, label, d20);
    log({ ...next, turn }, 'attack', label, d20);
  };

  const damageFor = (i: number, crit: boolean) => {
    const line = ctx.attacks[i];
    const parsed = parseNotation(damageOf(ctx, play, line));
    if (!parsed) return;
    const label = `${line.weapon.name} damage${crit ? ' (critical)' : ''}`;
    const rolled = rollDamage(parsed, crit, defaultRng);
    noteDice(undefined, label, rolled);
    log(play, 'damage', label, rolled);
  };

  // ----------------------------------------------------------------- spells

  const casting = ctx.spellcasting;
  const spells = spellsFor(ctx, slot);
  // §247: somebody with no casting class has their race's.
  const numbers = casting.saveDc !== null && casting.attackBonus !== null
    ? { saveDc: casting.saveDc, attackBonus: casting.attackBonus }
    : bornSpellsOf(ctx)[0]?.source;

  const rituals = isRaging(ctx, play) ? [] : spells.filter((s) => s.ritual && s.level > 0);

  /*
    What is stopping each spell right now, §64.

    Offered-but-explained rather than hidden: a spell that vanished from the
    list would look like a bug, and "both hands are full" is a problem the
    player can solve on their own turn.
  */
  const blocksFor = (spell: Spell) => blocksOn(ctx, play, spell, silenced);

  /**
   * How a spell gets paid for, or null when nothing can: the cheapest slot
   * that carries it, or the one asked for where it is big enough.
   */
  const slotFor = (spell: Spell): Payment | null => {
    const ways = waysToPay(ctx, play, spell);
    if (ways[0]?.kind === 'held') return ways[0];
    const pact = ways.find((w) => w.kind === 'pact');
    if (castWith === 'pact' && pact) return pact;
    // §247: what costs no slot goes first, unless they have named one.
    const free = ways.find((w) => w.kind === 'free');
    if (free && castWith === null) return free;
    const least = typeof castWith === 'number' ? castWith : 0;
    return ways.find((w) => w.kind === 'slot' && w.level >= least) ?? pact ?? free ?? null;
  };

  /**
   * Cast it as a ritual: ten minutes longer, and it costs no slot.
   *
   * `Spell.ritual` has been on every spell since the list was built and had
   * **no reader anywhere** - data with no reader is the same thing as no
   * data. It spends no slot and no pip, because a ritual takes ten minutes
   * and a ten-minute cast is not part of anybody's turn; the log says so, so
   * a DM reading back can see the time went somewhere.
   */
  const castAsRitual = (spell: Spell) => {
    setLastRoll(`Ritual: ${spell.name}`);
    onAct({
      play: recordRoll(play, {
        kind: 'check',
        label: `Cast ${spell.name} as a ritual`,
        total: 0,
        working: 'no slot, ten minutes',
      }),
      log: `casts ${spell.name} as a ritual (no slot; ten minutes).`,
    });
    done();
  };

  const cast = (spell: Spell) => {
    // The bonus-action spell rule, refused rather than merely greyed: the
    // button is disabled below, and this is the guard behind it.
    if (!mayCast(ctx, play, spell)) return;
    const pay = slotFor(spell);
    if (spell.level > 0 && !pay) return;
    if (onSpell) {
      setLastRoll(`Cast ${spell.name}`);
      onSpell(spell, pay);
      done();
      return;
    }
    const paid = payForCast(ctx, play, spell, pay);

    setLastRoll(`Cast ${spell.name}`);
    // Arms a tool and writes nothing, so it cannot collide with the write below.
    const casts = onCast ? castingOf(ctx, play, spell, pay?.level ?? spell.level) : null;
    if (casts) onCast?.(casts);
    onAct(paid);
    done();
  };

  // ------------------------------------------------------------------ items

  const consumables = ctx.items
    .map((resolved, index) => ({ resolved, index }))
    .filter(({ resolved }) => isConsumable(resolved.item))
    // §180's rule, which this menu had missed: 2024 drinks with the bonus action.
    .filter(({ resolved }) => consumableSlot(ctx.build.ruleset, resolved.item!.id) === slotKey);

  /*
    The flasks in the ordinary pack that are weapons when thrown - acid,
    alchemist's fire, holy water. Only offered where there is a battlefield
    to aim at: throwing is the aim flow with an improvised strike.
  */
  const throwables = (ctx.build.gear ?? [])
    .map((carried, index) => ({ carried, gear: gearById(carried.gearId), index }))
    .filter((row) => row.gear?.thrown && row.carried.quantity > 0);

  const throwGear = (index: number) => {
    const carried = ctx.build.gear[index];
    const gear = carried ? gearById(carried.gearId) : undefined;
    if (!carried || !gear?.thrown || !onAim) return;
    /*
      An improvised ranged attack: Dexterity, no proficiency - the flask is
      not a weapon anyone trains with. Spent on the throw, hit or miss, and
      all of it one write: the pack, the pip and the log together.
    */
    onAim([
      {
        label: gear.name,
        toHit: ctx.mods.dex,
        damage: [{ dice: gear.thrown.dice, type: gear.thrown.type }],
      },
    ]);
    onAct({
      build: {
        ...ctx.build,
        gear: ctx.build.gear
          .map((entry, i) => (i === index ? { ...entry, quantity: entry.quantity - 1 } : entry))
          .filter((entry) => entry.quantity > 0),
      },
      play: setTurnSlot(play, slotKey, true),
      log: `throws ${gear.name}${gear.note ? ` (${gear.note})` : ''} — pick the target.`,
    });
    done();
  };

  // An item is three stores in one swallow - the pack, the hit points, the
  // fight's log - which is exactly why onAct exists: one composed write.
  const spendItem = (index: number) => {
    const resolved = ctx.items[index];
    if (!resolved?.item) return;
    const build = { ...ctx.build, items: consumeItem(ctx.build.items, index) };
    const mark: ItemUseMark = {
      do: 'useItem',
      itemId: resolved.item.id,
      detail: resolved.carried.detail,
      amount: 0,
    };

    const heals = resolved.item?.use?.heals;
    const parsed = heals ? parseNotation(heals) : null;
    if (parsed) {
      const rolled = rollNotation(parsed, defaultRng);
      noteDice(undefined, resolved.name, rolled);
      setLastRoll(`${resolved.name}: ${rolled.total}`);
      onAct({
        build,
        mark: { ...mark, amount: rolled.total },
        play: recordRoll(setTurnSlot(heal(play, rolled.total, ctx.hp.total), slotKey, true), {
          kind: 'check',
          label: resolved.name,
          total: rolled.total,
          working: `${rolled.working} healed`,
        }),
        log: `uses ${resolved.name} — ${rolled.total} healed.`,
      });
    } else if (resolved.item?.kind === 'scroll') {
      /*
        A scroll is cast, not drunk: the log says which spell is written on
        it (the carried `detail`) and the DC/attack its level carries (the
        item's own summary), so the table can resolve the spell it names.
        Consumed either way - a read scroll is ash.
      */
      const written = resolved.carried.detail?.trim();
      setLastRoll(`Read ${resolved.name}`);
      onAct({
        build,
        mark,
        play: recordRoll(setTurnSlot(play, slotKey, true), {
          kind: 'check',
          label: `Read ${resolved.name}`,
          total: 0,
          working: written ?? 'unlabelled',
        }),
        log: `reads ${resolved.name}${written ? ` — casts ${written}` : ''}. ${resolved.item.summary}`,
      });
    } else {
      setLastRoll(`Used ${resolved.name}`);
      onAct({
        build,
        mark,
        play: recordRoll(setTurnSlot(play, slotKey, true), {
          kind: 'check',
          label: `Used ${resolved.name}`,
          total: 0,
          working: 'no roll',
        }),
        log: `uses ${resolved.name}.`,
      });
    }
    done();
  };

  // The one-click commands: spend the pip, say so, close the box.
  const generic = (name: string) => {
    onAct({ play: setTurnSlot(play, slotKey, true), log: `takes the ${name} action.` });
    done();
  };

  /*
    Disengage and Dodge, which are the same shape as `generic` plus the one
    thing that makes them worth an action: a fact recorded rather than a
    sentence logged. Both were narrated only until §28, so Disengage was an
    entire action bought against a rule nothing enforced.
  */
  const stance = (kind: 'disengage' | 'dodge' | 'ready', name: string) => {
    onAct({
      play: setStance(setTurnSlot(play, slotKey, true), kind),
      log: `takes the ${name} action.`,
    });
    done();
  };

  const innate = innateSorcery(ctx, play);
  const rage = rageOf(ctx, play);
  const slotSummary = casting.casts
    ? casting.bySpellLevel
        .map((total, i) => ({ level: i + 1, left: slotsLeft(play, i + 1, total), total }))
        .filter((s) => s.total > 0)
    : [];

  /*
    Escape backs out one level, the way every menu of this shape ever has.
    Stopped here so the map's own Escape chain (aim, spells, brushes) does
    not also fire from a keypress meant for the box.
  */
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (sub) setSub(null);
    else if (!standing) onClose();
  };

  /*
    §186: dimmed, not refused. The pip gives itself back on a press, and a table
    with an Action Surge or a ruling of its own should not have to argue.
  */
  const swingsLeft = slot === 'action' ? (play.turn.swings ?? 0) : 0;
  const slotName = slot === 'bonus' ? 'Bonus action' : 'Action';
  const whySpent = (label: string) => {
    // §251: Haste's is there only while it is still to be had.
    if (label === 'Reckless Attack' || label.startsWith('Haste: ')) return null;
    if (label === 'Move') return movementLeft(play, speed) <= 0 ? 'No movement left' : null;
    if (FREE.has(label) || !play.turn[slotKey] || (SWINGS.has(label) && swingsLeft > 0)) return null;
    if (label === 'Attack' && ctx.attacks.some(isNick)) return null;
    return `${slotName} spent`;
  };
  const item = (label: string, onPick: () => void, hint?: string, count?: number) => {
    // §209: a cut is named for whose web it is, and costs a swing as an Attack does.
    const spent = whySpent(label.startsWith('Cut ') ? 'Attack' : label);
    return (
      <button
        key={label}
        type="button"
        className={`cmd-item${spent ? ' is-spent' : ''}`}
        title={spent ? `${spent}. ${hint ?? ''}` : hint}
        onClick={onPick}
      >
        {label}
        {count !== undefined && <em>{count}</em>}
      </button>
    );
  };

  // §169: the same clause the monsters' menu reads.
  const held = cannotAct(play.conditions);
  if (held) {
    return (
      <div className="cmd-menu" role="menu" aria-label="What they can still do" onKeyDown={onKey}>
        <p className="cmd-note">{held}: no actions, bonus actions or reactions.</p>
        <div className="cmd-grid">
          {onMoveCommand && speedUnderConditions(1, play.conditions) > 0 &&
            item('Move', () => { onMoveCommand(); done(); }, 'They can still walk — they cannot do anything else')}
          {onReleaseGrapple &&
            item('Let go', () => { onReleaseGrapple(); done(); }, 'Release whoever you are holding')}
        </div>
        {!standing && (
          <button type="button" className="cmd-back" onClick={onClose}>
            ‹ Close
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="cmd-menu"
      role="menu"
      aria-label={`Spend the ${slot === 'bonus' ? 'bonus action' : 'action'} on`}
      onKeyDown={onKey}
    >
      {!!onHit?.length && (
        <div className="cmd-hit" role="group" aria-label="You hit">
          <b>You hit. Add to it?</b>
          {onHit.map(({ label, cost, act }) => (
            <button
              key={`${label} ${cost ?? ''}`}
              type="button"
              className="hud-act"
              title={`Added to the hit just made. It ${cost ?? 'takes no action'}.`}
              onClick={() => { act(); done(); }}
            >
              {label}{cost && <small>{cost}</small>}
            </button>
          ))}
        </div>
      )}
      {slot === 'bonus' && onMoveMark && (
        <button className="hud-act" type="button" onClick={() => { onMoveMark.act(); done(); }}>
          {onMoveMark.label}
        </button>
      )}
      {sub === null && calls.filter((call) => slot === 'bonus' ? !call.action : !call.bonus).map((call) => (
        <button key={call.kind} className="hud-act" type="button" onClick={() => { if (call.targets) setSub(call.kind); else { call.act(); done(); } }}>
          {call.label} <small>{call.cost}</small>
        </button>
      ))}
      {sub === null && (
        <>
          {play.turn[slotKey] && (
            <p className="cmd-note">
              {slotName} spent{swingsLeft > 0 ? `, ${swingsLeft} more attack${swingsLeft > 1 ? 's' : ''}` : ''}.
              {!spendOnly && ' Press its button above to give it back.'}
            </p>
          )}
          {slot === 'bonus' && rage?.why && <p className="cmd-note">Rage: {rage.why}.</p>}
          <div className="cmd-grid">
            {slot === 'action' && onMoveCommand &&
              item(
                'Move',
                () => {
                  onMoveCommand();
                  done();
                },
                'Walk the lit tiles — movement is its own budget, not the action',
              )}
            {/* Beside Move, and for the same reason it is: standing up spends
                feet rather than the action. Offered only when the floor is
                where they are and the budget covers it. */}
            {slot === 'action' && onStandUp &&
              item(
                'Stand up',
                () => {
                  onStandUp.act();
                  done();
                },
                `Off the floor for ${onStandUp.feet} ft. of movement — half your speed, and what a Trip really costs you`,
              )}
            {attackLines.length > 0 &&
              item('Attack', () => setSub('attack'), 'The weapons in hand', attackLines.length)}
            {spells.length > 0 &&
              item('Cast a spell', () => setSub('cast'), 'Against real slots', spells.length)}
            {slot === 'bonus' && innate?.cost && !innate.rounds &&
              item(
                innateLabel(innate),
                () => {
                  onAct({
                    play: setTurnSlot(startInnate(ctx, play), 'bonusAction', true),
                    log: 'calls on Innate Sorcery: ten rounds of +1 to their Sorcerer spell DC and advantage on those attacks.',
                  });
                  done();
                },
                '+1 to your Sorcerer spell DC and advantage on Sorcerer spell attacks, for ten rounds',
              )}
            {slot === 'bonus' && rage && !rage.on && !rage.why &&
              item(
                'Rage',
                () => {
                  onAct({ play: setTurnSlot(startRage(ctx, play), 'bonusAction', true), log: 'flies into a rage.' });
                  done();
                },
                'More damage on Strength hits, half from bludgeoning, piercing and slashing, advantage on Strength checks and saves, and no spells',
              )}
            {slot === 'bonus' && ownTurn && !play.turn.bonusAction && rage && !rage.on && !rage.why && canStartFrenzy(ctx) &&
              item('Frenzied Rage', () => {
                onAct({ play: setTurnSlot(startRage(ctx, play, true), 'bonusAction', true), log: 'flies into a frenzy.' });
                done();
              }, 'A bonus melee attack on later turns and one level of exhaustion when Rage ends')}
            {slot === 'action' && ownTurn && canDeclareReckless(ctx, play) &&
              item('Reckless Attack', () => {
                onAct({ play: declareReckless(play), log: 'prepares a Reckless Attack.' });
                done();
              }, 'Declare before the first attack roll')}
            {slot === 'bonus' && rage?.slipping &&
              item(
                'Keep raging',
                () => {
                  onAct({ play: setTurnSlot(keepRage(play), 'bonusAction', true), log: 'keeps their rage going.' });
                  done();
                },
                'Another round of it, on a turn without an attack',
              )}
            {slot === 'action' &&
              item(
                'Dash',
                () => {
                  onAct({ play: setTurnSlot(dash(play), 'action', true), log: 'Dashes.' });
                  done();
                },
                "Add your speed to this turn's movement. Cunning Action? Give the action back on the pip and spend the bonus instead.",
              )}
            {(consumables.length > 0 || (slot === 'action' && throwables.length > 0 && onAim)) &&
              item(
                'Use an item',
                () => setSub('item'),
                'The consumables in the pack — and the flasks that throw',
                consumables.length + (slot === 'action' && onAim ? throwables.length : 0),
              )}
            {slot === 'action' && onHide &&
              item(
                'Hide',
                () => {
                  // The owner rolls, hides, logs AND spends the action in one
                  // write - a second write from here would erase the first.
                  onHide();
                  done();
                },
                'Roll Stealth for real and vanish from the fog',
              )}
            {slot === 'action' && onGrab &&
              item(
                'Shove',
                () => {
                  onGrab('push');
                  done();
                },
                'Athletics against their Athletics or Acrobatics — five feet back, and off a ledge if one is behind them',
              )}
            {slot === 'action' && onGrab &&
              item(
                'Trip',
                () => {
                  onGrab('prone');
                  done();
                },
                'The same contest, spent on putting them on the floor instead',
              )}
            {slot === 'action' && onGrab &&
              item(
                'Grapple',
                () => {
                  onGrab('grapple');
                  done();
                },
                'The same contest again, spent on holding them: speed 0 until they break free or you let go',
              )}
            {slot === 'action' && onEscapeGrapple &&
              item(
                'Escape the grapple',
                () => {
                  // The owner rolls, frees, logs and spends the action in one
                  // write - trying costs the action whether or not it works.
                  onEscapeGrapple();
                  done();
                },
                'Your Athletics or Acrobatics, whichever is better, against their Athletics',
              )}
            {slot === 'action' && snare &&
              item(
                `Break free of ${snare.label}`,
                () => {
                  snare.act();
                  done();
                },
                'A check against the DC it gives. The action is spent either way',
              )}
            {slot === 'action' && frees?.map(({ label, act, hint }) =>
              item(
                label,
                () => {
                  act();
                  done();
                },
                hint,
              ))}
            {onReleaseGrapple &&
              item(
                'Let go',
                () => {
                  onReleaseGrapple();
                  done();
                },
                'Release whoever you are holding — free, and takes nothing from the turn',
              )}
            {slot === 'action' &&
              item(
                'Disengage',
                () => stance('disengage', 'Disengage'),
                'Nobody gets an opportunity attack as you leave — recorded, and enforced',
              )}
            {slot === 'action' &&
              item(
                'Dodge',
                () => stance('dodge', 'Dodge'),
                'Attacks against you have disadvantage until your next turn',
              )}
            {slot === 'action' && item(
                'Help',
                () => (foesBeside.length ? setSub('help') : generic('Help')),
                'The next attack an ally makes on them has advantage',
              )}
            {/*
              §146: a stance rather than a log line. Ready has offered "the
              reaction spends when it fires" since the menu existed, and
              nothing could fire it - `generic` wrote the sentence and
              recorded nothing. It holds a swing for whoever comes within
              reach now, which is the trigger the app can actually see.
            */}
            {slot === 'action' &&
              item(
                'Ready',
                () => stance('ready', 'Ready'),
                'Hold an attack for the first enemy who comes within your reach',
              )}
            {slot === 'bonus' &&
              item('Just spend it', () => generic('Bonus'), 'Mark the bonus action used, for anything the menu does not know')}
          </div>
          {!standing && (
            <button type="button" className="cmd-back" onClick={onClose}>
              ‹ Close
            </button>
          )}
        </>
      )}

      {sub === 'attack' && (
        <div className="cmd-sub">
          {attackLines.map(({ line, index }) => (
            <span className="hud-attack" key={index}>
              <button
                type="button"
                className="hud-act"
                title={`Roll to hit with the ${line.weapon.name}${line.hand === 'off' ? isNick(line) ? ' (off hand, part of the Attack action)' : ' (off hand — bonus action)' : ''}`}
                onClick={() => attack(index)}
              >
                {line.weapon.name}{slot === 'bonus' && frenzyAttack(ctx, play, line) ? ' (Frenzy)' : isNick(line) ? ' (Nick)' : ''} {signed(line.toHit)}
              </button>
              <button
                type="button"
                className="hud-act hud-act-sub"
                title={`Roll ${line.weapon.name} damage`}
                onClick={() => damageFor(index, false)}
              >
                {damageOf(ctx, play, line)}
              </button>
              <button
                type="button"
                className="hud-act hud-act-sub"
                title="Damage as a critical hit — double the dice, not the bonus"
                onClick={() => damageFor(index, true)}
              >
                crit
              </button>
              {onAim && (
                <button
                  type="button"
                  className="hud-act hud-act-sub"
                  title={`Aim the ${line.weapon.name} at somebody — the app compares the roll to their armor class and applies the damage`}
                  onClick={() => {
                    const frenzy = slot === 'bonus' && frenzyAttack(ctx, play, line);
                    onAim([frenzy ? frenzyStrike(ctx, play, line) : strikeFor(ctx, play, line)]);
                    // Aiming is taking the Attack action, same as rolling.
                    onAct({
                      play: swung(line),
                    });
                    done();
                  }}
                >
                  vs…
                </button>
              )}
            </span>
          ))}
          {lastRoll && <span className="hud-lastroll">{lastRoll}</span>}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}

      {sub === 'cast' && (
        <div className="cmd-sub">
          <p className="cmd-note">
            {numbers && <span>DC {numbers.saveDc} · {signed(numbers.attackBonus)} to hit</span>}
            {slotSummary.map((s) => (
              <button
                key={s.level}
                type="button"
                className={`tag cmd-slot ${s.left === 0 ? 'is-spent' : ''}`}
                disabled={s.left === 0}
                aria-pressed={castWith === s.level}
                title={`Cast with a level ${s.level} slot, for any spell it can carry`}
                onClick={() => setCastWith(castWith === s.level ? null : s.level)}
              >
                L{s.level} {s.left}/{s.total}
              </button>
            ))}
            {casting.pact && (
              <button
                type="button"
                className={`tag cmd-slot ${play.pactSpent >= casting.pact.count ? 'is-spent' : ''}`}
                disabled={play.pactSpent >= casting.pact.count}
                aria-pressed={castWith === 'pact'}
                title={`Cast with a pact slot, at level ${casting.pact.level}`}
                onClick={() => setCastWith(castWith === 'pact' ? null : 'pact')}
              >
                Pact {Math.max(0, casting.pact.count - play.pactSpent)}/{casting.pact.count}
              </button>
            )}
          </p>
          {innateNote(ctx, play) && <p className="cmd-note">{innateNote(ctx, play)}</p>}
          <div className="hud-spell-list">
            {spells.map((spell) => {
              const payable = spell.level === 0 || slotFor(spell) !== null;
              /*
                And what the turn has already cast: one slot a turn in 2024,
                and in 2014 a bonus action spell bars every other spell bar a
                cantrip cast with an action. Greyed with the reason in the tooltip
                rather than hidden, because a spell that vanishes off your own
                list looks like a bug and a spell that says why does not.
              */
              const allowed = mayCast(ctx, play, spell);
              /*
                A component this caster cannot supply right now, §64. Not
                merged into `allowed`: the action economy and the components
                fail for unrelated reasons, and a player wants to be told
                which - "a spell was already cast" and "both hands are full"
                lead to completely different next moves.
              */
              const blocked = blocksFor(spell);
              const finishing = isFinishing(play, spell);
              return (
                <button
                  key={spell.id}
                  type="button"
                  className="hud-act"
                  disabled={!payable || !allowed || blocked.length > 0}
                  title={
                    !allowed
                      ? ctx.build.ruleset === '2024'
                        ? `${spell.name} — a spell slot was already spent this turn, and one a turn is the limit`
                        : play.turn.bonusSpellCast
                        ? `${spell.name} — a bonus-action spell was cast this turn, so only a cantrip with a casting time of one action can follow`
                        : `${spell.name} — a spell was already cast this turn, so no bonus-action spell can follow`
                      : blocked.length > 0
                        ? `${spell.name} — ${blocked.map((b) => b.why).join('; and ')}`
                        : finishing
                        ? `${spell.name} — held up last turn. Finish it now at no further cost, or it is lost`
                        : spell.level === 0
                          ? `${spell.name} — cantrip. ${spell.summary}`
                          : payable
                            ? `${spell.name} — level ${spell.level}${slotFor(spell)?.kind === 'free' ? ', and no slot needed' : ''}. ${spell.summary}`
                            : `${spell.name} — no slot left that can carry it`
                  }
                  onClick={() => cast(spell)}
                >
                  {spell.name}
                  <em>{finishing ? 'finish' : slotFor(spell)?.kind === 'free' ? 'free' : spell.level === 0 ? 'c' : spell.level}</em>
                </button>
              );
            })}
          </div>
          {/*
            The rituals, in their own row rather than as a second button on
            every spell: a ritual is a different act, done out of combat and
            paid for with ten minutes instead of a slot, and mixing the two
            into one control is how a slot gets spent by accident.
          */}
          {rituals.length > 0 && (
            <div className="hud-spell-list">
              {rituals
                .map((spell) => (
                  <button
                    key={`ritual-${spell.id}`}
                    type="button"
                    className="hud-act"
                    title={`${spell.name} as a ritual — ten minutes, no slot spent`}
                    onClick={() => castAsRitual(spell)}
                  >
                    {spell.name}
                    <em>ritual</em>
                  </button>
                ))}
            </div>
          )}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}

      {sub === 'help' && (
        <div className="cmd-sub">
          <p className="cmd-note">Help an ally hit…</p>
          {foesBeside.map((foe) => (
            <button
              key={foe.id}
              type="button"
              className="hud-act"
              onClick={() => {
                onAct({
                  play: helpAgainst(setTurnSlot(play, 'action', true), foe.id),
                  log: `helps against ${foe.name}.`,
                });
                done();
              }}
            >
              {foe.name}
            </button>
          ))}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}

      {calls.filter((call) => call.kind === sub).map((call) => (
        <div key={call.kind} className="cmd-sub">
          <p className="cmd-note">{call.label}: who?</p>
          {call.targets?.map((foe) => (
            <button key={foe.id} type="button" className="hud-act" onClick={() => { call.act(foe.id); done(); }}>
              {foe.name}
            </button>
          ))}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      ))}

      {sub === 'item' && (
        <div className="cmd-sub">
          {consumables.map(({ resolved, index }) => (
            <button
              key={index}
              type="button"
              className="hud-act"
              title={resolved.item?.summary ?? resolved.name}
              onClick={() => spendItem(index)}
            >
              {resolved.name}
              {quantityOf(resolved.carried) > 1 && <em>×{quantityOf(resolved.carried)}</em>}
            </button>
          ))}
          {onAim && slot === 'action' &&
            throwables.map(({ carried, gear, index }) => (
              <button
                key={`g${index}`}
                type="button"
                className="hud-act"
                title={`Throw it — improvised: DEX to hit (${signed(ctx.mods.dex)}), ${gear!.thrown!.dice} ${gear!.thrown!.type}, the flask spent either way. ${gear!.note ?? ''}`}
                onClick={() => throwGear(index)}
              >
                Throw {gear!.name}
                {carried.quantity > 1 && <em>×{carried.quantity}</em>}
              </button>
            ))}
          <button type="button" className="cmd-back" onClick={() => setSub(null)}>
            ‹ Back
          </button>
        </div>
      )}
    </div>
  );
}
