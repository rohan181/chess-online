import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";

type Placed = { square: Square; type: PieceSymbol; color: Color };

export interface BoardChanges {
  /** Where each piece that moved came from, by the square it is on now. */
  moved: Map<string, Square>;
  /** Pieces that were on the board before and are gone now. */
  gone: Placed[];
}

const NONE: BoardChanges = { moved: new Map(), gone: [] };

/** What changed between two positions, for moves forward, moves taken back, castling and promotion alike. */
export function boardChanges(before: string, after: string): BoardChanges {
  const list = (fen: string) => new Chess(fen).board().flat().filter((p) => p !== null) as Placed[];
  const [old, now] = [list(before), list(after)];
  const same = (a: Placed) => (b: Placed) => a.square === b.square && a.type === b.type && a.color === b.color;
  const left = old.filter((p) => !now.some(same(p)));
  const arrived = now.filter((p) => !old.some(same(p)));
  if (left.length > 3 || arrived.length > 3) return NONE; // a jump through the game, not a move
  const moved = new Map<string, Square>();
  for (const piece of arrived) {
    let i = left.findIndex((p) => p.color === piece.color && p.type === piece.type);
    // A pawn that became another piece, or went back to being a pawn.
    if (i < 0) i = left.findIndex((p) => p.color === piece.color && (p.type === "p" || piece.type === "p"));
    if (i >= 0) moved.set(piece.square, left.splice(i, 1)[0].square);
  }
  return { moved, gone: left };
}
