import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hostApply,
  isTableMessage,
  mergePortraits,
  newRoomCode,
  nothingUnsaid,
  noteUnsaid,
  pairedWires,
  publicCall,
  relayWire,
  resay,
  seatApply,
  slimRoster,
  tableSession,
  withoutNotes,
} from './sync';
import type { SessionEvents, SessionWorld, TableMessage } from './sync';
import type { Roster } from './storage';
import { fighter, rosterOf, wizard } from './test/factories';
import { hpNow } from './play';
import { deriveBuild } from './engine/character';
import type { Intent, Seat } from './seats';
import type { CheckCall } from './checkCall';
import type { PlayersView, StepAsk } from './playersView';

/**
 * §94. The protocol, without a browser in sight: the host applies
 * operations and never takes dictation about state; a seat takes the truth
 * and never applies an operation it overhears. The wires themselves are
 * checked as a pair - a message reaches the other end and never echoes.
 */

const plan = (over: Partial<Intent> = {}): Intent => ({
  id: 'i1',
  combatantId: 'cbt1',
  kind: 'dodge',
  at: 1,
  ...over,
});

/** §170: a players' view, for the tests that only care whether one was sent. */
const sharedView: PlayersView = {
  roster: rosterOf(wizard()),
  board: {
    size: 'small',
    layout: { rooms: [], corridors: [], doors: [], traps: [] },
    terrain: {},
    elevation: {},
    sprung: [],
    gloom: {},
    zones: [],
    tokens: [],
    fog: null,
    eyes: {},
    steps: null,
    moves: true,
  },
  faces: {},
};

describe('the host', () => {
  it('applies queue and withdraw as operations on its own queue', () => {
    const roster = rosterOf(fighter());
    const queued = hostApply(
      { kind: 'intent', op: 'queue', intent: { combatantId: 'cbt1', kind: 'dodge' } },
      roster,
      [],
    );
    expect(queued.plans).toHaveLength(1);
    expect(queued.roster).toBeUndefined();

    const gone = hostApply(
      { kind: 'intent', op: 'withdraw', combatantId: 'cbt1' },
      roster,
      queued.plans!,
    );
    expect(gone.plans).toEqual([]);
  });

  it('§188: makes a seat\'s mark to the character as the DM has them', () => {
    const roster = rosterOf(fighter(), wizard());
    const max = deriveBuild(roster.entries[0].build).hp.total;
    const applied = hostApply({ kind: 'mark', rosterId: 'c0', mark: { do: 'hurt', amount: 3 } }, roster, []);
    expect(hpNow(applied.roster!.entries[0].play, max)).toBe(max - 3);
    // Everyone else is untouched.
    expect(applied.roster!.entries[1].play).toBe(roster.entries[1].play);
  });

  it('§188: does not take a whole play state, and says why', () => {
    expect(hostApply({ kind: 'play', rosterId: 'c0' }, rosterOf(fighter()), [])).toEqual({ why: expect.stringMatching(/older version/) });
  });

  it('§186: asks for a save without the number, and keeps the notes at home', () => {
    expect(publicCall({ ask: 'save', ability: 'dex', dc: 15 })).toEqual({ ask: 'save', ability: 'dex' });
    expect(publicCall({ ask: 'skill', skillId: 'stealth' })).toEqual({ ask: 'skill', skillId: 'stealth' });
    expect(publicCall(null)).toBeNull();
    const sent = withoutNotes(rosterOf({ ...fighter(), notes: 'secretly the heir' }));
    expect(JSON.stringify(sent)).not.toContain('heir');
  });

  it('never takes dictation about state - it is the truth source', () => {
    const roster = rosterOf(fighter());
    const foreign = rosterOf(wizard());
    expect(hostApply({ kind: 'state', roster: foreign }, roster, [])).toEqual({});
    expect(hostApply({ kind: 'plans', plans: [plan()] }, roster, [])).toEqual({});
    expect(hostApply({ kind: 'hello' }, roster, [])).toEqual({});
  });
});

describe('a seat', () => {
  it('takes the truth and ignores overheard operations', () => {
    const roster = rosterOf(fighter());
    expect(seatApply({ kind: 'state', roster }).roster).toBe(roster);
    expect(seatApply({ kind: 'plans', plans: [plan()] }).plans).toHaveLength(1);
    expect(
      seatApply({ kind: 'intent', op: 'queue', intent: { combatantId: 'x', kind: 'dash' } }),
    ).toEqual({});
    expect(seatApply({ kind: 'hello' })).toEqual({});
  });
});

describe('the paired wires', () => {
  it('delivers to the other end and never echoes to the sender', () => {
    const [host, seat] = pairedWires();
    const heardByHost: TableMessage[] = [];
    const heardBySeat: TableMessage[] = [];
    host.onMessage((m) => heardByHost.push(m));
    seat.onMessage((m) => heardBySeat.push(m));

    seat.send({ kind: 'hello' });
    host.send({ kind: 'plans', plans: [] });

    expect(heardByHost).toEqual([{ kind: 'hello' }]);
    expect(heardBySeat).toEqual([{ kind: 'plans', plans: [] }]);

    // Unsubscribed is unsubscribed.
    const off = host.onMessage(() => {
      throw new Error('should not hear this');
    });
    off();
    seat.send({ kind: 'hello' });
    expect(heardByHost).toHaveLength(2);
  });
});

describe('the relay trimmings (§95)', () => {
  it('mints room codes long enough and free of lookalike letters', () => {
    const codes = new Set(Array.from({ length: 50 }, () => newRoomCode()));
    expect(codes.size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('sends the roster slim and lets a seat keep the faces it knew', () => {
    const roster = rosterOf(fighter(), wizard());
    const withFace: typeof roster = {
      ...roster,
      entries: roster.entries.map((entry, i) =>
        i === 0
          ? {
              ...entry,
              build: {
                ...entry.build,
                details: { ...entry.build.details, portrait: 'data:image/png;base64,xyz' },
              },
            }
          : entry,
      ),
    };
    const slim = slimRoster(withFace);
    expect(slim.entries[0].build.details.portrait).toBeUndefined();
    // The wizard's entry is untouched, not rebuilt.
    expect(slim.entries[1]).toBe(withFace.entries[1]);

    // The seat that knew the face keeps it; the one that never did shows none.
    const merged = mergePortraits(slim, withFace);
    expect(merged.entries[0].build.details.portrait).toBe('data:image/png;base64,xyz');
    expect(mergePortraits(slim, roster).entries[0].build.details.portrait).toBeUndefined();
  });
});

/**
 * §97. The dead spot: what a wire may keep to say again, and what it must
 * still drop. The pocket holds a device's own truth - its chair, its
 * marks, latest per character - and refuses every operation, which is how
 * §95's drop-not-queue decision survives the feature that softens it.
 */
describe('the unsaid pocket (§97)', () => {
  const chair = { id: 's1', rosterId: 'c0', playerName: 'Alex', claimedAt: 1 };
  const hurt = { kind: 'mark', rosterId: 'c0', mark: { do: 'hurt', amount: 3 } } as const;
  const cast = { kind: 'mark', rosterId: 'c0', mark: { do: 'change', slots: { 1: 1 }, turn: { spend: ['action'] } } } satisfies TableMessage;
  const dash = { kind: 'mark', rosterId: 'c0', mark: { do: 'change', turn: { spend: ['action'], dashes: 1 } } } satisfies TableMessage;

  it('keeps the latest sit, and every mark but for the turn it was made on', () => {
    let unsaid = nothingUnsaid();
    unsaid = noteUnsaid(unsaid, { kind: 'sit', seat: { ...chair, playerName: 'Al' } });
    unsaid = noteUnsaid(unsaid, { kind: 'sit', seat: chair });
    for (const said of [hurt, cast, dash, hurt]) unsaid = noteUnsaid(unsaid, said);

    const said = resay(unsaid);
    expect(said).toEqual([
      { kind: 'sit', seat: chair },
      hurt,
      { kind: 'mark', rosterId: 'c0', mark: { do: 'change', slots: { 1: 1 } } },
      hurt,
    ]);
  });

  it('§100: the boundary guard accepts the protocol and nothing else', () => {
    const roster = rosterOf(fighter());
    // Every word the protocol speaks.
    expect(isTableMessage({ kind: 'hello' })).toBe(true);
    expect(isTableMessage({ kind: 'state', roster })).toBe(true);
    expect(isTableMessage({ kind: 'plans', plans: [] })).toBe(true);
    expect(isTableMessage({ kind: 'seats', seats: [] })).toBe(true);
    expect(isTableMessage({ kind: 'sit', seat: chair })).toBe(true);
    expect(isTableMessage(hurt)).toBe(true);
    // §188: a called save has no skill in it, and was dropped for that.
    expect(isTableMessage({ kind: 'call', call: { ask: 'save', ability: 'dex' } })).toBe(true);
    expect(isTableMessage({ kind: 'call', call: { ask: 'skill', skillId: 'stealth' } })).toBe(true);
    expect(isTableMessage({ kind: 'call', call: { ask: 'save' } })).toBe(false);
    expect(
      isTableMessage({ kind: 'intent', op: 'queue', intent: { combatantId: 'x', kind: 'cast' } }),
    ).toBe(true);
    expect(isTableMessage({ kind: 'intent', op: 'withdraw', combatantId: 'x' })).toBe(true);
    /*
      §153: every intent kind the type declares, not a hand-kept subset.
      The guard's own copy of this list silently dropped the first new
      kinds ever added - queued on the phone, refused in transit, invisible
      to the DM - which is why it now derives from `INTENT_KINDS`.
    */
    // §162: a roll crosses only when it is one.
    expect(
      isTableMessage({ kind: 'roll', roll: { rosterId: 'c0', label: 'Stealth', total: 15, detail: 'd20: 11 +4 = 15' } }),
    ).toBe(true);
    expect(isTableMessage({ kind: 'roll', roll: { rosterId: 'c0', label: 'Stealth' } })).toBe(false);
    for (const kind of ['grapple', 'shove', 'ready', 'item']) {
      expect(
        isTableMessage({ kind: 'intent', op: 'queue', intent: { combatantId: 'x', kind } }),
        kind,
      ).toBe(true);
    }
    // And none of a stranger's.
    expect(isTableMessage(null)).toBe(false);
    expect(isTableMessage('hello')).toBe(false);
    expect(isTableMessage({ kind: 'pwn' })).toBe(false);
    expect(isTableMessage({ kind: 'state', roster: [] })).toBe(false);
    expect(isTableMessage({ ...hurt, rosterId: undefined })).toBe(false);
    expect(isTableMessage({ ...hurt, mark: { do: 'hurt', amount: -3 } })).toBe(false);
    expect(
      isTableMessage({ kind: 'intent', op: 'queue', intent: { combatantId: 'x', kind: 'pwn' } }),
    ).toBe(false);
  });

  it('refuses operations and the host\'s own words', () => {
    let unsaid = nothingUnsaid();
    unsaid = noteUnsaid(unsaid, {
      kind: 'intent',
      op: 'queue',
      intent: { combatantId: 'cbt1', kind: 'dodge' },
    });
    unsaid = noteUnsaid(unsaid, { kind: 'state', roster: rosterOf(fighter()) });
    unsaid = noteUnsaid(unsaid, { kind: 'plans', plans: [plan()] });
    unsaid = noteUnsaid(unsaid, { kind: 'hello' });
    expect(resay(unsaid)).toEqual([]);
  });
});

/**
 * The relay wire itself, over a socket the test owns: the line goes down,
 * the screen is told, the pocket fills, and the reconnect says hello
 * before it says anything held.
 */
describe('the relay wire through a dead spot (§97)', () => {
  class FakeSocket {
    static OPEN = 1;
    static instances: FakeSocket[] = [];
    url: string;
    readyState = 0;
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(url: string) {
      this.url = url;
      FakeSocket.instances.push(this);
    }
    send(data: string) {
      this.sent.push(data);
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
    open() {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    }
    drop() {
      this.readyState = 3;
      this.onclose?.();
    }
  }

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const saidBy = (socket: FakeSocket): TableMessage[] =>
    socket.sent.map((frame) => JSON.parse(frame) as TableMessage);

  it('reports the line, pockets marks in the dead spot, and re-says them after hello', () => {
    const status: boolean[] = [];
    const wire = relayWire(
      { url: 'wss://relay.example', room: 'ABCDEF' },
      () => wire.send({ kind: 'hello' }),
      (up) => status.push(up),
    );
    const first = FakeSocket.instances[0];
    first.open();
    expect(status).toEqual([true]);
    expect(saidBy(first)).toEqual([{ kind: 'hello' }]);

    first.drop();
    expect(status).toEqual([true, false]);

    // In the dead spot: marks and the chair go in the pocket, an op does not.
    const hurt = { kind: 'mark', rosterId: 'c0', mark: { do: 'hurt', amount: 3 } } as const;
    const chair = { id: 's1', rosterId: 'c0', claimedAt: 1 };
    wire.send(hurt);
    wire.send({ kind: 'sit', seat: chair });
    wire.send({ kind: 'intent', op: 'withdraw', combatantId: 'cbt1' });

    vi.advanceTimersByTime(1000);
    const second = FakeSocket.instances[1];
    expect(second).toBeDefined();
    second.open();

    // Hello first (onOpen), and then not a word until the DM's screen speaks:
    // §188, because a phone can be back before it is. Nor does another phone count.
    wire.send(hurt);
    second.onmessage?.({ data: JSON.stringify({ kind: 'hello' }) });
    expect(saidBy(second)).toEqual([{ kind: 'hello' }]);
    second.onmessage?.({ data: JSON.stringify({ kind: 'plans', plans: [] }) });
    second.onmessage?.({ data: JSON.stringify({ kind: 'seats', seats: [] }) });
    // Then the pocket, once - the op stays dropped.
    expect(saidBy(second)).toEqual([
      { kind: 'hello' },
      { kind: 'sit', seat: chair },
      hurt,
      hurt,
    ]);
    wire.send(hurt);
    expect(saidBy(second)).toHaveLength(5);
    expect(status).toEqual([true, false, true]);

    // Said is said: a second drop re-says nothing stale.
    second.drop();
    vi.advanceTimersByTime(2000);
    const third = FakeSocket.instances[2];
    third.open();
    expect(saidBy(third)).toEqual([{ kind: 'hello' }]);
  });

  it('§100: a hostile frame is not a message - oversized, misshapen or untyped', () => {
    const heard: TableMessage[] = [];
    const wire = relayWire({ url: 'wss://relay.example', room: 'ABCDEF' });
    wire.onMessage((m) => heard.push(m));
    const socket = FakeSocket.instances[0];
    socket.open();

    // The room admits whoever holds the code; what they SEND is typed.
    socket.onmessage?.({ data: JSON.stringify({ kind: 'pwn', payload: 'x' }) });
    socket.onmessage?.({ data: JSON.stringify({ kind: 'state', roster: 'not a roster' }) });
    socket.onmessage?.({ data: JSON.stringify({ kind: 'play', play: {} }) }); // no rosterId
    socket.onmessage?.({ data: `{"kind":"hello","pad":"${'x'.repeat(1_000_001)}"}` });
    expect(heard).toEqual([]);

    // The real protocol still speaks.
    socket.onmessage?.({ data: JSON.stringify({ kind: 'hello' }) });
    expect(heard).toEqual([{ kind: 'hello' }]);
    wire.close();
  });

  it('§103: the session rejoins per role - a seat re-says hello and its chair', () => {
    const chair = { id: 's1', rosterId: 'c0', playerName: 'Alex', claimedAt: 1 };
    const session = tableSession(
      { url: 'wss://relay.example', room: 'ABCDEF' },
      {
        roster: () => rosterOf(fighter()),
        plans: () => [],
        seats: () => [chair],
        seatId: () => 'c0',
        tableRoster: () => null,
        call: () => null,
        view: () => sharedView,
      },
      { onRoster: () => {}, onPlans: () => {}, onSeats: () => {}, onCall: () => {}, onAnswer: () => {} },
    )!;
    session.setRole('seat');
    const socket = FakeSocket.instances[0];
    socket.open();
    // Rejoining IS re-sitting (§96), said as well as meant.
    expect(saidBy(socket)).toEqual([{ kind: 'hello' }, { kind: 'sit', seat: chair }]);

    // The host's rejoin is the truth, whole.
    session.setRole('host');
    socket.drop();
    vi.advanceTimersByTime(1000);
    const second = FakeSocket.instances[1];
    second.open();
    const kinds = saidBy(second).map((m) => m.kind);
    /* §141 added the call to this list, deliberately: an outstanding
       question is truth rather than an operation, so a phone that blipped
       while the DM was asking is asked again rather than left blank while
       the table waits on it. */
    expect(kinds).toEqual(['state', 'plans', 'call']);
    session.close();
  });

  it('closed is closed - no reconnect, no status noise', () => {
    const status: boolean[] = [];
    const wire = relayWire(
      { url: 'wss://relay.example', room: 'ABCDEF' },
      undefined,
      (up) => status.push(up),
    );
    FakeSocket.instances[0].open();
    wire.close();
    vi.advanceTimersByTime(10000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(status).toEqual([true]);
  });
});

/**
 * §103. The session: the protocol policy that used to live inline in App,
 * finally conversing in a test - two whole sessions over paired wires,
 * no browser, no component, no refs.
 */
describe('the table session (§103)', () => {
  const worldOf = (over: Partial<SessionWorld> = {}): SessionWorld => ({
    roster: () => rosterOf(fighter()),
    plans: () => [],
    seats: () => [],
    seatId: () => null,
    tableRoster: () => null,
    call: () => null,
    view: () => null,
    ...over,
  });

  const recorder = () => {
    const got: {
      rosters: { roster: Roster; home: 'own' | 'table' }[];
      plans: unknown[];
      seats: unknown[];
      calls: CheckCall[];
      answers: { rosterId: string; total: number }[];
    } = { rosters: [], plans: [], seats: [], calls: [], answers: [] };
    const events: SessionEvents = {
      onRoster: (roster, home) => got.rosters.push({ roster, home }),
      onPlans: (plans) => got.plans.push(plans),
      onSeats: (seats) => got.seats.push(seats),
      onCall: (call) => got.calls.push(call),
      onAnswer: (rosterId, total) => got.answers.push({ rosterId, total }),
    };
    return { got, events };
  };

  const room = { url: 'wss://relay.example', room: 'ABCDEF' };

  it('§188: tells a seat no after telling it what is true', () => {
    const [host, phone] = pairedWires();
    const roster = rosterOf(fighter());
    const heard: TableMessage[] = [];
    phone.onMessage((m) => heard.push(m));
    const session = tableSession(null, worldOf({ roster: () => roster }), recorder().events, host)!;
    session.setRole('host');
    heard.length = 0;
    phone.send({ kind: 'mark', rosterId: 'c0', mark: { do: 'change', slots: { 1: 1 } } });
    expect(heard.map((m) => m.kind)).toEqual(['state', 'refused']);
    expect(heard[1]).toMatchObject({ rosterId: 'c0', why: 'No level 1 slot left.' });
    session.close();
  });

  /*
    §144. Leaving a chair, which had no way to travel.

    `sit` could only ever *replace* a chair - the host filters by roster id
    and appends - so a player who simply left stayed in the lobby for the
    rest of the session. These pin the counterpart, and the pocket rule
    that stops a reconnect undoing it.
  */
  describe('leaving a seat (§144)', () => {
    it('empties the chair at the table, not just on the phone', () => {
      const chair = { id: 's1', rosterId: 'c0', playerName: 'Alex', claimedAt: 1 };
      let seats: Seat[] = [chair];
      const [hostWire, seatWire] = pairedWires();
      const host = tableSession(
        null,
        worldOf({ seats: () => seats }),
        { ...recorder().events, onSeats: (next) => (seats = next) },
        hostWire,
      )!;
      host.setRole('host');
      const seatSession = tableSession(room, worldOf(), recorder().events, seatWire)!;
      seatSession.setRole('seat');

      seatSession.say({ kind: 'leave', rosterId: 'c0' });
      expect(seats).toEqual([]);
      host.close();
      seatSession.close();
    });

    it('leaves the other chairs alone', () => {
      const mine = { id: 's1', rosterId: 'c0', claimedAt: 1 };
      const theirs = { id: 's2', rosterId: 'c1', claimedAt: 2 };
      const applied = hostApply({ kind: 'leave', rosterId: 'c0' }, rosterOf(fighter()), [], [
        mine,
        theirs,
      ]);
      expect(applied.seats).toEqual([theirs]);
    });

    it('beats a chair still sitting in the dead-spot pocket', () => {
      /*
        §97 pockets a `sit` when the line is down and re-says it on the
        reconnect. A player who sat, lost the line and then left would
        otherwise be put straight back into the chair they had just given
        up - by their own phone.
      */
      const chair = { id: 's1', rosterId: 'c0', claimedAt: 1 };
      let pocket = noteUnsaid(nothingUnsaid(), { kind: 'sit', seat: chair });
      expect(resay(pocket).map((m) => m.kind)).toEqual(['sit']);

      pocket = noteUnsaid(pocket, { kind: 'leave', rosterId: 'c0' });
      expect(resay(pocket)).toEqual([{ kind: 'leave', rosterId: 'c0' }]);
    });

    it('and sitting again beats a pocketed leave, for the same reason', () => {
      const chair = { id: 's1', rosterId: 'c0', claimedAt: 1 };
      let pocket = noteUnsaid(nothingUnsaid(), { kind: 'leave', rosterId: 'c0' });
      pocket = noteUnsaid(pocket, { kind: 'sit', seat: chair });
      expect(resay(pocket)).toEqual([{ kind: 'sit', seat: chair }]);
    });
  });

  /*
    §141. The DM's question, and the two rules that govern it: it travels
    host → seat only, and nothing comes back. A seat that could call would
    be a seat dictating what the table is doing, which is the §92 rule this
    whole session exists to keep.
  */
  describe('the check-call (§141)', () => {
    it('§186: never puts the DC on the wire, called or asked for again', () => {
      const [hostWire, seatWire] = pairedWires();
      const heard: string[] = [];
      seatWire.onMessage((message) => heard.push(JSON.stringify(message)));
      const secret = rosterOf({ ...fighter(), notes: 'secretly the heir' });
      const host = tableSession(
        room,
        worldOf({
          call: () => ({ ask: 'save', ability: 'dex', dc: 15 }),
          view: () => ({ ...sharedView, roster: secret }),
        }),
        recorder().events,
        hostWire,
      )!;
      host.setRole('host');
      host.announce('call');
      host.announce('state');
      seatWire.send({ kind: 'hello' });
      expect(heard.filter((m) => m.includes('"kind":"call"')).length).toBeGreaterThan(1);
      expect(heard.filter((m) => m.includes('"kind":"state"')).length).toBeGreaterThan(1);
      expect(heard.join()).not.toMatch(/"dc"|heir/);
      host.close();
    });

    it('carries the DM’s question to a seat', () => {
      const [hostWire, seatWire] = pairedWires();
      let asked: CheckCall = null;
      const host = tableSession(
        null,
        worldOf({ call: () => asked }),
        recorder().events,
        hostWire,
      )!;
      host.setRole('host');
      const seat = recorder();
      const seatSession = tableSession(room, worldOf(), seat.events, seatWire)!;
      seatSession.setRole('seat');

      asked = { ask: 'skill', skillId: 'perception' };
      host.announce('call');
      expect(seat.got.calls).toEqual([{ ask: 'skill', skillId: 'perception' }]);

      // And putting the question away is the same message, said with null.
      asked = null;
      host.announce('call');
      expect(seat.got.calls).toEqual([{ ask: 'skill', skillId: 'perception' }, null]);
      host.close();
      seatSession.close();
    });

    it('is not a seat’s to make', () => {
      const [hostWire, seatWire] = pairedWires();
      const hostGot = recorder();
      const host = tableSession(null, worldOf(), hostGot.events, hostWire)!;
      host.setRole('host');
      const seatSession = tableSession(
        room,
        worldOf({ call: () => ({ ask: 'skill', skillId: 'stealth' }) }),
        recorder().events,
        seatWire,
      )!;
      seatSession.setRole('seat');

      // A seat announcing is a no-op, the way it is for every other truth.
      seatSession.announce('call');
      expect(hostGot.got.calls).toEqual([]);
      host.close();
      seatSession.close();
    });

    it('carries a save’s answer back to the host, and only to the host', () => {
      const [hostWire, seatWire] = pairedWires();
      const hostGot = recorder();
      const host = tableSession(null, worldOf(), hostGot.events, hostWire)!;
      host.setRole('host');
      const seatGot = recorder();
      const seatSession = tableSession(room, worldOf(), seatGot.events, seatWire)!;
      seatSession.setRole('seat');

      /* §143: the one thing that travels seat → host. A proposal, like an
         intent - the seat says what it rolled and the DM decides. */
      seatSession.say({ kind: 'answer', rosterId: 'c0', total: 17 });
      expect(hostGot.got.answers).toEqual([{ rosterId: 'c0', total: 17 }]);
      // And it is not another seat's business.
      expect(seatGot.got.answers).toEqual([]);
      host.close();
      seatSession.close();
    });

    it('answers a newcomer’s hello with the question already outstanding', () => {
      const [hostWire, seatWire] = pairedWires();
      const host = tableSession(
        null,
        worldOf({ call: () => ({ ask: 'skill', skillId: 'perception' }) }),
        recorder().events,
        hostWire,
      )!;
      host.setRole('host');
      const seat = recorder();
      const seatSession = tableSession(room, worldOf(), seat.events, seatWire)!;
      seatSession.setRole('seat');

      // Joining mid-question: the phone is asked it rather than sitting
      // blank while the table waits on the one person who reconnected.
      seatWire.send({ kind: 'hello' });
      expect(seat.got.calls).toEqual([{ ask: 'skill', skillId: 'perception' }]);
      host.close();
      seatSession.close();
    });
  });

  it('answers a hello with the whole truth, slim, landing in the table home', () => {
    const [hostWire, seatWire] = pairedWires();
    const roster = rosterOf(fighter(), wizard());
    const withFace: Roster = {
      ...roster,
      entries: roster.entries.map((entry, i) =>
        i === 0
          ? {
              ...entry,
              build: {
                ...entry.build,
                details: { ...entry.build.details, portrait: 'data:image/png;base64,xyz' },
              },
            }
          : entry,
      ),
    };
    const host = tableSession(null, worldOf({ roster: () => withFace }), recorder().events, hostWire)!;
    host.setRole('host');

    // A relayed seat: its hello is said by the socket opening in life;
    // here the wire is the test's, so the seat says it itself.
    const seat = recorder();
    const seatSession = tableSession(room, worldOf(), seat.events, seatWire)!;
    seatSession.setRole('seat');
    seatSession.say({ kind: 'hello' });

    // The answer: state, plans, seats - and the state travelled slim,
    // landing in the table home (§96), never on the device's own roster.
    expect(seat.got.rosters).toHaveLength(1);
    expect(seat.got.rosters[0].home).toBe('table');
    expect(seat.got.rosters[0].roster.entries[0].build.details.portrait).toBeUndefined();
    expect(seat.got.plans).toHaveLength(1);
    expect(seat.got.seats).toHaveLength(1);
  });

  it('on the same-browser broadcast, truth lands in the own home and hello says itself', () => {
    const [hostWire, seatWire] = pairedWires();
    const host = tableSession(null, worldOf(), recorder().events, hostWire)!;
    host.setRole('host');

    const seat = recorder();
    const seatSession = tableSession(null, worldOf(), seat.events, seatWire)!;
    seatSession.setRole('seat');
    // No relay: the constructor already said hello... but it said it
    // before setRole, with the session off - so nothing landed. Say it
    // as the App's role effect would trigger a fresh exchange.
    seatSession.say({ kind: 'hello' });

    expect(seat.got.rosters.at(-1)?.home).toBe('own');
  });

  it('a seat keeps the faces its table roster already knew', () => {
    const [hostWire, seatWire] = pairedWires();
    const bare = rosterOf(fighter());
    const known: Roster = {
      ...bare,
      entries: bare.entries.map((entry) => ({
        ...entry,
        build: {
          ...entry.build,
          details: { ...entry.build.details, portrait: 'data:image/png;base64,known' },
        },
      })),
    };
    const host = tableSession(null, worldOf({ roster: () => known }), recorder().events, hostWire)!;
    host.setRole('host');

    const seat = recorder();
    const seatSession = tableSession(
      room,
      worldOf({ tableRoster: () => known }),
      seat.events,
      seatWire,
    )!;
    seatSession.setRole('seat');
    seatSession.say({ kind: 'hello' });

    expect(seat.got.rosters[0].roster.entries[0].build.details.portrait).toBe(
      'data:image/png;base64,known',
    );
  });

  it('carries an operation up and the truth back down', () => {
    const [hostWire, seatWire] = pairedWires();
    const hostGot = recorder();
    const host = tableSession(null, worldOf(), hostGot.events, hostWire)!;
    host.setRole('host');

    const seatGot = recorder();
    const seat = tableSession(room, worldOf(), seatGot.events, seatWire)!;
    seat.setRole('seat');

    seat.say({ kind: 'intent', op: 'queue', intent: { combatantId: 'cbt1', kind: 'cast' } });
    expect(hostGot.got.plans).toHaveLength(1);

    // The host's App would set state and announce; the session's word is
    // enough here - and world.plans() is what it reads, current values.
    host.announce('plans');
    expect(seatGot.got.plans).toHaveLength(1);
  });

  it('a non-host announcing is a no-op, and off ignores the truth', () => {
    const [aWire, bWire] = pairedWires();
    const b = recorder();
    const bSession = tableSession(room, worldOf(), b.events, bWire)!;
    bSession.setRole('seat');

    const a = recorder();
    const aSession = tableSession(room, worldOf(), a.events, aWire)!;
    aSession.setRole('seat');
    aSession.announce('state'); // a seat has no truth to announce
    expect(b.got.rosters).toHaveLength(0);

    bSession.setRole('off');
    aSession.setRole('host');
    aSession.announce('state');
    expect(b.got.rosters).toHaveLength(0); // off is off - the Builder tab rule
  });
});

describe('§162: a roll from the phone', () => {
  it('lands in the host’s fight log, and the seat ignores it', () => {
    const roster = rosterOf(fighter());
    const id = roster.entries[0].id;
    const message: TableMessage = {
      kind: 'roll',
      roll: { rosterId: id, label: 'Perception', total: 18, detail: 'd20: 16 +2 = 18' },
    };
    const applied = hostApply(message, roster, []);
    expect(JSON.stringify(applied.roster)).toContain('rolls Perception: 18');
    expect(seatApply(message)).toEqual({});
  });
});

describe('§170: the shared board', () => {
  const room = { url: 'wss://relay.example', room: 'ABCDEF' };
  const world = (over: Partial<SessionWorld> = {}): SessionWorld => ({
    roster: () => rosterOf(fighter()),
    plans: () => [],
    seats: () => [],
    seatId: () => null,
    tableRoster: () => null,
    call: () => null,
    view: () => null,
    ...over,
  });
  const quiet: SessionEvents = {
    onRoster: () => {},
    onPlans: () => {},
    onSeats: () => {},
    onCall: () => {},
    onAnswer: () => {},
  };
  /** Everything a host puts on the wire, as another member of the room hears it. */
  const hosting = (relay: typeof room | null, over: Partial<SessionWorld>, events = quiet) => {
    const [hostWire, other] = pairedWires();
    const heard: TableMessage[] = [];
    other.onMessage((m) => heard.push(m));
    const host = tableSession(relay, world(over), events, hostWire)!;
    host.setRole('host');
    return { host, other, heard };
  };

  it('never puts the DM’s own roster on a relay, not even before the view is ready', () => {
    const { host, other, heard } = hosting(room, {});
    host.announce('state');
    other.send({ kind: 'hello' });
    expect(heard.filter((m) => m.kind === 'state')).toEqual([]);
  });

  it('sends a relay and the keeper the same players’ view', () => {
    const kept: TableMessage[] = [];
    const { host, heard } = hosting(room, { view: () => sharedView }, {
      ...quiet, onRelayState: (state) => kept.push(state),
    });
    host.announce('state');
    const said = heard.find((m) => m.kind === 'state');
    expect(kept).toEqual([said]);
    expect(said?.roster.entries[0].build.name).toBe(sharedView.roster.entries[0].build.name);
    expect(said?.board).toEqual(sharedView.board);
  });

  it('keeps the whole roster between two tabs of one browser, which share it', () => {
    const { host, heard } = hosting(null, { view: () => sharedView });
    host.announce('state');
    const said = heard.find((m) => m.kind === 'state');
    expect(said?.roster.entries[0].build.name).toBe(rosterOf(fighter()).entries[0].build.name);
    expect(said?.board).toEqual(sharedView.board);
  });

  it('hands a step to the DM’s screen, and the refusal back to the seat', () => {
    const asked: StepAsk[] = [];
    const refused: string[] = [];
    const [hostWire, seatWire] = pairedWires();
    const host = tableSession(room, world(), { ...quiet, onStep: (ask) => asked.push(ask) }, hostWire)!;
    host.setRole('host');
    const seat = tableSession(
      room,
      world(),
      { ...quiet, onRefused: (_id, why) => refused.push(why) },
      seatWire,
    )!;
    seat.setRole('seat');
    seat.say({ kind: 'step', rosterId: 'c0', to: { x: 3, y: 4 } });
    host.say({ kind: 'refused', rosterId: 'c0', why: 'It is not your turn.' });
    expect(asked).toEqual([{ rosterId: 'c0', to: { x: 3, y: 4 } }]);
    // §220: a door goes along with it.
    const door = { rosterId: 'c0', to: { x: 3, y: 4 }, door: { x: 4, y: 4, w: 0, h: 1 } };
    seat.say({ kind: 'step', ...door });
    expect(asked[1]).toEqual(door);
    // And §227 a line.
    const drawn = { rosterId: 'c0', to: { x: 3, y: 4 }, draw: { id: 'a', line: [1, 2, 3, 4] } };
    seat.say({ kind: 'step', ...drawn });
    expect(asked[2]).toEqual(drawn);
    expect(refused).toEqual(['It is not your turn.']);
  });

  it('hands an act to the DM’s screen whole, and nothing more than an act', () => {
    const asked: unknown[] = [];
    const [hostWire, seatWire] = pairedWires();
    tableSession(room, world(), { ...quiet, onAct: (ask) => asked.push(ask) }, hostWire)!.setRole('host');
    const ask = { rosterId: 'c0', id: 'a', turn: '1:x', act: { type: 'end' as const } };
    seatWire.send({ kind: 'act', ...ask, extra: 1 } as never);
    expect(asked).toEqual([ask]);
    expect(hostApply({ kind: 'act', ...ask }, rosterOf(fighter()), [])).toEqual({});
    expect(isTableMessage({ kind: 'act', ...ask })).toBe(true);
    expect(isTableMessage({ kind: 'act', ...ask, act: { type: 'attack' } })).toBe(false);
  });

  it('asks again on sitting down, for a phone that joined from another screen', () => {
    const [hostWire, seatWire] = pairedWires();
    const host = tableSession(room, world({ view: () => sharedView }), quiet, hostWire)!;
    host.setRole('host');
    let boards = 0;
    const seat = tableSession(room, world(), { ...quiet, onBoard: () => boards++ }, seatWire)!;
    seat.say({ kind: 'hello' }); // answered while the role is still 'off'
    expect(boards).toBe(0);
    seat.setRole('seat');
    expect(boards).toBe(1);
  });

  it('reads a step off the network only when it is one', () => {
    expect(isTableMessage({ kind: 'step', rosterId: 'c0', to: { x: 1, y: 2 } })).toBe(true);
    expect(isTableMessage({ kind: 'step', rosterId: 'c0', to: { x: 'a', y: 2 } })).toBe(false);
    expect(isTableMessage({ kind: 'step', rosterId: 'c0' })).toBe(false);
    expect(isTableMessage({ kind: 'step', rosterId: 'c0', to: { x: 1, y: 2 }, door: { x: 1 } })).toBe(false);
  });
});
