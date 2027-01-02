# Haven: driving together

Your request of 1 January 2027: one room for up to 100 people on the same map, and you can talk to whoever is close. The code is written and tested on this computer. The room server is online at `signaling-leh.pixlbrew.space`. It still runs the first version, see "Updating the server" below.

It was made simpler on the same day: everybody is in the room by itself, and there are only two switches. See `TOGETHER-BY-DEFAULT.md`.

## Where we are

| Part | Status |
|---|---|
| The room server, up to 100 people | Built, tested with 100 made-up players |
| Seeing each other: vehicles, people on foot, names, map | Built (waiting for your look) |
| Proximity voice | Built, tested with real voice links between made-up players (waiting for your try) |
| In the room by itself, your own name, two switches, privacy | Built (waiting for your look), not committed yet |
| Playing alone stays as it was | Checked: the drive is the same as before |
| Trying it on real phones and in real browsers | **To do** (you) |
| Putting the server online | Done, with Cloudflare's relay for the voices |
| The new version on the server | **To do** |
| A second room by itself when the first is full | **To do** (later, when you say so), see "A second room" below |

## How it works for a player

1. Press Drive. You are on the same road as everybody else, and the top shows how many there are.
2. Come close to somebody and talk. `U` or the microphone button switches your microphone on and off. It is off until you switch it on.
3. `O`, or a click on the number at the top, opens **Players and voice**: your name, your microphone, the other players' voices, and **Mute** for each player. On a phone: **Menu → Players and voice**.

What you see and can do:

- The others' vehicles in their colours, with lights, brake lights, turning wheels and names. People on foot too.
- **Somebody with a flat tyre:** the tyre is flat on the ground while they limp on. When they stop to change it, you see them at it: crouched at the wheel with the jack and the brace, the wheel off, the spare fetched from the back and rolled round, the old one lying there meanwhile. At night they have the lantern, and the torch on their head. The list of players says **Changing a wheel**. Both need this version of the game; the room server needs nothing new.
- **Somebody's camp:** you see their tent where it stands, the box with the stove, the stools and the lantern, and their fire, high or low. The camper van has its roof up and its awning out. At night the tent and the fire glow from far off, and who sits on a stool is seen sitting there. It is gone when they pack up or leave. Nobody can walk or drive through a tent. The list of players says **In camp**. It shows after about two seconds. With more than 24 others in the room, it takes longer for those furthest away. You can't sit on their stools yet. Both need this version of the game; the room server needs nothing new.
- Names stand over the others when you look from outside: clear up to 45 m, fading out until 150 m. They are not shown in the driver's seat.
- They are green dots on the small map, and stand on the big map with their names.
- **Go to anybody:** open the big map (`G`), pick a player from the list or by their green dot, and press **Go to …**. Or `O`, then **Go there** beside their name. You stand about 11 m behind them on the road, or beside them on open ground if they have left it. If there is no room near them (a summit, a steep slope), you come to the nearest road, and a marker shows the rest of the way. If they drive on, the marker follows them. You have to be in your vehicle, with the tent packed.
- Everybody can come to everybody, without asking first.
- You can't drive through each other. If somebody blocks you for 4 seconds, you get through.
- You hear their engines and horns when they are near.
- The time of day is your own, as when you play alone.
- If the line breaks, you come back by yourself.
- **Mute** in the list: you don't hear somebody any more, and they don't hear you.

## The voice

- As loud as it gets up to 8 m, quieter further away, gone at 60 m. It comes from the side the other one is on.
- On the live site every voice goes **through a relay** (Cloudflare's), so that no player can find out another's internet address. The relay can't listen. Without it there are no voices, only the driving.
- On the home network voices go straight from one to the other, so you can try it here without a relay.
- You talk with up to 8 people at once (6 on a phone): the nearest ones.
- The microphone only works on `https` addresses and on `localhost`. That is a rule of the browsers.
- With loudspeakers there can be some echo. Headphones are better.

## How it is built

```
your game  ── where you are, 12 times a second ──▶  room server  ──▶  everybody else's game
your game  ◀──────── voice ────────▶  relay  ◀─────────▶  a game close by
```

| Where | What |
|---|---|
| `server/index.mjs` | The server: who may come in, the settings, `/health` |
| `server/room.mjs` | The one room: who is there, where, and who has to know it |
| `src/together/door.ts` | The number at the top and the keys. The only part the game loads at once |
| `src/together/together.ts` | Everything together. Loaded while the start screen shows |
| `src/together/net.ts`, `wire.ts` | The line to the room, and what is said on it |
| `src/together/person.ts`, `crowd.ts`, `models.ts`, `tags.ts` | The others: how they move, how they look, their names |
| `src/together/camped.ts`, `camps.ts`, `lanterns.ts` | The others' camps: how one is told in small pieces, how it looks, and the light on the ground |
| `src/together/voice.ts`, `noises.ts` | The voices; engines and horns |
| `src/together/panel.ts` | The sheet with your name, the two switches and the players |

- The 24 nearest people are updated 12 times a second, those further away once a second.
- Nothing is saved on the server. Who leaves is forgotten.
- There are no accounts. You can write a name (up to 16 letters, kept in your own browser); without one you are "Traveller" and a number, a new one each time.

## Try it here

Two terminals:

```
npm --prefix server install     # only the first time
npm run room                    # the room server
npm run dev                     # the game
```

Open the game in two windows, and press Drive in both. Two windows on one computer have one microphone, so for the voice use two devices. A window in the background doesn't talk or listen, so keep the two side by side.

## Updating the server

Put the new `server/index.mjs` and `server/room.mjs` on it, keep its `.turn.json`, and start it again. Everybody in it comes back by themselves. The new game also works with the server as it is now. What the update brings:

- A name changed while driving is seen at once. Until then the others see it only after you come in again.
- Up to 100 people from one internet address, not 30. (`PER_ADDRESS=100` does the same.)

Old pages that are still open go on working with the new server.

## Setting up another one from nothing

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
| `PER_ADDRESS` | 100 people from one internet address (many phones in India share one) |
| `IDLE_MINUTES` | 20: who stands still and silent so long has to make room |
| `TURN_URLS`, `TURN_SECRET` | The voice relay, see below. Without it there are no voices |

**2. A relay for the voice (TURN).** All voices on the live site go through it: that keeps everybody's internet address hidden, and it also works on mobile data. `coturn` is free and can run on the same machine. Each listener costs roughly 50 kbit/s in and the same out while the two are close to each other.

**3. Tell the site where the room is.** In Vercel, set `VITE_ROOM` to `wss://room.pixlbrew.space/room` (the real name) and deploy again. Without it the site shows nothing of this, so the code can go to `main` before the server exists.

**4. Look:** `https://room.pixlbrew.space/health` has to answer something like `{"people":0,"most":100,"v":1}`.

## To know before it goes live

- **Strangers talk to each other.** There is a Mute button and a switch for all voices, but nobody can be reported or banned. Bad words in names are not filtered.
- **New versions:** when the game and the server no longer fit each other, old pages are told to load again.
- **Starting the server again** throws nobody out for long: everybody comes back by themselves, at most about 20 seconds after it runs again.

## Later, if you want it

- A filter for bad names.
- The same sun for everybody: taken out to keep it simple.
- A way to report or ban somebody.
- Private rooms for friends, by a link.
- The same weather for everybody, dust behind their tyres, sitting on a stool in somebody else's camp.

## A second room, by itself (to do later)

You asked on 1 January 2027 to write this down and build it later. Best done before the game is advertised, because that is when the room is most likely to fill up.

**How it is now:**

- There is one room with 100 places. Number 101 goes on driving alone, and comes in by itself as soon as a place is free.
- A place is free again when somebody leaves, about 15 to 30 seconds after somebody's internet drops, or after 20 minutes of standing still and silent.

**How it should be:**

- When Room 1 is full, the next player goes into Room 2 without having to do anything. When that is full, Room 3, and so on.
- New players always go into the fullest room that still has a place, so nobody drives in an empty room while others are together.
- An empty room closes by itself. Room 1 always stays.
- Whoever lost their line goes back to their own room if there is still a place, else to another one.
- People in different rooms can't see or hear each other. If friends should be able to meet, they need a way to choose the room, for example a link that carries it. To be decided then: it would be one more thing in the sheet.

**What has to change:**

| Where | What |
|---|---|
| `server/index.mjs` | Keep several rooms in the one program, and choose one for each player. The limit on open lines (now 100 + 50) has to count all rooms. A new setting for the most rooms, for example `ROOMS=5`. `/health` lists each room |
| `server/room.mjs` | Nearly nothing: a room already keeps its people to itself. It only needs its number |
| `src/together/net.ts`, `wire.ts` | Say which room is wished for, and hear which one it became |
| `src/together/panel.ts`, `together.ts` | Only if friends should be able to choose the room |
| `SERVER.md` | It holds a copy of the server's code and settings, so it has to be brought up to date |

**What it costs:** each full room needs about 14% of one processor core and 10.5 Mbit/s, as Room 1 does. It stays one program on one server.

**To test:** 250 made-up players land in three rooms; nobody hears or sees another room; the rooms close when they are empty; number 101 is let in and not turned away.

## How it was tested

All without a browser, with the tests in `../light-tools`:

| Test | Result |
|---|---|
| The server with 100 players (`room.mjs`) | All good; half of the news is there within 45 ms, 95% within 89 ms; number 101 is told that it is full; nobody is told an internet address |
| The whole game with made-up players (`together.ts`) | 70 of 70 |
| In the room by itself: alone, with others, a full room, no server, the page in the background (`byitself.ts`) | 74 of 74 |
| Voices between people with real links (`voices.ts`) | 40 of 40, six times in a row |
| Voices through a real relay on this computer, and every note searched for addresses (`relay.ts`) | 19 of 19: only the relay's address is ever told |
| The whole game on a phone, with a voice both ways (`togetherphone.ts`) | 37 of 37 |
| Driving alone, old game against new (`samedrive.ts`) | The same |
| Everything by touch on a phone, without and with the room (`touchall.ts`) | 102 of 102 |
| Pictures on the laptop's graphics card (the first version) | Right by day, by night, from the driver's seat and on a phone's size |

Not tested: real phones and browsers, a real internet line, coturn itself.

With four others close by, a picture took the laptop's card 3 to 8 ms longer at full size; at a phone's size there was no clear difference. Somebody who plays alone loads nothing extra except about 3 KB for the button.
