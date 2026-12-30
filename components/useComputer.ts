import { useEffect } from "react";
import { send } from "@/lib/client";
import type { GameState, MoveInput } from "@/lib/types";

/** The least time the computer takes, so that your own move is seen to land first. */
const MIN_THINK_MS = 900;

/** Works out the computer's moves here, off the main thread, and sends them to the server. */
export function useComputer(state: GameState | null, online: boolean) {
  const turn = state && state.moves.length % 2 ? "b" : "w";
  const due = online && state?.you && state.bot && state.status === "active" && state.bot.color === turn;
  const id = state?.id;
  // A string, so that updates which do not change the position do not restart the search.
  const job = due ? JSON.stringify({ played: state.moves, level: state.bot!.level }) : null;

  useEffect(() => {
    if (!job) return;
    const task = JSON.parse(job);
    const started = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const answer = (move: MoveInput | null) => {
      if (cancelled || !move) return;
      timer = setTimeout(
        () => send("botMove", { id, ply: task.played.length, ...move }),
        Math.max(0, MIN_THINK_MS - (performance.now() - started)),
      );
    };
    const worker = new Worker(new URL("../lib/engine.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<MoveInput | null>) => answer(e.data);
    worker.onerror = async () => {
      // No worker here: think on the page instead, at the cost of a short pause.
      const { chooseMove } = await import("@/lib/engine");
      if (!cancelled) answer(chooseMove(task.played, task.level));
    };
    worker.postMessage(task);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      worker.terminate();
    };
  }, [id, job]);
}
