/** One part of a piece drawing, on a 45 by 45 grid. A path, or a circle as [x, y, radius]. */
export interface ShapePart {
  path?: string;
  circle?: [number, number, number];
  /** "line" is drawn as an inner line, "mark" as an inner dot. */
  as?: "line" | "mark";
}

export const PIECE_NAMES: Record<string, string> = { p: "Pawn", n: "Knight", b: "Bishop", r: "Rook", q: "Queen", k: "King" };
