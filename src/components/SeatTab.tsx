import { LAND_RESISTANCE, land2024Of, landDruidLevel, landName } from '../data/landSpells';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel } from './shared';
import { PlayCard } from './PlayCard';
import { SeatBoard } from './SeatBoard';
import { SeatReaction } from './SeatReaction';
import { TableTalk } from './TableTalk';
import type { TableTalkHandle } from './useTableTalk';
import { SeatJournal } from './Journal';
import type { ComponentProps } from 'react';
import { PlanComposer } from './PlanComposer';
import { ScreenSheet } from './ScreenSheet';
import { noteDice, takeDice } from '../fightDice';
import { NAME_LIMIT } from '../tableTalk';
import { defaultRng, rollD20 } from '../engine/dice';
import { isRaging } from '../rage';
import { signed } from '../format';
import { called } from '../checkCall';
import type { CheckCall } from '../checkCall';
import { deriveBuild } from '../engine/character';
import { currentCombatant, isRunning, sortCombatants } from '../encounter';
import type { Combatant, MonsterCombatant } from '../encounter';
import { activeEncounter } from '../storage';
import type { Roster } from '../storage';
import { describeIntent, intentFor } from '../seats';
import type { Intent, Seat } from '../seats';
import type { ArtPiece } from '../mapArt';
import { keyOf } from '../terrain';
import { plannable } from '../casting';
import type { PlayState } from '../play';
import { markOf } from '../playMark';
import type { PlayMark } from '../playMark';
import { lastRelayUrl } from '../sync';
import { performRoll, rollOptionsFor } from '../seatRolls';
import type { RollOption, SeatRoll } from '../seatRolls';
import type { D20Mode } from '../engine/dice';
import type { RelayConfig } from '../sync';
import { tintFor } from '../inkLines';
import { ownFight } from '../playersView';
import type { PlayersBoard, StepAsk } from '../playersView';
import type { ActAsk } from '../seatTurn';
import type { Say } from '../toast';
import { read, write } from '../persist';
import { useWakeLock, wakeLockSupported } from './useWakeLock';

/** §160: this device's choice about staying awake at the table. */
const WAKE_KEY = 'dnd-forge:wake:v1';

/**
 * §93: the player's seat.
 *
 * One character's view of the table, sized for the phone in their hand: the
 * sheet's play surface, where the fight stands, and the §92 composer for
 * what they will do when their turn comes. On one device today - the DM
 * hands the phone-sized screen across the table, or opens `#seat=<id>` -
 * and §94's transport slots in underneath without this screen changing,
 * because everything here already goes through the two shared surfaces:
 * the roster (their own play state; a player owns their hit points) and
 * the lifted plan queue (a proposal; only the DM's screen runs it).
 *
 * §93 kept the map off this screen: the board was the table's, and the seat
 * was the hand. §170 changed that, because a table that is not in one room has
 * no board to lean over. The map here is the party's (`playersView.ts`), and a
 * player may ask to walk their own token on it. §92's authority rule stands:
 * the DM's screen takes the step or refuses it. Since §173 an attack, a spell
 * and the end of the turn are asked for in the same way.
 */
export function SeatTab({
  roster,
  plans,
  onQueue,
  onWithdraw,
  onPlay,
  seats,
  onSit,
  relay,
  onRelayChange,
  seatId,
  onSeatChange,
  linkUp = true,
  call = null,
  onAnswer,
  onRoll,
  board = null,
  art,
  onStep,
  onAct,
  refusal = null,
  say,
  talk,
  journal,
}: {
  roster: Roster;
  plans: Intent[];
  /**
   * §94: the seat speaks in operations, never in state - queue this,
   * withdraw that, I took five damage (§188). On one device App applies them
   * directly; with the wire up they also travel to the host, and this
   * component cannot tell the difference, which is the point.
   */
  onQueue: (intent: Omit<Intent, 'id' | 'at'>) => void;
  onWithdraw: (combatantId: string) => void;
  onPlay: (rosterId: string, mark: PlayMark) => void;
  seats: Seat[];
  /** §96: take a chair, name attached - claimed here, announced up the
      wire by App, shown in every lobby. An honor system: it informs. */
  onSit: (rosterId: string, playerName?: string) => void;
  /** §96: the table this device is at, and the hand that joins or leaves. */
  relay?: RelayConfig | null;
  onRelayChange?: (relay: RelayConfig | null) => void;
  /** §141: the skill the DM asked the table for. Answered here rather
      than upstream, because this screen holds both halves - the character
      and the roster to compare it against. */
  call?: CheckCall;
  /** §143: this player's total for a called save, sent back to the DM.
      A proposal, like a plan - the DM reads it and decides. */
  onAnswer?: (rosterId: string, total: number) => void;
  /** §162: something this player rolled, said up the wire to the host,
      which writes it into the fight's log. */
  onRoll?: (roll: SeatRoll) => void;
  /** §170: the map as the party knows it, when a battle screen is sending one. */
  board?: PlayersBoard | null;
  /** §175: the pieces of the map's picture this device has been sent. */
  art?: ArtPiece[];
  /** §170: ask to walk this seat's character somewhere. */
  onStep?: (ask: StepAsk) => void;
  /** §173: ask to attack, cast or end the turn. */
  onAct?: (ask: ActAsk) => void;
  /** §170: why the last step was turned down. A new object each time. */
  refusal?: { why: string } | null;
  /** The roster entry this seat plays; null shows the picker. */
  seatId: string | null;
  onSeatChange: (id: string | null) => void;
  /** §97: whether the line to the table is up. The relay says; the
      same-browser broadcast never goes down. */
  linkUp?: boolean;
  say?: Say;
  /** §172: pings, chat, dice and the sound of the place. */
  talk?: TableTalkHandle;
  /** §191: what the party has been given to read. */
  journal?: ComponentProps<typeof SeatJournal>;
}) {
  /* §96: the join block's scratch. The relay URL is remembered from the
     last table this device sat at; the code is what friends shout. */
  const [joinCode, setJoinCode] = useState('');
  const [joinUrl, setJoinUrl] = useState(lastRelayUrl);
  const [playerName, setPlayerName] = useState('');
  /* §143: one roll per question, and up here with the other hooks because
     the seat returns early when nobody is sitting - a hook after that
     branch would not run in the same order every render.

     The total is kept so the button becomes a record of what was rolled
     rather than an invitation to roll again: re-rolling a save until it
     passes is not a feature. */
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetButton = useRef<HTMLButtonElement>(null);
  const sheetClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (sheetOpen) sheetClose.current?.focus({ preventScroll: true });
  }, [sheetOpen]);
  const closeSheet = () => {
    setSheetOpen(false);
    sheetButton.current?.focus({ preventScroll: true });
  };
  const [rolled, setRolled] = useState<number | null>(null);
  /* §162: the dice panel's choice, its advantage, and the last result -
     up here with the other hooks, for the same early-return reason. */
  const [rollId, setRollId] = useState('initiative');
  const [rollMode, setRollMode] = useState<D20Mode>('normal');
  const [lastRoll, setLastRoll] = useState<{
    label: string;
    total: number;
    detail: string;
    natural: 20 | 1 | null;
  } | null>(null);
  useEffect(() => setRolled(null), [call]);

  const entry = roster.entries.find((e) => e.id === seatId);
  const ctx = useMemo(() => (entry ? deriveBuild(entry.build, entry.play.landCircle) : null), [entry]);

  /*
    §160: keep the phone awake while seated at a relayed table - a locked
    phone drops off the relay and wakes to a stale screen every time somebody
    else takes a turn. On by default, remembered per device, and only offered
    where the browser can do it. Up here with the other hooks because the
    seat returns early when nobody is sitting.
  */
  const [keepAwake, setKeepAwake] = useState(() => read(WAKE_KEY) !== '0');
  const awake = useWakeLock(!!entry && !!relay && keepAwake);

  /* §97: the truth about the line, where the player can see it. A strip,
     not a lock - the sheet stays usable, because marks made now are kept
     by the wire and re-said when the line returns. A plan is the one
     thing that is not: an op is never replayed (§95's rule), so it says
     to queue it again. */
  const offline = relay && !linkUp && (
    <div className="seat-offline" role="status">
      The line to the table is down — reconnecting. Marks you make here are
      kept and said again when it returns; a plan queued now does not
      travel, so queue it again when the line is back.
    </div>
  );

  if (!entry || !ctx) {
    /*
      §96: the Jackbox door. No table yet: a code big enough to shout, the
      relay remembered from last time, and a name so the lobby knows who
      sat down. At a table with nothing arrived yet: the lobby is loading -
      the host answers hello with the whole fight. Then the chairs, each
      one saying who already took it. An honor system on purpose: a taken
      chair still sits (rejoining IS re-sitting), the label is the lock.
    */
    return (
      <div className="stack seat">
        {offline}
        {onRelayChange && !relay && (
          <Panel
            title="Join a table"
            subtitle="The DM's screen shows the room code. The relay is remembered after the first time."
          >
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="detail seat-code"
                aria-label="Room code"
                placeholder="ROOM CODE"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <input
                type="text"
                className="detail"
                aria-label="Relay URL"
                placeholder="wss://forge-fate-relay.your-name.workers.dev"
                style={{ flex: 1, minWidth: 200 }}
                value={joinUrl}
                onChange={(e) => setJoinUrl(e.target.value)}
              />
              <button
                className="btn btn-sm btn-primary"
                disabled={!joinCode.trim() || !joinUrl.trim()}
                onClick={() =>
                  onRelayChange({ url: joinUrl.trim(), room: joinCode.trim().toUpperCase() })
                }
              >
                Join
              </button>
            </div>
          </Panel>
        )}
        <Panel
          title={relay ? `At table ${relay.room}` : 'Take a seat'}
          subtitle="A player's view: your sheet, the fight as it stands, and your next move — queued while the others take their turns."
        >
          {relay && roster.entries.length === 0 ? (
            <p className="muted">
              Connected to room {relay.room} — waiting for the DM's table to answer…
            </p>
          ) : roster.entries.length === 0 ? (
            <p className="muted">No characters built yet. The Builder is where one starts.</p>
          ) : (
            <>
              <input
                type="text"
                className="detail"
                aria-label="Your name"
                placeholder="your name, for the lobby"
                style={{ width: '100%', marginBottom: 8 }}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
              />
              {roster.entries.map((one) => {
                const taken = seats.find((seat) => seat.rosterId === one.id);
                return (
                  <p key={one.id} className="zone-row">
                    <button
                      className="btn btn-sm"
                      aria-label={`Sit as ${one.build.name || 'Unnamed'}`}
                      onClick={() => onSit(one.id, playerName.trim() || undefined)}
                    >
                      Sit here
                    </button>{' '}
                    <b>{one.build.name || 'Unnamed'}</b>
                    {taken && (
                      <span className="src">
                        {' '}
                        · taken{taken.playerName ? ` by ${taken.playerName}` : ''}
                      </span>
                    )}
                  </p>
                );
              })}
            </>
          )}
          {relay && onRelayChange && (
            <p className="hint" style={{ marginBottom: 0 }}>
              <button className="btn btn-sm" onClick={() => onRelayChange(null)}>
                Leave the table
              </button>
            </p>
          )}
        </Panel>
      </div>
    );
  }

  const name = entry.build.name || 'Unnamed';
  const encounter = ownFight(board, activeEncounter(roster));
  const running = isRunning(encounter);
  /** §188: what was done, whether the control said so or it has to be read off. */
  const mark = (next: PlayState, said = markOf(ctx, entry.play, next)) => {
    showDice();
    if (said) onPlay(entry.id, said);
  };
  /** §226: whatever was just rolled here, for the whole table to see. */
  const showDice = () => talk?.showMine(name.slice(0, NAME_LIMIT), takeDice());
  const me = encounter.combatants.find(
    (c) => c.kind === 'character' && c.rosterId === entry.id,
  );
  const order = sortCombatants(encounter.combatants);
  const active = currentCombatant(encounter);
  const combatantName = (c: Combatant) =>
    c.kind === 'monster'
      ? c.label
      : roster.entries.find((e) => e.id === c.rosterId)?.build.name || 'Unnamed';

  /* How many turns until yours, walking the order from whoever is up. */
  const away = (() => {
    if (!running || !me || !active) return null;
    const from = order.findIndex((c) => c.id === active.id);
    const mine = order.findIndex((c) => c.id === me.id);
    if (from < 0 || mine < 0) return null;
    return (mine - from + order.length) % order.length;
  })();

  const status = !me
    ? 'You are not in this fight — the DM seats you from the Fighters drawer.'
    : !running
      ? 'The fight has not started.'
      : away === 0
        ? 'You’re up!'
        : !active
          ? 'Somebody you cannot see is up.' // §170: the state does not say who
          : `${combatantName(active)} is up — ${away} ${away === 1 ? 'turn' : 'turns'} to yours.`;

  const plan = me ? intentFor(plans, me.id) : undefined;
  /*
    §141/§143: the question, answered for this character against the roster
    this seat reads - the table's copy at a relayed table, this device's own
    on one browser.
  */
  const answer = called(call, ctx, seatId, roster);

  /*
    Who a plan may name: living monsters, and under fog only those the party
    has laid eyes on where they stand. `explored` is the fog's memory rather
    than its current sight, so this is a shade more generous than the
    cockpit's veil - the honest cost of a screen with no sight engine, noted
    here and in HISTORY. A hidden monster stays unnameable either way.
  */
  const targets = encounter.combatants.filter(
    (c): c is MonsterCombatant =>
      c.kind === 'monster' &&
      c.hp > 0 &&
      !c.hidden &&
      !(encounter.fog && (!c.at || !(encounter.explored ?? []).includes(keyOf(c.at)))),
  );

  return (
    <div className={`stack seat${board ? ' has-board' : ''}`}>
      {offline}
      {board?.asks && onAct && (
        <SeatReaction asks={board.asks} told={board.told} rosterId={entry.id} linkUp={linkUp} refusal={refusal} onAct={onAct} />
      )}
      <div className="seat-heading">
        <div><strong>{name}</strong> <span className={away === 0 ? 'is-up' : ''}>{status}</span>
          {running && encounter.round > 0 && <span> · Round {encounter.round}</span>}
        </div>
        <button
          ref={sheetButton}
          className="btn btn-sm seat-sheet-toggle"
          type="button"
          aria-expanded={sheetOpen}
          aria-controls="seat-sheet"
          onClick={() => setSheetOpen((open) => !open)}
        >{answer?.ask === 'skill' ? 'Open called check' : 'Character sheet'}</button>
      </div>
      {board && (
        <SeatBoard
          board={board}
          art={art}
          tint={tintFor(roster, entry.id)}
          rosterId={entry.id}
          combatantId={me?.id}
          running={running}
          linkUp={linkUp}
          onStep={onStep}
          onAct={onAct}
          refusal={refusal}
          talk={talk}
        />
      )}

      <Panel className="seat-plans">
        {/* §92's queue, from the chair it was built for - §105's shared
            composer, in the seat's voice. The target list stays this
            screen's own policy (§93, recorded): the fog's memory, a shade
            more generous than the cockpit's live sight. */}
        {me && running && away !== 0 && (
          <PlanComposer
            title="When your turn comes"
            perspective="seat"
            combatantId={me.id}
            targets={targets.map((t) => ({ id: t.id, label: t.label }))}
            castable={plannable(ctx)}
            /* §153: the pack, by label, so "use an item" names a real thing. */
            carried={ctx.inventory.lines.map((l) => l.label)}
            plan={plan}
            onQueue={(intent) => {
              onQueue(intent);
              say?.('Queued. The DM sees it when your turn comes.');
            }}
            onWithdraw={onWithdraw}
          />
        )}
        {me && running && away === 0 && plan && (
          <div className="plan-block is-up">
            <b>Your plan</b>
            <span className="plan-line">
              {describeIntent(
                plan,
                plan.targetId ? targets.find((t) => t.id === plan.targetId)?.label : undefined,
              )}
            </span>
            <p className="hint" style={{ margin: 0 }}>
              It is in the DM’s cockpit — the table runs it.
            </p>
          </div>
        )}
      </Panel>

      {talk && (
        <Panel title="Table talk">
          <TableTalk talk={talk} linkUp={linkUp} />
        </Panel>
      )}

      {journal && <SeatJournal {...journal} linkUp={linkUp} />}

      {/*
        §162: the dice in the player's hand - initiative, attacks, saves,
        skills, checks. Rolled here and *said* up the wire: the host writes
        each into the fight's log for the table, and before the fight starts
        takes an initiative straight into the order (seatRolls.ts). The
        result shows here at once, whether or not a table is listening.
      */}
      {(() => {
        const options = rollOptionsFor(ctx, entry.play);
        const roll = (option: RollOption | undefined) => {
          if (!option) return;
          const result = performRoll(option, option.kind === 'd20' ? rollMode : 'normal', defaultRng);
          setLastRoll({ label: option.label, ...result });
          showDice();
          onRoll?.({
            rosterId: entry.id,
            label: option.label,
            total: result.total,
            detail: result.detail,
            ...(option.kind === 'd20' && option.initiative ? { initiative: true } : {}),
          });
        };
        const groups = [...new Set(options.map((o) => o.group))];
        const chosen = options.find((o) => o.id === rollId) ?? options[0];
        const wantsInitiative = !!me && !running && me.initiative === 0;
        return (
          <Panel title="Dice" subtitle="Rolled here, said to the table - the DM's log shows every roll.">
            {wantsInitiative && (
              <button
                className="btn btn-primary seat-roll-init"
                onClick={() => roll(options.find((o) => o.id === 'initiative'))}
              >
                Roll initiative {signed(ctx.mods.dex)}
              </button>
            )}
            <div className="seat-dice">
              <select
                aria-label="What to roll"
                value={chosen.id}
                onChange={(e) => setRollId(e.target.value)}
              >
                {groups.map((group) => (
                  <optgroup key={group} label={group}>
                    {options
                      .filter((o) => o.group === group)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label} {o.kind === 'd20' ? signed(o.modifier) : o.notation}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              {chosen.kind === 'd20' && (
                <span className="seg" role="group" aria-label="Advantage">
                  {(['disadvantage', 'normal', 'advantage'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={rollMode === mode ? 'is-on' : ''}
                      aria-pressed={rollMode === mode}
                      onClick={() => setRollMode(mode)}
                    >
                      {mode === 'normal' ? 'Straight' : mode === 'advantage' ? 'Adv' : 'Dis'}
                    </button>
                  ))}
                </span>
              )}
              <button className="btn btn-primary" onClick={() => roll(chosen)}>
                Roll
              </button>
            </div>
            {lastRoll && (
              <p className="seat-roll-result" role="status">
                <b>{lastRoll.total}</b> {lastRoll.label}
                {lastRoll.natural === 20 ? ' — natural 20!' : lastRoll.natural === 1 ? ' — natural 1' : ''}
                <span className="detail"> {lastRoll.detail}</span>
              </p>
            )}
          </Panel>
        );
      })()}

      {/* §188: the board says it beside the turn. Without one it is said here. */}
      {refusal && !board && <p className="hint seat-why" role="alert">{refusal.why}</p>}

      {/* The sheet's play surface: their own hit points, slots and
          conditions, written to the same roster the battle reads. */}
      {/*
        §142: the sheet itself, which this screen promised in its own
        subtitle and did not have. A player at a table looks things up -
        what a skill adds, which spells are left, what a class feature
        does - and every one of those was a tab away on the screen whose
        whole job is being the hand they are holding.

        Below the play card on purpose: hit points are what you touch, the
        sheet is what you read. Most-used first.

        It is also where the DM's check-call lands (§141), which is what
        made this a defect rather than a gap - the call reached the seat
        and had nothing to light up.

        No `onBuildChange`: at a relayed table this is the host's copy of
        the character (§96), so the name reads rather than types.
      */}
      {/*
        §143: a called save is the one thing on this screen a player rolls.
        Not a breach of §92 but an instance of it - the seat says what it
        rolled and the DM's screen decides what it means, which is exactly
        the shape of a plan. A *check* has no button here on purpose:
        nothing is resolved, so the answer is a hand in the room.
      */}
      {answer?.ask === 'save' && onAnswer && (
        <div className="seat-save">
          <b>
            {answer.name} save{answer.dc ? ` vs ${answer.dc}` : ''}
          </b>
          {rolled === null ? (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                const roll = rollD20(
                  answer.mine,
                  answer.ability === 'str' && isRaging(ctx, entry.play) ? 'advantage' : 'normal',
                  defaultRng,
                );
                setRolled(roll.total);
                noteDice(undefined, `${answer.name} save`, roll);
                showDice();
                onAnswer(entry.id, roll.total);
              }}
            >
              Roll {signed(answer.mine)}
            </button>
          ) : (
            <span className="detail">
              You rolled <b>{rolled}</b>
              {answer.dc !== undefined && (rolled >= answer.dc ? ' — passed' : ' — failed')}
            </span>
          )}
        </div>
      )}

      <section
        id="seat-sheet"
        aria-label="Character sheet"
        className={`seat-sheet${sheetOpen ? ' is-open' : ''}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape') closeSheet();
        }}
      >
        <header className="seat-sheet-toggle seat-sheet-head">
          <strong>{name}</strong>
          <button ref={sheetClose} className="btn btn-sm" type="button" onClick={closeSheet}>Close sheet</button>
        </header>
      {ctx.build.ruleset === '2024' && landDruidLevel(ctx.slices, '2024') > 0 && (
        <p className="hint">
          Circle land: {landName(land2024Of(entry.play.landCircle))}
          {landDruidLevel(ctx.slices, '2024') >= 10 && (
            <> · {LAND_RESISTANCE[land2024Of(entry.play.landCircle)]} resistance</>
          )}
          . The DM can choose a land when you take a long rest.
        </p>
      )}
      <PlayCard
        ctx={ctx}
        play={entry.play}
        onPlayChange={mark}
        // §186: in a fight the turn is the DM's to give back.
        spendOnly={running && !!me}
      />

      <ScreenSheet
        ctx={ctx}
        play={entry.play}
        called={answer}
        onPlayChange={mark}
        spendOnly={running && !!me}
      />

      </section>

      {relay && wakeLockSupported() && (
        <label className="hint seat-wake">
          <input
            type="checkbox"
            checked={keepAwake}
            onChange={(e) => {
              setKeepAwake(e.target.checked);
              write(WAKE_KEY, e.target.checked ? '1' : '0');
            }}
          />{' '}
          Keep this screen awake while seated{keepAwake && awake ? ' — on' : ''}
        </label>
      )}

      <p className="hint seat-leave">
        <button className="btn btn-sm" onClick={() => onSeatChange(null)}>
          Leave the seat
        </button>{' '}
        The character stays; only the chair empties.
      </p>
    </div>
  );
}
