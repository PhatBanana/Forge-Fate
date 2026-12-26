import { SMITE_COST } from '../smiteCost';
import type { SmiteDeed } from '../smiteCost';
import { useEffect, useRef } from 'react';
import { SeatSpells } from './SeatSpells';
import type { SeatTurnHand } from './useSeatTurn';
import type { AttackOption, CastWay, DeedOption, ItemOption, SpellOption, Told } from '../seatTurn';

const wayName = ({ slot, level }: CastWay) => 
  slot === 'free' ? `No slot, level ${level}` : slot === 'pact' ? `Pact slot, level ${level}` : `Level ${level} slot`;

/** §186: added to a hit already made, so offered ahead of the next thing. */
const ADDED = new Set<DeedOption['id']>(['smite', 'smite-prone', 'drain', 'push-hit', 'topple', 'cleave', 'horde', 'through', 'psi', 'psi-crit', 'reel', 'fell', 'repel', 'hadar', ...(Object.keys(SMITE_COST) as SmiteDeed[])]);

/** What the free ones cost, when it is not feet. */
const costs: Partial<Record<DeedOption['id'], string>> = {
  release: 'costs nothing',
  'push-hit': 'costs nothing',
  topple: 'costs nothing',
  cleave: 'costs nothing',
  horde: 'costs nothing',
  through: 'costs nothing',
  reckoning: 'takes a Reckoning',
  reel: 'costs nothing',
  fell: 'once a fight',
  repel: 'costs nothing',
  hadar: 'once a turn',
  'shove-mind': 'takes a psi die',
  'pull-mind': 'takes a psi die',
  'hold-mind': 'takes a psi die',
  'blood-price': 'takes hit points',
  catch: 'takes a second Reckoning',
  sanctuary: 'takes a Wild Shape',
  psi: 'takes a psi die',
  'psi-crit': 'takes three psi dice',
  smite: 'takes a pact slot',
  'smite-prone': 'takes a pact slot',
  drain: 'takes a Hit Die',
  'haste-attack': 'takes the action Haste gives',
  'haste-dash': 'takes the action Haste gives',
  'haste-disengage': 'takes the action Haste gives',
  'haste-hide': 'takes the action Haste gives',
  ...SMITE_COST,
};
/** §244: a quarry is free once the last one is dead, and the bonus action until then. */
const costOf = ({ id, bonus }: DeedOption) => (id === 'quarry' && !bonus ? 'costs nothing' : costs[id]);

/**
 * §173: what a player can do with their turn besides walk.
 *
 * Two taps, as for a step: one to choose and one to go. The board above lights
 * whoever the thing in hand can reach, and the list here names them, for a
 * thumb, a keyboard and a screen reader alike.
 */
/** §237: what is worse about aiming this at them than at somebody in reach. */
function howFar({ thrown, far, crowded }: AttackOption, id: string) {
  const long = far?.includes(id);
  const flung = thrown?.includes(id);
  const said = [flung && 'thrown', long && 'long range', (long || (flung && crowded)) && 'disadvantage'].filter(Boolean);
  return said.length ? <>{' '}<small>{said.join(', ')}</small></> : null;
}

export function SeatTurn({
  hand,
  told,
  busy,
  names,
  inside = [],
  onAimAt,
  feet,
}: {
  hand: SeatTurnHand;
  told: Told | null;
  /** Nothing may be asked: an ask is out already, or the line is down. */
  busy: boolean;
  /** What each token is called, by id. */
  names: Record<string, string>;
  /** §176: who is standing in the ground a spell has been put on. */
  inside?: string[];
  /** Put it where this one is, or point it at them. */
  onAimAt?: (id: string) => void;
  /** Movement left, when it is known. */
  feet?: number;
}) {
  const { turn, attack, option, spell, deed, item, way, limit, each, picks, ending, area, placed, wants } = hand;
  /* §186: the button that was pressed goes when the next question comes up, and
     a keyboard left on nothing starts again from the top of the page. */
  const box = useRef<HTMLElement>(null);
  const asked = ending ? 'end' : (option?.id ?? '');
  const was = useRef(asked);
  useEffect(() => {
    if (was.current === asked) return;
    was.current = asked;
    if (document.activeElement && document.activeElement !== document.body) return;
    const next = box.current?.querySelector<HTMLElement>('.seat-turn-list button:enabled, .seat-turn-go button:enabled');
    (next ?? box.current)?.focus({ preventScroll: true });
  }, [asked]);
  // The board's names have a friend's hit points after them.
  const called = (ids: string[]) => [...new Set(ids)].map((id) => names[id]?.split(' — ')[0] ?? 'them').join(', ');
  const outcome = told && (
    <ul className="seat-told" role="log" aria-label="What happened">
      {told.lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
  if (!turn) return outcome;

  const go = (
    <button className="btn btn-primary" disabled={busy || !hand.ready} onClick={hand.act}>
      {ending
        ? 'End my turn'
        : `${deed ? '' : item ? 'Use ' : spell ? 'Cast ' : 'Attack with '}${option?.label}${picks.length ? `: ${called(picks)}` : ''}`}
    </button>
  );
  const back = (
    <button className="btn" onClick={() => hand.arm(null)}>
      Never mind
    </button>
  );

  if (ending) {
    return (
      <section ref={box} tabIndex={-1} className="seat-turn" aria-label="Your turn">
        {outcome}
        <p className="seat-turn-ask">End your turn?</p>
        <div className="seat-turn-go">
          {go}
          {back}
        </div>
      </section>
    );
  }

  if (option) {
    const spareLimit = spell?.guardians ? Infinity : way?.sculpt ?? 0;
    const canSpare = spell?.guardians ? spell.targets : inside.filter((id) => id !== turn.combatantId);
    return (
      <section ref={box} tabIndex={-1} className="seat-turn" aria-label="Your turn">
        <p className="seat-turn-ask">
          <b>{option.label}</b> —{' '}
          {area
            ? wants === 'spot' && !placed
              ? `where?${deed && costOf(deed) ? ` It ${costOf(deed)}${deed.bonus ? '' : ' and your action'}.` : ''}`
              : wants === 'way' && !placed
                ? 'which way?'
                : spell?.guardians ? 'choose who is unaffected.' : inside.length
                  ? `on ${called(inside)}.`
                  : 'on nobody you can see.'
            : deed && !deed.targets
            ? costOf(deed) ? `${costOf(deed)}${deed.bonus ? ' and your bonus action' : ''}.` : deed.free ? 'takes movement only.' : `takes your ${deed.bonus ? 'bonus action' : 'action'}.`
            : each
            ? `aim all ${limit}. ${picks.length} aimed.`
            : spell?.told
            ? `${hand.targets.length ? 'say who it is for, if anybody. The' : 'the'} DM settles what it does.`
            : limit > 1
              ? `up to ${limit}${spell?.near ? `, the others within ${spell.near} feet of the first` : ''}. ${picks.length} chosen.`
              : item ? 'who drinks it?' : 'who at?'}
          {(attack ?? spell)?.crowded && !attack?.thrown && ' An enemy beside you puts it at disadvantage.'}
        </p>
        {spell && spell.ways.length > 1 && (
          <select
            aria-label="Which slot"
            value={String(way?.slot)}
            onChange={(e) =>
              hand.arm({
                kind: 'cast',
                id: spell.id,
                slot: spell.ways.find((w) => String(w.slot) === e.target.value)!.slot,
              })
            }
          >
            {spell.ways.map((w) => (
              <option key={w.slot} value={String(w.slot)}>
                {wayName(w)}
              </option>
            ))}
          </select>
        )}
        {attack?.cunning && (
          <p className="seat-turn-ask">
            Give up Sneak Attack dice, {attack.cunning.most > 1 ? `up to ${attack.cunning.most} of these` : 'one of these'}
          </p>
        )}
        {attack?.cunning && (
          <div className="seat-turn-list" role="group" aria-label="Cunning Strike">
            {attack.cunning.trades.map(({ id, name, cost }) => (
              <button
                key={id}
                className={`btn${hand.cunning.includes(id) ? ' is-on' : ''}`}
                aria-pressed={hand.cunning.includes(id)}
                disabled={busy}
                onClick={() => hand.trade(id)}
              >
                {name}{' '}
                <small>{cost}d6</small>
              </button>
            ))}
          </div>
        )}
        {/* The row scrolls on a phone, so what it is about sits above it. */}
        {spell?.choices && <p className="seat-turn-ask">{spell.id === 'hex' ? 'Disadvantage on checks of' : 'It leaves them'}</p>}
        {spell?.choices && (
          <div className="seat-turn-list" role="group" aria-label="What it does">
            {spell.choices.map(({ id, label }) => (
              <button
                key={id}
                className={`btn${hand.choice === id ? ' is-on' : ''}`}
                aria-pressed={hand.choice === id}
                disabled={busy}
                onClick={() => hand.choose(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {area && wants && !area.empty && onAimAt && (
          <div className="seat-turn-list" role="group" aria-label={wants === 'way' ? 'Point it at' : 'Put it on'}>
            {Object.keys(names).filter((id) => wants === 'spot' || id !== turn.combatantId).map((id) => (
              <button key={id} className="btn" disabled={busy} onClick={() => onAimAt(id)}>
                {called([id])}
              </button>
            ))}
          </div>
        )}
        <div className="seat-turn-list" role="group" aria-label="Targets">
          {hand.targets.map((id) => {
            const times = picks.filter((x) => x === id).length;
            return (
              <button
                key={id}
                className={`btn${times ? ' is-on' : ''}`}
                aria-pressed={times > 0}
                disabled={busy}
                onClick={() => hand.pick(id)}
              >
                {names[id] ?? 'Somebody'}
                {attack && howFar(attack, id)}
                {each && times > 0 ? ` ×${times}` : ''}
              </button>
            );
          })}
        </div>
        {placed && spareLimit > 0 && canSpare.length > 0 && (
          <div className="seat-turn-list" role="group" aria-label="Creatures to spare">
            <b>{spell?.guardians ? 'Spare creatures' : `Sculpt Spells · spare up to ${spareLimit}`}</b>
            {canSpare.map((id) => (
              <button
                key={id} className="btn" aria-pressed={hand.spared.includes(id)}
                disabled={busy || (!hand.spared.includes(id) && hand.spared.length >= spareLimit)}
                onClick={() => hand.spare(id, spareLimit)}
              >{called([id])}</button>
            ))}
          </div>
        )}
        <div className="seat-turn-go">
          {go}
          {back}
        </div>
      </section>
    );
  }

  const choice = (one: AttackOption | SpellOption | DeedOption | ItemOption, note: string, take: () => void) => {
    const nobody = !('area' in one) && !('told' in one) && one.targets?.length === 0;
    return (
      <button key={`${one.id}${one.bonus ?? ''}`} className="btn" disabled={busy || nobody} onClick={take}>
        {one.label}
        <small>{[note, 'finish' in one && one.finish && 'finish it', 'told' in one && 'DM settles it', one.bonus && 'bonus action', 'crowded' in one && one.crowded && 'enemy beside you', nobody && 'nobody in reach'].filter(Boolean).join(' · ')}</small>
      </button>
    );
  };
  const offer = (one: DeedOption) =>
    choice(one, costOf(one) ?? (one.free ? 'movement' : ''), () =>
      hand.arm({ kind: 'deed', id: one.id, ...(one.bonus ? { bonus: true } : {}) }),
    );
  const added = turn.deeds.filter((one) => ADDED.has(one.id));
  const others = turn.deeds.filter((one) => !ADDED.has(one.id));
  return (
    <section ref={box} tabIndex={-1} className="seat-turn" aria-label="Your turn">
      {outcome}
      <div className="seat-turn-top">
      <p className="seat-turn-ask">
        {turn.held
          ? `${turn.held}: you cannot act.`
          : `Action ${
              turn.left.action ? 'ready' : turn.swings ? `spent, ${turn.swings} more attack${turn.swings > 1 ? 's' : ''}` : 'spent'
            } · bonus action ${turn.left.bonus ? 'ready' : 'spent'}`}
        {!turn.held && feet !== undefined && ` · ${feet} ft left`}
      </p>
      <button className="btn seat-turn-end" disabled={busy} onClick={() => hand.arm({ kind: 'end' })}>
        End turn
      </button>
      </div>
      {added.length > 0 && (
        <div className="seat-turn-list seat-turn-hit" role="group" aria-label="You hit">
          <b>You hit</b>
          {added.map(offer)}
        </div>
      )}
      {turn.attacks.length > 0 && (
        <div className="seat-turn-list" role="group" aria-label="Attacks">
          {turn.attacks.map((one) => choice(one, '', () => hand.arm({ kind: 'attack', id: one.id })))}
        </div>
      )}
      {turn.spells.length > 0 && (
        <SeatSpells
          turn={turn}
          chip={(one, note) => choice(one, note, () => hand.arm({ kind: 'cast', id: one.id, slot: one.ways[0].slot }))}
        />
      )}
      {others.length > 0 && (
        <div className="seat-turn-list" role="group" aria-label="Other actions">
          {others.map(offer)}
        </div>
      )}
      {turn.items.length > 0 && (
        <div className="seat-turn-list" role="group" aria-label="Potions">
          {turn.items.map((one) =>
            choice(one, one.count > 1 ? `${one.count} left` : '', () => hand.arm({ kind: 'item', id: one.id })),
          )}
        </div>
      )}
      {turn.spells.filter((s) => s.finish).map((s) => (
        <p key={s.id} className="hint">
          {s.label} is only half cast. Finish it with your action this turn, at no further cost, or it is lost.
        </p>
      ))}
      {[...new Set(turn.blocked?.map((b) => b.why))].map((why) => (
        <p key={why} className="hint">
          {turn.blocked!.filter((b) => b.why === why).map((b) => b.label).join(', ')}: {why}.
        </p>
      ))}
    </section>
  );
}
