import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { Position } from "../lib/engine";
import { Game } from "../server/game";
import { TIME_CONTROLS, type MoveInput } from "../lib/types";

const untimed = TIME_CONTROLS.find((t) => t.initial === null)!;

/** Repeatable random numbers, so a failure can be found again. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

test("every kind of move and capture, checked by two separate rule sets on the real game", () => {
  const seen = new Map<string, number>();
  const note = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
  const name = (s: number) => "abcdefgh"[s & 7] + ((s >> 4) + 1);
  for (let seed = 1; seed <= 60; seed++) {
    const random = dice(seed);
    const game = new Game(`g${seed}`, untimed, () => {});
    game.sit("w", { token: "w", name: "W" });
    game.sit("b", { token: "b", name: "B" });
    const chess = new Chess();
    for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
      const legal = chess.moves({ verbose: true });
      const p = new Position(chess.fen());
      const own = p.moves().filter((m) => p.play(m) && (p.takeBack(), true))
        .map((m) => name(m & 127) + name((m >> 7) & 127) + ["", "", "n", "b", "r", "q"][(m >> 14) & 7]);
      assert.deepEqual(own.sort(), legal.map((m) => m.from + m.to + (m.promotion ?? "")).sort(), chess.fen());

      // Prefer the rare moves when they are possible, so that they all come up.
      const rare = legal.filter((m) => m.isKingsideCastle() || m.isQueensideCastle() || m.isEnPassant() || m.isPromotion());
      const from = rare.length && random() < 0.7 ? rare : legal;
      const m = from[Math.floor(random() * from.length)];
      const side = m.color === "w" ? "white" : "black";
      note(`${side} ${m.piece} ${m.isCapture() || m.isEnPassant() ? "takes" : "moves"}`);
      if (m.isKingsideCastle()) note(`${side} castles short`);
      if (m.isQueensideCastle()) note(`${side} castles long`);
      if (m.isEnPassant()) note(`${side} en passant`);
      if (m.isPromotion()) note(`${side} promotes to ${m.promotion}`);
      if (m.captured) note(`${side} captures ${m.captured}`);
      chess.move(m);
      game.move(m.color, ply, { from: m.from, to: m.to, promotion: m.promotion } as MoveInput);
    }
    assert.equal(game.stateFor("w", { w: true, b: true }).moves.length, chess.history().length);
    game.dispose();
  }
  for (const side of ["white", "black"]) {
    for (const p of "pnbrqk") for (const how of ["moves", "takes"]) assert.ok(seen.get(`${side} ${p} ${how}`), `${side} ${p} ${how}`);
    for (const p of "pnbrq") assert.ok(seen.get(`${side} captures ${p}`), `${side} captures ${p}`);
    for (const p of "nbrq") assert.ok(seen.get(`${side} promotes to ${p}`), `${side} promotes to ${p}`);
    for (const what of ["castles short", "castles long", "en passant"]) assert.ok(seen.get(`${side} ${what}`), `${side} ${what}`);
  }
});

test("castling is refused in every case the rules forbid", () => {
  const can = (fen: string, to: string) => {
    const p = new Position(fen);
    const own = p.moves().some((m) => m >> 17 === 2 && ((m >> 7) & 127) === (to === "g1" ? 6 : 2) && p.play(m));
    const theirs = new Chess(fen).moves({ verbose: true }).some((m) => m.from === "e1" && m.to === to);
    assert.equal(own, theirs, fen);
    return theirs;
  };
  assert.ok(can("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", "g1"));
  assert.ok(can("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", "c1"));
  assert.ok(!can("4k3/8/8/8/8/8/8/R3K2R w - - 0 1", "g1"), "king or rook has moved");
  assert.ok(!can("4k3/8/8/8/8/8/8/R3KN1R w KQ - 0 1", "g1"), "a piece is in the way");
  assert.ok(!can("4k3/8/8/8/8/8/8/RN2K2R w KQ - 0 1", "c1"), "a piece is next to the rook");
  assert.ok(!can("4k3/8/8/8/4r3/8/8/R3K2R w KQ - 0 1", "g1"), "in check");
  assert.ok(!can("4k3/8/8/8/5r2/8/8/R3K2R w KQ - 0 1", "g1"), "passes through check");
  assert.ok(!can("4k3/8/8/8/6r1/8/8/R3K2R w KQ - 0 1", "g1"), "lands in check");
  assert.ok(can("4k3/8/8/8/1r6/8/8/R3K2R w KQ - 0 1", "c1"), "only the rook passes an attacked square");
});
