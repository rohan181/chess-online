"use client";

import type { Square } from "chess.js";
import { useEffect, useRef, useState } from "react";
import type { BoardProps } from "./Board";
import { BoardScene } from "./board-scene";
import { PromotionPicker } from "./PromotionPicker";
import { PIECE_NAMES } from "@/lib/piece-shapes";
import { usePieceStyle, usePieceShape } from "./usePieceStyle";
import { useMoveInput } from "./useMoveInput";

/** Default export so it can be loaded on demand, which keeps three.js out of the first load. */
export default function Board3D({ fen, orientation = "w", lastMove, onMove, onFail }: BoardProps & { onFail: () => void }) {
  const { chess, turn, selected, targets, hints, hint, setHovered, promotion, choose, drop, promote } = useMoveInput(fen, onMove);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const fail = useRef(onFail);
  const [turned, setTurned] = useState(false);
  const white = usePieceStyle("w");
  const black = usePieceStyle("b");
  const shape = usePieceShape();

  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);

  useEffect(() => {
    try {
      scene.current = new BoardScene(host.current!, () => fail.current());
      scene.current.onTurned = setTurned;
    } catch {
      fail.current(); // no WebGL here
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    if (!scene.current) return;
    scene.current.handlers = {
      press: (square) => choose(square as Square),
      hover: setHovered,
      drop: (from, to, wasSelected) => drop(from as Square, to, wasSelected),
    };
  });

  useEffect(() => scene.current?.setStyle("w", white), [white]);
  useEffect(() => scene.current?.setStyle("b", black), [black]);
  useEffect(() => scene.current?.setShape(shape), [shape]);
  useEffect(() => scene.current?.setSide(orientation), [orientation]);

  useEffect(() => {
    scene.current?.setPieces(chess.board().flat().filter((p) => p !== null));
  }, [chess]);

  const from = lastMove?.from;
  const to = lastMove?.to;
  useEffect(() => {
    const king = chess.inCheck() ? chess.findPiece({ type: "k", color: chess.turn() })[0] : null;
    scene.current?.setMarks({ selected, targets, hints, threat: hint?.risky ? hint.from : null, last: from && to ? [from, to] : [], check: king });
  }, [chess, selected, targets, hints, hint, from, to]);

  return (
    <div className="board3d">
      <div ref={host} className="board3d-canvas" role="img" aria-label="3D chess board. Switch to the 2D board to play with a keyboard." />
      {selected && (
        <div className="board3d-name">
          <p>{PIECE_NAMES[chess.get(selected as Square)!.type]}</p>
          {hint ? (
            <p className={hint.risky ? "danger-now" : "calm-now"}>{hint.text}</p>
          ) : (
            <>
              {[...targets].some((to) => hints.get(to)?.risky) && <p>! marks a risky move</p>}
              {[...hints].filter(([square, h]) => h.risky && !targets.has(square)).map(([square, h]) => <p key={square}>{h.text}</p>)}
            </>
          )}
        </div>
      )}
      {turned && (
        <button type="button" className="link board3d-reset" onClick={() => scene.current?.resetView()}>Reset view</button>
      )}
      {promotion && <PromotionPicker color={turn} onPick={promote} />}
    </div>
  );
}
