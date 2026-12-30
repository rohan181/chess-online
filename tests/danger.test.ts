import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { findDangers } from "../lib/danger";

const at = (fen: string, from: string) =>
  Object.fromEntries([...findDangers(fen, from)].map(([to, d]) => [to, `${d.by}${d.from} ${d.piece}${d.at ?? ""}`]));

test("moves that lose a piece are marked, and fair ones are not", () => {
  // Knight f3: e5 is covered by a pawn, g5 by the queen.
  const knight = at("3qk3/8/3p4/8/8/5N2/8/4K3 w - - 0 1", "f3");
  assert.equal(knight.e5, "pd6 n");
  assert.equal(knight.g5, "qd8 n");
  assert.equal(knight.d4, undefined);
  // Protected by a pawn, the queen would not take it.
  assert.equal(at("3qk3/8/8/8/7P/5N2/8/4K3 w - - 0 1", "f3").g5, undefined);
  // Rook takes a defended pawn: risky. Rook takes a defended queen: worth it.
  assert.equal(at("4k3/8/2p5/3p4/8/8/8/3RK3 w - - 0 1", "d1").d5, "pc6 r");
  assert.equal(at("4k3/8/2p5/3q4/8/8/8/3RK3 w - - 0 1", "d1").d5, undefined);
  // Equal trade.
  assert.equal(at("4k3/8/2p5/3n4/8/1B6/8/4K3 w - - 0 1", "b3").d5, undefined);
});

test("danger to other pieces and to the king is noticed", () => {
  // Moving the knight away leaves the rook behind it open to the bishop.
  const open = at("4k3/8/5b2/8/3N4/8/1R6/4K3 w - - 0 1", "d4");
  assert.equal(open.f3, "bf6 rb2");
  // En passant.
  assert.equal(at("4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1", "e2").e4, "pd4 p");
  // Fool's mate.
  assert.equal(at("rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2", "g2").g4, "qd8 k");
  // Delivering checkmate is never risky.
  assert.equal(at("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", "a1").a8, undefined);
});

test("it is quick and leaves the position alone", () => {
  const fen = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";
  const pieces = new Chess(fen).board().flat().filter((p) => p?.color === "w");
  for (const p of pieces) findDangers(fen, p!.square); // warm up
  const times = pieces.map((p) => {
    const start = performance.now();
    findDangers(fen, p!.square);
    return performance.now() - start;
  });
  console.log("slowest ms", Math.max(...times).toFixed(1));
  assert.ok(Math.max(...times) < 100);
});
