import { randomBytes, randomInt } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  BOT_LEVELS, TIME_CONTROLS, type BotLevel, type ClientEvents, type Color, type Promotion, type Reply,
  type ServerEvents, type TimeControl,
} from "../lib/types";
import { Game, GameError } from "./game";

interface SocketData {
  token: string;
  /** Recent message times, for rate limiting. */
  recent: number[];
}
type IO = Server<ClientEvents, ServerEvents, object, SocketData>;
type Client = Socket<ClientEvents, ServerEvents, object, SocketData>;
type Payload = Record<string, unknown>;

interface Options {
  /** How long a player in a timed game may be gone before losing. */
  graceMs?: number;
  timeControls?: TimeControl[];
  /** How long a move can be undone without asking. */
  freeUndoMs?: number;
}

const COLORS: Color[] = ["w", "b"];
const UNTIMED = TIME_CONTROLS.find((t) => t.initial === null)!;
const other = (c: Color): Color => (c === "w" ? "b" : "w");
const MAX_GAMES = 5000;
const HOUR = 3_600_000;
const room = (id: string) => `game:${id}`;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Attaches matchmaking and play to a Socket.IO server. Returns a cleanup function. */
export function attachChess(io: IO, { graceMs = 60_000, timeControls = TIME_CONTROLS, freeUndoMs }: Options = {}) {
  const games = new Map<string, Game>();
  const queue = new Map<string, { client: Client; name: string }>(); // one waiting player per time control
  const graceTimers = new Map<string, NodeJS.Timeout>();

  const viewers = (id: string): Client[] =>
    [...(io.sockets.adapter.rooms.get(room(id)) ?? [])]
      .map((sid) => io.sockets.sockets.get(sid))
      .filter((s): s is Client => !!s);

  const isPresent = (game: Game, color: Color) =>
    game.bot?.color === color ||
    viewers(game.id).some((s) => s.data.token === game.seats[color]?.token);

  function broadcast(game: Game) {
    const connected = { w: isPresent(game, "w"), b: isPresent(game, "b") };
    for (const s of viewers(game.id)) s.emit("state", game.stateFor(s.data.token, connected));
  }

  /** Starts or cancels the countdown for each player who is away from a timed game. */
  function checkPresence(game: Game) {
    for (const color of COLORS) {
      const key = game.id + color;
      const away = game.status === "active" && game.control.initial !== null && !isPresent(game, color);
      if (!away) {
        clearTimeout(graceTimers.get(key));
        graceTimers.delete(key);
      } else if (!graceTimers.has(key)) {
        graceTimers.set(key, setTimeout(() => {
          graceTimers.delete(key);
          // With both players gone nobody has earned the win, so the clock decides.
          if (!isPresent(game, other(color))) return;
          game.abandon(color);
          broadcast(game);
        }, graceMs));
      }
    }
  }

  function newGame(control: TimeControl) {
    if (games.size >= MAX_GAMES) throw new GameError("The server is full. Try again later.");
    let id;
    do id = randomBytes(6).toString("base64url"); while (games.has(id));
    const game = new Game(id, control, broadcast, freeUndoMs);
    game.onEnd = () => checkPresence(game);
    games.set(id, game);
    return game;
  }

  function newBotGame(player: { token: string; name: string }, color: Color, level: BotLevel) {
    const game = newGame(UNTIMED);
    const botColor = other(color);
    game.bot = { color: botColor, level };
    game.sit(color, player);
    game.sit(botColor, { token: randomBytes(24).toString("hex"), name: `Computer (${level})` });
    return game;
  }

  function drop(game: Game) {
    game.dispose();
    games.delete(game.id);
  }

  function findControl(id: unknown) {
    const control = timeControls.find((t) => t.id === id);
    if (!control) throw new GameError("Unknown time control.");
    return control;
  }

  function findGame(id: unknown) {
    const game = typeof id === "string" ? games.get(id) : undefined;
    if (!game) throw new GameError("This game does not exist or has expired.");
    return game;
  }

  function unqueue(client: Client) {
    for (const [key, entry] of queue) if (entry.client === client) queue.delete(key);
  }

  io.use((client, next) => {
    const { token } = client.handshake.auth;
    if (typeof token !== "string" || !/^[\w-]{20,64}$/.test(token)) return next(new Error("Missing player token"));
    client.data.token = token;
    client.data.recent = [];
    next();
  });

  io.on("connection", (client) => {
    const { token } = client.data;

    /** Registers a handler; its return value or error becomes the reply. */
    function on(event: keyof ClientEvents, handler: (p: Payload) => object | void) {
      client.on(event as never, ((payload: unknown, ack: unknown) => {
        let reply: Reply;
        try {
          const now = Date.now();
          client.data.recent = client.data.recent.filter((t) => now - t < 5000);
          if (client.data.recent.push(now) > 60) throw new GameError("Slow down a little.");
          reply = { ok: true, ...handler(payload && typeof payload === "object" ? (payload as Payload) : {}) };
        } catch (error) {
          if (!(error instanceof GameError)) console.error(`"${event}" failed:`, error);
          reply = { ok: false, error: error instanceof GameError ? error.message : "Something went wrong." };
        }
        if (typeof ack === "function") ack(reply);
      }) as never);
    }

    /** Registers a handler for an action only a seated player may take. */
    function onPlay(event: keyof ClientEvents, handler: (game: Game, color: Color, p: Payload) => void) {
      on(event, (p) => {
        const game = findGame(p.id);
        const color = game.colorOf(token);
        if (!color) throw new GameError("You are watching this game.");
        handler(game, color, p);
        broadcast(game);
      });
    }

    const nameFrom = (p: Payload) => text(p.name, 20) || "Guest";

    on("create", (p) => {
      const control = findControl(p.timeControl);
      const mine = [...games.values()].filter((g) => g.status === "waiting" && g.colorOf(token));
      if (mine.length >= 5) drop(mine[0]);
      const color = COLORS.find((c) => c === p.color) ?? COLORS[randomInt(2)];
      const game = newGame(control);
      game.sit(color, { token, name: nameFrom(p) });
      return { id: game.id };
    });

    on("computer", (p) => {
      const level = BOT_LEVELS.find((l) => l === p.level);
      if (!level) throw new GameError("Unknown level.");
      const mine = [...games.values()].filter((g) => g.bot && g.colorOf(token));
      if (mine.length >= 5) drop(mine[0]);
      const color = COLORS.find((c) => c === p.color) ?? COLORS[randomInt(2)];
      return { id: newBotGame({ token, name: nameFrom(p) }, color, level).id };
    });

    on("queue", (p) => {
      const control = findControl(p.timeControl);
      const name = nameFrom(p);
      unqueue(client);
      const waiting = queue.get(control.id);
      if (!waiting || waiting.client.data.token === token) {
        queue.set(control.id, { client, name });
        return;
      }
      const game = newGame(control);
      queue.delete(control.id);
      const color = COLORS[randomInt(2)];
      game.sit(color, { token, name });
      game.sit(other(color), { token: waiting.client.data.token, name: waiting.name });
      checkPresence(game);
      client.emit("matched", { id: game.id });
      waiting.client.emit("matched", { id: game.id });
    });

    on("unqueue", () => unqueue(client));

    on("watch", (p) => {
      const game = findGame(p.id);
      client.join(room(game.id));
      checkPresence(game);
      broadcast(game);
    });

    on("leave", (p) => {
      const game = findGame(p.id);
      client.leave(room(game.id));
      checkPresence(game);
      broadcast(game);
    });

    on("sit", (p) => {
      const game = findGame(p.id);
      if (game.colorOf(token)) throw new GameError("You are already in this game.");
      const color = COLORS.find((c) => !game.seats[c]);
      if (!color) throw new GameError("Someone else has already joined.");
      game.sit(color, { token, name: nameFrom(p) });
      checkPresence(game);
      broadcast(game);
    });

    function play(game: Game, color: Color, p: Payload) {
      if (typeof p.from !== "string" || typeof p.to !== "string") throw new GameError("That move is not legal.");
      const promotion = ["q", "r", "b", "n"].includes(p.promotion as string) ? (p.promotion as Promotion) : undefined;
      game.move(color, Number(p.ply), { from: p.from, to: p.to, promotion });
    }

    onPlay("move", play);
    onPlay("botMove", (game, _, p) => {
      if (!game.bot) throw new GameError("You are not playing the computer.");
      play(game, game.bot.color, p);
    });

    onPlay("resign", (game, color) => game.resign(color));
    onPlay("draw", (game, color, p) => game.draw(color, p.accept === true));

    onPlay("undo", (game, color, p) => {
      if (p.action !== "ask" && p.action !== "allow" && p.action !== "decline") throw new GameError("Unknown request.");
      game.undo(color, Number(p.ply), p.action);
    });

    onPlay("chat", (game, color, p) => {
      const message = text(p.text, 200);
      if (message) game.say(color, message);
    });

    onPlay("rematch", (game, color) => {
      if (game.status !== "over") throw new GameError("This game is not over yet.");
      if (game.bot) {
        const next = newBotGame(game.seats[color]!, other(color), game.bot.level);
        io.to(room(game.id)).emit("rematch", { from: game.id, id: next.id });
        return;
      }
      if (game.rematchOffer === null) game.rematchOffer = color;
      if (game.rematchOffer === color) return;
      const next = newGame(game.control);
      next.sit("w", game.seats.b!);
      next.sit("b", game.seats.w!);
      game.rematchOffer = null;
      checkPresence(next);
      io.to(room(game.id)).emit("rematch", { from: game.id, id: next.id });
    });

    // Rooms are still populated during "disconnecting", so note them and act once left.
    let left: string[] = [];
    client.on("disconnecting", () => {
      left = [...client.rooms];
    });
    client.on("disconnect", () => {
      unqueue(client);
      for (const game of left.map((r) => games.get(r.replace("game:", "")))) {
        if (!game) continue;
        checkPresence(game);
        broadcast(game);
      }
    });
  });

  const sweeper = setInterval(() => {
    for (const game of games.values()) {
      const idle = Date.now() - game.lastActivity;
      if (idle < (game.status === "over" ? HOUR : 24 * HOUR)) continue;
      drop(game);
    }
  }, 5 * 60_000);

  return () => {
    clearInterval(sweeper);
    graceTimers.forEach((t) => clearTimeout(t));
    games.forEach((g) => g.dispose());
  };
}
