import { Chess } from "chess.js";
import type { BotLevel, MoveInput, Promotion } from "./types";

/*
 * A small chess engine: alpha-beta search with a quiet-position extension.
 * Squares are 0x88 indexes (rank * 16 + file), so `square & 0x88` means off the board.
 * Pieces are 1-6 for pawn, knight, bishop, rook, queen, king; negative for Black.
 */

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const MATE = 100_000;
const KNIGHT = [31, 33, 14, 18, -31, -33, -14, -18];
const DIAGONAL = [15, 17, -15, -17];
const STRAIGHT = [1, -1, 16, -16];
const AROUND = [...DIAGONAL, ...STRAIGHT];

// A move packs from (7 bits), to (7), promotion piece (3) and a kind (2).
const EN_PASSANT = 1;
const CASTLE = 2;
const DOUBLE = 3;
const from = (m: number) => m & 127;
const to = (m: number) => (m >> 7) & 127;
const promoted = (m: number) => (m >> 14) & 7;
const kind = (m: number) => m >> 17;
const pack = (f: number, t: number, promo = 0, k = 0) => f | (t << 7) | (promo << 14) | (k << 17);

/** Castling rights lost when a piece leaves or lands on a square: K=1 Q=2 k=4 q=8. */
const RIGHTS: Record<number, number> = { 4: 3, 7: 1, 0: 2, 116: 12, 119: 4, 112: 8 };

const toSquare = (name: string) => (Number(name[1]) - 1) * 16 + "abcdefgh".indexOf(name[0]);
const toName = (square: number) => "abcdefgh"[square & 7] + ((square >> 4) + 1);

/** A packed move in readable form. */
export const unpack = (m: number) => ({ from: toName(from(m)), to: toName(to(m)), promoted: promoted(m), passant: kind(m) === EN_PASSANT });

export class Position {
  board = new Int8Array(128);
  side = 1;
  rights = 0;
  passant = -1;
  kings = { 1: 0, [-1]: 0 } as Record<number, number>;
  private past: number[] = [];

  constructor(fen: string) {
    const [rows, side, rights, passant] = fen.split(" ");
    rows.split("/").forEach((row, i) => {
      let square = (7 - i) * 16;
      for (const c of row) {
        if (c >= "1" && c <= "8") {
          square += Number(c);
          continue;
        }
        const type = "pnbrqk".indexOf(c.toLowerCase()) + 1;
        const color = c === c.toLowerCase() ? -1 : 1;
        if (type === 6) this.kings[color] = square;
        this.board[square++] = type * color;
      }
    });
    this.side = side === "w" ? 1 : -1;
    [..."KQkq"].forEach((c, i) => {
      if (rights.includes(c)) this.rights |= 1 << i;
    });
    if (passant !== "-") this.passant = toSquare(passant);
  }

  attacked(square: number, by: number) {
    const { board } = this;
    for (const side of [15, 17]) {
      const s = square - side * by;
      if (!(s & 0x88) && board[s] === by) return true;
    }
    for (const d of KNIGHT) if (!((square + d) & 0x88) && board[square + d] === 2 * by) return true;
    for (const d of AROUND) {
      const slider = d & 1 && d !== 1 && d !== -1 ? 3 : 4;
      let s = square + d;
      if (!(s & 0x88) && board[s] === 6 * by) return true;
      while (!(s & 0x88)) {
        const p = board[s];
        if (p) {
          if (p === slider * by || p === 5 * by) return true;
          break;
        }
        s += d;
      }
    }
    return false;
  }

  inCheck() {
    return this.attacked(this.kings[this.side], -this.side);
  }

  /** Moves that obey how pieces move, but may leave the king in check. */
  moves(capturesOnly = false) {
    const { board, side } = this;
    const list: number[] = [];
    const pawn = (f: number, t: number, k = 0) => {
      if (t >> 4 === 0 || t >> 4 === 7) for (const p of capturesOnly ? [5] : [5, 2, 4, 3]) list.push(pack(f, t, p));
      else list.push(pack(f, t, 0, k));
    };
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) {
        f += 7;
        continue;
      }
      const type = board[f] * side;
      if (type <= 0) continue;
      if (type === 1) {
        for (const d of [15 * side, 17 * side]) {
          const t = f + d;
          if (t & 0x88) continue;
          if (board[t] * side < 0) pawn(f, t);
          else if (t === this.passant) pawn(f, t, EN_PASSANT);
        }
        const one = f + 16 * side;
        if (board[one] || (capturesOnly && one >> 4 !== 0 && one >> 4 !== 7)) continue;
        pawn(f, one);
        if (!capturesOnly && f >> 4 === (side === 1 ? 1 : 6) && !board[one + 16 * side]) pawn(f, one + 16 * side, DOUBLE);
        continue;
      }
      const steps = type === 2 ? KNIGHT : type === 3 ? DIAGONAL : type === 4 ? STRAIGHT : AROUND;
      for (const d of steps) {
        for (let t = f + d; !(t & 0x88); t += d) {
          const hit = board[t] * side;
          if (hit > 0) break;
          if (hit < 0 || !capturesOnly) list.push(pack(f, t));
          if (hit < 0 || type === 2 || type === 6) break;
        }
      }
      if (type === 6 && !capturesOnly) {
        const [short, long] = side === 1 ? [1, 2] : [4, 8];
        const safe = (s: number) => !this.attacked(s, -side);
        if (this.rights & short && !board[f + 1] && !board[f + 2] && safe(f) && safe(f + 1)) list.push(pack(f, f + 2, 0, CASTLE));
        if (this.rights & long && !board[f - 1] && !board[f - 2] && !board[f - 3] && safe(f) && safe(f - 1)) list.push(pack(f, f - 2, 0, CASTLE));
      }
    }
    return list;
  }

  /** The piece type standing on a named square, or 0. */
  typeAt(name: string) {
    return Math.abs(this.board[toSquare(name)]);
  }

  /** Plays a move. Returns false, with the position unchanged, if it was illegal. */
  play(m: number) {
    const { board, side } = this;
    const f = from(m);
    const t = to(m);
    const k = kind(m);
    const piece = board[f];
    this.past.push(m, piece, board[t], this.rights, this.passant);
    board[f] = 0;
    board[t] = promoted(m) ? promoted(m) * side : piece;
    if (k === EN_PASSANT) board[t - 16 * side] = 0;
    if (k === CASTLE) {
      const short = t > f;
      board[short ? t + 1 : t - 2] = 0;
      board[short ? t - 1 : t + 1] = 4 * side;
    }
    if (piece === 6 * side) this.kings[side] = t;
    this.rights &= ~((RIGHTS[f] ?? 0) | (RIGHTS[t] ?? 0));
    this.passant = k === DOUBLE ? f + 16 * side : -1;
    this.side = -side;
    if (this.attacked(this.kings[side], -side)) {
      this.takeBack();
      return false;
    }
    return true;
  }

  takeBack() {
    const { board } = this;
    const [m, piece, taken, rights, passant] = this.past.splice(-5);
    const side = (this.side = -this.side);
    const f = from(m);
    const t = to(m);
    board[f] = piece;
    board[t] = taken;
    if (kind(m) === EN_PASSANT) board[t - 16 * side] = -side;
    if (kind(m) === CASTLE) {
      const short = t > f;
      board[short ? t + 1 : t - 2] = 4 * side;
      board[short ? t - 1 : t + 1] = 0;
    }
    if (piece === 6 * side) this.kings[side] = f;
    this.rights = rights;
    this.passant = passant;
  }

  /** How good the position looks for the side to move, in hundredths of a pawn. */
  evaluate() {
    const { board } = this;
    let score = 0;
    let force = 0;
    const bishops = [0, 0];
    const kingSquares: number[] = [];
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) {
        s += 7;
        continue;
      }
      const p = board[s];
      if (!p) continue;
      const color = p > 0 ? 1 : -1;
      const type = p * color;
      const file = s & 7;
      const rank = color === 1 ? s >> 4 : 7 - (s >> 4);
      const center = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5)); // 0 at the edge, 3 in the middle
      let bonus = 0;
      if (type === 1) {
        bonus = [0, 0, 4, 10, 22, 45, 90, 0][rank] + (file >= 2 && file <= 5 ? rank * 4 : 0);
        if (board[s + 16 * color] === p) bonus -= 14; // doubled
        if (rank === 1 && (file === 3 || file === 4)) bonus -= 18;
      } else if (type === 2) bonus = center * 14 - (rank === 0 ? 20 : 10);
      else if (type === 3) {
        bonus = center * 8 - (rank === 0 ? 14 : 0);
        bishops[color === 1 ? 0 : 1]++;
      } else if (type === 4) bonus = rank === 6 ? 22 : file === 3 || file === 4 ? 8 : 0;
      else if (type === 5) bonus = center * 3;
      else kingSquares.push(s);
      if (type > 1) force += VALUE[type];
      score += color * (VALUE[type] + bonus);
    }
    score += ((bishops[0] > 1 ? 1 : 0) - (bishops[1] > 1 ? 1 : 0)) * 30;
    for (const s of kingSquares) {
      const color = board[s] > 0 ? 1 : -1;
      const file = s & 7;
      const rank = color === 1 ? s >> 4 : 7 - (s >> 4);
      if (force < 2600) {
        score += color * (3.5 - Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5))) * 14; // endgame: come out
        continue;
      }
      let shelter = rank === 0 ? (file === 6 || file === 2 || file === 1 ? 34 : file === 7 || file === 0 ? 20 : 0) : -rank * 26;
      for (const d of [15, 16, 17]) if (board[s + d * color] === color) shelter += 9;
      score += color * shelter;
    }
    // Drive a lone king to the edge, with the winning king close behind.
    if (force > 0 && force < 1500 && kingSquares.length === 2 && Math.abs(score) > 350) {
      const winner = score > 0 ? 1 : -1;
      const loser = this.kings[-winner];
      const edge = Math.max(Math.abs((loser & 7) - 3.5), Math.abs((loser >> 4) - 3.5));
      const gap = Math.max(Math.abs((loser & 7) - (this.kings[winner] & 7)), Math.abs((loser >> 4) - (this.kings[winner] >> 4)));
      score += winner * (edge * 16 - gap * 8);
    }
    return score * this.side;
  }
}

/** Counts positions reachable in `depth` moves. Used to test move generation. */
export function perft(p: Position, depth: number): number {
  if (!depth) return 1;
  let count = 0;
  for (const m of p.moves()) {
    if (!p.play(m)) continue;
    count += perft(p, depth - 1);
    p.takeBack();
  }
  return count;
}

class OutOfTime extends Error {}

class Search {
  private nodes = 0;
  private history = new Int32Array(128 * 128);
  private killers: number[] = [];

  constructor(private p: Position, private deadline: number) {}

  private order(list: number[], ply: number, first = 0) {
    const { board } = this.p;
    const rank = (m: number) => {
      if (m === first) return 1e9;
      const taken = Math.abs(board[to(m)]);
      if (taken || promoted(m)) return 1e8 + (VALUE[taken] + VALUE[promoted(m)]) * 10 - Math.abs(board[from(m)]);
      return m === this.killers[ply] ? 9e7 : this.history[(from(m) << 7) | to(m)];
    };
    return list.map((m) => [rank(m), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }

  /** Plays out captures, so that a search never stops halfway through an exchange. */
  private settle(alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new OutOfTime();
    const score = this.p.evaluate();
    if (score >= beta || ply > 40) return score;
    alpha = Math.max(alpha, score);
    let best = score;
    for (const m of this.order(this.p.moves(true), ply)) {
      if (!this.p.play(m)) continue;
      const s = -this.settle(-beta, -alpha, ply + 1);
      this.p.takeBack();
      best = Math.max(best, s);
      alpha = Math.max(alpha, s);
      if (alpha >= beta) break;
    }
    return best;
  }

  score(depth: number, alpha: number, beta: number, ply: number): number {
    const check = this.p.inCheck();
    if (check) depth++;
    if (depth <= 0) return this.settle(alpha, beta, ply);
    if ((++this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new OutOfTime();
    let best = -Infinity;
    for (const m of this.order(this.p.moves(), ply)) {
      const quiet = !this.p.board[to(m)] && !promoted(m);
      if (!this.p.play(m)) continue;
      const s = -this.score(depth - 1, -beta, -alpha, ply + 1);
      this.p.takeBack();
      best = Math.max(best, s);
      alpha = Math.max(alpha, s);
      if (alpha >= beta) {
        if (quiet) {
          this.killers[ply] = m;
          this.history[(from(m) << 7) | to(m)] += depth * depth;
        }
        break;
      }
    }
    if (best === -Infinity) return check ? ply - MATE : 0; // no legal move: mate or stalemate
    return best;
  }
}

/** Depth to look ahead, how far judgement may be off, and the most time to take. */
const LEVELS: Record<BotLevel, { depth: number; blur: number; ms: number }> = {
  easy: { depth: 1, blur: 180, ms: 500 },
  medium: { depth: 2, blur: 50, ms: 1500 },
  hard: { depth: 20, blur: 0, ms: 1500 },
};

/** Picks a move after the given moves have been played, or null if the game is over. */
export function chooseMove(played: MoveInput[], level: BotLevel): MoveInput | null {
  const game = new Chess();
  const key = () => game.fen().split(" ").slice(0, 4).join(" ");
  const seen = new Map([[key(), 1]]);
  for (const m of played) {
    game.move(m);
    seen.set(key(), (seen.get(key()) ?? 0) + 1);
  }
  const { depth: limit, blur, ms } = LEVELS[level];
  const p = new Position(game.fen());
  const search = new Search(p, performance.now() + ms);
  const asInput = (m: number): MoveInput => ({
    from: toName(from(m)),
    to: toName(to(m)),
    ...(promoted(m) && { promotion: "??nbrq"[promoted(m)] as Promotion }),
  });

  const roots = p.moves().filter((m) => p.play(m) && (p.takeBack(), true)).map((m) => {
    game.move(asInput(m));
    const repeats = (seen.get(key()) ?? 0) >= 2; // playing it would allow a draw by repetition
    game.undo();
    return { m, repeats, score: 0, order: Math.random() };
  });
  if (!roots.length) return null;
  roots.sort((a, b) => a.order - b.order); // equal moves are picked at random, for variety

  let best = roots[0];
  try {
    for (let depth = 1; depth <= limit; depth++) {
      let alpha = -Infinity;
      let top = roots[0];
      for (const root of roots) {
        p.play(root.m);
        // With blur every move needs its true score; otherwise only better ones matter.
        root.score = root.repeats ? 0 : -search.score(depth - 1, -Infinity, blur ? Infinity : -alpha, 1);
        p.takeBack();
        if (root.score > alpha) {
          alpha = root.score;
          top = root;
          if (!blur) best = root; // the previous best is searched first, so this is safe if time runs out
        }
      }
      best = top;
      roots.sort((a, b) => (a === top ? -1 : b === top ? 1 : 0));
      if (Math.abs(alpha) > MATE - 1000 || roots.length === 1) break;
    }
  } catch (error) {
    if (!(error instanceof OutOfTime)) throw error;
  }
  if (blur && Math.abs(best.score) < MATE - 1000) {
    const judged = roots.map((r) => ({ r, s: r.score + (Math.random() * 2 - 1) * blur }));
    best = judged.reduce((a, b) => (b.s > a.s ? b : a)).r;
  }
  return asInput(best.m);
}
