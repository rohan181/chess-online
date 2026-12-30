# Openfile: online multiplayer chess

Next.js, Socket.IO and chess.js. Play a stranger, a friend by link, or the computer.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

Production: `npm run build`, then `npm start`. Set `PORT` to change the port. Tests: `npm test`.

A player is identified by a secret saved in their browser. To play yourself, open the
second player in a private window or another browser.

## How it works

- `server.ts` runs Next.js and Socket.IO on one port.
- `server/game.ts` holds the rules, clocks and offers for one game.
- `server/chess-server.ts` handles matchmaking, seats, reconnects and rematches.
- `lib/engine.ts` is the computer player. It thinks in the browser of the person playing it, so
  it costs the server nothing. `LEVELS` in that file sets how strong each level is.
- `lib/types.ts` defines the messages shared by server and browser.
- `lib/pieces.ts` lists the piece colours players can choose from. `lib/piece-art.ts` has the drawings behind the 2D pieces and the easy-to-read 3D ones.
- `lib/danger.ts` works out which moves are risky. It searches a few moves ahead in the background (`danger.worker.ts`), counting material only.
- `components/` is the interface. `board-scene.ts` draws the 3D board with three.js, and
  `Board.tsx` is the 2D version, also used when a device cannot draw 3D.

The server checks every move and keeps the time. The browser only draws what it is told.

## Hosting

See [DEPLOY.md](DEPLOY.md) for putting it online with Render.

It needs a host that runs one long-lived Node process. It does not run on Vercel, because
games live in server memory. A restart ends the games in progress.
