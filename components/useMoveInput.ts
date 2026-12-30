import { Chess, type Square } from "chess.js";
import { useMemo, useState } from "react";
import type { MoveInput, Promotion } from "@/lib/types";

/** Choosing and playing moves by square, shared by the 2D and 3D boards. */
export function useMoveInput(fen: string, onMove?: (move: MoveInput) => void) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selection, setSelection] = useState<{ fen: string; square: Square } | null>(null);
  const [promoting, setPromoting] = useState<{ fen: string; from: string; to: string } | null>(null);

  // Anything chosen in an earlier position no longer applies.
  const selected = onMove && selection?.fen === fen ? selection.square : null;
  const promotion = onMove && promoting?.fen === fen ? promoting : null;

  const turn = chess.turn();
  const targets = useMemo(
    () => new Set<string>(selected ? chess.moves({ square: selected, verbose: true }).map((m) => m.to) : []),
    [chess, selected],
  );

  function tryMove(from: Square, to: string) {
    const options = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length || !onMove) return false;
    setSelection(null);
    if (options[0].promotion) setPromoting({ fen, from, to });
    else onMove({ from, to });
    return true;
  }

  /** Handles a press on a square. Returns true if it picked up a piece. */
  function choose(square: Square) {
    if (!onMove || promotion) return false;
    if (selected && square !== selected && tryMove(selected, square)) return false;
    const mine = chess.get(square)?.color === turn;
    setSelection(mine ? { fen, square } : null);
    return mine;
  }

  /** Finishes a drag that began on `from`. */
  function drop(from: Square, to: string | null, wasSelected: boolean) {
    if (to === from) {
      if (wasSelected) setSelection(null);
    } else if (to) tryMove(from, to);
  }

  function promote(type: Promotion | null) {
    setPromoting(null);
    if (type && promotion) onMove?.({ from: promotion.from, to: promotion.to, promotion: type });
  }

  return { chess, turn, selected, targets, promotion, choose, drop, promote };
}
