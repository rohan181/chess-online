"use client";

import { io, type Socket } from "socket.io-client";
import { PIECE_STYLES, type PieceStyle } from "./pieces";
import type { ClientEvents, Color, Reply, ServerEvents } from "./types";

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

/** The look each player picked for the white and black pieces. Only changes what they see. */
const styleListeners = new Set<() => void>();
const styles: Partial<Record<Color, PieceStyle>> = {};
export const loadPieceStyle = (color: Color) =>
  (styles[color] ??= PIECE_STYLES[color].find((s) => s.id === read(`chess-pieces-${color}`)) ?? PIECE_STYLES[color][0]);
export function savePieceStyle(color: Color, style: PieceStyle) {
  styles[color] = style;
  write(`chess-pieces-${color}`, style.id);
  styleListeners.forEach((notify) => notify());
}
export function subscribePieceStyle(notify: () => void) {
  styleListeners.add(notify);
  return () => void styleListeners.delete(notify);
}

/** Pieces shaped like the usual chess symbols, or like a wooden tournament set. */
export type PieceShape = "clear" | "classic";
const shapeListeners = new Set<() => void>();
let shape: PieceShape | undefined;
export const loadShape = () => (shape ??= read("chess-shape") === "classic" ? "classic" : "clear");
export function saveShape(value: PieceShape) {
  shape = value;
  write("chess-shape", value);
  shapeListeners.forEach((notify) => notify());
}
export function subscribeShape(notify: () => void) {
  shapeListeners.add(notify);
  return () => void shapeListeners.delete(notify);
}

/** Whether risky moves are marked when a piece is picked up. */
const dangerListeners = new Set<() => void>();
let showDanger: boolean | undefined;
export const loadDanger = () => (showDanger ??= read("chess-danger") !== "0");
export function saveDanger(value: boolean) {
  showDanger = value;
  write("chess-danger", value ? "1" : "0");
  dangerListeners.forEach((notify) => notify());
}
export function subscribeDanger(notify: () => void) {
  dangerListeners.add(notify);
  return () => void dangerListeners.delete(notify);
}
