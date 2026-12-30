import type { Chess } from "chess.js";
import { useEffect, useRef, useState } from "react";
import { findDangers, type Dangers } from "@/lib/danger";
import type { DangerReply, DangerRequest } from "@/lib/danger.worker";

/** The risky moves of the selected piece, or null until they are known. Worked out off the main thread, starting before a piece is picked up. */
export function useDangers(chess: Chess, fen: string, selected: string | null, enabled: boolean): Dangers | null {
  const [found, setFound] = useState<{ fen: string; pieces: Record<string, Dangers> }>({ fen: "", pieces: {} });
  const worker = useRef<Worker | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const add = ({ fen, square, dangers }: DangerReply) =>
      setFound((old) => ({ fen, pieces: { ...(old.fen === fen && old.pieces), [square]: dangers } }));
    const w = new Worker(new URL("../lib/danger.worker.ts", import.meta.url), { type: "module" });
    const squares = chess.board().flat().filter((p) => p?.color === chess.turn()).map((p) => p!.square as string);
    w.onmessage = (e: MessageEvent<DangerReply>) => add(e.data);
    w.onerror = () => {
      // No worker here: do the quick check on the page, a piece at a time.
      worker.current = null;
      squares.forEach((square) => setTimeout(() => add({ fen, square, dangers: findDangers(fen, square) })));
    };
    w.postMessage({ fen, squares } satisfies DangerRequest);
    worker.current = w;
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, [chess, fen, enabled]);

  useEffect(() => {
    if (enabled && selected) worker.current?.postMessage({ selected } satisfies DangerRequest);
  }, [enabled, selected, fen]);

  return (enabled && selected && found.fen === fen && found.pieces[selected]) || null;
}
