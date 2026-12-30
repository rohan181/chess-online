import { Judge, QUICK, type Dangers, type Memory } from "./danger";

/** Own pieces in a new position, or the piece just picked up in the current one. */
export type DangerRequest = { fen: string; squares: string[] } | { selected: string };
export interface DangerReply {
  fen: string;
  square: string;
  dangers: Dangers;
}

/** How far to look for every piece while the player thinks, and for the piece they have picked up. */
const EVERY = 5;
const SELECTED = 8;
/** The longest to work on one position, and to keep going for a piece after it is picked up. */
const TURN_MS = 8000;
const SELECTED_MS = 6000;

let fen = "";
let judges = new Map<string, Judge>();
let selected: string | null = null;
let turnEnds = 0;
let selectedEnds = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

self.onmessage = ({ data }: MessageEvent<DangerRequest>) => {
  if ("selected" in data) {
    selected = data.selected;
    selectedEnds = performance.now() + SELECTED_MS;
  } else {
    fen = data.fen;
    selected = null;
    const memory: Memory = new Map();
    judges = new Map(data.squares.map((square) => [square, new Judge(fen, square, memory)]));
    turnEnds = performance.now() + TURN_MS;
  }
  timer ??= setTimeout(next);
};

/** The most useful thing to look at now: a quick answer for every piece, then deeper ones. */
function pick(): [square: string, depth: number, deadline: number] | null {
  const now = performance.now();
  const chosen = selected ? judges.get(selected) : undefined;
  if (chosen && chosen.depth < QUICK) return [selected!, QUICK, Infinity];
  for (const [square, judge] of judges) if (judge.depth < QUICK) return [square, QUICK, Infinity];
  if (chosen && now < selectedEnds) {
    const depth = Math.max(chosen.depth, QUICK) + 1;
    if (depth <= SELECTED) return [selected!, depth, selectedEnds];
  }
  if (now < turnEnds) {
    for (let depth = QUICK + 1; depth <= EVERY; depth++) {
      for (const [square, judge] of judges) if (judge.depth < depth) return [square, depth, turnEnds];
    }
  }
  return null;
}

/** Judges one move at a time, so that a new request is never kept waiting for long. */
function next() {
  timer = undefined;
  const job = pick();
  if (!job) return;
  const [square, depth, deadline] = job;
  const judge = judges.get(square)!;
  judge.step(depth, deadline);
  // The quick answers come a whole piece at a time; later ones as each move is corrected.
  if (judge.depth >= QUICK) self.postMessage({ fen, square, dangers: judge.dangers } satisfies DangerReply);
  timer = setTimeout(next);
}
