import { useCallback, useEffect, useRef, useState } from 'react';
import { createAmbience, readSoundPrefs, writeSoundPrefs } from '../ambience';
import type { Ambience, Mood } from '../ambience';
import { defaultRng } from '../engine/dice';
import type { Square } from '../encounter';
import type { PlayersBoard } from '../playersView';
import { read, write } from '../persist';
import { newId } from '../storage';
import {
  NAME_LIMIT,
  PING_MS,
  addLines,
  asThrow,
  hostAnswer,
  isAsk,
  knownSquare,
  isTalk,
  makeLimiter,
  makeRoll,
  openLines,
  openThrow,
  rollLine,
  showsLine,
  tidy,
  trimmed,
} from '../tableTalk';
import type { ChatLine, ShownRoll, Talk, TableRoll, Throw, ThrowPart } from '../tableTalk';
import { makeSealer } from '../whisper';
import type { Sealed } from '../whisper';
import type { MapPing } from './mapContract';

/** How long a seat waits for the DM's device before saying so. */
const PATIENCE_MS = 5000;
const NOTICE_MS = 4500;
/** §181: sealed frames a DM's device will open in ten seconds. */
const MOST_SEALED = 40;
/** §226: whether this screen throws dice for attacks, saves and sheets. */
const FIGHT_DICE = 'dnd-forge:fight-dice:v1';

interface State {
  lines: ChatLine[];
  pings: MapPing[];
  mood: Mood;
  lastRoll: Throw | null;
  notice: ChatLine | null;
  note: string | null;
  unread: number;
}

const EMPTY: State = {
  lines: [],
  pings: [],
  mood: 'none',
  lastRoll: null,
  notice: null,
  note: null,
  unread: 0,
};

/**
 * §172: the table's talk on this device.
 *
 * The DM's side is the host: it answers questions, keeps the history and says
 * what happened. A seat's side only asks and listens. Which one this device is
 * follows the screen, the same way the session's role does.
 */
export function useTableTalk(options: {
  side: 'dm' | 'seat' | null;
  /** This device's chair, on a seat. */
  me: string | null;
  say: (talk: Talk) => void;
  /** The party's map as last worked out, DM's side only. */
  board: () => PlayersBoard | null;
  nameOf: (rosterId: string) => string | null;
  /** §181: a DM's page this seat has not met before, a reloaded one included. */
  onNewDm?: () => void;
}) {
  const world = useRef(options);
  world.current = options;

  const [state, setState] = useState<State>(EMPTY);
  // The truth, readable from the wire's callbacks between renders.
  const held = useRef(state);
  const commit = useCallback((change: (now: State) => Partial<State>) => {
    held.current = { ...held.current, ...change(held.current) };
    setState(held.current);
  }, []);

  const limiter = useRef(makeLimiter());
  /** Whether the chat log is on screen just now. */
  const reading = useRef(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = useCallback((ms: number, work: () => void) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      work();
    }, ms);
    timers.current.add(timer);
    return timer;
  }, []);
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);

  const warn = useCallback(
    (note: string) => {
      commit(() => ({ note }));
      later(PATIENCE_MS, () => commit((now) => (now.note === note ? { note: null } : {})));
    },
    [commit, later],
  );

  // ------------------------------------------------------------ what happened

  const showPing = useCallback(
    (ping: MapPing) => {
      commit((now) => ({ pings: [...now.pings, ping].slice(-12) }));
      later(PING_MS, () => commit((now) => ({ pings: now.pings.filter((p) => p.id !== ping.id) })));
    },
    [commit, later],
  );

  const showLine = useCallback(
    (line: ChatLine) => {
      const { side, me } = world.current;
      const mine = side === 'dm' ? line.from === null : line.from === me;
      const fresh = !held.current.lines.some((l) => l.id === line.id);
      const news = fresh && !mine && !!side && showsLine(line, side, me);
      // A roll announces itself with its dice. A DM reading the log needs no
      // bubble over it; a seat's chat may be scrolled away, so it gets one.
      const notice = news && !line.rolled && !(side === 'dm' && reading.current);
      commit((now) => ({
        lines: addLines(now.lines, [line]),
        ...(notice ? { notice: line } : {}),
        ...(news && !reading.current ? { unread: now.unread + 1 } : {}),
      }));
      if (notice) {
        later(NOTICE_MS, () => commit((now) => (now.notice?.id === line.id ? { notice: null } : {})));
      }
    },
    [commit, later],
  );

  const showRoll = useCallback(
    (roll: TableRoll, at: number) => {
      commit(() => ({ lastRoll: asThrow(roll) }));
      showLine(rollLine(roll, at));
    },
    [commit, showLine],
  );

  // §226: this device's own say. Off, the DM's still sends them to the rest.
  const [fightDice, setFightDice] = useState(() => read(FIGHT_DICE) !== '0');
  const wanted = useRef(fightDice);
  wanted.current = fightDice;
  /** What this seat threw itself: the DM's copy of it is no news. */
  const threw = useRef<string[]>([]);
  const showThrow = useCallback(
    (thrown: Throw) => {
      if (wanted.current) commit(() => ({ lastRoll: { ...thrown, quiet: true } }));
    },
    [commit],
  );

  const show = useCallback(
    (talk: Talk) => {
      if (talk.t === 'ping') showPing({ id: talk.id, at: talk.at, by: talk.by });
      else if (talk.t === 'line') showLine(talk.line);
      else if (talk.t === 'roll') showRoll(talk.roll, talk.at);
      else if (talk.t === 'throw') {
        if (!threw.current.includes(talk.throw.id)) showThrow(talk.throw);
      } else if (talk.t === 'table') {
        commit((now) => ({ mood: talk.mood, lines: addLines(now.lines, talk.lines) }));
      }
    },
    [commit, showLine, showPing, showRoll, showThrow],
  );

  // ------------------------------------------------------------- §181: whispers

  const [sealer] = useState(() => makeSealer());
  /** The DM's public key on a seat; on the DM's side, each chair's. */
  const dmKey = useRef<string | null>(null);
  const chairs = useRef(new Map<string, string>());
  // One at a time and in order: sealing takes a moment, and a different one.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback((work: () => Promise<void>) => {
    line.current = line.current.then(work).catch(() => undefined);
  }, []);

  /** Tell the table this page's key. A seat answers the DM's with its own. */
  const introduce = useCallback(() => {
    void sealer.key().then((key) => {
      const { side, me, say } = world.current;
      if (key && (side === 'dm' || (side === 'seat' && me))) {
        say({ t: 'key', from: side === 'dm' ? null : me, key });
      }
    });
  }, [sealer]);
  useEffect(() => {
    if (options.side === 'seat' && options.me) introduce();
  }, [options.side, options.me, introduce]);

  /** Seal it, send it, and only then do the rest. */
  const whisperTo = useCallback(
    (to: string, talk: Talk, then?: () => void) =>
      inTurn(async () => {
        let sealed: Sealed;
        try {
          sealed = await sealer.seal(to, talk);
        } catch {
          clearTimeout(waiting.current);
          warn('That whisper could not be sealed, so it was not sent.');
          return;
        }
        world.current.say(sealed);
        then?.();
      }),
    [inTurn, sealer, warn],
  );

  // ----------------------------------------------------------------- the wire

  const receive = useCallback(
    (talk: Talk) => {
      const { side, me, say, board, nameOf } = world.current;
      if (talk.t === 'key') {
        if (side === 'dm' && talk.from !== null && nameOf(talk.from) !== null) {
          // A device sits in one chair: moving leaves the last one's behind.
          for (const [id, key] of chairs.current) if (key === talk.key) chairs.current.delete(id);
          chairs.current.set(talk.from, talk.key);
        } else if (side === 'seat' && talk.from === null) {
          const met = dmKey.current === talk.key;
          dmKey.current = talk.key;
          introduce();
          if (!met) world.current.onNewDm?.();
        }
        return;
      }
      if (talk.t === 'sealed') {
        if (side === 'dm' && limiter.current('sealed', Date.now(), MOST_SEALED) !== 'ok') return;
        if (side === 'seat' && talk.key !== dmKey.current) return;
        inTurn(async () => {
          const words = await sealer.open(talk);
          if (isTalk(words)) unsealed.current(words, talk.key);
        });
        return;
      }
      if (side === 'dm') {
        // The DM's device answers questions and takes nobody's word for news.
        if (!isAsk(talk)) return;
        if (talk.t === 'ask-chat' && talk.whisper) {
          // An older copy of the app, whispering in the clear.
          say({ t: 'no', to: talk.from, why: 'That was not private. Reload this page to whisper.' });
          return;
        }
        const answer = hostAnswer(talk, {
          nameOf,
          board,
          rng: defaultRng,
          now: Date.now(),
          id: newId,
          limiter: limiter.current,
        });
        if (!answer) return;
        say(answer);
        show(answer);
      } else if (side === 'seat') {
        if (isAsk(talk)) return; // Another seat's question.
        const answered =
          (talk.t === 'no' && talk.to === me) ||
          (talk.t === 'ping' && talk.from === me) ||
          (talk.t === 'line' && talk.line.from === me) ||
          (talk.t === 'roll' && talk.roll.from === me);
        if (answered) {
          clearTimeout(waiting.current);
          commit(() => ({ note: null }));
        }
        if (talk.t === 'no') {
          if (talk.to === me) warn(talk.why);
          return;
        }
        show(talk);
      }
    },
    [commit, inTurn, introduce, sealer, show, warn],
  );

  /** What was in the box: a seat's question, or the DM's answer to one. */
  const unsealed = useRef<(talk: Talk, key: string) => void>(() => undefined);
  unsealed.current = (talk, key) => {
    const { side, board, nameOf } = world.current;
    if (side === 'seat') {
      if (talk.t === 'line' || talk.t === 'no') receive(talk);
      return;
    }
    if (side !== 'dm' || talk.t !== 'ask-chat' || !talk.whisper) return;
    const answer = hostAnswer(talk, {
      nameOf,
      board,
      rng: defaultRng,
      now: Date.now(),
      id: newId,
      limiter: limiter.current,
    });
    // Back to the device that asked, whichever chair it says it is in.
    if (answer) {
      show(answer);
      whisperTo(key, answer);
    }
  };

  /** Tell a newcomer what the table already knows. DM's side only. */
  const greet = useCallback(() => {
    const { side, say } = world.current;
    if (side !== 'dm') return;
    say({ t: 'table', mood: held.current.mood, lines: openLines(held.current.lines) });
    introduce();
  }, [introduce]);

  /** Another room: nothing said in the last one belongs here. */
  const reset = useCallback(() => {
    dmKey.current = null;
    chairs.current.clear();
    commit((now) => ({ ...EMPTY, mood: world.current.side === 'dm' ? now.mood : 'none' }));
  }, [commit]);

  // -------------------------------------------------------- what is done here

  const ask = useCallback(
    (talk: Talk, send: (talk: Talk) => void = world.current.say) => {
      clearTimeout(waiting.current);
      commit(() => ({ note: null }));
      waiting.current = later(PATIENCE_MS, () =>
        warn('No answer from the DM. Their battle screen has to be open.'),
      );
      send(talk);
    },
    [commit, later, warn],
  );

  const ping = useCallback(
    (at: Square) => {
      const { side, me, board, say } = world.current;
      if (side === 'seat') {
        if (me) ask({ t: 'ask-ping', from: me, at: { x: at.x, y: at.y } });
        return;
      }
      const talk = {
        t: 'ping' as const,
        id: newId(),
        from: null,
        by: 'DM',
        at: { x: at.x, y: at.y },
      };
      showPing({ id: talk.id, at: talk.at, by: talk.by });
      const party = board();
      if (!party) return; // Nobody is watching.
      // Pointing at ground the party has not found would show it to them.
      if (knownSquare(party, at)) say(talk);
      else warn('Only you see that: the party has not found that ground.');
    },
    [ask, showPing, warn],
  );

  /** False when it was not sent, so the words can stay where they were typed. */
  const chat = useCallback(
    (text: string, whisper?: { to: string; name: string }): boolean => {
      const clean = tidy(text);
      if (!clean) return false;
      const { side, me, say } = world.current;
      const key = whisper && (side === 'dm' ? chairs.current.get(whisper.to) : dmKey.current);
      if (whisper && !key) {
        warn(
          !globalThis.crypto?.subtle
            ? 'Not sent: a whisper needs a page opened over https.'
            : side === 'dm'
              ? `Not sent: no private line to ${whisper.name} yet. Their page may need a reload.`
              : 'Not sent: no private line to the DM yet. Their battle screen has to be open.',
        );
        return false;
      }
      if (side === 'seat') {
        if (!me) return false;
        if (key) {
          ask({ t: 'ask-chat', from: me, text: clean, whisper: true }, (talk) => whisperTo(key, talk));
        } else ask({ t: 'ask-chat', from: me, text: clean });
        return true;
      }
      const line: ChatLine = {
        id: newId(),
        at: Date.now(),
        from: null,
        by: 'DM',
        text: clean,
        ...(whisper ? { to: whisper.to, toName: whisper.name.slice(0, NAME_LIMIT) } : {}),
      };
      if (key) whisperTo(key, { t: 'line', line }, () => showLine(line));
      else {
        showLine(line);
        say({ t: 'line', line });
      }
      return true;
    },
    [ask, showLine, warn, whisperTo],
  );

  /** §228: a line in the DM's own log, never sent. */
  const jot = useCallback(
    (text: string) => showLine({ id: newId(), at: Date.now(), from: null, by: 'DM', text, secret: true }),
    [showLine],
  );

  const throwDice = useCallback(
    (dice: { count: number; sides: number; modifier: number }, secret = false) => {
      const { side, me, say } = world.current;
      if (side === 'seat') {
        if (me) ask({ t: 'ask-roll', from: me, ...dice });
        return;
      }
      const roll = makeRoll({ from: null, by: 'DM' }, dice, defaultRng, newId());
      const at = Date.now();
      // A secret roll stays on this device: it is never sent.
      if (secret) showRoll({ ...roll, secret: true }, at);
      else {
        showRoll(roll, at);
        say({ t: 'roll', roll, at });
      }
    },
    [ask, showRoll],
  );

  /** §226: the dice of a change to the fight. A monster's stay on this screen. */
  const throwFight = useCallback(
    (parts: ThrowPart[]) => {
      const { side, say } = world.current;
      if (side !== 'dm' || !parts.length) return;
      const thrown = { id: newId(), parts };
      showThrow(thrown);
      const open = openThrow(thrown);
      if (open) say({ t: 'throw', throw: { ...open, parts: trimmed(open.parts) } });
    },
    [showThrow],
  );

  /** §226: a player's own roll: here at once, and on everybody else's screen. */
  const showMine = useCallback(
    (by: string, rolls: ShownRoll[]) => {
      const { side, me, say } = world.current;
      if (side !== 'seat' || !me || !rolls.length) return;
      const parts = trimmed(rolls.map(({ what, dice, total }) => ({ what, dice, total })));
      const id = newId();
      threw.current = [...threw.current, id].slice(-20);
      showThrow({ id, parts: parts.map((p) => ({ from: me, by, ...p })) });
      say({ t: 'ask-show', from: me, id, parts });
    },
    [showThrow],
  );

  const chooseFightDice = useCallback(
    (on: boolean) => {
      setFightDice(on);
      write(FIGHT_DICE, on ? '1' : '0');
    },
    [],
  );

  const setMood = useCallback(
    (mood: Mood) => {
      if (world.current.side !== 'dm') return;
      commit(() => ({ mood }));
      world.current.say({ t: 'table', mood, lines: [] });
    },
    [commit],
  );

  const setReading = useCallback(
    (open: boolean) => {
      reading.current = open;
      if (open) commit((now) => (now.unread ? { unread: 0 } : {}));
    },
    [commit],
  );
  const dismissRoll = useCallback(() => commit(() => ({ lastRoll: null })), [commit]);

  const sound = useSound(options.side ? state.mood : 'none');

  return {
    ...state,
    side: options.side ?? 'seat',
    me: options.me,
    receive,
    greet,
    introduce,
    reset,
    ping,
    chat,
    jot,
    throwDice,
    throwFight,
    showMine,
    fightDice,
    setFightDice: chooseFightDice,
    setMood,
    setReading,
    dismissRoll,
    sound,
  };
}

export type TableTalkHandle = ReturnType<typeof useTableTalk>;

/**
 * This device's own say over the noise: off until somebody presses the button,
 * and started from that press, because a browser will not play otherwise.
 */
function useSound(mood: Mood) {
  const [prefs, setPrefs] = useState(readSoundPrefs);
  const engine = useRef<Ambience | null>(null);
  const moodNow = useRef(mood);
  moodNow.current = mood;
  const prefsNow = useRef(prefs);
  prefsNow.current = prefs;

  const start = useCallback(() => {
    if (engine.current) return;
    engine.current = createAmbience(prefsNow.current.volume);
    engine.current?.play(moodNow.current);
  }, []);

  useEffect(() => {
    engine.current?.play(mood);
  }, [mood]);

  // Remembered as on from last time: the first touch of the page starts it.
  useEffect(() => {
    if (!prefs.on || engine.current) return;
    const wake = () => start();
    window.addEventListener('pointerup', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
    return () => {
      window.removeEventListener('pointerup', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [prefs.on, start]);

  useEffect(
    () => () => {
      engine.current?.close();
      engine.current = null;
    },
    [],
  );

  const keep = (next: typeof prefs) => {
    prefsNow.current = next;
    setPrefs(next);
    writeSoundPrefs(next);
  };

  return {
    ...prefs,
    setOn: (on: boolean) => {
      keep({ ...prefsNow.current, on });
      if (on) start();
      else {
        engine.current?.close();
        engine.current = null;
      }
    },
    setVolume: (volume: number) => {
      keep({ ...prefsNow.current, volume });
      engine.current?.volume(volume);
    },
  };
}
