import { chooseMove } from "./engine";
import type { BotLevel, MoveInput } from "./types";

self.onmessage = ({ data }: MessageEvent<{ played: MoveInput[]; level: BotLevel }>) => {
  self.postMessage(chooseMove(data.played, data.level));
};
