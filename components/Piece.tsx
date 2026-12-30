import type { CSSProperties } from "react";
import type { PieceStyle } from "@/lib/pieces";
import type { Color } from "@/lib/types";
import { usePieceStyle } from "./usePieceStyle";

const SHAPES: Record<string, React.ReactNode> = {
  p: (
    <>
      <path d="M19 20h7c.5 6 2 9 6 13H13c4-4 5.5-7 6-13z" />
      <circle cx="22.5" cy="14.5" r="6" />
    </>
  ),
  r: (
    <>
      <path d="M15 19h15l1.5 14h-18z" />
      <path d="M11.5 8.5h5v4h3.5v-4h5v4h3.5v-4h5v8l-3 3h-16l-3-3z" />
    </>
  ),
  n: (
    <>
      <path d="M13 33c0-8 8-9.5 7.5-16-1.5 3-4 3.5-6.5 5.5-1.5 1.2-3.8 1.5-5-.5-.9-1.6.2-3 1.2-4.5l4.3-6.5.5-5 4.5 3.5C29 9.5 34 17 33.5 33z" />
      <circle className="mark" cx="18" cy="13.5" r="1" />
      <path className="line" d="M25 13c3.5 3 5 8 5 15" />
    </>
  ),
  b: (
    <>
      <path d="M17.5 28h10l3 5h-16z" />
      <path d="M22.5 9.5c-6 4.5-8.5 9-8.5 13 0 3 1.5 4.7 3.5 5.5h10c2-.8 3.5-2.5 3.5-5.5 0-4-2.5-8.5-8.5-13z" />
      <circle cx="22.5" cy="7.5" r="2.5" />
      <path className="line" d="M22.5 15.5v8M18.5 19.5h8" />
    </>
  ),
  q: (
    <>
      <path d="M12.5 33 8 14.5l7.5 8L17 10.5l5.5 11 5.5-11 1.5 12 7.5-8L32.5 33z" />
      <circle cx="7.5" cy="12.5" r="2.3" />
      <circle cx="17" cy="8.5" r="2.3" />
      <circle cx="28" cy="8.5" r="2.3" />
      <circle cx="37.5" cy="12.5" r="2.3" />
    </>
  ),
  k: (
    <>
      <path className="cross" d="M22.5 4v9M18.5 7.5h8" />
      <path d="M22.5 12c-2.5 0-4 2.5-3 5.5l3 6 3-6c1-3-.5-5.5-3-5.5z" />
      <path d="M13 33c-1-5-7-8-5.5-13 1.5-4.5 9.5-5 15 3 5.5-8 13.5-7.5 15-3C39 25 33 28 32 33z" />
    </>
  ),
};

/** Drawn in the style the player picked, or in `look` if given. */
export function Piece({ type, color, look }: { type: string; color: Color; look?: PieceStyle }) {
  const picked = usePieceStyle(color);
  const [fill, stroke, line] = (look ?? picked).flat;
  return (
    <svg viewBox="0 0 45 45" className="piece" style={{ fill, stroke, "--line-color": line } as CSSProperties} aria-hidden="true">
      {SHAPES[type]}
      <rect x="9.5" y="33" width="26" height="5.5" rx="1.5" />
    </svg>
  );
}
