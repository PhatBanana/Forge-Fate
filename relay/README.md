# The relay

A room that forwards and forgets: every message a member sends is delivered
to every other member of the same `?room=CODE`, as it was sent. An app that joins with a secret
(`&me=`, §193) also hears which device sent it, by a name made from that device's own. Forwarding needs no accounts or storage.
The app wire lives in `src/sync.ts`. Both relays can also keep room copies.
The room code is the whole secret, minted unguessable by the app.

Two interchangeable rooms:

## On the laptop at the table

    npm install
    node relay/server.mjs --port 4390

Point the app's relay URL at `ws://<the-laptop's-address>:4390` (find it
with `ipconfig` / `ip addr`; everyone must be on the same network). Note
that a page served over **https** (GitHub Pages) can only open **wss:**
sockets - so the laptop relay pairs with a locally served app, or put a
TLS proxy in front of it. The cloud worker below avoids all of that.
An app opened over plain `http` from another machine cannot whisper: browsers
only offer the encryption to secure pages. It says so and sends nothing.

## On your own server

A VPS runs the same Node relay for as many tables as you like, with no daily
quota. It needs Node 20 or later, a domain name pointing at the machine, and
something to terminate TLS, because the published app may only open `wss:`.

    sudo useradd --system --home /opt/forge-fate-relay relay
    sudo mkdir -p /opt/forge-fate-relay
    sudo cp relay/server.mjs relay/limits.mjs relay/keep.mjs /opt/forge-fate-relay/
    cd /opt/forge-fate-relay && sudo npm install ws@8
    sudo cp <this repo>/relay/forge-fate-relay.service /etc/systemd/system/
    sudo systemctl enable --now forge-fate-relay

With [Caddy](https://caddyserver.com) in front, this is the whole of its
configuration, certificate included:

    relay.example.com {
        reverse_proxy 127.0.0.1:4390
    }

The relay listens on 127.0.0.1 only, so open ports 80 and 443 and nothing else.
Point the app at `wss://relay.example.com`.

## In Docker

For a server whose proxy runs in Docker too. Put `relay/compose.yaml` in a
folder of its own, with the relay in `app/` beside it:

    mkdir -p app data && sudo chown 1000:1000 data && sudo chmod 700 data
    cp <this repo>/relay/{server,limits,keep}.mjs app/
    docker run --rm -v "$PWD/app:/app" -w /app node:24-alpine npm install ws@8
    echo "PROXY_NETWORK=<the network your proxy is on>" > .env
    docker compose up -d

It publishes no port. The proxy reaches it by name:

    relay.example.com {
        reverse_proxy forge-fate-relay:4390
    }

Keeping is on. `--proxied` tells the relay to count callers by the address the
proxy passes on, so leave it out if anything else can reach the port. If the
proxy itself sits behind Cloudflare, have it pass the real one:
`header_up X-Forwarded-For {client_ip}`, with `trusted_proxies` set.

## Keeping a table (§174)

The Node relay starts in forward-only mode. To turn on keeping, add
`--data DIR` to its command. Use a directory owned by the relay user and
dedicated to a single relay process. With the supplied systemd unit, add
this drop-in with `sudo systemctl edit forge-fate-relay`, then restart it:

    [Service]
    ExecStart=
    ExecStart=/usr/bin/env node server.mjs --host 127.0.0.1 --port 4390 --data /var/lib/forge-fate-relay

Caddy's reverse proxy above already carries both WebSocket upgrades and
the HTTP requests under `/keep/`. Use HTTPS/WSS for devices outside a
trusted local network.

Once a DM opens a room on a relay with keeping enabled, the app updates
its last public view as the table changes. Anyone with the room code can
read it, just as they can join as a seat. The DM can explicitly save the
private table (the roster, active encounter, custom bestiary, campaigns,
saved dungeons and fights, house rules and map pictures), then pick it up with the relay address, room code and DM key. The relay keeps
a hash of the key. The key itself stays on the DM's device and can be
copied from The table. Keep it with your own backup. A lost key cannot
be recovered from the relay files.

The defaults are 1 MB per view, 12 MB per private table, 9 MB per picture,
40 pictures per room, 2 GB of pictures in all, 100 rooms, 120 keep requests
per minute per caller, and expiry after 90 days without a write to the room.
Change these with `--view-limit`, `--table-limit`, `--picture-limit` and
`--picture-total` (bytes), `--max-pictures`, `--max-rooms`,
`--requests-per-minute`, and `--expiry-days`. Behind a proxy on the same
machine, or with `--proxied`, a caller is the address the proxy passes on. Expired rooms are
swept daily, on startup, and when admitting a new room.

Back up the data directory and preserve file modification times, which
determine expiry. `rsync -a` does, and can run while the relay does: every
file is written whole and then renamed into place. It contains private table data in plain JSON. Restrict
access to the directory and its backups. Restore it with the relay
stopped and with the relay user's ownership. To delete either copy, close
the DM's table first to stop automatic view uploads, then send an
authenticated `DELETE /keep/ROOM/view` or `DELETE /keep/ROOM/table` using
`Authorization: Bearer <DM key>`. Deleting both releases the room claim.
Deleting the table deletes its pictures. A server operator can also stop the
relay and remove `ROOM.json`, the `ROOM.*.art` pictures beside it and any
backup copies. Knowing a room code permits joining, and the first writer
can claim an unclaimed code. Keep unused codes and DM keys private.

## In the cloud (Cloudflare Workers, free tier)

    cd relay
    npx -y wrangler@4 deploy

Point the app's relay URL at `wss://forge-fate-relay.<your-subdomain>.workers.dev`.

### Keeping on the Worker (§192)

Set `KEEP_ENABLED = "true"` under `[vars]` in `relay/wrangler.toml` for your
deployment. The `v2` migration adds the SQLite-backed `KeepShelf` Durable
Object. After deployment, an HTTPS GET to `/keep/health` should return
`{"keep":true}`. The checked-in configuration returns `{"keep":false}`.
Use the same relay URL in the app for live play and keeping.

The Worker uses the Node relay's default keep limits. It counts callers
using Cloudflare's connecting IP and may also return `429` when concurrent
uploads fill the object's shared 24 MB input buffer. The per-caller
window lives in memory and starts fresh when the object restarts.

Room claims and the relay-wide quotas share one SQLite-backed Durable Object.
Tables and pictures are split into 4 MB chunks to fit Cloudflare's 8 MB
entry limit. An alarm sweeps expired rooms and their pictures. Turning
keeping off disables HTTP access while the existing copies continue to
expire. The Cloudflare account operator can access stored data.
[Storage limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[SQLite storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/),
[alarms](https://developers.cloudflare.com/durable-objects/api/alarms/).

SQLite-backed objects are available on Workers Free. Cloudflare's limits
table lists 10 GB per object and 5 GB per Free account, and its storage-full
FAQ cites 1 GB per Free object. A deployment that reaches its SQLite storage
ceiling returns `507` on writes that require more storage.

### Public relay

**This project's instance** is deployed and live:

    wss://forge-fate-relay.phatbanana.workers.dev

Anyone running the app from GitHub Pages can use it as the relay URL. It
forwards and forgets. On the Free plan, traffic that exceeds the daily
quota is refused until the quota resets.
`scratchpad/setup-relay.sh` is the wizard that walks a
human through deploying their own.

## What it refuses (§135)

The room code admits a socket. The socket limits live in `limits.mjs` so
the Node relay and the Worker agree:

| Limit | Why |
|---|---|
| The code must match `[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}` | The shape `newRoomCode()` mints. A probe never names a Durable Object, so scanning costs this account nothing - and a mistyped code is refused rather than silently seating somebody in a room of one. |
| 12 sockets per room | A table is a DM and their players. The number is generous because the cost of being wrong is a real person who cannot join. |
| 1 MB per frame, dropped not closed on | The same cap the app applies on the way in. Without it the guard was one-sided: a client refuses to *read* a frame this big, but the relay would push one at every phone first. |

Note the alphabet omits `0`, `O`, `1`, `I` and `L`, so a code with any of
them in it is not a code. Two of this repo's own test fixtures had to be
renamed when the check went in, which is a fair illustration of the point.

Cloudflare's dashboard can rate-limit the Worker's forwarding endpoint.

## In the app

The DM opens the battle screen's **Prep** drawer → *The table*: set the
relay URL, press *Open the table*, and hand each player their seat link.
A player on a phone just opens the link - it carries the seat, the room
and the relay in its fragment.
