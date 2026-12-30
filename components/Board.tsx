"use client";

import type { Square } from "chess.js";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { boardChanges } from "@/lib/board-changes";
import { dangerText } from "@/lib/danger";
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

/** Puts the warning along an edge of the board, or across the middle, clear of the rows it is about. */
function tipPlace(...rows: number[]): CSSProperties {
  const free = (...covered: number[]) => !rows.some((row) => covered.includes(row));
  if (free(7)) return { bottom: "1.5%" };
  if (free(0)) return { top: "1.5%" };
  return { top: "50%", translate: "-50% -50%" };
}

interface Drag {
  from: Square;
  x: number;
  y: number;
  wasSelected: boolean;
}

export function Board({ fen, orientation = "w", lastMove, onMove }: BoardProps) {
  const { chess, turn, selected, targets, dangers, danger, hovered, setHovered, promotion, choose, drop, promote } = useMoveInput(fen, onMove);
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // Compared while rendering, so the slide starts in the same frame as the new position.
  const [seen, setSeen] = useState({ fen, ...boardChanges(fen, fen) });
  const [dropped, setDropped] = useState<string | null>(null);
  if (seen.fen !== fen) {
    const changes = boardChanges(seen.fen, fen);
    // A piece that was dragged is already where it belongs.
    if (dropped) for (const [to, from] of changes.moved) if (from + to === dropped) changes.moved.delete(to);
    setSeen({ fen, ...changes });
    setDropped(null);
  }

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
    setDropped(null);
    const wasSelected = square === selected;
    if (choose(square)) {
      boardRef.current!.setPointerCapture(e.pointerId);
      setDrag({ from: square, x, y, wasSelected });
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!onMove) return;
    const { x, y, square } = locate(e);
    if (drag || e.pointerType === "mouse") setHovered(square);
    if (drag) setDrag({ ...drag, x, y });
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag) return;
    const { square } = locate(e);
    setDrag(null);
    setHovered(null);
    setDropped(square && square !== drag.from ? drag.from + square : null);
    drop(drag.from, square, drag.wasSelected);
  }

  const over = drag && files[Math.floor(drag.x)] + ranks[Math.floor(drag.y)];

  return (
    <div
      ref={boardRef}
      className={`board ${onMove ? "board-live" : ""}`}
      role="group"
      aria-label="Chess board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        setDrag(null);
        setHovered(null);
      }}
      onPointerLeave={() => setHovered(null)}
    >
      {[...ranks].flatMap((rank, row) =>
        [...files].map((file, col) => {
          const square = (file + rank) as Square;
          const piece = chess.get(square);
          const dragging = drag?.from === square;
          const from = seen.moved.get(square);
          const gone = seen.gone.find((p) => p.square === square);
          const slide = from && {
            "--dx": `${(files.indexOf(from[0]) - col) * (100 / 0.94)}%`,
            "--dy": `${(ranks.indexOf(from[1]) - row) * (100 / 0.94)}%`,
          };
          const classes = [
            "square",
            (row + col) % 2 ? "dark" : "light",
            (lastMove?.from === square || lastMove?.to === square) && "last",
            selected === square && "selected",
            over === square && targets.has(square) && "over",
            targets.has(square) && (piece ? "capture" : "target"),
            dangers.has(square) && "risky",
            danger?.from === square && "threat",
            piece?.type === "k" && piece.color === turn && chess.inCheck() && "check",
          ];
          return (
            <button
              key={square}
              type="button"
              className={classes.filter(Boolean).join(" ")}
              style={{ "--col": col, "--row": row } as CSSProperties}
              tabIndex={onMove ? 0 : -1}
              aria-label={`${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${NAMES[piece.type]}` : ""}${dangers.has(square) ? `. ${dangerText(dangers.get(square)!)}` : ""}`}
              aria-pressed={selected === square}
              // Pointers are handled on the board; detail is 0 only for keyboard clicks.
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(square)}
              onClick={(e) => e.detail === 0 && choose(square)}
            >
              {row === 7 && <span className="coord file">{file}</span>}
              {col === 0 && <span className="coord rank">{rank}</span>}
              {gone && (
                <span key={`gone ${fen}`} className="piece-wrap gone">
                  <Piece type={gone.type} color={gone.color} />
                </span>
              )}
              {piece && (
                <span
                  key={slide ? fen : "still"} // a new key starts the slide again
                  className={`piece-wrap ${dragging ? "dragging" : slide ? "slide" : ""}`}
                  style={dragging ? { transform: `translate(${(drag.x - col - 0.5) * (100 / 0.94)}%, ${(drag.y - row - 0.5) * (100 / 0.94)}%) scale(1.2)` } : (slide as CSSProperties | undefined)}
                >
                  <Piece type={piece.type} color={piece.color} />
                </span>
              )}
            </button>
          );
        }),
      )}
      {danger && hovered && (
        <p className="danger-tip" style={tipPlace(ranks.indexOf(hovered[1]), ranks.indexOf(danger.from[1]))}>{dangerText(danger)}</p>
      )}
      {promotion && <PromotionPicker color={turn} onPick={promote} />}
    </div>
  );
}
