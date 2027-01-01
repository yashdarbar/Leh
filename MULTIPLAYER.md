# Haven: driving together

Your request of 1 January 2027: one room for up to 100 people on the same map, and you can talk to whoever is close. The code is written and tested on this computer. The server is **not** deployed yet, and until it is, the live site shows nothing of this.

## Where we are

| Part | Status |
|---|---|
| The room server, up to 100 people | Built, tested with 100 made-up players |
| Seeing each other: vehicles, people on foot, names, map | Built (waiting for your look) |
| Proximity voice | Built, tested with real voice links between made-up players (waiting for your try) |
| The option in the game: button, phone menu, sheet | Built (waiting for your look) |
| Playing alone stays as it was | Checked: the drive is the same as before |
| Trying it on real phones and in real browsers | **To do** (you) |
| Putting the server online | **To do** (later, when you say so) |

## How it works for a player

1. Press `O` or the **Together** button at the top. On a phone: **Menu → Drive together**.
2. Write a name, press **Join**. You are on the same road as everybody else.
3. Come close to somebody and talk. `U` or the microphone button switches your microphone on and off. It is off until you switch it on.

What you see and can do:

- The others' vehicles in their colours, with lights, brake lights, turning wheels and names. People on foot too.
- They are green dots on the small map, and stand on the big map with their names.
- **Go there** in the list takes you straight to a friend.
- You can't drive through each other. If somebody blocks you for 4 seconds, you get through.
- You hear their engines and horns when they are near.
- The time of day is the same for everybody. You can switch that off for yourself.
- If the line breaks, you come back by yourself.
- **Mute** in the list: you don't hear somebody any more, and they don't hear you.
- `https://<the site>/?together=1` opens the sheet by itself. That is the link to send to friends.

## The voice

- As loud as it gets up to 8 m, quieter further away, gone at 60 m. It comes from the side the other one is on.
- Voices go **straight from one player to the other**. They never pass through our room server, so they cost it nothing.
- You talk with up to 8 people at once (6 on a phone): the nearest ones.
- The microphone only works on `https` addresses and on `localhost`. That is a rule of the browsers.
- With loudspeakers there can be some echo. Headphones are better.

## How it is built

```
your game  ── where you are, 12 times a second ──▶  room server  ──▶  everybody else's game
your game  ◀────────────── voice, directly ─────────────▶  a game close by
```

| Where | What |
|---|---|
| `server/index.mjs` | The server: who may come in, the settings, `/health` |
| `server/room.mjs` | The one room: who is there, where, and who has to know it |
| `src/together/door.ts` | The button and the keys. The only part the game loads at the start |
| `src/together/together.ts` | Everything together. Loaded when somebody opens the sheet |
| `src/together/net.ts`, `wire.ts` | The line to the room, and what is said on it |
| `src/together/person.ts`, `crowd.ts`, `models.ts`, `tags.ts` | The others: how they move, how they look, their names |
| `src/together/voice.ts`, `noises.ts` | The voices; engines and horns |
| `src/together/panel.ts` | The sheet where you join |

- The 24 nearest people are updated 12 times a second, those further away once a second.
- Nothing is saved on the server. Who leaves is forgotten.
- There are no accounts. Anybody who opens the site can join.

## Try it here

Two terminals:

```
npm --prefix server install     # only the first time
npm run room                    # the room server
npm run dev                     # the game
```

Open the game in two windows, and press `O` in both. Two windows on one computer have one microphone, so for the voice use two devices. A window in the background doesn't talk or listen, so keep the two side by side.

## Putting it online (later)

**1. A server for the room.** The site itself is on Vercel, but the room needs a program that runs all the time, so it needs its own small server with Node 20 or newer.

- One small machine is enough: with 100 people it used about 14% of one processor core here.
- Exactly **one** copy of it may run. Two copies would be two separate rooms.
- It needs a name of its own with `https`, for example `room.pixlbrew.space`.
- Near the players is best (Mumbai, for India).
- Traffic with a full room: about 10.5 Mbit/s, or around 110 GB for a full day at 100 people. A usual day is far less.
- Start: `npm install`, then `npm start` in `server/`. Settings:

| Setting | Meaning |
|---|---|
| `ORIGINS` | The sites whose game may join. Already `https://havens.pixlbrew.space` |
| `BEHIND_PROXY=1` | If the host puts a proxy before it. Most do |
| `PORT` | 5190 if nothing is said |
| `MOST` | 100 people |
| `PER_ADDRESS` | 30 people from one internet address |
| `IDLE_MINUTES` | 20: who stands still and silent so long has to make room |
| `TURN_URLS`, `TURN_SECRET` | The voice relay, see below |
| `RELAY_ONLY=1` | All voices through the relay |

**2. A relay for the voice (TURN).** Many phones on mobile data can't reach each other directly. Without a relay the voice doesn't work for them; the driving does. `coturn` is free and can run on the same machine. Each voice that goes through it costs roughly 50 kbit/s in and the same out.

**3. Tell the site where the room is.** In Vercel, set `VITE_ROOM` to `wss://room.pixlbrew.space/room` (the real name) and deploy again. Without it the site has no "Together" button, so the code can go to `main` before the server exists.

**4. Look:** `https://room.pixlbrew.space/health` has to answer something like `{"people":0,"most":100,"v":1}`.

## To know before it goes live

- **Internet addresses:** with direct voices, two people who talk can find out each other's internet address. The sheet says so. `RELAY_ONLY=1` prevents it, but then every voice costs traffic.
- **Strangers talk to each other.** There is a Mute button, but nobody can be reported or banned, and names aren't checked for bad words. I would add at least a name filter before you advertise it.
- **New versions:** when the game and the server no longer fit each other, old pages are told to load again.
- **Starting the server again** throws nobody out for long: everybody comes back by themselves, at most about 20 seconds after it runs again.

## Later, if you want it

- A "Drive together" button on the home screen (not touched, as you asked for it to stay as it is).
- A filter for bad names, and a way to report or ban somebody.
- Private rooms for friends, by a link.
- The same weather for everybody, others' tents, dust behind their tyres.
- More than one room when 100 is not enough.

## How it was tested

All without a browser, with the tests in `../light-tools`:

| Test | Result |
|---|---|
| The server with 100 players for 12 s | All good; half of the news is there within 43 ms, 95% within 85 ms; number 101 is told that it is full |
| The whole game with made-up players (`together.ts`) | 59 of 59 |
| Voice between three players with real links (`voices.ts`) | 40 of 40 |
| The whole game on a phone, with a voice both ways (`togetherphone.ts`) | 33 of 33 |
| Driving alone, old game against new (`samedrive.ts`) | The same |
| Everything by touch on a phone, alone (`touchall.ts`) | 102 of 102 |
| Pictures on the laptop's graphics card | Right by day, by night, from the driver's seat and on a phone's size |

With four others close by, a picture took the laptop's card 3 to 8 ms longer at full size; at a phone's size there was no clear difference. Somebody who plays alone loads nothing extra except about 3 KB for the button.
