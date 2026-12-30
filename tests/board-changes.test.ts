import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { boardChanges } from "../lib/board-changes";

function change(fen: string, move: string) {
  const after = new Chess(fen);
  after.move(move);
  const show = ({ moved, gone }: ReturnType<typeof boardChanges>) => ({
    moved: [...moved].map(([to, from]) => from + to).sort(),
    gone: gone.map((p) => p.color + p.type + p.square),
  });
  return { forward: show(boardChanges(fen, after.fen())), back: show(boardChanges(after.fen(), fen)) };
}

test("the 2D board slides the right pieces, forward and back", () => {
  const start = new Chess().fen();
  assert.deepEqual(change(start, "e4"), { forward: { moved: ["e2e4"], gone: [] }, back: { moved: ["e4e2"], gone: [] } });
  const castle = change("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "O-O");
  assert.deepEqual(castle.forward, { moved: ["e1g1", "h1f1"], gone: [] });
  assert.deepEqual(castle.back.moved, ["f1h1", "g1e1"]);
  assert.deepEqual(change("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1", "exd5").forward, { moved: ["e4d5"], gone: ["bpd5"] });
  assert.deepEqual(change("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "exd6").forward, { moved: ["e5d6"], gone: ["bpd5"] });
  const promotion = change("1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "axb8=Q");
  assert.deepEqual(promotion.forward, { moved: ["a7b8"], gone: ["brb8"] });
  assert.deepEqual(promotion.back, { moved: ["b8a7"], gone: [] });
  const far = boardChanges(start, "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1");
  assert.equal(far.moved.size, 0, "no slides when jumping through the game");
});
