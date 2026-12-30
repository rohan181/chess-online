"use client";

import { useRef, useSyncExternalStore } from "react";
import { isIPhone, isStandalone } from "@/lib/fullscreen";

const subscribe = (notify: () => void) => {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
};
const read = () => {
  if (document.fullscreenElement) return "on";
  if (isStandalone()) return "none";
  if (document.fullscreenEnabled) return "off";
  return isIPhone() ? "iphone" : "none";
};

export function FullscreenButton() {
  const mode = useSyncExternalStore(subscribe, read, () => "none");
  const help = useRef<HTMLDialogElement>(null);
  if (mode === "none") return null;

  function toggle() {
    if (mode === "iphone") help.current!.showModal();
    else (mode === "on" ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }
  return (
    <>
      <button type="button" className="link" onClick={toggle}>
        {mode === "on" ? "Exit full screen" : "Full screen"}
      </button>
      {mode === "iphone" && (
        <dialog ref={help} className="help" aria-labelledby="fullscreen-help">
          <h2 id="fullscreen-help">Full screen on iPhone</h2>
          <ol>
            <li>Tap the Share button in your browser.</li>
            <li>Choose Add to Home Screen.</li>
            <li>Open Openfile from your Home Screen.</li>
          </ol>
          <p>Do this before you start a game, because the Home Screen app does not share your seat.</p>
          <form method="dialog"><button className="button primary">Got it</button></form>
        </dialog>
      )}
    </>
  );
}
