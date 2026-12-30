"use client";

import type { Square } from "chess.js";
import { useRef, useState, type PointerEvent } from "react";
import type { Color, MoveInput } from "@/lib/types";
import { Piece } from "./Piece";
import { PromotionPicker } from "./PromotionPicker";
import { useMoveInput } from "./useMoveInput";

const NAMES: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

export interface BoardProps {
  fen: string;
  orientation?: Color;
  lastMove?: { from: string; to: string };
  /** Omit for a board that is only for looking at. */
  onMove?: (move: MoveInput) => void;
}

interface Drag {
  from: Square;
  x: number;
  y: number;
  wasSelected: boolean;
}

export function Board({ fen, orientation = "w", lastMove, onMove }: BoardProps) {
  const { chess, turn, selected, targets, promotion, choose, drop, promote } = useMoveInput(fen, onMove);
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const files = orientation === "w" ? "abcdefgh" : "hgfedcba";
  const ranks = orientation === "w" ? "87654321" : "12345678";

  function locate(e: PointerEvent) {
    const box = boardRef.current!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 8;
    const y = ((e.clientY - box.top) / box.height) * 8;
    const inside = x >= 0 && x < 8 && y >= 0 && y < 8;
    return { x, y, square: inside ? ((files[Math.floor(x)] + ranks[Math.floor(y)]) as Square) : null };
  }

  function onPointerDown(e: PointerEvent) {
    if (!onMove || promotion || e.button !== 0) return;
    const { x, y, square } = locate(e);
    if (!square) return;
    const wasSelected = square === selected;
    if (choose(square)) {
      boardRef.current!.setPointerCapture(e.pointerId);
      setDrag({ from: square, x, y, wasSelected });
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag) return;
    const { x, y } = locate(e);
    setDrag({ ...drag, x, y });
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag) return;
    const { square } = locate(e);
    setDrag(null);
    drop(drag.from, square, drag.wasSelected);
  }

  return (
    <div
      ref={boardRef}
      className={`board ${onMove ? "board-live" : ""}`}
      role="group"
      aria-label="Chess board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
    >
      {[...ranks].flatMap((rank, row) =>
        [...files].map((file, col) => {
          const square = (file + rank) as Square;
          const piece = chess.get(square);
          const dragging = drag?.from === square;
          const classes = [
            "square",
            (row + col) % 2 ? "dark" : "light",
            (lastMove?.from === square || lastMove?.to === square) && "last",
            selected === square && "selected",
            targets.has(square) && (piece ? "capture" : "target"),
            piece?.type === "k" && piece.color === turn && chess.inCheck() && "check",
          ];
          return (
            <button
              key={square}
              type="button"
              className={classes.filter(Boolean).join(" ")}
              tabIndex={onMove ? 0 : -1}
              aria-label={`${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${NAMES[piece.type]}` : ""}`}
              aria-pressed={selected === square}
              // Pointers are handled on the board; detail is 0 only for keyboard clicks.
              onClick={(e) => e.detail === 0 && choose(square)}
            >
              {row === 7 && <span className="coord file">{file}</span>}
              {col === 0 && <span className="coord rank">{rank}</span>}
              {piece && (
                <span
                  className={`piece-wrap ${dragging ? "dragging" : ""}`}
                  style={dragging ? { transform: `translate(${(drag.x - col - 0.5) * 100}%, ${(drag.y - row - 0.5) * 100}%)` } : undefined}
                >
                  <Piece type={piece.type} color={piece.color} />
                </span>
              )}
            </button>
          );
        }),
      )}
      {promotion && <PromotionPicker color={turn} onPick={promote} />}
    </div>
  );
}
