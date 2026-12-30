"use client";

import { io, type Socket } from "socket.io-client";
import type { ClientEvents, Reply, ServerEvents } from "./types";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

export const loadName = () => read("chess-name") ?? "";
export const saveName = (name: string) => write("chess-name", name.trim());

/** Secret kept in this browser. It lets a player refresh and keep their seat. */
function playerToken() {
  let token = read("chess-token");
  if (!token) {
    // randomUUID would need https; this also works over a plain local network address.
    token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    write("chess-token", token);
  }
  return token;
}

let socket: Socket<ServerEvents, ClientEvents> | undefined;

export function getSocket() {
  socket ??= io({ auth: { token: playerToken() } });
  return socket;
}

export async function send(event: keyof ClientEvents, payload: object = {}): Promise<Reply<{ id?: string }>> {
  try {
    return await (getSocket() as Socket).timeout(8000).emitWithAck(event, payload);
  } catch {
    return { ok: false, error: "No answer from the server. Check your connection." };
  }
}

const viewListeners = new Set<() => void>();
export const loadView = () => (read("chess-view") === "2d" ? "2d" : "3d");
export function saveView(view: "2d" | "3d") {
  write("chess-view", view);
  viewListeners.forEach((notify) => notify());
}
export function subscribeView(notify: () => void) {
  viewListeners.add(notify);
  return () => void viewListeners.delete(notify);
}

const muteListeners = new Set<() => void>();
let muted: boolean | undefined; // kept in memory too, so muting works when storage is blocked
export const loadMuted = () => (muted ??= read("chess-muted") === "1");
export function saveMuted(value: boolean) {
  muted = value;
  write("chess-muted", value ? "1" : "0");
  muteListeners.forEach((notify) => notify());
}
export function subscribeMuted(notify: () => void) {
  muteListeners.add(notify);
  return () => void muteListeners.delete(notify);
}
