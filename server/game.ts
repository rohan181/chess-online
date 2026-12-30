import { Chess } from "chess.js";
import type {
  ChatMessage, Color, EndReason, GameState, MoveInput, MoveRecord, TimeControl, UndoAction,
} from "../lib/types";

export class GameError extends Error {}

interface Seat {
  /** Secret that identifies the player. Never sent to other clients. */
  token: string;
  name: string;
}

/** How long after a move it can be undone without the opponent's permission. */
const FREE_UNDO_MS = 5000;

const other = (c: Color): Color => (c === "w" ? "b" : "w");

/** One game: rules, clocks and offers. Knows nothing about sockets. */
export class Game {
  readonly seats: Record<Color, Seat | null> = { w: null, b: null };
  status: GameState["status"] = "waiting";
  result: GameState["result"] = null;
  rematchOffer: Color | null = null;
  bot: GameState["bot"] = null;
  lastActivity = Date.now();
  /** Runs once when the game ends, however it ends. */
  onEnd: () => void = () => {};

  private chess = new Chess();
  private moves: MoveRecord[] = [];
  private clocks: Record<Color, number> | null;
  private turnStartedAt = 0;
  private flagTimer?: NodeJS.Timeout;
  private drawOffer: Color | null = null;
  private lastDrawOfferPly: Record<Color, number> = { w: -1, b: -1 };
  private lastMoveAt = 0;
  private undoOffer: Color | null = null;
  /** The position each player last used a free undo in, or asked for one. */
  private freeUndoPly: Record<Color, number> = { w: -1, b: -1 };
  private undoAskPly: Record<Color, number> = { w: -1, b: -1 };
  private chat: ChatMessage[] = [];
  private chatCount = 0;

  constructor(
    readonly id: string,
    readonly control: TimeControl,
    private changed: (g: Game) => void,
    private freeUndoMs = FREE_UNDO_MS,
  ) {
    this.clocks = control.initial === null ? null : { w: control.initial, b: control.initial };
  }

  colorOf(token: string): Color | null {
    if (this.seats.w?.token === token) return "w";
    if (this.seats.b?.token === token) return "b";
    return null;
  }

  sit(color: Color, seat: Seat) {
    if (this.seats[color]) throw new GameError("That seat is taken.");
    this.seats[color] = seat;
    this.lastActivity = Date.now();
    if (this.seats.w && this.seats.b) {
      this.status = "active";
      this.startTurn();
    }
  }

  move(color: Color, ply: number, input: MoveInput) {
    this.requireActive();
    if (this.chess.turn() !== color) throw new GameError("It is not your turn.");
    // A resend after a dropped connection must not be applied to a later position.
    if (ply !== this.moves.length) throw new GameError("The board has moved on. Try again.");
    const spent = Date.now() - this.turnStartedAt;
    if (this.clocks && this.clocks[color] - spent <= 0) return this.flag(color);

    let move;
    try {
      move = this.chess.move(input);
    } catch {
      throw new GameError("That move is not legal.");
    }
    if (this.clocks) this.clocks[color] += this.control.increment - spent;
    this.moves.push({ from: move.from, to: move.to, san: move.san, ...(move.promotion && { promotion: move.promotion as MoveInput["promotion"] }) });
    if (this.drawOffer === other(color)) this.drawOffer = null;
    this.undoOffer = null; // playing on turns down a request, or withdraws your own
    this.lastActivity = this.lastMoveAt = Date.now();

    if (this.chess.isCheckmate()) this.end(color, "checkmate");
    else if (this.chess.isStalemate()) this.end(null, "stalemate");
    else if (this.chess.isInsufficientMaterial()) this.end(null, "insufficient material");
    else if (this.chess.isThreefoldRepetition()) this.end(null, "repetition");
    else if (this.chess.isDrawByFiftyMoves()) this.end(null, "fifty-move rule");
    else this.startTurn();
  }

  resign(color: Color) {
    this.requireActive();
    this.end(other(color), "resignation");
  }

  abandon(color: Color) {
    if (this.status === "active") this.end(other(color), "abandonment");
  }

  /** Offers a draw, or answers the opponent's offer. */
  draw(color: Color, accept: boolean) {
    this.requireActive();
    if (this.bot) throw new GameError("The computer plays on.");
    if (this.drawOffer === other(color)) {
      this.drawOffer = null;
      if (accept) this.end(null, "agreement");
    } else if (accept) {
      if (this.lastDrawOfferPly[color] === this.moves.length) {
        throw new GameError("You already offered a draw. Wait for the next move.");
      }
      this.lastDrawOfferPly[color] = this.moves.length;
      this.drawOffer = color;
    }
  }

  /** Takes back the player's own last move, asking the opponent once the free time is over. */
  undo(color: Color, ply: number, action: UndoAction) {
    this.requireActive();
    if (ply !== this.moves.length) throw new GameError("The board has moved on. Try again.");
    if (action !== "ask") {
      if (this.undoOffer !== other(color)) throw new GameError("There is no undo request to answer.");
      this.undoOffer = null;
      if (action === "allow") this.takeBack(other(color));
      return;
    }
    if (this.freeUndoLeft(color) > 0) {
      this.freeUndoPly[color] = ply;
      // The opponent gets back the moments they spent on a move that no longer exists.
      this.turnStartedAt = Date.now();
      this.takeBack(color);
      return;
    }
    const ask = this.undoAsk(color);
    if (ask === "none") throw new GameError("You have no move to undo.");
    if (ask === "used") throw new GameError("You already asked. Wait for the next move.");
    if (this.undoOffer) throw new GameError("Answer your opponent's undo request first.");
    if (this.bot) return this.takeBack(color); // the computer never minds
    this.undoAskPly[color] = ply;
    this.undoOffer = color;
  }

  say(color: Color, text: string) {
    this.chat.push({ id: ++this.chatCount, from: color, text });
    if (this.chat.length > 100) this.chat.shift();
  }

  stateFor(token: string, connected: Record<Color, boolean>): GameState {
    const you = this.colorOf(token);
    const running = this.status === "active" && this.clocks ? this.chess.turn() : null;
    const clocks = this.clocks && { ...this.clocks };
    if (clocks && running) clocks[running] = Math.max(0, clocks[running] - (Date.now() - this.turnStartedAt));
    const player = (c: Color) => this.seats[c] && { name: this.seats[c].name, connected: connected[c] };
    return {
      id: this.id,
      status: this.status,
      timeControl: this.control.id,
      players: { w: player("w"), b: player("b") },
      moves: this.moves,
      clocks,
      running,
      result: this.result,
      drawOffer: this.drawOffer,
      rematchOffer: this.rematchOffer,
      undoOffer: this.undoOffer,
      undo: { freeMs: you ? this.freeUndoLeft(you) : 0, ask: you ? this.undoAsk(you) : "none" },
      chat: this.chat,
      bot: this.bot,
      you,
    };
  }

  dispose() {
    clearTimeout(this.flagTimer);
  }

  private requireActive() {
    if (this.status !== "active") throw new GameError("This game is not in progress.");
  }

  /** Ms left to undo without asking. Allowed once per move, so it cannot be used to probe. */
  private freeUndoLeft(color: Color) {
    const ply = this.moves.length;
    const justMoved = this.status === "active" && ply > 0 && this.chess.turn() !== color;
    if (!justMoved || this.freeUndoPly[color] === ply) return 0;
    return Math.max(0, this.lastMoveAt + this.freeUndoMs - Date.now());
  }

  private undoAsk(color: Color): GameState["undo"]["ask"] {
    const ply = this.moves.length;
    if (this.status !== "active" || ply < (color === "w" ? 1 : 2)) return "none";
    return this.undoAskPly[color] === ply ? "used" : "open";
  }

  /** Rewinds to just before the player's last move, including any reply to it. */
  private takeBack(color: Color) {
    this.bankTime();
    for (let mover = null; mover !== color; ) {
      this.chess.undo();
      mover = this.chess.turn();
      this.moves = this.moves.slice(0, -1);
      // Time already used stays used, and the bonus for the undone move goes back.
      if (this.clocks) this.clocks[mover] = Math.max(1000, this.clocks[mover] - this.control.increment);
    }
    this.lastMoveAt = 0;
    this.drawOffer = this.undoOffer = null;
    this.undoAskPly = { w: -1, b: -1 }; // what follows is a new situation for both
    this.lastActivity = Date.now();
    this.startTurn();
  }

  /** Charges the running clock for the unfinished turn. */
  private bankTime() {
    if (!this.clocks) return;
    const turn = this.chess.turn();
    this.clocks[turn] = Math.max(0, this.clocks[turn] - (Date.now() - this.turnStartedAt));
  }

  private startTurn() {
    this.turnStartedAt = Date.now();
    clearTimeout(this.flagTimer);
    if (!this.clocks) return;
    const color = this.chess.turn();
    this.flagTimer = setTimeout(() => {
      this.flag(color);
      this.changed(this);
    }, this.clocks[color]);
  }

  private flag(color: Color) {
    if (this.status !== "active") return;
    // Running out of time only loses if the opponent has something to mate with.
    const canWin = this.chess.board().flat().some((p) => p && p.color !== color && p.type !== "k");
    this.end(canWin ? other(color) : null, canWin ? "timeout" : "insufficient material");
    this.clocks![color] = 0;
  }

  private end(winner: Color | null, reason: EndReason) {
    clearTimeout(this.flagTimer);
    // Bank the time used on an unfinished turn. After a move, turnStartedAt is already spent.
    if (["resignation", "abandonment", "agreement"].includes(reason)) this.bankTime();
    this.status = "over";
    this.result = { winner, reason };
    this.drawOffer = this.undoOffer = null;
    this.lastActivity = Date.now();
    this.onEnd();
  }
}
