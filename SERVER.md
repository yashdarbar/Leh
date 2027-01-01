# Haven: setting up the server

The game itself stays on Vercel. Driving together needs one small extra server that runs all the time. It does two jobs:

- **The room** (our own code): tells everybody where the others are.
- **The voice relay** (coturn, free): carries all the voices, so that no player can find out another's internet address. Without it players see each other, but can't talk.

**There is a server online already** (2 January 2027): `signaling-leh.pixlbrew.space`, with Cloudflare's voice relay in place of coturn. For that one you only need "New version of the code" under "Looking after it", with its own folder and its own way of starting. Everything else here is for setting up a new one from nothing.

The setup below has not been run on a real server yet. The room's code has been tested on the laptop with 100 made-up players, and the voices with a small relay there, but not with coturn. The setup script has only been checked for typing mistakes.

## What you need

| What | Which |
|---|---|
| A server | Ubuntu 24.04, 1 processor, 1 GB memory, in Mumbai or Bangalore if most players are in India |
| Its public address | Best if the machine has it directly. If not, as on AWS or Google Cloud, the script handles that too |
| A name | `room.pixlbrew.space`. If you use another one, change it everywhere below |
| Traffic | About 110 GB for a whole day with 100 people in the room. A usual day is far less. The voices come on top: about 50 kbit/s in and the same out for each listener |

Run only **one** server. Two would be two separate rooms.

## Step 1: The name

Where the DNS of `pixlbrew.space` is managed, add:

| Type | Name | Value |
|---|---|---|
| A | `room` | the server's public IPv4 address |

If that is Cloudflare, set it to "DNS only" (the grey cloud). The voice relay doesn't work through their proxy.

## Step 2: The firewall

If the hosting company has its own firewall page, open these there. (The script opens them on the server itself.)

| Port | Kind | For |
|---|---|---|
| 22 | TCP | You, to log in |
| 80, 443 | TCP | The room, and its https certificate |
| 3478 | TCP and UDP | The voice relay |
| 49152 to 65535 | UDP | The voices |

## Step 3: Upload the code

On your laptop, with the server's address in place of `SERVER_IP`:

```bash
ssh root@SERVER_IP "apt-get update && apt-get install -y rsync && mkdir -p /opt/haven-room"
rsync -rtv --exclude node_modules /home/yash/orca/projects/light/server/ root@SERVER_IP:/opt/haven-room/
```

These are the files `package.json`, `package-lock.json`, `index.mjs` and `room.mjs`. The code is also at the end of this page.

## Step 4: Run the setup script

Log in with `ssh root@SERVER_IP`, open a new file with `nano /root/setup.sh`, paste all of this, save it, and run `bash /root/setup.sh`.

```bash
#!/bin/bash
# Sets up the room and the voice relay of Haven on Ubuntu 24.04. It can be run again at any time.
set -euo pipefail

ROOM=room.pixlbrew.space                 # this server's name
SITE=https://havens.pixlbrew.space       # the site whose game may join (more than one: with commas)
APP=/opt/haven-room

[ "$(id -u)" = 0 ] || { echo "Run this as root"; exit 1; }
[ -f "$APP/index.mjs" ] || { echo "The code is not in $APP yet (step 3)"; exit 1; }

# --- the server's addresses
PUBLIC=$(getent ahostsv4 "$ROOM" | awk 'NR == 1 { print $1 }' || true)
OWN=$(ip -4 route get 1.1.1.1 | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit } }')
case "$PUBLIC" in
  "") echo "$ROOM has no address yet (step 1). It can take a while after you add it"; exit 1 ;;
  127.*) echo "$ROOM points to this machine itself: take it out of /etc/hosts"; exit 1 ;;
esac
echo "Public address $PUBLIC, own address $OWN"

# --- programs
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y curl ca-certificates openssl ufw caddy coturn
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

# --- the secret that the room and the relay share (made once, then kept)
SECRET=$(sed -n 's/^TURN_SECRET=//p' /etc/haven-room.env 2>/dev/null || true)
[ -n "$SECRET" ] || SECRET=$(openssl rand -hex 32)

# --- the room
id haven >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin haven
chown -R root:root "$APP"
chmod -R u=rwX,go=rX "$APP"
cd "$APP"
if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

( umask 077; cat > /etc/haven-room.env <<EOF
HOST=127.0.0.1
PORT=5190
BEHIND_PROXY=1
ORIGINS=$SITE
MOST=100
PER_ADDRESS=100
IDLE_MINUTES=20
TURN_URLS=turn:$ROOM:3478?transport=udp,turn:$ROOM:3478?transport=tcp
TURN_SECRET=$SECRET
EOF
)

cat > /etc/systemd/system/haven-room.service <<EOF
[Unit]
Description=The room of Haven
After=network-online.target
Wants=network-online.target

[Service]
User=haven
WorkingDirectory=$APP
EnvironmentFile=/etc/haven-room.env
ExecStart=$(command -v node) $APP/index.mjs
Restart=always
RestartSec=2
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
EOF

# --- https in front of it (Caddy gets the certificate by itself, and renews it)
cat > /etc/caddy/Caddyfile <<EOF
$ROOM {
	reverse_proxy 127.0.0.1:5190
}
EOF

# --- the voice relay
cat > /etc/turnserver.conf <<EOF
listening-port=3478
min-port=49152
max-port=65535
realm=$ROOM
fingerprint
use-auth-secret
static-auth-secret=$SECRET
stale-nonce=600
# (no user-quota: all players count as one user here)
total-quota=6000
# bytes a second for one voice: plenty for that, and too little for anything else
max-bps=16000
# the voices are encrypted already
no-tls
no-dtls
no-cli
no-multicast-peers
# nobody gets into a private network through the relay
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
syslog
EOF
if [ "$PUBLIC" != "$OWN" ]; then
  # (the machine only knows its private address: AWS, Google Cloud and others)
  printf 'external-ip=%s/%s\nallowed-peer-ip=%s\n' "$PUBLIC" "$OWN" "$OWN" >> /etc/turnserver.conf
fi
chown root:turnserver /etc/turnserver.conf
chmod 640 /etc/turnserver.conf

# --- the firewall (if you log in on another port than 22, allow that one here first)
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 3478/tcp
ufw allow 3478/udp
ufw allow 49152:65535/udp
ufw --force enable

# --- start all three, now and whenever the server starts
systemctl daemon-reload
systemctl enable haven-room caddy coturn
systemctl restart haven-room coturn caddy
sleep 3
systemctl is-active haven-room caddy coturn || true
curl -fsS http://127.0.0.1:5190/health && echo
echo "Done. Now open https://$ROOM/health"
```

At the end it should print `active` three times, and a line like `{"people":0,"most":100,"v":1}`.

## Step 5: Check it

Open `https://room.pixlbrew.space/health` in a browser. It should show the same line. The first time, the certificate can take a minute.

## Step 6: Tell the site where the room is

In Vercel, open the project `leh`, then **Settings → Environment Variables**, and add:

| Name | Value | For |
|---|---|---|
| `VITE_ROOM` | `wss://room.pixlbrew.space/room` | Production |

Then go to **Deployments** and redeploy the newest one. The address is built into the game, so it only works after a new deployment.

## Step 7: Try it

1. Open `https://havens.pixlbrew.space` on two devices and press Drive on both. The top should say "2 on the road" (on a phone: **Menu → Players and voice**).
2. Both start close to each other in Leh. Switch the microphone on with `U` or the button, and talk.
3. Now put one phone on mobile data and the other device on Wi-Fi, and talk again.

Every voice goes through the relay, so if you hear each other, the relay works.

## Looking after it

| What | Command on the server |
|---|---|
| Is it running? | `systemctl status haven-room caddy coturn` |
| Who comes and goes | `journalctl -u haven-room -f` |
| The voice relay's log | `journalctl -u coturn -f` |
| Certificate problems | `journalctl -u caddy -n 50` |
| Change a setting | `nano /etc/haven-room.env`, then `systemctl restart haven-room` |

Running the setup script again writes the settings new, but keeps the secret.

**New version of the code:** upload it again as in step 3, then on the server run `cd /opt/haven-room && npm ci --omit=dev && systemctl restart haven-room`. Players come back into the room by themselves.

**To switch all of it off:** delete `VITE_ROOM` in Vercel and redeploy.

## If something doesn't work

| What you see | Most likely |
|---|---|
| The top of the site shows nothing about players | `VITE_ROOM` is missing, or there was no new deployment after adding it |
| It says "Driving alone" or "Connecting…" | `/health` doesn't open (the server or its name), or the site isn't in `ORIGINS` |
| The game says "Voices do not work just now" | The server has no relay: `TURN_URLS` or `TURN_SECRET` is missing in `/etc/haven-room.env`, or with Cloudflare the file `.turn.json` beside `index.mjs` |
| `/health` doesn't open | The DNS record, ports 80 and 443, or the certificate |
| You see each other, but can't talk | coturn isn't running, or port 3478 or the UDP ports 49152 to 65535 are closed at the hosting company |
| A Vercel preview address stays alone | Add it to `ORIGINS`, with a comma |

## Before you tell many people about it

- Strangers will be able to talk to each other. There is Mute and a switch for all voices, but nobody can be reported or banned yet.
- The secret in `/etc/haven-room.env` must never go to GitHub or to anybody else.

## The code

The same as in the folder `server/`. If you upload from there (step 3), you don't need to copy anything from here.

### `package.json`

```json
{
  "name": "haven-room",
  "private": true,
  "version": "1.0.0",
  "description": "The room server of Haven: up to a hundred people drive on the same map",
  "type": "module",
  "engines": { "node": ">=20" },
  "scripts": { "start": "node index.mjs" },
  "dependencies": { "ws": "^8.18.0" }
}
```

### `index.mjs`

```js
// The room server: `npm install` once, then `npm start`. One process is one room, so run exactly one of it.
//
// GET /health   how many are in the room
// /room         the WebSocket the game talks to
//
// It is set by the environment, and runs without any of it:
//   PORT          5190
//   HOST          where it listens (all addresses of this machine)
//   ORIGINS       the sites whose game may join, with commas: https://havens.pixlbrew.space (this machine and the home network always may)
//   MOST          100    how many may be in the room
//   PER_ADDRESS   100    how many from one internet address (many phones in India share one)
//   BEHIND_PROXY  1      the host puts a proxy before it: believe its X-Forwarded-For
//   IDLE_MINUTES  20     who stands still and silent so long has to make room (0: never)
//   CF_TURN_KEY, CF_TURN_TOKEN     the relay all voices go by (Cloudflare's), so that no player can find out another's internet
//                 address. Or both in the file .turn.json beside this one: {"key":"…","token":"…"}. Without a relay there are no
//                 voices, but for the home network, where they go straight
//   TURN_URLS     turn:host:3478?transport=udp,turns:host:5349     a relay of your own (coturn), instead of it or as well
//   TURN_SECRET   coturn's static-auth-secret: each player gets a pass of their own from it, good for TURN_HOURS (12)
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { BEAT, Room, VERSION } from './room.mjs';

const list = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
/** this machine and the home network: for trying it out */
const HOME = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])(:\d+)?$/;
/** the biggest message there is: a note that sets up a voice */
const BIGGEST = 16 * 1024;
/** somebody who says nothing for so long after coming to the door is sent away (ms); and how often each line is tried (ms) */
const AT_THE_DOOR = 10e3, TRY = 15e3;

export function start(env = process.env, log = console.log) {
  const origins = new Set(list(env.ORIGINS ?? 'https://havens.pixlbrew.space')), perAddress = Number(env.PER_ADDRESS) || 100;
  const turn = list(env.TURN_URLS), hours = Number(env.TURN_HOURS) || 12;
  const idle = env.IDLE_MINUTES === undefined ? 20 : Number(env.IDLE_MINUTES) || 0;

  // Voice relay (Cloudflare TURN), matching Outlier: reads .turn.json (or CF_TURN_KEY/CF_TURN_TOKEN),
  // fetches a 24h login, refreshes every 12h, and filters out port 53 URLs (stalls in browsers).
  const cfTurn = (() => {
    if (env.CF_TURN_KEY && env.CF_TURN_TOKEN) return { key: env.CF_TURN_KEY, token: env.CF_TURN_TOKEN };
    try { return JSON.parse(readFileSync(new URL('./.turn.json', import.meta.url), 'utf8')); } catch { return undefined; }
  })();
  let cfIce = [], cfAt = 0, cfFetching = false;
  const refreshCfTurn = () => {
    if (!cfTurn?.key || !cfTurn.token || cfFetching) return;
    if (cfIce.length && Date.now() - cfAt < 12 * 3600_000) return;
    cfFetching = true;
    fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${cfTurn.key}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfTurn.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86_400 }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Cloudflare TURN: ${res.status} ${await res.text()}`);
        const data = await res.json();
        const servers = [data.iceServers].flat().filter(Boolean);
        cfIce = servers.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) })).filter((s) => s.urls.length);
        cfAt = Date.now();
        log(`${time()} Cloudflare TURN ready (${cfIce.length} server group(s))`);
      })
      .catch((e) => log(`${time()} ${e}`))
      .finally(() => { cfFetching = false; });
  };
  refreshCfTurn();
  const cfTimer = setInterval(refreshCfTurn, 3600_000);
  cfTimer.unref?.();

  /** the way to the relay, with a pass that runs out by itself and says nothing of who has it */
  const ways = () => {
    refreshCfTurn();
    const ice = [...cfIce];
    if (turn.length && env.TURN_SECRET) {
      const username = `${Math.floor(Date.now() / 1000) + hours * 3600}:haven`;
      ice.push({ urls: turn, username, credential: createHmac('sha1', env.TURN_SECRET).update(username).digest('base64') });
    }
    // (relay: a page from before goes by nothing else either)
    return { ice, relay: true };
  };
  const room = new Room({ most: Number(env.MOST) || 100, idle: idle * 60e3, extras: ways });
  const allowed = (origin) => !!origin && (origins.has(origin) || HOME.test(origin));

  const http = createServer((q, a) => {
    const origin = q.headers.origin;
    if (allowed(origin)) a.setHeader('Access-Control-Allow-Origin', origin);
    a.setHeader('Vary', 'Origin');
    a.setHeader('Cache-Control', 'no-store');
    if (q.method === 'GET' && q.url?.split('?')[0].endsWith('/health')) {
      a.setHeader('Content-Type', 'application/json');
      a.end(JSON.stringify({ people: room.people.size, most: room.most, v: VERSION }));
    } else { a.statusCode = 404; a.end(); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: BIGGEST, perMessageDeflate: false }), from = new Map();
  const no = (socket, what) => { socket.end(`HTTP/1.1 ${what}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
  http.on('upgrade', (q, socket, head) => {
    socket.on('error', () => {});
    if (q.url?.split('?')[0] !== '/room') return no(socket, '404 Not Found');
    if (!allowed(q.headers.origin)) return no(socket, '403 Forbidden');
    const address = (env.BEHIND_PROXY === '1' && list(q.headers['x-forwarded-for']).pop()) || q.socket.remoteAddress || '?';
    if ((from.get(address) ?? 0) >= perAddress || wss.clients.size >= room.most + 50) return no(socket, '429 Too Many Requests');
    wss.handleUpgrade(q, socket, head, (ws) => {
      from.set(address, (from.get(address) ?? 0) + 1);
      ws.on('close', () => { const n = from.get(address) - 1; if (n > 0) from.set(address, n); else from.delete(address); });
      welcome(ws);
    });
  });

  function welcome(ws) {
    let me = null;
    const line = { send: (m) => { if (ws.readyState === ws.OPEN) ws.send(m); }, waiting: () => ws.bufferedAmount, close: (code, why) => ws.close(code, why) };
    const door = setTimeout(() => ws.close(4000, 'nothing said'), AT_THE_DOOR);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      let ok = false;
      try {
        if (me) ok = binary ? room.state(me, data) : room.note(me, data.toString());
        else if (!binary) {
          const hi = JSON.parse(data.toString());
          if (hi?.t === 'hi') { clearTimeout(door); me = room.enter(line, hi); ok = true; if (me) log(`${time()} in: ${room.people.size} on the road`); }
        }
      } catch { ok = false; }
      if (!ok) ws.close(1008, 'not understood');
    });
    ws.on('close', () => { clearTimeout(door); if (me) { room.leave(me); log(`${time()} out: ${room.people.size} on the road`); } });
  }

  const beat = setInterval(() => room.beat(), BEAT);
  // (a phone that lost its line does not say goodbye)
  const tries = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, TRY);
  const stop = () => new Promise((done) => { clearInterval(beat); clearInterval(tries); clearInterval(cfTimer); for (const ws of wss.clients) ws.close(1012, 'starting again'); http.close(() => done()); setTimeout(() => { for (const ws of wss.clients) ws.terminate(); http.closeAllConnections(); }, 1000).unref(); });
  return new Promise((up) => http.listen(env.PORT === undefined ? 5190 : Number(env.PORT), env.HOST, () => { log(`The room is open on port ${http.address().port}, for ${room.most} people`); up({ room, port: http.address().port, stop }); }));
}
const time = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { stop } = await start();
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop().then(() => process.exit(0)));
}
```

### `room.mjs`

```js
// The one room everybody drives in. It knows who is there and where they are, and tells each of them about the others: about
// those nearby at every beat, about those far away once in a while. It also carries the few notes two people near each other
// need to start talking (voice.ts in the game); the voices themselves never come here.
// Nothing is kept: who leaves is forgotten.
//
// What is said (text, JSON):    the game: hi, dress, voice, say      the room: room, in, out, dress, voice, say, full, old, idle
// Where somebody is (binary):   the game: one record (STATE)         the room: many (STATES)          see src/together/wire.ts
// The room reads only what it needs of a record, and passes it on as it came.

/** goes up when the game and the room would no longer understand each other (wire.ts has the same number) */
export const VERSION = 1;
export const RIDES = ['jeep', 'motorcycle', 'van', 'pickup'];
const STATE = 1, STATES = 2, SHORT = 35, LONG = 49, ON_FOOT = 1, TALKING = 32;

/** the beat (ms); how many of the nearest are in every beat; how often the others are (ms); and how near two people must be for a note (m) */
export const BEAT = 80;
const NEAR = 24, FAR_EVERY = 1000, NOTE = 150;
/** the map: nobody is further out than this (m) */
const EDGE = 200000;
/** notes: so many a second, and so many at once (setting up a voice takes a burst of them) */
const NOTES = 12, BURST = 120, LONGEST_NOTE = 12000;
/** positions: no more than this many a second are taken */
const MOST_STATES = 30;
/** a slow line: no more is sent to it while this much is still waiting (bytes) */
const WAITING = 64 * 1024;

/** a name as it may be shown: no marks that do something, no more than 16 letters */
export function cleanName(s) {
  const t = String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}<>&"'`\\]/gu, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/gu, ' ').trim();
  return [...t].slice(0, 16).join('').trim() || 'Traveller';
}
const paintOf = (n) => (Number.isInteger(n) && n >= 0 && n < 16 ? n : 0);

export class Room {
  /** id (1 to 255) -> the person */
  people = new Map();
  /** most: how many may be in it; idle: put out after standing still and silent so long (ms, 0: never); now: the clock (ms) */
  constructor({ most = 100, idle = 20 * 60e3, now = () => Date.now(), extras = () => ({}) } = {}) {
    Object.assign(this, { most: Math.min(most, 250), idle, now, extras });
  }

  /** somebody at the door. line: { send(textOrBytes), waiting() -> bytes, close(code, why) }. Returns the person, or null if they cannot come in */
  enter(line, hi) {
    if (hi?.v !== VERSION) { line.send(JSON.stringify({ t: 'old' })); line.close(4001, 'another version'); return null; }
    if (this.people.size >= this.most) { line.send(JSON.stringify({ t: 'full', most: this.most })); line.close(4003, 'full'); return null; }
    let id = 1;
    while (this.people.has(id)) id++;
    const now = this.now();
    const me = {
      id, line, name: cleanName(hi.name), ride: RIDES.includes(hi.ride) ? hi.ride : RIDES[0], paint: paintOf(hi.paint), voice: false,
      // the newest record, its number, and where they are
      state: null, seq: 0, x: 0, y: 0, z: 0, moved: now, room: MOST_STATES, notes: BURST, at: now,
      // what has been sent of each other person: the number of the record, and when
      had: new Uint32Array(256), when: new Float64Array(256),
    };
    for (const o of this.people.values()) { o.had[id] = 0; o.when[id] = 0; }
    // (now: a page from before the voices had their switches takes the sun's time from it)
    line.send(JSON.stringify({ t: 'room', you: id, name: me.name, most: this.most, now, people: [...this.people.values()].map(card), ...this.extras() }));
    this.tell({ t: 'in', who: card(me) });
    this.people.set(id, me);
    return me;
  }

  leave(me) {
    if (this.people.get(me.id) !== me) return;
    this.people.delete(me.id);
    this.tell({ t: 'out', id: me.id });
  }

  tell(note, but = null) {
    const s = JSON.stringify(note);
    for (const o of this.people.values()) if (o !== but) o.line.send(s);
  }

  /** each may send so much a second */
  refill(me) {
    const now = this.now(), dt = Math.max(0, now - me.at) / 1000;
    me.at = now;
    me.notes = Math.min(BURST, me.notes + dt * NOTES);
    me.room = Math.min(MOST_STATES, me.room + dt * MOST_STATES);
  }

  /** something said. Returns false if this line should be cut */
  note(me, text) {
    this.refill(me);
    if (me.notes < 1) return (me.notes -= 0.5) > -BURST;
    me.notes--;
    let n;
    try { n = JSON.parse(text); } catch { return false; }
    if (!n || typeof n !== 'object') return false;
    if (n.t === 'dress') {
      if (RIDES.includes(n.ride)) me.ride = n.ride;
      me.paint = paintOf(n.paint);
      if (n.name !== undefined) me.name = cleanName(n.name);
      // (to them as well: that is how their name is shown)
      this.tell({ t: 'dress', id: me.id, name: me.name, ride: me.ride, paint: me.paint });
    } else if (n.t === 'voice') {
      me.voice = n.on === true;
      this.tell({ t: 'voice', id: me.id, on: me.voice }, me);
    } else if (n.t === 'say') {
      const to = this.people.get(n.to);
      if (!to || to === me || !to.state || !me.state || text.length > LONGEST_NOTE || away(me, to) > NOTE * NOTE) return true;
      to.line.send(JSON.stringify({ t: 'say', from: me.id, what: n.what }));
    } else return false;
    return true;
  }

  /** where somebody is now. Returns false if this line should be cut */
  state(me, b) {
    this.refill(me);
    if (b.length < SHORT + 1 || b[0] !== STATE) return false;
    const foot = (b[1] & ON_FOOT) !== 0;
    if (b.length !== (foot ? LONG : SHORT) + 1) return false;
    if (me.room < 1) return true;
    me.room--;
    for (let o = 4; o < 16; o += 4) if (!(Math.abs(b.readFloatLE(o)) < EDGE)) return false;
    if (foot) for (let o = 36; o < 48; o += 4) if (!(Math.abs(b.readFloatLE(o)) < EDGE)) return false;
    // (somebody out of the car is where they walk)
    const at = foot ? 36 : 4, x = b.readFloatLE(at), y = b.readFloatLE(at + 4), z = b.readFloatLE(at + 8);
    const now = this.now();
    if (!me.state || (x - me.x) ** 2 + (z - me.z) ** 2 > 0.01 || b[1] & TALKING) me.moved = now;
    Object.assign(me, { x, y, z, state: Buffer.from(b.subarray(1)), seq: me.seq + 1 });
    return true;
  }

  /** one beat: to each, where the others are */
  beat() {
    const now = this.now(), all = [...this.people.values()];
    for (const me of all) {
      if (this.idle && now - me.moved > this.idle) { me.line.send(JSON.stringify({ t: 'idle' })); me.line.close(4002, 'idle'); this.leave(me); continue; }
      if (me.line.waiting() > WAITING) continue;
      const news = [];
      for (const o of all) if (o !== me && o.state && me.had[o.id] !== o.seq) news.push(o);
      if (!news.length) continue;
      if (me.state && news.length > NEAR) { for (const o of news) o.d = away(me, o); news.sort((a, b) => a.d - b.d); }
      const go = news.filter((o, i) => (me.state && i < NEAR) || now - me.when[o.id] >= FAR_EVERY);
      if (!go.length) continue;
      let n = 2;
      for (const o of go) n += 1 + o.state.length;
      const out = Buffer.allocUnsafe(n);
      out[0] = STATES; out[1] = go.length;
      n = 2;
      for (const o of go) { out[n] = o.id; o.state.copy(out, n + 1); n += 1 + o.state.length; me.had[o.id] = o.seq; me.when[o.id] = now; }
      me.line.send(out);
    }
  }
}

const card = ({ id, name, ride, paint, voice }) => ({ id, name, ride, paint, voice });
const away = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
```
