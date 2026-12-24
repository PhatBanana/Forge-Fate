/**
 * §95: the same relay as server.mjs, shaped for Cloudflare Workers.
 *
 * One Durable Object per room code: every websocket that joins a room is
 * forwarded every text message the others send, with optional HTTP keeping on a separate object.
 * Deploy with wrangler (see relay/README.md) and point the app's relay
 * URL at wss://<your-worker>.<your-subdomain>.workers.dev.
 */
import { KEEP_HEADERS, MAX_FRAME, MAX_MEMBERS, NAME_LENGTH, canonical, isRoomCode, nameSource, secretOf, wrapped } from './limits.mjs';

export { KeepShelf } from './worker-keep.mjs';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/keep/') && request.headers.get('Upgrade') !== 'websocket') {
      if (env.KEEP_ENABLED !== 'true') {
        const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
        if (url.href.slice(url.origin.length) === '/keep/health') {
          return Response.json({ keep: false }, { headers });
        }
        return new Response(null, { status: 404, headers });
      }
      try {
        const id = env.KEEP_SHELF.idFromName('shelf');
        return await env.KEEP_SHELF.get(id).fetch(request);
      } catch {
        return new Response(null, { status: 500, headers: KEEP_HEADERS });
      }
    }
    /*
      §117: upper-cased before it names anything. `idFromName` is
      case-sensitive, so without this a link whose case got touched on
      the way - a chat client, a QR reader - addresses a different
      Durable Object, and that phone sits alone in a room of one.
    */
    const raw = url.searchParams.get('room');
    const room = raw ? canonical(raw) : null;
    /*
      §135: shaped like a room code, or it never names a Durable Object.
      This is the check that matters most here - `idFromName` on unfiltered
      input means anyone scanning the URL can spin up a DO instance per
      guess against this account's quota. A regex is the whole defence.
    */
    if (!room || !isRoomCode(room)) {
      return new Response('a room code is required', { status: 400 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected a websocket', { status: 426 });
    }
    const id = env.ROOMS.idFromName(room);
    return env.ROOMS.get(id).fetch(request);
  },
};

async function nameOf(room, me) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nameSource(room, me)));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, NAME_LENGTH);
}

export class Room {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    // §193: as server.mjs does. Worked out before the count, so that nothing
    // waits between counting the members and adding one.
    const url = new URL(request.url);
    const me = secretOf(url);
    const name = me ? await nameOf(canonical(url.searchParams.get('room')), me) : '';
    // §135: a table is a DM and their players. Refused with a status
    // rather than a socket, so the joiner is told rather than left waiting.
    if (this.state.getWebSockets().length >= MAX_MEMBERS) {
      return new Response('this room is full', { status: 503 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    // On the socket itself, because the object may sleep between two messages.
    server.serializeAttachment({ me, name });
    if (me) server.send(wrapped(me, name, ''));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(sender, message) {
    if (typeof message !== 'string') return;
    /* §135: the same cap the app applies on the way in - the guard was
       one-sided without it, since a client refuses to read a frame this
       big but the relay would push one at every phone in the room first.
       Dropped, not closed on. */
    if (message.length > MAX_FRAME) return;
    const { name = '' } = sender.deserializeAttachment() ?? {};
    for (const socket of this.state.getWebSockets()) {
      if (socket !== sender) {
        try {
          socket.send(wrapped(socket.deserializeAttachment()?.me, name, message));
        } catch {
          // A member mid-disconnect; the room goes on.
        }
      }
    }
  }
}
