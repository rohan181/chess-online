import { Position, unpack } from "./engine";
import { PIECE_NAMES } from "./piece-shapes";

/** What the opponent could do about a move. */
export interface Danger {
  /** What could be lost, "k" for checkmate, or "=" when they would get a new queen. */
  piece: string;
  /** Where the lost piece stands, if it is not the one being moved. */
  at?: string;
  /** The opponent's reply that starts it. */
  by: string;
  from: string;
  to: string;
  /** The reply only prepares it, as with a fork: the loss itself comes later. */
  later: boolean;
  /** The threat was there before the move, which only fails to stop it. */
  old?: boolean;
}

/** Destinations of one piece that are risky. */
export type Dangers = Map<string, Danger>;

const VALUE = [0, 1, 3, 3, 5, 9, 0];
const LETTER = " pnbrqk";
const MATE = 1000;
/**
 * Moves looked ahead after the one being judged, before playing out any captures. Three covers
 * their reply, yours, and theirs, and is quick enough to do for every piece.
 */
export const QUICK = 3;

class OutOfTime extends Error {}

/** What a move wins, counted in pawns. */
function worth(p: Position, m: number) {
  const { to, promoted, passant } = unpack(m);
  return (passant ? 1 : VALUE[p.typeAt(to)]) + (promoted ? VALUE[promoted] - 1 : 0);
}

/** Best captures first: a big prize for a small piece. */
function ordered(p: Position, list: number[], killer = 0, first = 0) {
  const rank = (m: number) => {
    if (m === first) return 1000;
    const w = worth(p, m);
    return w ? 100 + w * 10 - VALUE[p.typeAt(unpack(m).from)] : m === killer ? 50 : 0;
  };
  return list.map((m) => [rank(m), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

/** Random numbers that together name a position: one pair per piece and square, then for what else matters. */
const KEYS = (() => {
  let seed = 20261231;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed;
  };
  return Int32Array.from({ length: 2 * (13 * 128 + 16 + 129 + 1) }, next);
})();
function keyOf(p: Position) {
  let a = 0;
  let b = 0;
  const mix = (i: number) => {
    a ^= KEYS[2 * i];
    b ^= KEYS[2 * i + 1];
  };
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) s += 7;
    else if (p.board[s]) mix((p.board[s] + 6) * 128 + s);
  }
  mix(13 * 128 + p.rights);
  mix(13 * 128 + 16 + p.passant + 1);
  if (p.side < 0) mix(13 * 128 + 16 + 129);
  return (a >>> 0) * 0x200000 + (b >>> 11); // 53 bits, which a number holds exactly
}

/** A result worked out before: the score is at least, at most, or exactly this. */
interface Known {
  depth: number;
  bound: -1 | 0 | 1;
  score: number;
  move: number;
}
/** Results for one position and everything reachable from it. Shared by all its pieces. */
export type Memory = Map<number, Known>;
/** The threats in a position, worked out once for all its pieces. */
const standings = new WeakMap<Memory, Standing>();
const MEMORY_LIMIT = 400_000;

/** Searches by material alone. Scores are what the side to move gains from here on. */
class Lookahead {
  private killers: number[] = [];

  private nodes = 0;

  constructor(private p: Position, private deadline: number, private memory: Memory) {}

  private tick() {
    if ((++this.nodes & 255) === 0 && performance.now() > this.deadline) throw new OutOfTime();
  }

  /** Captures only, so that no line stops halfway through an exchange. */
  private settle(alpha: number, beta: number, ply: number, line: number[]): number {
    this.tick();
    line.length = 0;
    const { p } = this;
    // In check there may be no time to capture, so every way out is tried.
    if (ply < 9 && p.inCheck()) return this.score(1, alpha, beta, ply, line);
    let best = 0;
    if (best >= beta) return best;
    alpha = Math.max(alpha, best);
    for (const m of ordered(p, p.moves(true))) {
      const gain = worth(p, m);
      if (gain <= alpha) continue; // cannot help, even if it is not answered
      if (!p.play(m)) continue;
      const rest: number[] = [];
      const s = gain - this.settle(gain - beta, gain - alpha, ply + 1, rest);
      p.takeBack();
      if (s <= best) continue;
      best = s;
      line.splice(0, line.length, m, ...rest);
      alpha = Math.max(alpha, s);
      if (alpha >= beta) break;
    }
    return best;
  }

  /** With `full`, the line played is complete; otherwise remembered results may cut it short. */
  score(depth: number, alpha: number, beta: number, ply: number, line: number[], full = false): number {
    if (depth <= 0) return this.settle(alpha, beta, ply, line);
    this.tick();
    line.length = 0;
    const { p } = this;
    const key = depth > 1 ? keyOf(p) : 0; // near the end, looking it up costs more than it saves
    const known = key ? this.memory.get(key) : undefined;
    if (known && !full && known.depth === depth) {
      if (known.bound === 0 || (known.bound > 0 ? known.score >= beta : known.score <= alpha)) return known.score;
    }
    const floor = alpha;
    let best = -Infinity;
    for (const m of ordered(p, p.moves(), this.killers[ply], known?.move)) {
      const gain = worth(p, m);
      if (!p.play(m)) continue;
      const rest: number[] = [];
      const s = gain - this.score(depth - 1, gain - beta, gain - alpha, ply + 1, rest, full);
      p.takeBack();
      if (s <= best) continue;
      best = s;
      line.splice(0, line.length, m, ...rest);
      alpha = Math.max(alpha, s);
      if (alpha >= beta) {
        if (!gain) this.killers[ply] = m;
        break;
      }
    }
    if (best === -Infinity) return p.inCheck() ? ply - MATE : 0;
    // Scores for checkmate depend on how far away it is, so they are not kept.
    if (key && Math.abs(best) < MATE / 2 && this.memory.size < MEMORY_LIMIT) {
      this.memory.set(key, { depth, score: best, bound: best >= beta ? 1 : best <= floor ? -1 : 0, move: line[0] ?? 0 });
    }
    return best;
  }
}

/** Reads the opponent's best line and finds the moment where something is lost for good. */
function explain(p: Position, moved: string, start: number, line: number[], mate: boolean): Danger {
  const first = unpack(line[0]);
  const base = { by: LETTER[p.typeAt(first.from)], from: first.from, to: first.to };
  if (mate) return { ...base, piece: "k", later: line.length > 1 };
  let balance = start;
  let found: Danger = { ...base, piece: "p", later: true };
  const origins = new Map<string, string>(); // where pieces that move along the way began
  let played = 0;
  line.forEach((m, i) => {
    const { from, to, passant, promoted } = unpack(m);
    const taken = passant ? 1 : p.typeAt(to);
    const gain = worth(p, m);
    const before = balance;
    balance += i % 2 ? gain : -gain;
    if (i % 2 === 0 && before >= 0 && balance < 0) {
      const last = passant ? to[0] + from[1] : to;
      const victim = origins.get(last) ?? last;
      found = { ...base, piece: taken ? LETTER[taken] : promoted ? "=" : "p", ...(taken && victim !== moved && { at: victim }), later: i > 0 };
    }
    origins.set(to, origins.get(from) ?? from);
    origins.delete(from);
    if (p.play(m)) played++;
  });
  while (played--) p.takeBack();
  return found;
}

/** What each of the opponent's replies wins them, looking only a little ahead. */
function threats(p: Position, memory: Memory, capturesOnly = false) {
  const look = new Lookahead(p, Infinity, memory);
  const found: { move: number; takes: boolean; wins: number }[] = [];
  for (const move of p.moves()) {
    const gain = worth(p, move);
    const takes = gain > 0;
    if ((capturesOnly && !takes) || !p.play(move)) continue;
    found.push({ move, takes, wins: gain - look.score(QUICK - 1, -MATE, MATE, 2, []) });
    p.takeBack();
  }
  return found;
}

/** What the opponent already threatens: what they would win if you could skip your move. */
class Standing {
  /** By the square of the piece they would take, or by the whole move when it takes nothing. */
  private wins = new Map<string, number>();

  constructor(fen: string, memory: Memory) {
    const [board, side, rights] = fen.split(" ");
    if (new Position(fen).inCheck()) return; // there is no skipping a move in check
    const p = new Position(`${board} ${side === "w" ? "b" : "w"} ${rights} - 0 1`);
    for (const { move, takes, wins } of threats(p, memory)) {
      const { from, to } = unpack(move);
      const key = takes ? to : from + to;
      this.wins.set(key, Math.max(wins, this.wins.get(key) ?? 0));
    }
  }

  /** Whether a threat was there before, and has not become clearly worse. */
  covers(keys: (string | undefined)[], loss: number) {
    const before = Math.max(...keys.map((key) => (key && this.wins.get(key)) || 0));
    return before >= 1 && loss < before + 2;
  }
}

interface Verdict {
  move: number;
  depth: number;
  danger: Danger | null;
  /** A single pawn could be lost some moves from now: too small to warn about. */
  minor: boolean;
  /** A danger this move creates while an older one is also there. Undefined until looked for. */
  fresh?: Danger | null;
}

/**
 * Finds the risky moves of the piece on `from`: those after which the opponent can force checkmate
 * or win at least a pawn, however you answer. Fair trades, losses you can win back, and a single
 * pawn lost only later on are not risky. Each step looks further ahead and corrects the last.
 * Dangers that were there anyway are told apart, as they say nothing about the move itself.
 */
export class Judge {
  private verdicts: Verdict[] = [];

  constructor(private fen: string, from: string, private memory: Memory = new Map()) {
    const p = new Position(fen);
    for (const move of p.moves()) {
      const { from: start, promoted } = unpack(move);
      if (start !== from || (promoted && promoted !== 5) || !p.play(move)) continue;
      p.takeBack();
      this.verdicts.push({ move, depth: 0, danger: null, minor: false });
    }
  }

  /** How far ahead every move has been checked. */
  get depth() {
    return Math.min(...this.verdicts.map((v) => v.depth)); // Infinity when there are no moves
  }

  /** Checks one move to this depth. Returns false if the deadline passed, or there was nothing to do. */
  step(depth: number, deadline = Infinity) {
    const verdict = this.verdicts.find((v) => v.depth < depth);
    if (!verdict) return false;
    try {
      this.judge(verdict, depth, deadline);
      return true;
    } catch (error) {
      if (error instanceof OutOfTime) return false; // the last verdict stands
      throw error;
    }
  }

  private judge(verdict: Verdict, depth: number, deadline: number) {
    const p = new Position(this.fen);
    const look = new Lookahead(p, deadline, this.memory);
    const gain = worth(p, verdict.move);
    p.play(verdict.move);
    // Usually the only question is whether they still come out ahead, which is quick to answer.
    const beats = (by: number) => look.score(depth, gain + by - 1, gain + by, 1, []) >= gain + by;
    let { danger, minor } = verdict;
    if (!beats(1)) {
      danger = null;
      minor = false;
    } else if (!(danger || (minor && !beats(2)))) {
      const line: number[] = [];
      const loss = look.score(depth, gain, MATE, 1, line, true);
      danger = explain(p, unpack(verdict.move).to, gain, line, loss > MATE / 2);
      minor = danger.later && loss - gain === 1;
      if (minor) danger = null;
      else if (danger.piece !== "k" && danger.at) danger = this.compare(p, verdict, danger, gain, loss - gain);
    }
    Object.assign(verdict, { danger, minor, depth });
  }

  /** Tells a danger the move creates from one that was there already. */
  private compare(p: Position, verdict: Verdict, danger: Danger, gain: number, loss: number): Danger {
    const standing = standings.get(this.memory) ?? new Standing(this.fen, this.memory);
    standings.set(this.memory, standing);
    if (!standing.covers([danger.at, danger.to, danger.from + danger.to], loss)) return danger;
    // Their best reply is an old threat, but the move may also have put something else in danger.
    if (verdict.fresh === undefined) {
      const moved = unpack(verdict.move).to;
      const fresh = threats(p, this.memory, true)
        .filter(({ move, wins }) => {
          const { from, to } = unpack(move);
          return wins > gain && !standing.covers([to, from + to], wins - gain);
        })
        .sort((a, b) => b.wins - a.wins)[0];
      if (fresh) {
        const { from, to, passant } = unpack(fresh.move);
        const victim = passant ? to[0] + from[1] : to;
        const type = p.typeAt(victim);
        verdict.fresh = {
          piece: type ? LETTER[type] : "=",
          ...(type && victim !== moved && { at: victim }),
          by: LETTER[p.typeAt(from)],
          from,
          to,
          later: false,
        };
      } else verdict.fresh = null;
    }
    return verdict.fresh ?? { ...danger, old: true };
  }

  get dangers(): Dangers {
    return new Map(this.verdicts.flatMap((v) => (v.danger ? [[unpack(v.move).to, v.danger] as const] : [])));
  }
}

/** The whole answer at once, looking `depth` moves ahead. */
export function findDangers(fen: string, from: string, depth = QUICK): Dangers {
  const judge = new Judge(fen, from);
  for (let d = Math.min(depth, QUICK); d <= depth; d++) while (judge.step(d));
  return judge.dangers;
}

/** An opponent's piece that can do something in its very next move. */
interface Reply {
  by: string;
  from: string;
}
/** What the opponent can do straight after a move, whether or not it would be good for them. */
export interface Contact {
  /** The piece that moved. */
  piece: string;
  /** Those that can take it. */
  takers: Reply[];
  /** Those that can put the king in check, and in checkmate. */
  checks: Reply[];
  mates: Reply[];
}

/**
 * Where the piece on `from` could be taken, or the king checked, in the very next move. This tries
 * every legal reply, so unlike the search for dangers it is exact.
 */
export function findContacts(fen: string, from: string): Map<string, Contact> {
  const p = new Position(fen);
  const contacts = new Map<string, Contact>();
  for (const move of p.moves()) {
    const { from: start, to, promoted } = unpack(move);
    if (start !== from || (promoted && promoted !== 5) || !p.play(move)) continue;
    const contact: Contact = { piece: LETTER[p.typeAt(to)], takers: [], checks: [], mates: [] };
    for (const m of p.moves()) {
      const reply = unpack(m);
      const who = { by: LETTER[p.typeAt(reply.from)], from: reply.from };
      if (!p.play(m)) continue;
      const add = (list: Reply[]) => list.some((x) => x.from === who.from) || list.push(who);
      const target = reply.passant ? reply.to[0] + reply.from[1] : reply.to;
      if (target === to) add(contact.takers);
      if (p.inCheck()) {
        add(contact.checks);
        if (!p.moves().some((n) => p.play(n) && (p.takeBack(), true))) add(contact.mates);
      }
      p.takeBack();
    }
    p.takeBack();
    if (contact.takers.length || contact.checks.length) contacts.set(to, contact);
  }
  return contacts;
}

/** Explains a contact that is not a danger. `judged` is false until the search has had a look. */
export function contactText({ piece, takers, checks }: Contact, judged: boolean) {
  const name = (type: string) => PIECE_NAMES[type].toLowerCase();
  const who = (list: Reply[]) => [...new Set(list.map((x) => name(x.by)))].join(" or ");
  const parts = [];
  if (takers.length) parts.push(`Their ${who(takers)} could take your ${name(piece)}${judged ? ", but you come out even or better" : ""}`);
  if (checks.length) parts.push(`Their ${who(checks)} could put you in check${judged && !takers.length ? ", but no danger found" : ""}`);
  return parts.join(". ");
}

export function dangerText({ piece, by, at, to, later, old }: Danger) {
  const name = (type: string) => PIECE_NAMES[type].toLowerCase();
  const yours = piece in PIECE_NAMES ? `your ${name(piece)}${at ? ` on ${at}` : ""}` : "";
  if (old && !later) return `Already in danger: their ${name(by)} could take ${yours}`;
  if (later) {
    const then = piece === "k" ? "checkmate you" : piece === "=" ? "get a new queen" : `win ${yours}`;
    return `Danger: their ${name(by)} could go to ${to} and then ${then}`;
  }
  if (piece === "=") return `Danger: their ${name(by)} could become a queen`;
  return piece === "k" ? `Danger: their ${name(by)} could checkmate you` : `Danger: their ${name(by)} could take ${yours}`;
}
