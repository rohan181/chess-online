import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess, type PieceSymbol, type Square } from "chess.js";
import { Position, unpack } from "../lib/engine";
import { dangerText, findContacts, findDangers, Judge } from "../lib/danger";

const at = (fen: string, from: string) =>
  Object.fromEntries([...findDangers(fen, from)].map(([to, d]) => [to, `${d.by}${d.from} ${d.piece}${d.at ?? ""}`]));

test("moves that lose a piece are marked, and fair ones are not", () => {
  // Knight f3: e5 is covered by a pawn, g5 by the queen.
  const knight = at("3qk3/8/3p4/8/8/5N2/8/4K3 w - - 0 1", "f3");
  assert.equal(knight.e5, "pd6 n");
  assert.equal(knight.g5, "qd8 n");
  assert.equal(knight.d4, "qd8 n", "the queen's check on h4 also hits d4");
  assert.equal(knight.d2, undefined);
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
  assert.equal(at("4k3/8/8/8/3p4/8/4P3/K7 w - - 0 1", "e2").e4, "pd4 p");
  // The same, but the king is near enough to win the pawn back.
  assert.equal(at("4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1", "e2").e4, undefined);
  // Fool's mate.
  assert.equal(at("rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2", "g2").g4, "qd8 k");
  // Delivering checkmate is never risky.
  assert.equal(at("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", "a1").a8, undefined);
});

test("it looks past the first capture", () => {
  // Knight takes a guarded pawn and is retaken, but the fork that follows on d5 wins the piece back.
  const forkTrick = at("r1bqkb1r/pppp1ppp/2n5/4p3/2B1n3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5", "c3");
  assert.equal(forkTrick.e4, undefined, "wins a piece for a pawn");
  // Black's knight can fork king and rook from c7: moves that ignore it are risky, later rather than at once.
  const fork = findDangers("4k3/8/8/1N6/8/8/r7/4K3 w - - 0 1", "e1");
  assert.equal(fork.size, 0);
  const ignored = findDangers("r3k3/p7/8/1N6/8/8/8/4K3 b q - 0 1", "a7");
  assert.deepEqual([ignored.get("a5")?.to, ignored.get("a5")?.later, ignored.get("a5")?.piece, ignored.get("a5")?.at], ["c7", true, "r", "a8"]);
  assert.match(dangerText(ignored.get("a5")!), /knight could go to c7 and then win your rook on a8/);
});

test("a threat that was there already is not blamed on the move", () => {
  const marked = (fen: string, from: string) => [...findDangers(fen, from)].filter(([, d]) => !d.old).map(([to]) => to).sort().join();
  // After 1.e4 e5 2.Nf3 the pawn on e5 is attacked. Only a3 is bad for the bishop itself.
  const open = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2";
  assert.equal(marked(open, "f8"), "a3");
  const e7 = findDangers(open, "f8").get("e7")!;
  assert.deepEqual([e7.old, e7.at], [true, "e5"]);
  assert.equal(dangerText(e7), "Already in danger: their knight could take your pawn on e5");
  // The rook on a1 is attacked either way, but e5 also gives away the knight.
  assert.equal(marked("4k3/6b1/3p4/8/8/5N2/8/R3K3 w - - 0 1", "f3"), "d4,e5");
  // With the rook hanging too, a knight put where a pawn takes it is still marked.
  assert.equal(marked("r3k3/8/3p4/8/8/5N2/8/R3K3 w - - 0 1", "f3"), "e5");
  // Moving the defender away is what puts the pawn in danger.
  assert.equal(findDangers("4k3/8/2n5/4p3/8/5N2/8/4K3 b - - 0 1", "c6").get("a5")?.old, undefined);
});

/** The same question answered by trying everything, with no shortcuts, to check the fast search. */
const VALUE = [0, 1, 3, 3, 5, 9, 0];
const gainOf = (p: Position, m: number) => {
  const { to, promoted, passant } = unpack(m);
  return (passant ? 1 : VALUE[p.typeAt(to)]) + (promoted ? VALUE[promoted] - 1 : 0);
};
function slow(p: Position, depth: number, ply: number): number {
  const captures = depth <= 0 && !(ply < 9 && p.inCheck());
  let best = captures ? 0 : -Infinity;
  for (const m of p.moves(captures)) {
    const gain = gainOf(p, m);
    if (!p.play(m)) continue;
    best = Math.max(best, gain - slow(p, Math.max(depth, 1) - 1, ply + 1));
    p.takeBack();
  }
  return best === -Infinity ? (p.inCheck() ? ply - 1000 : 0) : best;
}

test("it agrees with a simple search in random endgames", () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  let checked = 0;
  while (checked < 25) {
    const chess = new Chess();
    chess.clear();
    const free = [..."abcdefgh"].flatMap((f) => [..."234567"].map((rank) => (f + rank) as Square));
    const put = (type: string, color: "w" | "b") => chess.put({ type: type as PieceSymbol, color }, free.splice(random(free.length), 1)[0]);
    put("k", "w");
    put("k", "b");
    for (let i = 0; i < 2; i++) for (const color of ["w", "b"] as const) put("pnbr"[random(4)], color);
    if (chess.isAttacked(chess.findPiece({ type: "k", color: "b" })[0], "w")) continue; // White could take the king
    const from = chess.board().flat().filter((p) => p?.color === "w")[random(3)]!.square;
    const found = findDangers(chess.fen(), from, 2);
    const p = new Position(chess.fen());
    for (const m of p.moves()) {
      const { from: start, to, promoted } = unpack(m);
      if (start !== from || (promoted && promoted !== 5)) continue;
      const gain = gainOf(p, m);
      if (!p.play(m)) continue;
      const loss = slow(p, 2, 1) - gain;
      p.takeBack();
      if (loss === 1) continue; // depends on whether the pawn goes at once
      assert.equal(found.has(to), loss > 1, `${chess.fen()} ${from}${to} ${loss}`);
    }
    checked++;
  }
});

test("what can be taken or checked next move is exact", () => {
  let seed = 5;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  let moves = 0;
  const seen = { takers: 0, checks: 0, mates: 0 };
  while (moves < 1500) {
    const chess = new Chess();
    for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
      const options = chess.moves({ verbose: true });
      if (random(9) === 0) {
        const from = options[random(options.length)].from;
        const found = findContacts(chess.fen(), from);
        for (const m of options.filter((o) => o.from === from && (!o.promotion || o.promotion === "q"))) {
          chess.move(m);
          const replies = chess.moves({ verbose: true });
          const squares = (list: { from: string }[] = []) => [...new Set(list.map((x) => x.from))].sort().join();
          const takes = replies.filter((x) => (x.isEnPassant() ? x.to[0] + x.from[1] : x.to) === m.to);
          const expected = [squares(takes), squares(replies.filter((x) => /[+#]$/.test(x.san))), squares(replies.filter((x) => x.san.endsWith("#")))];
          const c = found.get(m.to);
          assert.deepEqual([squares(c?.takers), squares(c?.checks), squares(c?.mates)], expected, chess.fen());
          moves++;
          if (expected[0]) seen.takers++;
          if (expected[1]) seen.checks++;
          if (expected[2]) seen.mates++;
          chess.undo();
        }
      }
      chess.move(options[random(options.length)]);
    }
  }
  assert.ok(seen.takers && seen.checks && seen.mates, "the games covered each case");
  const passant = findContacts("4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1", "e2").get("e4");
  assert.deepEqual(passant?.takers, [{ by: "p", from: "d4" }]);
  assert.equal(findContacts("4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1", "e2").get("e3")?.takers.length, 1);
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
  assert.equal(new Judge(fen, "e5").step(9, performance.now() + 20), false, "stops at its deadline");
  assert.ok(Math.max(...times) < 1500);
});
