export type Color = "w" | "b";
export type Promotion = "q" | "r" | "b" | "n";

export interface TimeControl {
  id: string;
  label: string;
  kind: string;
  /** Starting time in ms, or null for an untimed game. */
  initial: number | null;
  /** Added after each move, in ms. */
  increment: number;
}

const min = 60_000;
export const TIME_CONTROLS: TimeControl[] = [
  { id: "1+0", label: "1 min", kind: "Bullet", initial: min, increment: 0 },
  { id: "3+2", label: "3 | 2", kind: "Blitz", initial: 3 * min, increment: 2000 },
  { id: "5+0", label: "5 min", kind: "Blitz", initial: 5 * min, increment: 0 },
  { id: "10+0", label: "10 min", kind: "Rapid", initial: 10 * min, increment: 0 },
  { id: "15+10", label: "15 | 10", kind: "Rapid", initial: 15 * min, increment: 10_000 },
  { id: "none", label: "No clock", kind: "Casual", initial: null, increment: 0 },
];

export interface MoveInput {
  from: string;
  to: string;
  promotion?: Promotion;
}

export interface MoveRecord extends MoveInput {
  san: string;
}

export type EndReason =
  | "checkmate"
  | "resignation"
  | "timeout"
  | "abandonment"
  | "stalemate"
  | "repetition"
  | "fifty-move rule"
  | "insufficient material"
  | "agreement";

export interface ChatMessage {
  id: number;
  from: Color;
  text: string;
}

export interface GameState {
  id: string;
  status: "waiting" | "active" | "over";
  timeControl: string;
  players: Record<Color, { name: string; connected: boolean } | null>;
  moves: MoveRecord[];
  /** Remaining ms at the moment this state was sent. */
  clocks: Record<Color, number> | null;
  running: Color | null;
  result: { winner: Color | null; reason: EndReason } | null;
  drawOffer: Color | null;
  rematchOffer: Color | null;
  /** Who is asking to take back their last move. */
  undoOffer: Color | null;
  /** What the recipient may do about their own last move. */
  undo: {
    /** Ms left in which it can be undone without asking. */
    freeMs: number;
    /** "none" when there is no move to undo, "used" once asked and turned down. */
    ask: "none" | "open" | "used";
  };
  chat: ChatMessage[];
  /** Set when one side is the computer. */
  bot: { color: Color; level: BotLevel } | null;
  /** The recipient's own seat; null for spectators. */
  you: Color | null;
}

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Ack<T = object> = (reply: Reply<T>) => void;

/** "ask" undoes at once while the free time lasts, and otherwise asks the opponent. */
export type UndoAction = "ask" | "allow" | "decline";

export interface ClientEvents {
  create: (p: { name: string; timeControl: string; color: Color | "random" }, ack: Ack<{ id: string }>) => void;
  computer: (p: { name: string; level: BotLevel; color: Color | "random" }, ack: Ack<{ id: string }>) => void;
  /** The computer's move, worked out in its opponent's browser. */
  botMove: (p: { id: string; ply: number } & MoveInput, ack: Ack) => void;
  queue: (p: { name: string; timeControl: string }, ack: Ack) => void;
  unqueue: (p: object, ack: Ack) => void;
  watch: (p: { id: string }, ack: Ack) => void;
  leave: (p: { id: string }, ack: Ack) => void;
  sit: (p: { id: string; name: string }, ack: Ack) => void;
  move: (p: { id: string; ply: number } & MoveInput, ack: Ack) => void;
  resign: (p: { id: string }, ack: Ack) => void;
  draw: (p: { id: string; accept: boolean }, ack: Ack) => void;
  undo: (p: { id: string; ply: number; action: UndoAction }, ack: Ack) => void;
  rematch: (p: { id: string }, ack: Ack) => void;
  chat: (p: { id: string; text: string }, ack: Ack) => void;
}

export interface ServerEvents {
  state: (state: GameState) => void;
  matched: (p: { id: string }) => void;
  rematch: (p: { from: string; id: string }) => void;
}

export type BotLevel = "easy" | "medium" | "hard";
export const BOT_LEVELS: BotLevel[] = ["easy", "medium", "hard"];
