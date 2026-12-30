"use client";

import { useSyncExternalStore } from "react";

const subscribe = (notify: () => void) => {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
};
/** iPhones have no full screen for web pages, so the button is left out there. */
const read = () => (!document.fullscreenEnabled ? "none" : document.fullscreenElement ? "on" : "off");

export function FullscreenButton() {
  const mode = useSyncExternalStore(subscribe, read, () => "none");
  if (mode === "none") return null;
  return (
    <button
      type="button"
      className="link"
      onClick={() => void (mode === "on" ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
    >
      {mode === "on" ? "Exit full screen" : "Full screen"}
    </button>
  );
}
