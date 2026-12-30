import { useEffect, useRef } from "react";
import { loadView } from "@/lib/client";
import { STRIKE, travelTime } from "@/lib/motion";
import { playSound, unlockSound } from "@/lib/sound";
import type { GameState } from "@/lib/types";

/** Time until a move is seen to land: at once in 2D, after its journey in 3D. */
function landing({ from, to, san }: { from: string; to: string; san: string }) {
  if (loadView() === "2d" || matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  const squares = Math.hypot(from.charCodeAt(0) - to.charCodeAt(0), Number(from[1]) - Number(to[1]));
  return travelTime(squares) * (san.includes("x") ? STRIKE : 0.9);
}

/** Plays a sound for each new move and when the game ends, but not for a game being opened. */
export function useGameSounds(state: GameState | null, line: { from: string; to: string; san: string }[]) {
  const heard = useRef<number | null>(null);
  const lastStatus = useRef<GameState["status"] | null>(null);
  const status = state?.status;

  useEffect(() => {
    window.addEventListener("pointerup", unlockSound);
    window.addEventListener("keydown", unlockSound);
    return () => {
      window.removeEventListener("pointerup", unlockSound);
      window.removeEventListener("keydown", unlockSound);
    };
  }, []);

  useEffect(() => {
    if (!status) return;
    const before = heard.current;
    heard.current = line.length;
    // Our own move is counted when shown, so the server confirming it stays silent.
    if (before === null || line.length !== before + 1) return;
    const move = line[line.length - 1];
    const delay = landing(move);
    playSound(move.san.includes("x") ? "capture" : "move", delay);
    if (move.san.endsWith("+")) playSound("check", delay + 90);
  }, [status, line]);

  useEffect(() => {
    if (!state) return;
    const before = lastStatus.current;
    lastStatus.current = state.status;
    if (before !== "active" || !state.result) return;
    const { winner, reason } = state.result;
    const last = line.at(-1);
    const byMove = last && ["checkmate", "stalemate", "repetition", "insufficient material", "fifty-move rule"].includes(reason);
    const sound = !winner ? "draw" : state.you && winner !== state.you ? "loss" : "win";
    playSound(sound, byMove ? landing(last) + 250 : 0);
  }, [state, line]);
}
