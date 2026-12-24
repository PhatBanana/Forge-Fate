/**
 * §135: what a relay refuses.
 *
 * The room code is the whole secret (§95) and that is deliberate - there are
 * no accounts, nothing is stored, and a code shouted across a table is the
 * entire join. Auth would mean a second secret the app has to carry, which
 * buys little when the first one is already unguessable at ~30 bits.
 *
 * What the relay *can* do without the app knowing anything about it is
 * refuse the traffic no real table ever produces. Every limit here is
 * invisible to a game in progress and expensive to whoever is not playing
 * one. They live in one file so the Node relay and the Worker cannot drift:
 * two implementations of the same room that disagree about what is allowed
 * is the kind of difference that only shows up at somebody's table.
 */

/**
 * A room code, exactly as `newRoomCode()` mints them: six characters from an
 * alphabet with no 0/O or 1/I/L to squint at (`src/sync.ts`). Checked after
 * upper-casing, because that is the canonical spelling (§117).
 *
 * This is the cheap half of the hardening and the valuable one. A probe that
 * does not match never names a Durable Object, so scanning the relay costs
 * the scanner a request and costs this account nothing. It also turns a
 * mistyped code into a refusal instead of a silent room of one, which is the
 * failure §117 spent a section chasing.
 */
export const ROOM_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

/**
 * The largest frame a relay will forward, matching the cap the app already
 * applies on the way in (`MAX_FRAME`, §100).
 *
 * Without it the guard was one-sided: a client refuses to *read* a frame
 * over a megabyte, but the relay would happily push one at every phone in
 * the room first. Oversized frames are dropped rather than closed on - a
 * table whose roster has grown large should lose the broadcast, not the
 * connection.
 */
export const MAX_FRAME = 1_000_000;

/**
 * How many sockets one room admits. A table is a DM and their players; the
 * number is generous on purpose, because the cost of being wrong is a real
 * person who cannot join, and the thing being defended against is not a
 * thirteenth friend but a script opening ten thousand sockets.
 */
export const MAX_MEMBERS = 12;

/**
 * §193: who is asking. A device that joins with `me=<its secret>` is known to
 * the others by a name made from it, one way, and hears every frame wrapped:
 * its own secret, the sender's name (empty when the sender gave no secret) and
 * the payload as it was sent. Nobody else knows the secret, so nobody else can
 * make a frame that looks wrapped. A device that gives none hears payloads only.
 */
export const DEVICE_PATTERN = /^[\w-]{22}$/;

/** The secret a request came with, or nothing when it is not one. */
export const secretOf = (url) => {
  const me = url.searchParams.get('me');
  return me && DEVICE_PATTERN.test(me) ? me : '';
};

/** What is hashed to name a device. The room is in it, so that nobody can be
    followed from one table to another. */
export const nameSource = (room, me) => `${room} ${me}`;
export const NAME_LENGTH = 24;

export const wrapped = (me, from, payload) => (me ? `${me} ${from} ${payload}` : payload);

/** Whether this is a room code at all, canonical spelling assumed. */
export const isRoomCode = (room) => typeof room === 'string' && ROOM_PATTERN.test(room);

/** One canonical spelling of a room code. The alphabet it is minted from
    has no lower case; anything else arrived through something that touched
    it - a chat client, a QR reader, somebody retyping it. */
export const canonical = (room) => room.trim().toUpperCase();

/** §192: the same keep contract on disk and on the Worker. */
export const KEEP_DAY = 86_400_000;
export const KEEP_WINDOW = 60_000;
export const KEEP_MAX_CALLERS = 10_000;
export const KEEP_MAX_PENDING = 32;
export const KEEP_LIMITS = {
  viewLimit: MAX_FRAME,
  tableLimit: 12_000_000,
  artLimit: 9_000_000,
  maxArt: 40,
  artTotal: 2_000_000_000,
  maxRooms: 100,
  expiryDays: 90,
  requestsPerMinute: 120,
};

export const KEEP_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  'X-Content-Type-Options': 'nosniff',
};
