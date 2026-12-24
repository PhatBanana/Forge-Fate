/**
 * §95: the relay - a room that forwards and forgets.
 *
 * The whole server: a websocket endpoint where `?room=CODE` names a room,
 * and every message a member sends is forwarded verbatim to every other
 * member of the same room. No accounts and no parsing of the
 * payload (§193: a member that says who it is hears who sent it, outside the
 * payload) - the protocol lives entirely in the app (src/sync.ts), and the
 * room code admits the socket. The forwarding path is a networked
 * BroadcastChannel, as in §94. §174 adds separate opt-in HTTP storage.
 *
 * Run it on the laptop at the table:
 *
 *     npm install          # ws is a devDependency
 *     node relay/server.mjs --port 4390
 *
 * and point the app's relay URL at ws://<that-laptop>:<port>. For a room
 * in the cloud instead, deploy relay/worker.js - same behaviour, same
 * protocol, interchangeable.
 *
 * §117: **rooms are independent, and that is the property worth
 * testing.** One relay carries as many tables as ask for it; a message
 * reaches the other members of its own room and nobody else. The room
 * code is the whole partition, so it is canonicalised on the way in -
 * two spellings of a code would otherwise be two tables, which is how a
 * table splits in half without anybody seeing why.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { keepHandler } from './keep.mjs';
import { WebSocketServer } from 'ws';
import { MAX_FRAME, MAX_MEMBERS, NAME_LENGTH, canonical, isRoomCode, nameSource, secretOf, wrapped } from './limits.mjs';

/**
 * Start the relay. Exported so a test can run one on an ephemeral port
 * and prove what matters: that two rooms on one server never hear each
 * other, and that a room is forgotten when its last member leaves.
 */
export function startRelay({ port = 4390, host, heartbeat = 30_000, data, ...keepOptions } = {}) {
  const rooms = new Map(); // room code -> Set<socket>
  const keep = data ? keepHandler({ data, ...keepOptions }) : null;
  const http = createServer(keep?.request ?? ((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // "No" is an answer. As a 404 it was an error in every player's console.
    if (req.url === '/keep/health') {
      res.setHeader('Content-Type', 'application/json');
      return res.end('{"keep":false}');
    }
    res.writeHead(req.url?.startsWith('/keep/') ? 404 : 426);
    res.end();
  }));
  const server = new WebSocketServer({ server: http, maxPayload: 4 * MAX_FRAME });
  http.listen(port, host);

  /*
    §170: a phone that loses signal does not say goodbye, and on a server that
    runs for months those sockets would sit in a room until it was full. The
    ping also keeps a proxy from closing a table that has gone quiet.
  */
  const beat = setInterval(() => {
    for (const socket of server.clients) {
      if (socket.heard === false) socket.terminate();
      else {
        socket.heard = false;
        socket.ping();
      }
    }
  }, heartbeat);

  server.on('connection', (socket, request) => {
    const url = new URL(request.url ?? '/', 'ws://relay');
    const raw = url.searchParams.get('room');
    const room = raw ? canonical(raw) : null;
    /* §135: shaped like a room code, or it never names a room. A probe
       costs the prober a request and this relay a regex. */
    if (!room || !isRoomCode(room)) {
      socket.close(4000, 'a room code is required');
      return;
    }
    let members = rooms.get(room);
    if (!members) rooms.set(room, (members = new Set()));
    // §135: a table is a DM and their players, not ten thousand sockets.
    if (members.size >= MAX_MEMBERS) {
      socket.close(4001, 'this room is full');
      return;
    }
    members.add(socket);
    // §193: the name others know it by, and its own is the first thing it hears.
    socket.me = secretOf(url);
    const name = socket.me
      ? createHash('sha256').update(nameSource(room, socket.me)).digest('hex').slice(0, NAME_LENGTH)
      : '';
    if (socket.me) socket.send(wrapped(socket.me, name, ''));
    socket.on('pong', () => (socket.heard = true));

    socket.on('message', (data, isBinary) => {
      if (isBinary) return; // the protocol is JSON text; anything else is noise
      /* §135: the same cap the app applies on the way in. Dropped rather
         than closed on: a table whose roster has grown large should lose
         the broadcast, not the connection. */
      if (data.length > MAX_FRAME) return;
      // `members` is this room's set and no other: the isolation is the
      // partition itself rather than a check on the way out.
      for (const other of members) {
        if (other !== socket && other.readyState === other.OPEN) {
          other.send(wrapped(other.me, name, data.toString()));
        }
      }
    });
    socket.on('close', () => {
      members.delete(socket);
      if (members.size === 0) rooms.delete(room);
    });
    socket.on('error', () => socket.close());
  });

  return {
    /** The port actually bound, which an ephemeral request does not know. */
    port: () => server.address().port,
    /** How many rooms are standing - the test's window on the partition. */
    rooms: () => rooms.size,
    close: () => {
      clearInterval(beat);
      keep?.close();
      return new Promise((done) => server.close(() => {
        http.close(done);
      }));
    },
  };
}

// Run directly rather than imported: `node relay/server.mjs --port 4390`.
if (process.argv[1]?.endsWith('server.mjs')) {
  const flag = (name) => {
    const i = process.argv.indexOf(name);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const port = Number(flag('--port') ?? 4390);
  // Behind a proxy, `--host 127.0.0.1` keeps the plain port off the internet.
  const host = flag('--host');
  const data = flag('--data');
  if (process.argv.includes('--data') && (!data || data.startsWith('--'))) {
    throw new Error('--data requires a directory');
  }
  const numberFlag = (name) => {
    if (!process.argv.includes(name)) return undefined;
    const value = Number(flag(name));
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(name + ' requires a positive integer');
    return value;
  };
  const options = {
    viewLimit: numberFlag('--view-limit'),
    tableLimit: numberFlag('--table-limit'),
    artLimit: numberFlag('--picture-limit'),
    maxArt: numberFlag('--max-pictures'),
    artTotal: numberFlag('--picture-total'),
    maxRooms: numberFlag('--max-rooms'),
    expiryDays: numberFlag('--expiry-days'),
    requestsPerMinute: numberFlag('--requests-per-minute'),
    // Only when nothing but a proxy can reach this port.
    proxied: process.argv.includes('--proxied'),
  };
  startRelay({ port, host, data, ...options });
  console.log(`relay listening on ws://${host ?? 'localhost'}:${port} - ${data ? "keeping enabled" : "rooms forward and forget"}`);
}
