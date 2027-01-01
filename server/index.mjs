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
//   STUN_URLS     stun:stun.l.google.com:19302      how two players find the way to each other for the voice
//   CF_TURN_KEY, CF_TURN_TOKEN     fallback relay (Cloudflare TURN) for players who can't connect directly. Or both in
//                 the file .turn.json beside this one: {"key":"…","token":"…"}
//   TURN_URLS     turn:host:3478?transport=udp,turns:host:5349     a relay of your own (coturn), instead of it or as well
//   TURN_SECRET   coturn's static-auth-secret: each player gets a pass of their own from it, good for TURN_HOURS (12)
//   RELAY_ONLY    1      voices only by the relay: then no player can find out another's internet address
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
  const stun = list(env.STUN_URLS ?? 'stun:stun.l.google.com:19302'), turn = list(env.TURN_URLS), hours = Number(env.TURN_HOURS) || 12;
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

  /** the ways to another player: STUN/direct P2P first, Cloudflare/coturn TURN as fallback (unless RELAY_ONLY=1) */
  const ways = () => {
    refreshCfTurn();
    const ice = stun.length ? [{ urls: stun }] : [];
    if (cfIce.length) ice.push(...cfIce);
    if (turn.length && env.TURN_SECRET) {
      const username = `${Math.floor(Date.now() / 1000) + hours * 3600}:haven`;
      ice.push({ urls: turn, username, credential: createHmac('sha1', env.TURN_SECRET).update(username).digest('base64') });
    }
    return { ice, relay: env.RELAY_ONLY === '1' };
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
