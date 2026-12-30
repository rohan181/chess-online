"use client";

import { Chess } from "chess.js";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GameBoard } from "./GameBoard";
import { PieceStylePicker } from "./PieceStylePicker";

// The "Opera Game": Paul Morphy against the Duke of Brunswick and Count Isouard, Paris 1858.
const OPERA_GAME =
  "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#";

const chess = new Chess();
const POSITIONS: { fen: string; san: string; move?: { from: string; to: string } }[] = [
  { fen: chess.fen(), san: "" },
  ...OPERA_GAME.split(" ").map((san) => {
    const { from, to } = chess.move(san);
    return { fen: chess.fen(), san, move: { from, to } };
  }),
];
const LAST = POSITIONS.length - 1;

const still = "(prefers-reduced-motion: reduce)";
const watchStill = (notify: () => void) => {
  const query = matchMedia(still);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

/** Replays a famous game behind the home page. */
export function DemoBoard() {
  const calm = useSyncExternalStore(watchStill, () => matchMedia(still).matches, () => false);
  const [ply, setPly] = useState(0);
  const [paused, setPaused] = useState(false);
  const running = !paused && !calm;
  const at = calm ? LAST : ply;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setPly(ply === LAST ? 0 : ply + 1), ply === LAST ? 6000 : 1700);
    return () => clearTimeout(timer);
  }, [running, ply]);

  const { fen, san, move } = POSITIONS[at];
  return (
    <figure className="stage demo">
      <GameBoard fen={fen} lastMove={move} />
      <figcaption>
        <span>Morphy against the Duke of Brunswick, Paris 1858</span>
        <span className="demo-move">{san && `${Math.ceil(at / 2)}${at % 2 ? "." : "…"} ${san}`}</span>
        <PieceStylePicker />
        {!calm && (
          <button type="button" className="link" onClick={() => setPaused(!paused)}>
            {paused ? "Play" : "Pause"}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
