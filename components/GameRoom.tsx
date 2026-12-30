"use client";

import { Chess } from "chess.js";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getSocket, loadName, saveName, send } from "@/lib/client";
import { fillPhoneScreen } from "@/lib/fullscreen";
import { TIME_CONTROLS, type ClientEvents, type Color, type GameState, type MoveInput } from "@/lib/types";
import { Clock } from "./Clock";
import { GameBoard } from "./GameBoard";
import { NameField } from "./NameField";
import { Piece } from "./Piece";
import { UndoButton } from "./UndoButton";
import { useComputer } from "./useComputer";
import { useGameSounds } from "./useGameSounds";

const flip = (c: Color): Color => (c === "w" ? "b" : "w");
const colorName = (c: Color) => (c === "w" ? "White" : "Black");

export function GameRoom() {
  const { id } = useParams<{ id: string }>();
  return <Room key={id} id={id} />;
}

function Room({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [reading, setReading] = useState(0); // counts server updates, to restart the clocks
  const [missing, setMissing] = useState("");
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");
  const [optimistic, setOptimistic] = useState<{ ply: number; move: MoveInput } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null); // null follows the game

  // On a phone the moves and chat stay folded away, so the board can fill the screen.
  const [open, setOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(0);
  const side = useRef<HTMLElement>(null);

  useEffect(() => {
    const socket = getSocket();
    const watch = async () => {
      setOnline(true);
      const reply = await send("watch", { id });
      if (!reply.ok && socket.connected) setMissing(reply.error);
    };
    const onState = (next: GameState) => {
      if (next.id !== id) return;
      setState(next);
      setReading((n) => n + 1);
    };
    const onRematch = (p: { from: string; id: string }) => {
      if (p.from === id) router.push(`/game/${p.id}`);
    };
    const onDisconnect = () => setOnline(false);
    socket.on("connect", watch);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("rematch", onRematch);
    if (socket.connected) watch();
    return () => {
      socket.off("connect", watch);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("rematch", onRematch);
      if (socket.connected) send("leave", { id });
    };
  }, [id, router]);

  const confirmed = state?.moves;
  const line = useMemo(() => {
    const chess = new Chess();
    const moves: { from: string; to: string; san: string; fen: string; captured?: string }[] = [];
    const add = (m: MoveInput) => {
      const { from, to, san, captured } = chess.move(m);
      moves.push({ from, to, san, captured, fen: chess.fen() });
    };
    confirmed?.forEach(add);
    // Show our own move at once, until the server has answered.
    if (confirmed && optimistic?.ply === confirmed.length) add(optimistic.move);
    return moves;
  }, [confirmed, optimistic]);
  useGameSounds(state, line);
  useComputer(state, online);

  if (missing) {
    return (
      <main className="notice">
        <h1>Game not found</h1>
        <p>{missing}</p>
        <Link className="button primary" href="/">Start a new game</Link>
      </main>
    );
  }
  if (!state) return <main className="notice" aria-busy="true"><p>Opening the game…</p></main>;

  const { you, status } = state;
  const bottom = you ?? "w";
  const ply = Math.min(viewPly ?? line.length, line.length);
  const live = ply === line.length;
  const shown = ply > 0 ? line[ply - 1] : null;
  const turn: Color = line.length % 2 ? "b" : "w";
  const canMove = online && live && status === "active" && you === turn;

  async function act(event: keyof ClientEvents, payload: object = {}) {
    const reply = await send(event, { id, ...payload });
    setError(reply.ok ? "" : reply.error);
    return reply.ok;
  }

  async function move(input: MoveInput) {
    const at = state!.moves.length;
    setOptimistic({ ply: at, move: input });
    await act("move", { ply: at, ...input });
    // Played or refused, the server's moves now stand alone. Keeping this would replay it after an undo.
    setOptimistic(null);
  }

  const unread = open ? 0 : state.chat.filter((m) => m.id > seenChat && m.from !== you).length;
  function toggleSide() {
    if (open) setViewPly(null); // the way back to the game is in the part being folded away
    setSeenChat(state!.chat.at(-1)?.id ?? 0);
    setOpen(!open);
    if (unread) requestAnimationFrame(() => side.current?.querySelector(".chat")?.scrollIntoView({ block: "end" }));
  }

  const seat = (color: Color) => {
    const player = state.players[color];
    const taken = line.slice(0, ply).filter((m, i) => m.captured && (i % 2 ? "b" : "w") === color).map((m) => m.captured!);
    return (
      <div className="seat">
        <span className={`swatch ${color}`} aria-label={colorName(color)} />
        <strong>{player?.name ?? "Open seat"}</strong>
        {color === you && <small>you</small>}
        {player && !player.connected && <small className="away">disconnected</small>}
        <span className="taken" role="img" aria-label={`Captured ${taken.length} pieces`}>
          {taken.sort((a, b) => "qrbnp".indexOf(a) - "qrbnp".indexOf(b)).map((type, i) => <Piece key={i} type={type} color={flip(color)} />)}
        </span>
        {state.clocks && (
          <Clock key={reading} remaining={state.clocks[color]} running={online && state.running === color && turn === color} />
        )}
      </div>
    );
  };

  return (
    <main className="room">
      <div className="stage">
        {seat(flip(bottom))}
        <GameBoard
          canSwitch
          action={
            you && status === "active" && (
              <UndoButton key={reading} state={state} onUndo={() => act("undo", { ply: state.moves.length, action: "ask" })} />
            )
          }
          fen={shown?.fen ?? new Chess().fen()}
          orientation={bottom}
          lastMove={shown ?? undefined}
          onMove={canMove ? move : undefined}
        />
        {seat(bottom)}
      </div>

      <aside ref={side} className={open ? "side open" : "side"}>
        <div className="status">
          <div aria-live="polite">
            <Status state={state} turn={turn} online={online} />
            {error && <p className="error" role="alert">{error}</p>}
          </div>
          {status !== "waiting" && (
            <button type="button" className="button unfold" aria-expanded={open} onClick={toggleSide}>
              {open ? "Close" : state.bot ? "Moves" : unread ? `Chat (${unread} new)` : "Moves and chat"}
            </button>
          )}
        </div>

        {you && state.undoOffer === flip(you) && (
          <div className="stack request" role="alert">
            <p>{state.players[flip(you)]!.name} asks to undo their last move.</p>
            <div className="row">
              <button type="button" className="button primary" onClick={() => act("undo", { ply: state.moves.length, action: "allow" })}>
                Allow undo
              </button>
              <button type="button" className="button" onClick={() => act("undo", { ply: state.moves.length, action: "decline" })}>
                Decline
              </button>
            </div>
          </div>
        )}

        {status === "waiting" && you && <Invite />}
        {status === "waiting" && !you && <Join onJoin={(name) => act("sit", { name })} />}

        {status !== "waiting" && (
          <>
            <Moves sans={line.map((m) => m.san)} ply={ply} onView={(p) => setViewPly(p === line.length ? null : p)} />
            {you && status === "active" && <Actions state={state} you={you} act={act} />}
            {status === "over" && <AfterGame state={state} you={you} act={act} />}
            {!state.bot && <Chat state={state} act={act} />}
          </>
        )}
      </aside>
    </main>
  );
}

function Status({ state, turn, online }: { state: GameState; turn: Color; online: boolean }) {
  const { status, result, you } = state;
  const control = TIME_CONTROLS.find((t) => t.id === state.timeControl);
  let title: string;
  let detail = state.bot ? "No clock, free undo" : control ? `${control.kind}, ${control.label.toLowerCase()}` : "";

  if (status === "waiting") {
    title = you ? "Waiting for your friend" : `${(state.players.w ?? state.players.b)!.name} wants to play`;
  } else if (result) {
    const { winner, reason } = result;
    title = !winner ? "Draw" : winner === you ? "You won" : you ? "You lost" : `${colorName(winner)} won`;
    detail = `By ${reason}`;
  } else {
    title = turn === you ? "Your move" : state.bot ? "The computer is thinking" : `${colorName(turn)} to move`;
    const rival = you && state.players[flip(you)];
    if (rival && !rival.connected && state.clocks) detail = `${rival.name} disconnected and forfeits if not back within a minute`;
  }
  if (!online) {
    title = "Reconnecting…";
    detail = "Your seat is saved.";
  }
  return (
    <>
      <h1>{title}</h1>
      <p className="detail">{detail}</p>
    </>
  );
}

/** Copies the text in an input. Browsers differ in which way they allow, so this tries both. */
async function copyFrom(input: HTMLInputElement) {
  input.focus();
  input.setSelectionRange(0, input.value.length);
  // The old way needs no permission and works without https, so it goes first.
  if (document.execCommand("copy")) return true;
  try {
    await navigator.clipboard.writeText(input.value);
    return true;
  } catch {
    return false;
  }
}

function Invite() {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <div className="stack">
      <label className="field">
        Send this link. The game starts when they join.
        <input ref={input} readOnly defaultValue={window.location.href} onFocus={(e) => e.target.select()} />
      </label>
      <button
        type="button"
        className="button primary"
        onClick={async () => setResult((await copyFrom(input.current!)) ? "copied" : "failed")}
      >
        {result === "copied" ? "Link copied" : "Copy link"}
      </button>
      {result === "failed" && (
        <p className="error" role="alert">Your browser blocked copying. The link is selected: press Ctrl+C, or hold it on a phone, to copy.</p>
      )}
    </div>
  );
}

function Join({ onJoin }: { onJoin: (name: string) => void }) {
  const name = useRef<HTMLInputElement>(null);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        fillPhoneScreen();
        saveName(name.current!.value);
        onJoin(loadName());
      }}
    >
      <NameField ref={name} />
      <button className="button primary">Join game</button>
    </form>
  );
}

function Moves({ sans, ply, onView }: { sans: string[]; ply: number; onView: (ply: number) => void }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = list.current!;
    const current = box.querySelector<HTMLElement>("[aria-current]");
    if (current) box.scrollTop = current.offsetTop - box.clientHeight / 2;
  }, [ply]);

  const cell = (i: number) =>
    sans[i] && (
      <button type="button" aria-current={ply === i + 1 ? "step" : undefined} onClick={() => onView(i + 1)}>
        {sans[i]}
      </button>
    );
  return (
    <div className="moves">
      <ol ref={list} aria-label="Moves">
        {sans.length === 0 && <li className="empty">No moves yet</li>}
        {sans.map((_, i) => i % 2 === 0 && (
          <li key={i}>
            <span>{i / 2 + 1}</span>
            {cell(i)}
            {cell(i + 1)}
          </li>
        ))}
      </ol>
      <div className="row">
        <button type="button" className="button" disabled={ply === 0} onClick={() => onView(ply - 1)}>Back</button>
        <button type="button" className="button" disabled={ply === sans.length} onClick={() => onView(ply + 1)}>Forward</button>
        <button type="button" className="button" disabled={ply === sans.length} onClick={() => onView(sans.length)}>Latest</button>
      </div>
    </div>
  );
}

type Act = (event: keyof ClientEvents, payload?: object) => Promise<boolean>;

function Actions({ state, you, act }: { state: GameState; you: Color; act: Act }) {
  const [confirming, setConfirming] = useState(false);
  if (state.drawOffer === flip(you)) {
    return (
      <div className="stack">
        <p>{state.players[flip(you)]!.name} offers a draw.</p>
        <div className="row">
          <button type="button" className="button primary" onClick={() => act("draw", { accept: true })}>Accept draw</button>
          <button type="button" className="button" onClick={() => act("draw", { accept: false })}>Decline</button>
        </div>
      </div>
    );
  }
  if (confirming) {
    return (
      <div className="row">
        <button type="button" className="button danger" onClick={() => act("resign")}>Resign game</button>
        <button type="button" className="button" onClick={() => setConfirming(false)}>Keep playing</button>
      </div>
    );
  }
  return (
    <div className="row">
      {!state.bot && (
        <button type="button" className="button" disabled={state.drawOffer === you} onClick={() => act("draw", { accept: true })}>
          {state.drawOffer === you ? "Draw offered" : "Offer draw"}
        </button>
      )}
      <button type="button" className="button" onClick={() => setConfirming(true)}>Resign</button>
    </div>
  );
}

function AfterGame({ state, you, act }: { state: GameState; you: Color | null; act: Act }) {
  const rival = you && state.players[flip(you)]!;
  const offered = state.rematchOffer === you;
  return (
    <div className="stack">
      {rival && state.rematchOffer === flip(you!) && <p>{rival.name} wants a rematch.</p>}
      <div className="row">
        {rival && (
          <button type="button" className="button primary" disabled={offered || !rival.connected} onClick={() => act("rematch")}>
            {!rival.connected ? "Opponent left" : offered ? "Rematch offered" : "Rematch"}
          </button>
        )}
        <Link className="button" href="/">New game</Link>
      </div>
    </div>
  );
}

function Chat({ state, act }: { state: GameState; act: Act }) {
  const list = useRef<HTMLUListElement>(null);
  const newest = state.chat.at(-1)?.id;
  useEffect(() => {
    list.current!.scrollTop = list.current!.scrollHeight;
  }, [newest]);
  return (
    <section className="chat" aria-label="Chat">
      <ul ref={list} aria-live="polite">
        {state.chat.length === 0 && <li className="empty">No messages</li>}
        {state.chat.map((m) => (
          <li key={m.id}><strong>{state.players[m.from]!.name}</strong> {m.text}</li>
        ))}
      </ul>
      {state.you && (
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem("text") as HTMLInputElement;
            const text = input.value;
            if (!text.trim()) return;
            input.value = "";
            if (!(await act("chat", { text })) && !input.value) input.value = text;
          }}
        >
          <input name="text" maxLength={200} placeholder="Message" aria-label="Message" autoComplete="off" />
          <button className="button">Send</button>
        </form>
      )}
    </section>
  );
}
