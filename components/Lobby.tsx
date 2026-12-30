"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSocket, loadName, saveName, send } from "@/lib/client";
import { TIME_CONTROLS, type Color } from "@/lib/types";
import { NameField } from "./NameField";

export function Lobby() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const [timeControl, setTimeControl] = useState("5+0");
  const [color, setColor] = useState<Color | "random">("random");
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

  function search() {
    saveName(nameRef.current!.value);
    setError("");
    setSearching(true);
  }

  async function invite() {
    saveName(nameRef.current!.value);
    setError("");
    setBusy(true);
    const reply = await send("create", { name: loadName(), timeControl, color });
    setBusy(false);
    if (reply.ok) router.push(`/game/${reply.id}`);
    else setError(reply.error);
  }

  if (searching) {
    const control = TIME_CONTROLS.find((t) => t.id === timeControl)!;
    return (
      <section className="panel searching" aria-live="polite">
        <h2>Looking for an opponent</h2>
        <p>
          {control.kind}, {control.label.toLowerCase()}. The game opens as soon as someone picks the same time.
        </p>
        <div className="progress" />
        <button type="button" className="button" onClick={() => setSearching(false)}>
          Cancel search
        </button>
      </section>
    );
  }

  return (
    <section className="panel" aria-label="New game">
      <NameField ref={nameRef} />
      <fieldset>
        <legend>Time per player</legend>
        <div className="choices times">
          {TIME_CONTROLS.map((t) => (
            <label key={t.id} className="choice">
              <input type="radio" name="time" checked={timeControl === t.id} onChange={() => setTimeControl(t.id)} />
              <strong>{t.label}</strong>
              <small>{t.kind}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="button primary" onClick={search} disabled={busy}>
        Find an opponent
      </button>
      <hr />
      <fieldset>
        <legend>Or play a friend as</legend>
        <div className="choices">
          {(["w", "random", "b"] as const).map((c) => (
            <label key={c} className="choice">
              <input type="radio" name="color" checked={color === c} onChange={() => setColor(c)} />
              <strong>{{ w: "White", random: "Random", b: "Black" }[c]}</strong>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="button" onClick={invite} disabled={busy}>
        {busy ? "Creating game…" : "Create invite link"}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
