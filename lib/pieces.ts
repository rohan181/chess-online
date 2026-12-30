import type { Color } from "./types";

export interface PieceStyle {
  id: string;
  label: string;
  /** Material colour on the 3D board. */
  color: string;
  finish: "wood" | "stone" | "marble" | "metal";
  /** Fill, outline and inner lines on the 2D board. */
  flat: [fill: string, stroke: string, line: string];
}

/** The first of each is the standard one. Every white style is light and every black one dark, so any two can meet. */
export const PIECE_STYLES: Record<Color, PieceStyle[]> = {
  w: [
    { id: "boxwood", label: "Boxwood", color: "#e0a04c", finish: "wood", flat: ["#f0c078", "#42260c", "#42260c"] },
    { id: "ivory", label: "Ivory", color: "#e6c98f", finish: "stone", flat: ["#f8e6bd", "#3a2f20", "#3a2f20"] },
    { id: "marble", label: "Marble", color: "#eceff2", finish: "marble", flat: ["#ffffff", "#27323b", "#27323b"] },
    { id: "gold", label: "Gold", color: "#f2b632", finish: "metal", flat: ["#f7cf45", "#4a3200", "#4a3200"] },
    { id: "rose", label: "Rose", color: "#dc6a80", finish: "stone", flat: ["#f7b9c3", "#541f2b", "#541f2b"] },
    { id: "jade", label: "Jade", color: "#5fba89", finish: "marble", flat: ["#b5e8c9", "#12402b", "#12402b"] },
  ],
  b: [
    { id: "ebony", label: "Ebony", color: "#1d1a1b", finish: "stone", flat: ["#2b2728", "#0d0b0b", "#dfe6ea"] },
    { id: "walnut", label: "Walnut", color: "#54290f", finish: "wood", flat: ["#66361a", "#220e03", "#f0d6bd"] },
    { id: "ruby", label: "Ruby", color: "#86101f", finish: "stone", flat: ["#961c2c", "#33040a", "#ffd9dd"] },
    { id: "navy", label: "Navy", color: "#122f6b", finish: "stone", flat: ["#1d3f86", "#06122e", "#d5e2ff"] },
    { id: "emerald", label: "Emerald", color: "#07472f", finish: "marble", flat: ["#0f5a3e", "#021c12", "#cdf2e0"] },
    { id: "steel", label: "Steel", color: "#59636e", finish: "metal", flat: ["#46505b", "#12171c", "#e6edf3"] },
  ],
};
