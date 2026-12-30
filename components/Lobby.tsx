"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSocket, loadName, saveName, send } from "@/lib/client";
import { fillPhoneScreen } from "@/lib/fullscreen";
import { BOT_LEVELS, TIME_CONTROLS, type BotLevel, type Color } from "@/lib/types";
import { NameField } from "./NameField";

type Mode = "online" | "friend" | "computer";

const MODES: { id: Mode; label: string; about: string; action: string }[] = [
  { id: "online", label: "Online", about: "Get paired with whoever is searching for the same time.", action: "Find an opponent" },
  { id: "friend", label: "A friend", about: "Create a game and send them the link.", action: "Create invite link" },
  { id: "computer", label: "Computer", about: "Starts at once, with no clock and free undo.", action: "Play the computer" },
];
const LEVEL_NAMES: Record<BotLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

function Choices<T extends string>({ name, legend, options, value, onChange }: {
  name: string;
  legend: string;
  options: { id: T; label: string; note?: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="choices">
        {options.map((o) => (
          <label key={o.id} className="choice">
            <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            <strong>{o.label}</strong>
            {o.note && <small>{o.note}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Lobby() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("online");
  const [timeControl, setTimeControl] = useState("5+0");
  const [color, setColor] = useState<Color | "random">("random");
  const [level, setLevel] = useState<BotLevel>("medium");
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!searching) return;
    const socket = getSocket();
    const enqueue = async () => {
      const reply = await send("queue", { name: loadName(), timeControl });
      if (!reply.ok) {
        setError(reply.error);
        setSearching(false);
      }
    };
    const onMatched = ({ id }: { id: string }) => {
      // Next.js keeps this page's state while hidden, so stop here or coming back would search again.
      setSearching(false);
      router.push(`/game/${id}`);
    };
    socket.on("matched", onMatched);
    // The server drops us from the queue if the connection drops, so rejoin each time.
    socket.on("connect", enqueue);
    if (socket.connected) enqueue();
    return () => {
      socket.off("matched", onMatched);
      socket.off("connect", enqueue);
      if (socket.connected) send("unqueue");
    };
  }, [searching, timeControl, router]);

  async function open(event: "create" | "computer", options: object) {
    setError("");
    setBusy(true);
    const reply = await send(event, { name: loadName(), color, ...options });
    setBusy(false);
    if (reply.ok) router.push(`/game/${reply.id}`);
    else setError(reply.error);
  }

  function start() {
    fillPhoneScreen();
    saveName(nameRef.current!.value);
    setError("");
    if (mode === "online") setSearching(true);
    else if (mode === "friend") open("create", { timeControl });
    else open("computer", { level });
  }

  async function giveUpSearch() {
    setSearching(false);
    setMode("computer");
    await open("computer", { level });
  }

  if (searching) {
    const control = TIME_CONTROLS.find((t) => t.id === timeControl)!;
    return (
      <section className="lobby" aria-live="polite">
        <h2>Looking for an opponent</h2>
        <p className="detail">
          {control.kind}, {control.label.toLowerCase()}. The game opens as soon as someone picks the same time.
        </p>
        <div className="progress" />
        <p>Nobody around? Play the computer while it is quiet.</p>
        <div className="row">
          <button type="button" className="button primary" onClick={giveUpSearch}>Play the computer</button>
          <button type="button" className="button" onClick={() => setSearching(false)}>Cancel</button>
        </div>
      </section>
    );
  }

  const chosen = MODES.find((m) => m.id === mode)!;
  return (
    <form
      className="lobby"
      aria-label="New game"
      onSubmit={(e) => {
        e.preventDefault();
        start();
      }}
    >
      <div>
        <fieldset className="modes">
          <legend>Play against</legend>
          <div>
            {MODES.map((m) => (
              <label key={m.id}>
                <input type="radio" name="mode" checked={mode === m.id} onChange={() => setMode(m.id)} />
                {m.label}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="detail about">{chosen.about}</p>
      </div>

      {mode !== "computer" && (
        <Choices
          name="time"
          legend="Time per player"
          options={TIME_CONTROLS.map((t) => ({ id: t.id, label: t.label, note: t.kind }))}
          value={timeControl}
          onChange={setTimeControl}
        />
      )}
      {mode === "computer" && (
        <Choices
          name="level"
          legend="Level"
          options={BOT_LEVELS.map((id) => ({ id, label: LEVEL_NAMES[id] }))}
          value={level}
          onChange={setLevel}
        />
      )}
      {mode !== "online" && (
        <Choices
          name="color"
          legend="Your pieces"
          options={[{ id: "w", label: "White" }, { id: "random", label: "Random" }, { id: "b", label: "Black" }]}
          value={color}
          onChange={setColor}
        />
      )}
      <NameField ref={nameRef} />
      <button className="button primary big" disabled={busy}>{busy ? "Starting…" : chosen.action}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
