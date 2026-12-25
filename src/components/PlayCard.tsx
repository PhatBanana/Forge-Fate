import type { CallCommand } from '../fightCalls';
import { noteDice } from '../fightDice';
import { ABILITIES, ABILITY_NAMES } from '../types';
import { signed } from '../format';
import type { Ability } from '../types';
import { saveBonusOf, saveProficiencies } from '../engine/character';
import type { BuildContext } from '../engine/character';
import type { PlayState } from '../play';
import type { PlayMark } from '../playMark';
import { sheetOf } from '../sheet';
import {
  addTimedCondition,
  applyDeathSaveRoll,
  isStable,
  breakConcentration,
  damage,
  heal,
  movementLeft,
  setInspiration,
  setTurnSlot,
  toggleCondition,
  toggleTurnSlot,
} from '../play';
import { CONDITIONS, CONDITIONS_BY_ID, conditionTextFor } from '../data/conditions';
import { defaultRng, rollD20 } from '../engine/dice';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import type { Build } from '../types';
import { CommandMenu } from './ActionTray';
import { damageOf } from '../rage';
import { DamageField } from './shared';
import type { GrabMode } from '../engine/grapple';
import type { Strike } from '../engine/strikes';
import type { Casting } from '../fightSpells';

/**
 * A character in a 320px column.
 *
 * Not the character sheet. The sheet is a piece of paper - one layout that is
 * read on screen and printed unchanged, and it wants the width it was designed
 * for. Squeezing it into a rail would break the one promise it makes.
 *
 * So this is a different thing with a different job: what a DM needs about
 * somebody *while it is not their turn*. Hit points and armor class, because
 * those are what the next attack roll is measured against. Saves, because half
 * of what a monster does is a saving throw. The attack line and what is left of
 * their movement, because that is the question when it *is* their turn. Nothing
 * else - no skills, no equipment, no spell list. Those are a click away on the
 * sheet, and the point of a rail is that it fits.
 *
 * Every number here is read from the same `BuildContext` and `PlayState` the
 * sheet reads, and every write goes back through the same functions. There is
 * one copy of a character's hit points in this app and this is a third window
 * onto it, not a fourth store.
 */


export function PlayCard({
  ctx,
  play,
  onPlayChange,
  onPopOut,
  onAim,
  onCast,
  onSpell,
  onAct,
  onMoveCommand,
  onGrab,
  onEscapeGrapple,
  snare,
  frees,
  onStandUp,
  onReleaseGrapple,
  onHit,
  onMoveMark,
  calls,
  onHide,
  foesBeside,
  silenced,
  standing,
  ownTurn,
  speed = ctx.speed.total,
  ac = ctx.ac.total,
  spendOnly = false,
}: {
  ctx: BuildContext;
  play: PlayState;
  /** §186: how fast they are now, where a fight can say. Held is nought. */
  speed?: number;
  /** §214: the same for what a roll has to beat. */
  ac?: number;
  /** §186: a player's own card in a fight. What is spent stays spent. */
  spendOnly?: boolean;
  /** §188: `mark` is what was done, where the result alone would not say: five
      damage at three hit points. */
  onPlayChange: (play: PlayState, mark?: PlayMark) => void;
  /** Absent when there is nowhere to pop out to. */
  onPopOut?: () => void;
  /** Battle wiring, present when this card is the fight's cockpit: the
      command menu opens from the pips and acts through these. */
  onAim?: (strikes: Strike[]) => void;
  /** A spell that has something to resolve, waiting for who it lands on. */
  onCast?: (casting: Casting) => void;
  onSpell?: ComponentProps<typeof CommandMenu>['onSpell'];
  /** One composed write for whatever a command touches - play, build, the
      fight's log - because two writes from one gesture clobber each other. */
  onAct?: (act: { play?: PlayState; build?: Build; log?: string }) => void;
  /** Arm move mode on the battlefield. Movement is its own budget, not the
      action, so this spends nothing. */
  onMoveCommand?: () => void;
  /** Arm a shove, a trip or a grapple; the next click on a combatant resolves it. */
  onGrab?: (mode: GrabMode) => void;
  /** Offered only while this character is held, and only by the battle. */
  onEscapeGrapple?: () => void;
  snare?: { label: string; act: () => void };
  /** §209: webs in reach that could be cut, and since §210 fires put out. */
  frees?: { label: string; hint: string; act: () => void }[];
  onStandUp?: { feet: number; act: () => void };
  /** Offered only while they are holding somebody. */
  onReleaseGrapple?: () => void;
  /** §185: what may be added to a hit just made. */
  onHit?: { label: string; act: () => void }[];
  onMoveMark?: { label: string; act: () => void };
  calls?: CallCommand[];
  onHide?: () => void;
  foesBeside?: { id: string; name: string }[];
  /**
   * Standing in a Silence, §64 - so no spell with a verbal component.
   *
   * Passed through rather than worked out here: whether a square is silent is
   * the battlefield's business, and a card shown outside a fight has no
   * battlefield to ask. Absent leaves the rule unapplied.
   */
  silenced?: boolean;
  /** The battle cockpit keeps the command box open the way the monster rail
      does - one glance answers "what can they do". Elsewhere the box still
      opens from a pip and closes behind itself. */
  standing?: boolean;
  ownTurn?: boolean;
}) {
  /** Rounds typed beside the condition select; empty is "until removed". */
  const [conditionRounds, setConditionRounds] = useState('');
  /** Which pip's command menu is open - the Breath-of-Fire box. */
  const [menu, setMenu] = useState<'action' | 'bonus' | null>(standing ? 'action' : null);

  // §120: the hit-point join asked once, of the pair, rather than pairing
  // `play` with `ctx.hp.total` here the way four screens each used to.
  const hp = sheetOf(ctx, play).hp;
  const max = hp.max;
  const current = hp.now;
  const down = hp.down;

  // §128: the same two answers the sheet and the battle screen give.
  const saveAbilities = saveProficiencies(ctx);
  const saveFor = (ability: Ability) => saveBonusOf(ctx, ability);

  return (
    <div className={`pcard ${down ? 'is-down' : ''}`}>
      <div className="pcard-head">
        <strong>{ctx.build.name || 'Unnamed'}</strong>
        {onPopOut && (
          <button type="button" className="btn btn-sm" onClick={onPopOut}>
            Pop out
          </button>
        )}
      </div>

      <div className="pcard-vitals">
        <div>
          <span className="k">Hit points</span>
          <b className={down ? 'is-down' : ''}>
            {current}
            <span className="of" title={max < hp.full ? `The maximum is ${hp.full}, and ${hp.full - max} of it is gone for now` : undefined}>
              /{max}
            </span>
          </b>
        </div>
        <div>
          <span className="k">Armor class</span>
          <b>{ac}</b>
        </div>
        <div>
          <span className="k">Speed</span>
          <b>
            {movementLeft(play, speed)}
            <span className="of">/{ctx.speed.total}</span>
          </b>
        </div>
      </div>

      {/* A bar rather than only a number: "about a third left" is the thing a
          DM reads at a glance while deciding what a monster does next. */}
      <div className="pcard-bar" role="img" aria-label={`${current} of ${max} hit points`}>
        <i style={{ width: `${max ? (current / max) * 100 : 0}%` }} />
      </div>

      {/* The movement, as the same bar the dock used to carry - folded in
          here when the dock retired. Same title, same numbers as the vitals. */}
      <div
        className="pcard-movebar hud-move"
        title={`${movementLeft(play, speed)} of ${ctx.speed.total} feet left this turn`}
      >
        <span className="hud-k">Move</span>
        <span className="hud-move-bar" aria-hidden="true">
          <i
            style={{
              width: `${speed ? Math.min(100, (movementLeft(play, speed) / ctx.speed.total) * 100) : 0}%`,
            }}
          />
        </span>
        <b>
          {movementLeft(play, speed)}
          <span className="of">/{ctx.speed.total} ft</span>
        </b>
      </div>

      <div className="pcard-row">
        {/* §80: the shared field - this card's idiom, extracted so the
            cockpit and the Order drawer speak it too. */}
        <DamageField
          label={`Damage or healing for ${ctx.build.name || 'this character'}`}
          onDamage={(n) => onPlayChange(damage(play, n, hp.full), { do: 'hurt', amount: n })}
          onHeal={(n) => onPlayChange(heal(play, n, hp.full), { do: 'heal', amount: n })}
        />
      </div>

      {/*
        The action economy, as three toggles.

        The same `turn` the sheet tracks and the tracker resets, so a reaction
        spent here is spent everywhere. Movement is not repeated - it is in the
        vitals above, where it reads as a resource rather than as a control.
      */}
      {/*
        The pips, and the menu behind them. An UNSPENT Action or Bonus pip
        opens the command menu - which actions this character can take, the
        way the old RPGs asked - and acting through the menu is what spends
        it. A SPENT pip still refunds on press, and Reaction stays a plain
        toggle: reactions happen to you, menus do not.
      */}
      <div className="pcard-turn" role="group" aria-label="This turn">
        {(['action', 'bonusAction', 'reaction'] as const).map((slot) => (
          <button
            key={slot}
            type="button"
            className={`${play.turn[slot] ? 'is-spent' : ''} ${
              (slot === 'action' && menu === 'action') || (slot === 'bonusAction' && menu === 'bonus')
                ? 'is-open'
                : ''
            }`}
            aria-pressed={play.turn[slot]}
            disabled={spendOnly && play.turn[slot]}
            title={
              play.turn[slot]
                ? spendOnly ? 'Spent. The DM can give it back' : 'Spent — press to give it back'
                : slot === 'reaction'
                  ? 'Press to spend'
                  : 'Press to choose what to spend it on'
            }
            onClick={() => {
              if (slot === 'reaction' || play.turn[slot]) {
                // A spent pip refunds. The standing box stays open through
                // it - only the pop-from-pip card closes behind the press.
                if (!standing) setMenu(null);
                onPlayChange(toggleTurnSlot(play, slot));
                return;
              }
              const which = slot === 'bonusAction' ? 'bonus' : 'action';
              setMenu(menu === which && !standing ? null : which);
            }}
          >
            {slot === 'bonusAction' ? 'Bonus' : slot === 'reaction' ? 'Reaction' : 'Action'}
          </button>
        ))}
        {!spendOnly && <button
          type="button"
          className="pcard-newturn"
          title="Everything comes back at the start of your turn, the reaction included"
          onClick={() =>
            onPlayChange(
              (['action', 'bonusAction', 'reaction'] as const).reduce(
                (next, slot) => setTurnSlot(next, slot, false),
                play,
              ),
            )
          }
        >
          New turn
        </button>}
      </div>

      {menu && (
        <CommandMenu
          ctx={ctx}
          play={play}
          speed={speed}
          spendOnly={spendOnly}
          slot={menu}
          // §194: a seat says which item it used, so the host can spend it too.
          onAct={onAct ?? (({ play: next, mark }) => next && onPlayChange(next, mark))}
          onAim={onAim}
          onCast={onCast}
          onSpell={onSpell}
          onMoveCommand={onMoveCommand}
          onGrab={onGrab}
          onEscapeGrapple={onEscapeGrapple}
          snare={snare}
          frees={frees}
          onStandUp={onStandUp}
          onReleaseGrapple={onReleaseGrapple}
          onHit={onHit}
          onMoveMark={onMoveMark}
          calls={calls}
          onHide={onHide}
          foesBeside={foesBeside}
          silenced={silenced}
          standing={standing}
          ownTurn={ownTurn}
          onClose={() => {
            if (!standing) setMenu(null);
          }}
        />
      )}

      <div className="pcard-saves">
        <span className="k">Saves</span>
        <span className="pcard-savelist">
          {ABILITIES.map((ability) => (
            <span key={ability} className={saveAbilities.has(ability) ? 'is-proficient' : ''}>
              <em title={ABILITY_NAMES[ability]}>{ability.toUpperCase()}</em>
              {signed(saveFor(ability))}
            </span>
          ))}
        </span>
      </div>

      {ctx.attacks.length > 0 && (
        <div className="pcard-attacks">
          <span className="k">Attacks</span>
          {ctx.attacks.map((attack, i) => (
            <p key={i}>
              {/* §119: the die the engine settled, not one re-derived here. */}
              <b>{attack.weapon.name}</b> {signed(attack.toHit)} ·{' '}
              {damageOf(ctx, play, attack)} {attack.damage.type}
            </p>
          ))}
        </div>
      )}

      {/* Concentration, one chip: what is held, and a press to lose it. */}
      {play.concentratingOn && (
        <button
          type="button"
          className="tag hud-condition pcard-conc"
          title="Concentrating — press when it breaks"
          onClick={() => onPlayChange(breakConcentration(play))}
        >
          ✦ {play.concentratingOn} ×
        </button>
      )}

      {/* Only what is actually on them, removable in place. An empty list of
          fourteen conditions would be most of the rail. */}
      {play.conditions.length > 0 && (
        <div className="pcard-conditions">
          {play.conditions.map((id) => (
            <button
              key={id}
              type="button"
              className="tag hud-condition"
              title={`${conditionTextFor(id, ctx.build.ruleset)} — press to remove`}
              onClick={() => onPlayChange(toggleCondition(play, id))}
            >
              {CONDITIONS_BY_ID[id]?.name ?? id} ×
            </button>
          ))}
        </div>
      )}

      {/* The quick-add the dock used to carry: pick a condition, optionally
          with a clock in rounds, into the same store the sheet reads. */}
      <div className="pcard-addcond">
        <input
          type="number"
          min={1}
          className="hud-rounds"
          placeholder="rounds"
          aria-label="Rounds the next condition lasts — empty means until removed"
          title="Rounds the next condition lasts — empty means until removed"
          value={conditionRounds}
          onChange={(e) => setConditionRounds(e.target.value)}
        />
        <select
          className="hud-add-condition"
          aria-label={`Add a condition to ${ctx.build.name || 'this character'}`}
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            onPlayChange(
              conditionRounds
                ? addTimedCondition(play, e.target.value, Math.max(1, Number(conditionRounds)))
                : toggleCondition(play, e.target.value),
            );
            setConditionRounds('');
          }}
        >
          <option value="">+ condition</option>
          {CONDITIONS.filter((c) => !play.conditions.includes(c.id)).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/*
        Heroic Inspiration, §42. It was in the data - the 2024 Human's
        Resourceful trait says "gain Heroic Inspiration on every long rest" -
        and there was nowhere on the sheet to put one, so the trait was a
        sentence rather than a resource. A single chip, because that is the
        whole rule: you have one or you do not, and a second is not a second
        reroll.
      */}
      <button
        type="button"
        className={`pcard-insp ${play.inspiration ? 'is-held' : ''}`}
        aria-pressed={!!play.inspiration}
        title={
          play.inspiration
            ? 'Heroic Inspiration in hand — spend it to reroll any d20. Press to spend.'
            : 'No Heroic Inspiration. Press when the DM hands you one.'
        }
        onClick={() => onPlayChange(setInspiration(play, !play.inspiration))}
      >
        <span className="hud-k">Inspiration</span>
        <b>{play.inspiration ? 'held' : '—'}</b>
      </button>

      {play.exhaustion > 0 && (
        <p className="pcard-warn">Exhaustion {play.exhaustion}</p>
      )}
      {down && (
        <>
          <p className="pcard-warn">{isStable(play) ? 'Down, but stable.' : 'Down — rolling death saves.'}</p>
          <div className="hud-deathsaves" role="group" aria-label="Death saves">
            <span className="hud-ds-dots" aria-hidden="true">
              {Array.from({ length: 3 }, (_, i) => (
                <i key={`s${i}`} className={i < play.deathSaves.successes ? 'is-success' : ''} />
              ))}
              ·
              {Array.from({ length: 3 }, (_, i) => (
                <i key={`f${i}`} className={i < play.deathSaves.failures ? 'is-failure' : ''} />
              ))}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={isStable(play)}
              title="Roll a death save — a 20 brings them back with 1 hp, a 1 is two failures"
              onClick={() => {
                const d20 = rollD20(0, 'normal', defaultRng);
                noteDice(undefined, 'Death save', d20);
                const { total, rolls } = d20;
                const roll = { total, natural: rolls[0] === 20 ? 20 : rolls[0] === 1 ? 1 : null } as const;
                onPlayChange(applyDeathSaveRoll(play, roll, max), { do: 'deathSave', ...roll });
              }}
            >
              Roll
            </button>
          </div>
        </>
      )}
    </div>
  );
}
