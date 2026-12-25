import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MOODS, moodName } from '../ambience';
import { placeName } from '../engine/storeys';
import type { Mood } from '../ambience';
import { CHAT_LIMIT, DICE, MAX_DICE, MAX_MODIFIER, showsLine } from '../tableTalk';
import type { ChatLine, Throw, ThrowPart } from '../tableTalk';
import { clearStretch } from '../diceLanding';
import { diceOf } from '../diceThrow';
import { DiceTumble } from './DiceTumble';
import { useReducedMotion } from './useReducedMotion';
import type { TableTalkHandle } from './useTableTalk';

const RandomTables = lazy(() => import('./RandomTables').then((m) => ({ default: m.RandomTables })));

/** §181: what a whisper promises, and it keeps it or is not sent. */
const SEALED = 'Only the two of you can read it. Others can tell that a whisper was sent.';
const CARD_MS = 5000;
/** More rolls than this in one throw and the card is a list. */
const ROWS = 6;

const whole = (text: string, least: number, most: number, otherwise: number) => {
  const n = Math.round(Number(text));
  return text.trim() && Number.isFinite(n) ? Math.min(most, Math.max(least, n)) : otherwise;
};

const tag = (line: ChatLine) =>
  line.secret ? 'secret' : line.to ? (line.from === null ? `whisper to ${line.toName}` : 'whisper') : '';

/**
 * §172: chat, dice and sound, in folds, and the DM's tables (§228). The same panel on the DM's
 * screen and in a seat; what differs is who may whisper to whom, who may roll
 * in secret and who picks the mood.
 */
export function TableTalk({
  talk,
  people = [],
  linkUp = true,
}: {
  talk: TableTalkHandle;
  /** The chairs a DM may whisper to. */
  people?: { id: string; name: string }[];
  linkUp?: boolean;
}) {
  const dm = talk.side === 'dm';
  // §186: a log with nothing in it is a block of nothing on a phone.
  const [open, setOpen] = useState(() => dm || talk.lines.some((line) => showsLine(line, talk.side, talk.me)));
  const [text, setText] = useState('');
  const [to, setTo] = useState('');
  const [whisper, setWhisper] = useState(false);
  const [count, setCount] = useState('1');
  const [modifier, setModifier] = useState('');
  const [secret, setSecret] = useState(false);
  const [tables, setTables] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const lines = talk.lines.filter((line) => showsLine(line, talk.side, talk.me));
  const person = people.find((p) => p.id === to);
  // §181: whoever it was for has left. Never quietly for everybody instead.
  const gone = dm && to !== '' && !person;
  const offline = !dm && !linkUp;

  // While the log is on screen there is nothing unread.
  const { setReading } = talk;
  useEffect(() => {
    setReading(open);
    return () => setReading(false);
  }, [open, setReading]);
  const last = lines[lines.length - 1]?.id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [last, open]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || offline || gone) return;
    const sent = talk.chat(
      text,
      dm
        ? person && { to: person.id, name: person.name }
        : whisper
          ? { to: 'dm', name: 'the DM' }
          : undefined,
    );
    if (sent) setText('');
  };

  const roll = (sides: number) =>
    talk.throwDice(
      {
        count: whole(count, 1, MAX_DICE, 1),
        sides,
        modifier: whole(modifier, -MAX_MODIFIER, MAX_MODIFIER, 0),
      },
      dm && secret,
    );

  return (
    <div className="talk">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          Chat{talk.unread > 0 && !open ? <b className="talk-badge">{talk.unread}</b> : null}
        </summary>
        <div className={`talk-log${lines.length ? '' : ' is-empty'}`} ref={log} role="log" aria-live="polite" aria-label="Table chat" tabIndex={0}>
          {lines.map((line) => (
            <p key={line.id} className={line.secret ? 'is-secret' : line.to ? 'is-whisper' : ''}>
              <b>{line.by}</b>
              {tag(line) && <i> ({tag(line)})</i>} <span>{line.text}</span>
            </p>
          ))}
        </div>
        <form className="talk-say" onSubmit={send}>
          <input
            type="text"
            aria-label="Message"
            placeholder={dm && person ? `Whisper to ${person.name}…` : 'Say something…'}
            maxLength={CHAT_LIMIT}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!text.trim() || offline || gone}>
            Send
          </button>
        </form>
        {dm ? (
          <label className="talk-row">
            To
            <select aria-label="Who hears it" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Everybody</option>
              {gone && <option value={to}>Nobody: they left</option>}
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (whisper)
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="talk-row">
            <input type="checkbox" checked={whisper} onChange={(e) => setWhisper(e.target.checked)} />
            Whisper to the DM
          </label>
        )}
        {gone && <p className="hint talk-hint">They have left the table. Pick who hears it.</p>}
        {(dm ? !!person : whisper) && <p className="hint talk-hint">{SEALED}</p>}
      </details>

      <details>
        <summary>Table dice</summary>
        <div className="talk-row">
          <label>
            How many
            <input
              type="number"
              inputMode="numeric"
              aria-label="How many dice"
              min={1}
              max={MAX_DICE}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              onBlur={() => setCount(String(whole(count, 1, MAX_DICE, 1)))}
            />
          </label>
          <label>
            Add
            <input
              type="number"
              aria-label="Modifier"
              placeholder="0"
              min={-MAX_MODIFIER}
              max={MAX_MODIFIER}
              value={modifier}
              onChange={(e) => setModifier(e.target.value)}
            />
          </label>
        </div>
        <div className="talk-pips" role="group" aria-label="Roll the dice">
          {DICE.map((sides) => (
            <button
              key={sides}
              type="button"
              className="btn btn-sm"
              aria-label={`Roll d${sides}`}
              disabled={offline}
              onClick={() => roll(sides)}
            >
              d{sides}
            </button>
          ))}
        </div>
        {dm && (
          <label className="talk-row">
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
            In secret — never sent to the players
          </label>
        )}
        <label className="talk-row">
          <input type="checkbox" checked={talk.fightDice} onChange={(e) => talk.setFightDice(e.target.checked)} />
          Dice for attacks, saves and sheet rolls, on this screen
        </label>
      </details>

      {dm && (
        <details onToggle={(e) => e.currentTarget.open && setTables(true)}>
          <summary>Random tables</summary>
          {tables && (
            <Suspense fallback={<p className="hint talk-hint">Fetching them…</p>}>
              <RandomTables talk={talk} />
            </Suspense>
          )}
        </details>
      )}

      <details>
        <summary>Sound</summary>
        {dm ? (
          <label className="talk-row">
            Mood
            <select aria-label="Mood" value={talk.mood} onChange={(e) => talk.setMood(e.target.value as Mood)}>
              {MOODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="talk-row">The DM’s mood: {moodName(talk.mood)}</p>
        )}
        <div className="talk-row">
          <button
            type="button"
            className={`btn btn-sm${talk.sound.on ? ' btn-primary' : ''}`}
            aria-pressed={talk.sound.on}
            onClick={() => talk.sound.setOn(!talk.sound.on)}
          >
            {talk.sound.on ? 'Sound on' : 'Sound off'}
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={100}
            value={Math.round(talk.sound.volume * 100)}
            onChange={(e) => talk.sound.setVolume(Number(e.target.value) / 100)}
          />
        </div>
        <p className="hint talk-hint">This device only. Off until you turn it on.</p>
      </details>
    </div>
  );
}

/** §217: whether the 3D board is up and throwing them, so the card need not. */
function boardThrows(): boolean {
  const board = document.querySelector('.board3d[data-ready]');
  return !!board && !!clearStretch(board);
}

const told = ({ by, what, secret }: ThrowPart) => (
  <>
    <b>{by}</b> rolls {what}
    {secret && <i> in secret</i>}
  </>
);

/** One throw, tumbling, and then what it came to. */
function RollCard({ roll, aloud, onClose }: { roll: Throw; aloud: boolean; onClose: () => void }) {
  const still = useReducedMotion();
  const [settled, setSettled] = useState(still);
  const [onBoard] = useState(boardThrows);
  const { more } = diceOf(roll);
  const one = roll.parts.length === 1 ? roll.parts[0] : null;
  useEffect(() => {
    const land = setTimeout(() => setSettled(true), still ? 0 : 1200);
    const away = setTimeout(onClose, CARD_MS);
    return () => {
      clearTimeout(land);
      clearTimeout(away);
    };
  }, [still, onClose]);

  return (
    <div className={`talk-card${roll.quiet ? ' is-quiet' : ''}`}>
      {one && <p>{told(one)}</p>}
      {!onBoard && <DiceTumble roll={roll} still={still} />}
      {onBoard && more > 0 && <p className="talk-more">and {more} more dice</p>}
      {/* An open log says it already. */}
      {one ? (
        <p className="talk-total" role={aloud ? 'status' : undefined}>
          {settled && (
            <>
              <b>{one.total}</b>
              <span className="sr-only">
                {' '}
                rolled by {one.by}: {one.dice.map((d) => d.value).join(', ')}
              </span>
            </>
          )}
        </p>
      ) : (
        <ul className="talk-rows">
          {roll.parts.slice(0, ROWS).map((part, i) => (
            <li key={i}>
              <span>{told(part)}</span>
              <b>{settled ? part.total : '…'}</b>
            </li>
          ))}
          {roll.parts.length > ROWS && <li>and {roll.parts.length - ROWS} more rolls</li>}
        </ul>
      )}
      <button type="button" className="talk-close" aria-label="Put the dice away" onClick={onClose}>
        ×
      </button>
    </div>
  );
}

/**
 * What the table shows over whatever screen this is: the dice, a line that
 * arrived while the chat was out of sight, and a spoken word for each ping.
 */
export function TalkOverlay({ talk }: { talk: TableTalkHandle }) {
  const { lastRoll: roll, notice, pings, dismissRoll } = talk;
  const ping = pings[pings.length - 1];
  const shown = roll && (talk.side === 'dm' || !roll.parts.some((p) => p.secret)) ? roll : null;
  return (
    <div className="talk-over">
      {shown && <RollCard key={shown.id} roll={shown} aloud={!roll?.quiet && (talk.side === 'dm' || talk.unread > 0)} onClose={dismissRoll} />}
      {notice && showsLine(notice, talk.side, talk.me) && (
        // In a seat an open log reads it out itself; this is the sighted copy.
        <p
          className={`talk-bubble${notice.to ? ' is-whisper' : ''}`}
          {...(talk.side === 'dm' || talk.unread ? { role: 'status' } : { 'aria-hidden': true })}
        >
          <b>{notice.by}</b>
          {notice.to && <i> (whisper)</i>}: {notice.text}
        </p>
      )}
      {/* Over the page, not in the panel: on the DM's screen the panel is a
          shut drawer, and on a phone it is below the fold. */}
      {talk.note && (
        <p className="talk-bubble talk-note" role="status">
          {talk.note}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {ping ? `${ping.by} points at ${placeName(ping.at)}` : ''}
      </p>
    </div>
  );
}
