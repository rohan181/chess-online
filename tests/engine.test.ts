import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { chooseMove, perft, Position } from "../lib/engine";
import type { BotLevel, MoveInput } from "../lib/types";

// Published node counts for positions chosen to exercise every special move.
const COUNTS: [string, number, number][] = [
  ["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", 4, 197_281],
  ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97_862],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43_238],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9_467],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62_379],
];
for (const [fen, depth, count] of COUNTS) {
  test(`move generation: ${fen}`, () => assert.equal(perft(new Position(fen), depth), count));
}

const line = (text: string): MoveInput[] => {
  const chess = new Chess();
  text.split(" ").forEach((san) => chess.move(san));
  return chess.history({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion as MoveInput["promotion"] }));
};

test("medium and hard deliver mate in one", () => {
  for (const level of ["medium", "hard"] as BotLevel[]) {
    assert.deepEqual(chooseMove(line("f3 e5 g4"), level), { from: "d8", to: "h4" });
  }
});

test("hard wins a queen left hanging", () => {
  assert.deepEqual(chooseMove(line("e4 e5 Qh5 Nf6 a3"), "hard"), { from: "f6", to: "h5" });
});

test("no move once the game is over", () => {
  assert.equal(chooseMove(line("f3 e5 g4 Qh4#"), "hard"), null);
});

function match(white: BotLevel, black: BotLevel) {
  const chess = new Chess();
  while (!chess.isGameOver() && chess.history().length < 160) {
    const played = chess.history({ verbose: true }).map(({ from, to, promotion }) => ({ from, to, promotion }) as MoveInput);
    chess.move(chooseMove(played, chess.turn() === "w" ? white : black)!); // throws if illegal
  }
  return chess;
}

test("medium beats easy, with every move legal", () => {
  let points = 0;
  for (let i = 0; i < 6; i++) {
    const mediumIsWhite = i % 2 === 0;
    const end = mediumIsWhite ? match("medium", "easy") : match("easy", "medium");
    if (end.isCheckmate()) points += (end.turn() === "b") === mediumIsWhite ? 1 : -1;
  }
  assert.ok(points >= 3, `medium scored ${points} over 6 games`);
});
