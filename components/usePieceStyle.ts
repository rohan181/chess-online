import { useSyncExternalStore } from "react";
import { loadPieceStyle, subscribePieceStyle } from "@/lib/client";
import { PIECE_STYLES } from "@/lib/pieces";
import type { Color } from "@/lib/types";

export const usePieceStyle = (color: Color) =>
  useSyncExternalStore(subscribePieceStyle, () => loadPieceStyle(color), () => PIECE_STYLES[color][0]);
