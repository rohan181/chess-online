import { Position, unpack } from "./engine";
import { PIECE_NAMES } from "./piece-shapes";

/** What the opponent could do straight after a move. */
export interface Danger {
  /** The piece that could be lost, or "k" when the reply is checkmate. */
  piece: string;
  /** Where that piece stands, if it is not the one being moved. */
  at?: string;
  /** The opponent's piece that does it, and where it stands. */
  by: string;
  from: string;
}

const VALUE = [0, 1, 3, 3, 5, 9, 0];
const LETTER = " pnbrqk";

/** What a move takes, by type, and what it is worth. Ask before playing it. */
function prize(p: Position, m: number) {
  const { to, promoted, passant } = unpack(m);
  const taken = passant ? 1 : p.typeAt(to);
  return { taken, worth: VALUE[taken] + (promoted ? VALUE[promoted] - 1 : 0) };
}

/** What the side to move wins by capturing on one square, if both sides keep recapturing sensibly. */
function exchange(p: Position, square: string): number {
  const takers = p.moves(true).filter((m) => unpack(m).to === square && p.typeAt(square));
  const rank = (m: number) => VALUE[p.typeAt(unpack(m).from)] || 99; // the king goes last
  takers.sort((a, b) => rank(a) - rank(b));
  for (const m of takers) {
    const net = netOf(p, m);
    if (net !== null) return Math.max(0, net);
  }
  return 0;
}

/** What a capture gains once the recaptures are done, or null if it is not legal. */
function netOf(p: Position, m: number) {
  const { worth } = prize(p, m);
  if (!p.play(m)) return null;
  const net = worth - exchange(p, unpack(m).to);
  p.takeBack();
  return net;
}

function isMate(p: Position) {
  return p.inCheck() && !p.moves().some((m) => p.play(m) && (p.takeBack(), true));
}

/**
 * The risky destinations for the piece on `from`. A move is risky if the reply could be checkmate,
 * or could win more than the move itself does. A fair trade is not risky. It looks one reply ahead,
 * plus the captures that follow on that square, so deeper tactics are not seen.
 */
export function findDangers(fen: string, from: string): Map<string, Danger> {
  const p = new Position(fen);
  const dangers = new Map<string, Danger>();
  for (const move of p.moves()) {
    const { from: start, to, promoted } = unpack(move);
    if (start !== from || (promoted && promoted !== 5)) continue;
    let worst = prize(p, move).worth;
    if (!p.play(move)) continue;
    for (const reply of p.moves()) {
      const { taken, worth } = prize(p, reply);
      const { from: source, to: target, passant } = unpack(reply);
      const victim = passant ? target[0] + source[1] : target;
      const by = LETTER[p.typeAt(source)];
      if (!p.play(reply)) continue;
      const mate = isMate(p);
      const net = mate || !taken || worth <= worst ? 0 : worth - exchange(p, target);
      p.takeBack();
      if (mate) {
        dangers.set(to, { piece: "k", by, from: source });
        break;
      }
      if (net <= worst) continue;
      worst = net;
      dangers.set(to, { piece: LETTER[taken], by, from: source, ...(victim !== to && { at: victim }) });
    }
    p.takeBack();
  }
  return dangers;
}

export function dangerText({ piece, by, at }: Danger) {
  const name = (type: string) => PIECE_NAMES[type].toLowerCase();
  return piece === "k" ? `Danger: their ${name(by)} could checkmate you` : `Danger: their ${name(by)} could take your ${name(piece)}${at ? ` on ${at}` : ""}`;
}
