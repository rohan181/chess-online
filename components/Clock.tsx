"use client";

import { useEffect, useState } from "react";

function format(ms: number) {
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Counts down from the server's last reading. Mount with a new key for each reading. */
export function Clock({ remaining, running }: { remaining: number; running: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const timer = setInterval(() => setElapsed(performance.now() - start), 100);
    return () => clearInterval(timer);
  }, [running]);

  const left = Math.max(0, remaining - elapsed);
  return (
    <span className={`clock ${running ? "running" : ""} ${left < 20_000 ? "low" : ""}`} role="timer">
      {format(left)}
    </span>
  );
}
