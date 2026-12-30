"use client";

import { useId, useRef, useSyncExternalStore } from "react";
import { loadDanger, saveDanger, savePieceStyle, saveShape, subscribeDanger } from "@/lib/client";
import { PIECE_STYLES } from "@/lib/pieces";
import type { Color } from "@/lib/types";
import { Piece } from "./Piece";
import { usePieceStyle, usePieceShape } from "./usePieceStyle";

/** Opens beside the board, which shows each choice straight away. */
export function PieceStylePicker() {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const shape = usePieceShape();
  const danger = useSyncExternalStore(subscribeDanger, loadDanger, () => true);
  return (
    <>
      <button type="button" className="link" onClick={() => dialog.current!.showModal()}>Options</button>
      <dialog
        ref={dialog}
        className="styles"
        aria-labelledby={title}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <form method="dialog">
          <div className="styles-head">
            <h2 id={title}>Options</h2>
            <button className="button">Done</button>
          </div>
          <Side color="w" legend="White pieces" />
          <Side color="b" legend="Black pieces" />
          <fieldset>
            <legend>Shape on the 3D board</legend>
            <div className="choices shapes">
              <label className="choice">
                <input type="radio" name={title} checked={shape === "clear"} onChange={() => saveShape("clear")} />
                Easy to read
              </label>
              <label className="choice">
                <input type="radio" name={title} checked={shape === "classic"} onChange={() => saveShape("classic")} />
                Classic
              </label>
            </div>
          </fieldset>
          <label className="switch">
            <input type="checkbox" checked={danger} onChange={(e) => saveDanger(e.target.checked)} />
            Warn me about risky moves
          </label>
          <p className="detail">Only you see these. Your opponent picks their own.</p>
        </form>
      </dialog>
    </>
  );
}

function Side({ color, legend }: { color: Color; legend: string }) {
  const current = usePieceStyle(color);
  const name = useId();
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="choices">
        {PIECE_STYLES[color].map((style) => (
          <label key={style.id} className="choice">
            <input type="radio" name={name} checked={style === current} onChange={() => savePieceStyle(color, style)} />
            <Piece type="n" color={color} look={style} />
            {style.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
