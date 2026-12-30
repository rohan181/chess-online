import type { Color, Promotion } from "@/lib/types";
import { Piece } from "./Piece";

const OPTIONS: [Promotion, string][] = [["q", "queen"], ["n", "knight"], ["r", "rook"], ["b", "bishop"]];

export function PromotionPicker({ color, onPick }: { color: Color; onPick: (type: Promotion | null) => void }) {
  return (
    <div className="promotion" onPointerDown={(e) => e.stopPropagation()}>
      <div role="dialog" aria-label="Promote pawn to">
        {OPTIONS.map(([type, name], i) => (
          <button key={type} type="button" autoFocus={i === 0} aria-label={name} onClick={() => onPick(type)}>
            <Piece type={type} color={color} />
          </button>
        ))}
        <button type="button" className="promotion-cancel" onClick={() => onPick(null)}>Cancel</button>
      </div>
    </div>
  );
}
