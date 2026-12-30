"use client";

import { useEffect, useState } from "react";
import type { GameState } from "@/lib/types";

/** Undoes your last move while that is free, then asks the opponent. Mount with a new key for each server update. */
export function UndoButton({ state, onUndo }: { state: GameState; onUndo: () => void }) {
  const { freeMs, ask } = state.undo;
  const [left, setLeft] = useState(freeMs);
  useEffect(() => {
    if (!freeMs) return;
    const end = performance.now() + freeMs;
    const timer = setInterval(() => {
      const now = Math.max(0, end - performance.now());
      setLeft(now);
      if (!now) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [freeMs]);

  if (left > 0) {
    return (
      <button type="button" className="undo-now" onClick={onUndo}>
        Undo move <span aria-hidden="true">{Math.ceil(left / 1000)}</span>
      </button>
    );
  }
  if (ask === "none") return null;
  const waiting = state.undoOffer === state.you;
  return (
    <button type="button" className="link" disabled={ask === "used"} onClick={onUndo}>
      {waiting ? "Undo requested" : ask === "used" ? "Undo declined" : state.bot ? "Undo move" : "Ask to undo"}
    </button>
  );
}
