# Haven: everybody is on the road together, kept simple

Your request of 1 January 2027: nobody should have to make or join a room, and there should only be a few things to it. The first plan had too much in it. This is what it became.

It is on the branch `better-scenery`, and tested without a browser. **It is not on `main` yet, so not on the live site.**

## What there is

1. **Everybody is in the room by itself.** You press Drive, and you are on the road with everybody else. No Join, no Leave.
2. **Your microphone: on or off.** `U`, or the microphone button. It is off until you switch it on.
3. **The other players' voices: on or off.** One switch for all of them, and the game remembers it. **Mute** next to each player is for one person only: then you don't hear them, and they don't hear you.
4. **Names.** You see each player's name over their vehicle, in the list and on the big map. You can write your own name in the same sheet (`O`). It isn't needed: without one you are "Traveller 482".
5. **Privacy**, see below.

The top of the screen shows how many are there:

| When | The top shows |
|---|---|
| Others are there | **● 12 on the road** (green dot, you are counted) |
| Nobody else is there | **Only you on the road** |
| The line broke | **Connecting…** |
| The room can't be reached | **Driving alone** |

A click on it (or `O`) opens "Players and voice": your name, the two switches, and the list of players. On a phone it is a tile in the Menu, with the number under it.

## Privacy

- Your microphone is off at the start. The browser asks you before it gives it to the game.
- Nothing is recorded, and nothing is saved on the server.
- Others see only the name you write, or "Traveller 482", a new number each time. Your name is kept in your own browser, not on the server.
- **Nobody can find out your internet address.** Every voice goes through a relay (Cloudflare's), so two players never link directly. The relay can't listen: only the two players have the key.
- On your home network (when you try it here) voices go directly, because there is nothing to hide there.

**What that costs:** on the live site the voices only work with a relay. The server that is online uses Cloudflare's. Each listener costs about 50 kbit/s in and the same out while somebody near them talks. Without the relay everybody still sees each other, and the game says that voices don't work just now.

## What I took out again

Join and Leave, the same sun for everybody (`N` and `T` are your own again), and the link for friends. Each can come back if you miss it.

"Go there" to another player was out too. It is back since 2 January 2027, from the big map and from the list of players: see `MULTIPLAYER.md`.

## How it behaves

- If somebody stands where you start, you start a little further along. The road behind the vehicle shifts once at the beginning of the camera's swing. To be looked at.
- Within 200 m of the start nobody is in anybody's way.
- If the room can't be reached, you notice nothing. You drive alone, and it keeps trying.
- If you stand still for 20 minutes, or put the page in the background for 3 minutes, you give up your place and come back by yourself.
- If all 100 places are taken, you drive alone and come in as soon as one is free.

## Still to do

| What | When |
|---|---|
| Your look at it, in real browsers and on real phones | You |
| Put the new version on the live site and on the server | When you say so. The live site has the first version, where you press Join |
| A second room by itself when the first is full | When you say so, see `MULTIPLAYER.md` |

Strangers can talk to each other now without having asked for it. There is Mute and the switch, but nobody can be reported or banned. Bad words in names are not filtered.
