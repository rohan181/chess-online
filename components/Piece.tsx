import { useId, type CSSProperties } from "react";
import { ART } from "@/lib/piece-art";
import type { PieceStyle } from "@/lib/pieces";
import type { Color } from "@/lib/types";
import { usePieceStyle } from "./usePieceStyle";

/** How light falls across a part, left to right: [position, lighter (+) or darker (-) in percent]. */
const LIGHT: Record<PieceStyle["finish"], [number, number][]> = {
  wood: [[0, -22], [0.24, 34], [0.5, 4], [0.86, -42], [1, -24]],
  stone: [[0, -20], [0.16, 10], [0.25, 62], [0.36, 12], [0.6, -4], [0.88, -48], [1, -22]],
  marble: [[0, -14], [0.18, 14], [0.27, 65], [0.38, 14], [0.6, -3], [0.88, -34], [1, -14]],
  metal: [[0, -38], [0.14, 12], [0.25, 80], [0.36, 10], [0.55, -34], [0.72, 24], [0.9, -48], [1, 4]],
};

/** Drawn in the style the player picked, or in `look` if given. */
export function Piece({ type, color, look }: { type: string; color: Color; look?: PieceStyle }) {
  const picked = usePieceStyle(color);
  const { flat, finish } = look ?? picked;
  const [fill, stroke, line] = flat;
  const id = useId();
  const tone = (by: number) => `color-mix(in srgb, ${fill}, ${by > 0 ? "#fff" : "#000"} ${Math.abs(by)}%)`;
  return (
    <svg viewBox="2.5 1.5 40 40" className="piece" style={{ stroke, "--line-color": line } as CSSProperties} aria-hidden="true">
      {/* Lit from the upper left. Every part is shaded by itself, as if turned on a lathe. */}
      <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="0.12">
        {LIGHT[finish].map(([at, by]) => <stop key={at} offset={at} stopColor={tone(by)} />)}
      </linearGradient>
      <radialGradient id={`${id}-ball`} cx="0.35" cy="0.3" r="0.75">
        <stop offset="0" stopColor={tone(finish === "wood" ? 55 : 88)} />
        <stop offset={finish === "wood" ? 0.4 : 0.26} stopColor={tone(8)} />
        <stop offset="0.85" stopColor={tone(-45)} />
        <stop offset="1" stopColor={tone(-25)} />
      </radialGradient>
      <ellipse cx="23.2" cy="39.6" rx="14.5" ry="1.7" className="ground" />
      {ART[type].map(({ path, circle, as }, i) =>
        circle ? (
          <circle key={i} className={as} cx={circle[0]} cy={circle[1]} r={circle[2]} fill={`url(#${id}-ball)`} />
        ) : (
          <path key={i} className={as} d={path} fill={`url(#${id}-body)`} />
        ),
      )}
    </svg>
  );
}
