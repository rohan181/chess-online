"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { loadMuted, loadView, saveMuted, saveView, subscribeMuted, subscribeView } from "@/lib/client";
import { playSound } from "@/lib/sound";
import { PieceStylePicker } from "./PieceStylePicker";
import { Board, type BoardProps } from "./Board";

const Board3D = dynamic(() => import("./Board3D"), {
  ssr: false,
  loading: () => <div className="board3d" aria-busy="true" />,
});

/** The board in 3D, or in 2D if the player prefers it or the device cannot draw 3D. */
export function GameBoard({ canSwitch = false, action, ...board }: BoardProps & { canSwitch?: boolean; action?: ReactNode }) {
  const view = useSyncExternalStore(subscribeView, loadView, () => "3d");
  const muted = useSyncExternalStore(subscribeMuted, loadMuted, () => false);
  const [failed, setFailed] = useState(false);
  const flat = failed || view === "2d";
  return (
    <div className="board-area">
      <div className="board-fit">
        {flat ? <Board {...board} /> : <Board3D {...board} onFail={() => setFailed(true)} />}
      </div>
      {canSwitch && (
        <div className="board-tools">
          {action}
          {!failed && (
            <button type="button" className="link" onClick={() => saveView(flat ? "3d" : "2d")}>
              {flat ? "3D board" : "2D board"}
            </button>
          )}
          <button
            type="button"
            className="link"
            aria-label={muted ? "Unmute sounds" : "Mute sounds"}
            onClick={() => {
              saveMuted(!muted);
              if (muted) playSound("move"); // lets you hear that it is back on
            }}
          >
            {muted ? "Unmute" : "Mute"}
          </button>
          <PieceStylePicker />
        </div>
      )}
    </div>
  );
}
