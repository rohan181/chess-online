"use client";

import { loadMuted } from "./client";

export type Sound = "move" | "capture" | "check" | "win" | "loss" | "draw";

let ctx: AudioContext | undefined;
let noise: AudioBuffer | undefined;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

/** Browsers keep audio off until the first press on the page. Call this from one. */
export function unlockSound() {
  if (!loadMuted() && audio().state !== "running") void audio().resume();
}

/** A gain that jumps to `level` and dies away, connected to the speakers. */
function envelope(at: number, level: number, length: number) {
  const gain = ctx!.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx!.destination);
  return gain;
}

/** A piece meeting the board: a short click over a falling thud. */
function knock(at: number, pitch: number, level: number) {
  const click = ctx!.createBufferSource();
  click.buffer = noise!;
  const filter = ctx!.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = pitch * 7;
  click.connect(filter).connect(envelope(at, level, 0.05));
  click.start(at, Math.random() * 0.1, 0.1);

  const thud = ctx!.createOscillator();
  thud.frequency.setValueAtTime(pitch * 1.6, at);
  thud.frequency.exponentialRampToValueAtTime(pitch, at + 0.05);
  thud.connect(envelope(at, level * 0.8, 0.13));
  thud.start(at);
  thud.stop(at + 0.15);
}

function note(at: number, frequency: number, length: number, level = 0.14) {
  for (const [multiple, share] of [[1, 1], [2, 0.3]]) {
    const tone = ctx!.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = frequency * multiple;
    tone.connect(envelope(at, level * share, length));
    tone.start(at);
    tone.stop(at + length);
  }
}

const PLAY: Record<Sound, (at: number) => void> = {
  move: (at) => knock(at, 190, 0.4),
  capture: (at) => {
    knock(at, 130, 0.7);
    knock(at + 0.07, 260, 0.35);
    knock(at + 0.15, 330, 0.18);
  },
  check: (at) => {
    note(at, 740, 0.18);
    note(at + 0.11, 988, 0.35);
  },
  win: (at) => [523, 659, 784, 1047].forEach((f, i) => note(at + i * 0.12, f, i === 3 ? 0.9 : 0.35)),
  loss: (at) => [440, 349, 262].forEach((f, i) => note(at + i * 0.19, f, i === 2 ? 0.9 : 0.4)),
  draw: (at) => [523, 440, 523].forEach((f, i) => note(at + i * 0.17, f, i === 2 ? 0.7 : 0.35)),
};

export async function playSound(sound: Sound, delayMs = 0) {
  if (loadMuted() || typeof AudioContext === "undefined") return;
  const asked = performance.now();
  if (audio().state !== "running") {
    await audio().resume();
    // Without a press on the page this can wait a long time. A late sound is worse than none.
    if (performance.now() - asked > 300 || loadMuted()) return;
  }
  PLAY[sound](ctx!.currentTime + 0.01 + delayMs / 1000);
}
