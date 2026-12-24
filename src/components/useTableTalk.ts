import { useCallback, useEffect, useRef, useState } from 'react';
import { createAmbience, readSoundPrefs, writeSoundPrefs } from '../ambience';
import type { Ambience, Mood } from '../ambience';
import { defaultRng } from '../engine/dice';
import type { Square } from '../encounter';
import type { PlayersBoard } from '../playersView';
import { newId } from '../storage';
import {
  NAME_LIMIT,
  PING_MS,
  addLines,
  hostAnswer,
  isAsk,
  knownSquare,
  makeLimiter,
  makeRoll,
  openLines,
  rollLine,
  showsLine,
  tidy,
} from '../tableTalk';
import type { ChatLine, Talk, TableRoll } from '../tableTalk';
import type { MapPing } from './mapContract';

/** How long a seat waits for the DM's device before saying so. */
const PATIENCE_MS = 5000;
const NOTICE_MS = 4500;

interface State {
  lines: ChatLine[];
  pings: MapPing[];
  mood: Mood;
  lastRoll: TableRoll | null;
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
      commit(() => ({ lastRoll: roll }));
      showLine(rollLine(roll, at));
    },
    [commit, showLine],
  );

  const show = useCallback(
    (talk: Talk) => {
      if (talk.t === 'ping') showPing({ id: talk.id, at: talk.at, by: talk.by });
      else if (talk.t === 'line') showLine(talk.line);
      else if (talk.t === 'roll') showRoll(talk.roll, talk.at);
      else if (talk.t === 'table') {
        commit((now) => ({ mood: talk.mood, lines: addLines(now.lines, talk.lines) }));
      }
    },
    [commit, showLine, showPing, showRoll],
  );

  // ----------------------------------------------------------------- the wire

  const receive = useCallback(
    (talk: Talk) => {
      const { side, me, say, board, nameOf } = world.current;
      if (side === 'dm') {
        // The DM's device answers questions and takes nobody's word for news.
        if (!isAsk(talk)) return;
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
    [commit, show, warn],
  );

  /** Tell a newcomer what the table already knows. DM's side only. */
  const greet = useCallback(() => {
    const { side, say } = world.current;
    if (side !== 'dm') return;
    say({ t: 'table', mood: held.current.mood, lines: openLines(held.current.lines) });
  }, []);

  /** Another room: nothing said in the last one belongs here. */
  const reset = useCallback(() => {
    commit((now) => ({ ...EMPTY, mood: world.current.side === 'dm' ? now.mood : 'none' }));
  }, [commit]);

  // -------------------------------------------------------- what is done here

  const ask = useCallback(
    (talk: Talk) => {
      clearTimeout(waiting.current);
      commit(() => ({ note: null }));
      waiting.current = later(PATIENCE_MS, () =>
        warn('No answer from the DM. Their battle screen has to be open.'),
      );
      world.current.say(talk);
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

  const chat = useCallback(
    (text: string, whisper?: { to: string; name: string }) => {
      const clean = tidy(text);
      if (!clean) return;
      const { side, me, say } = world.current;
      if (side === 'seat') {
        if (me) ask({ t: 'ask-chat', from: me, text: clean, ...(whisper ? { whisper: true } : {}) });
        return;
      }
      const line: ChatLine = {
        id: newId(),
        at: Date.now(),
        from: null,
        by: 'DM',
        text: clean,
        ...(whisper ? { to: whisper.to, toName: whisper.name.slice(0, NAME_LIMIT) } : {}),
      };
      showLine(line);
      say({ t: 'line', line });
    },
    [ask, showLine],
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
    reset,
    ping,
    chat,
    throwDice,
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
