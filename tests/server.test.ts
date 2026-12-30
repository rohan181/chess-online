import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { Server } from "socket.io";
import { io, type Socket } from "socket.io-client";
import { TIME_CONTROLS, type ClientEvents, type GameState, type Reply, type ServerEvents } from "../lib/types";
import { attachChess } from "../server/chess-server";

const http = createServer();
const server = new Server(http);
const stop = attachChess(server, {
  graceMs: 300,
  freeUndoMs: 600, // long enough not to run out by itself on a busy computer
  timeControls: [...TIME_CONTROLS, { id: "fast", label: "", kind: "", initial: 400, increment: 0 }],
});
const clients: Player[] = [];
let count = 0;

class Player {
  socket: Socket<ServerEvents, ClientEvents>;
  state!: GameState;
  matched?: string;
  rematch?: string;
  constructor(readonly token = `test-token-number-${String(++count).padStart(6, "0")}`) {
    this.socket = io(`http://localhost:${(http.address() as AddressInfo).port}`, { auth: { token }, transports: ["websocket"], forceNew: true });
    this.socket.on("state", (s) => (this.state = s));
    this.socket.on("matched", (m) => (this.matched = m.id));
    this.socket.on("rematch", (m) => (this.rematch = m.id));
    clients.push(this);
  }
  send(event: keyof ClientEvents, payload: object = {}): Promise<Reply<{ id?: string }>> {
    return (this.socket as Socket).timeout(3000).emitWithAck(event, payload);
  }
}

async function until(check: () => unknown, what: string) {
  for (const end = Date.now() + 3000; Date.now() < end; ) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail(`timed out waiting for: ${what}`);
}

async function start(timeControl = "5+0") {
  const white = new Player();
  const black = new Player();
  const made = await white.send("create", { name: "Ann", timeControl, color: "w" });
  assert.ok(made.ok);
  const id = made.id!;
  await white.send("watch", { id });
  await black.send("watch", { id });
  assert.ok((await black.send("sit", { id, name: "Bo" })).ok);
  await until(() => white.state?.status === "active", "game start");
  return { white, black, id };
}

async function play(g: Awaited<ReturnType<typeof start>>, moves: string) {
  for (const [i, m] of moves.split(" ").entries()) {
    const p = i % 2 ? g.black : g.white;
    const reply = await p.send("move", { id: g.id, ply: i, from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    assert.ok(reply.ok, `${m}: ${JSON.stringify(reply)}`);
  }
}

before(() => new Promise<void>((r) => http.listen(0, r)));
after(() => {
  clients.forEach((c) => c.socket.disconnect());
  stop();
  server.close();
});

test("invite game ends in checkmate", async () => {
  const g = await start();
  await play(g, "f2f3 e7e5 g2g4 d8h4");
  await until(() => g.white.state.status === "over", "mate");
  assert.deepEqual(g.white.state.result, { winner: "b", reason: "checkmate" });
  assert.equal(g.white.state.moves.at(-1)!.san, "Qh4#");
});

test("rejects illegal, out-of-turn, stale and spectator actions", async () => {
  const g = await start();
  const guest = new Player();
  await guest.send("watch", { id: g.id });
  const e2e4 = { id: g.id, ply: 0, from: "e2", to: "e4" };
  assert.equal((await g.white.send("move", { ...e2e4, to: "e5" })).ok, false);
  assert.equal((await g.black.send("move", { ...e2e4, from: "e7", to: "e5" })).ok, false);
  assert.equal((await guest.send("move", e2e4)).ok, false);
  assert.equal((await guest.send("resign", { id: g.id })).ok, false);
  assert.equal((await guest.send("sit", { id: g.id, name: "X" })).ok, false);
  assert.equal((await g.white.send("move", { ...e2e4, ply: 2 })).ok, false);
  assert.equal((await g.white.send("move", {})).ok, false);
  assert.equal(guest.state.you, null);
  assert.equal(guest.state.moves.length, 0);
  assert.ok(!JSON.stringify(guest.state).includes("test-token"), "tokens must stay private");
});

test("promotion, castling and en passant", async () => {
  const g = await start();
  await play(g, "e2e4 a7a6 e4e5 d7d5 e5d6 a6a5 d6c7 a5a4 c7b8n a4a3 g1f3 h7h6 f1e2 h6h5 e1g1");
  assert.deepEqual(g.white.state.moves.filter((_, i) => [4, 8, 14].includes(i)).map((m) => m.san), ["exd6", "cxb8=N", "O-O"]);
});

test("threefold repetition draws", async () => {
  const g = await start();
  await play(g, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
  await until(() => g.black.state.status === "over", "draw");
  assert.deepEqual(g.black.state.result, { winner: null, reason: "repetition" });
});

test("clock runs out", async () => {
  const g = await start("fast");
  await play(g, "e2e4");
  await until(() => g.white.state.status === "over", "flag");
  assert.deepEqual(g.white.state.result, { winner: "w", reason: "timeout" });
  assert.equal(g.white.state.clocks!.b, 0);
});

test("matchmaking pairs by time control and never with yourself", async () => {
  const [a, b, c] = [new Player(), new Player(), new Player()];
  const aAgain = new Player(a.token);
  await a.send("queue", { name: "A", timeControl: "3+2" });
  await c.send("queue", { name: "C", timeControl: "10+0" });
  await aAgain.send("queue", { name: "A", timeControl: "3+2" });
  assert.equal(aAgain.matched, undefined);
  await b.send("queue", { name: "B", timeControl: "3+2" });
  await until(() => aAgain.matched && b.matched, "match");
  assert.equal(aAgain.matched, b.matched);
  assert.equal(c.matched, undefined);
});

test("cancelled search is not matched", async () => {
  const [a, b] = [new Player(), new Player()];
  await a.send("queue", { name: "A", timeControl: "1+0" });
  await a.send("unqueue");
  await b.send("queue", { name: "B", timeControl: "1+0" });
  assert.equal(b.matched, undefined);
});

test("reconnecting keeps the seat; staying away forfeits", async () => {
  const g = await start();
  g.black.socket.disconnect();
  await until(() => g.white.state.players.b!.connected === false, "black away");
  const back = new Player(g.black.token);
  await back.send("watch", { id: g.id });
  await until(() => g.white.state.players.b!.connected, "black back");
  assert.equal(back.state.you, "b");
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(g.white.state.status, "active");
  back.socket.disconnect();
  await until(() => g.white.state.status === "over", "forfeit");
  assert.deepEqual(g.white.state.result, { winner: "w", reason: "abandonment" });
});

test("draw offers, resignation, chat and rematch", async () => {
  const g = await start();
  const both = { id: g.id, accept: true };
  await g.white.send("draw", both);
  await g.black.send("draw", { ...both, accept: false });
  assert.equal((await g.white.send("draw", both)).ok, false, "no repeat offers on the same move");
  await g.white.send("chat", { id: g.id, text: "  good   luck " });
  await until(() => g.black.state.chat[0]?.text === "good luck", "chat");
  await g.black.send("draw", both);
  await g.white.send("draw", both);
  await until(() => g.black.state.status === "over", "agreed draw");
  assert.equal(g.black.state.result!.reason, "agreement");

  await g.white.send("rematch", { id: g.id });
  assert.equal(g.white.rematch, undefined);
  await g.black.send("rematch", { id: g.id });
  await until(() => g.white.rematch, "rematch");
  const id = g.white.rematch!;
  await g.white.send("watch", { id });
  await until(() => g.white.state.id === id, "new game");
  assert.equal(g.white.state.you, "b", "colours swap");
  await g.white.send("resign", { id });
  assert.deepEqual(g.white.state.result, { winner: "w", reason: "resignation" });
});

const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sans = (p: Player) => p.state.moves.map((m) => m.san).join(" ");

test("a move can be undone freely for a moment, once", async () => {
  const g = await start("3+2");
  await play(g, "e2e4");
  assert.equal((await g.black.send("undo", { id: g.id, ply: 1, action: "ask" })).ok, false, "not the opponent's move");
  assert.ok((await g.white.send("undo", { id: g.id, ply: 1, action: "ask" })).ok);
  await until(() => g.black.state.moves.length === 0, "undone for both");
  assert.equal(g.white.state.running, "w");
  assert.ok(g.white.state.clocks!.w <= 180_000, "the increment is returned");
  assert.ok(g.white.state.clocks!.b === 180_000);

  await play(g, "d2d4");
  await until(() => g.white.state.moves.length === 1, "new move");
  assert.equal(g.white.state.undo.freeMs, 0, "no second free undo of the same move");
  await g.white.send("undo", { id: g.id, ply: 1, action: "ask" });
  await until(() => g.black.state.undoOffer === "w", "now it must be asked for");
  assert.equal(sans(g.black), "d4");
});

test("later undo needs permission and takes back one move", async () => {
  const g = await start();
  await play(g, "e2e4 d7d5 e4d5 d8d5");
  // White asks after the reply, so both the reply and White's move go.
  const ask = { id: g.id, ply: 4, action: "ask" };
  await g.white.send("undo", ask);
  await until(() => g.black.state.undoOffer === "w", "request");
  assert.equal(g.black.state.moves.length, 4, "nothing moves until allowed");
  assert.equal((await g.white.send("undo", { ...ask, action: "allow" })).ok, false, "cannot allow your own");
  await g.black.send("undo", { ...ask, action: "decline" });
  await until(() => g.white.state.undo.ask === "used", "declined");
  assert.equal(g.white.state.undoOffer, null);
  assert.equal((await g.white.send("undo", ask)).ok, false, "no nagging");

  await later(650);
  await g.black.send("undo", ask);
  await until(() => g.white.state.undoOffer === "b", "black asks");
  await g.white.send("undo", { ...ask, action: "allow" });
  await until(() => g.black.state.moves.length === 3, "allowed");
  assert.equal(sans(g.black), "e4 d5 exd5");
  assert.ok((await g.black.send("move", { id: g.id, ply: 3, from: "g8", to: "f6" })).ok);

  await g.white.send("undo", ask);
  await g.black.send("undo", { ...ask, action: "allow" });
  await until(() => g.white.state.moves.length === 2, "two plies back");
  assert.equal(sans(g.white), "e4 d5");
  assert.ok((await g.white.send("move", { id: g.id, ply: 2, from: "b1", to: "c3" })).ok);
});

test("undone positions do not count towards repetition, and playing on declines", async () => {
  const g = await start();
  await play(g, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1");
  await g.white.send("undo", { id: g.id, ply: 7, action: "ask" });
  await g.white.send("move", { id: g.id, ply: 6, from: "f3", to: "g1" });
  await later(650);
  await g.white.send("undo", { id: g.id, ply: 7, action: "ask" });
  await until(() => g.black.state.undoOffer === "w", "request");
  await g.black.send("move", { id: g.id, ply: 7, from: "b8", to: "c6" });
  await until(() => g.white.state.moves.length === 8, "played on");
  assert.equal(g.white.state.undoOffer, null);
  assert.equal(g.white.state.status, "active");
  await g.white.send("resign", { id: g.id });
  assert.equal((await g.white.send("undo", { id: g.id, ply: 8, action: "ask" })).ok, false, "not after the end");
});

test("computer game: its moves come from its opponent only, undo is free, rematch swaps", async () => {
  const p = new Player();
  const guest = new Player();
  assert.equal((await p.send("computer", { name: "Ann", level: "genius", color: "w" })).ok, false);
  const made = await p.send("computer", { name: "Ann", level: "easy", color: "w" });
  assert.ok(made.ok);
  const id = made.id!;
  await p.send("watch", { id });
  await guest.send("watch", { id });
  await until(() => p.state?.status === "active" && guest.state, "start");
  assert.deepEqual(p.state.bot, { color: "b", level: "easy" });
  assert.equal(p.state.clocks, null);
  assert.ok(p.state.players.b!.connected);

  assert.ok((await p.send("move", { id, ply: 0, from: "e2", to: "e4" })).ok);
  const reply = { id, ply: 1, from: "e7", to: "e5" };
  assert.equal((await guest.send("botMove", reply)).ok, false);
  assert.equal((await p.send("botMove", { ...reply, to: "e4" })).ok, false, "still has to be legal");
  assert.ok((await p.send("botMove", reply)).ok);
  assert.equal((await p.send("botMove", { id, ply: 2, from: "d2", to: "d4" })).ok, false, "cannot move for you");
  assert.equal((await p.send("draw", { id, accept: true })).ok, false);
  assert.ok((await p.send("undo", { id, ply: 2, action: "ask" })).ok);
  await until(() => p.state.moves.length === 0, "both moves undone at once");

  await p.send("resign", { id });
  await p.send("rematch", { id });
  await until(() => p.rematch, "rematch");
  await p.send("watch", { id: p.rematch! });
  await until(() => p.state.id === p.rematch, "new game");
  assert.equal(p.state.you, "b");
  assert.deepEqual(p.state.bot, { color: "w", level: "easy" });

  const g = await start();
  assert.equal((await g.white.send("botMove", { ...reply, id: g.id, ply: 0 })).ok, false, "not in games between people");
});
