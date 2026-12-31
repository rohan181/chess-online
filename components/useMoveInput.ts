import { Chess, type Square } from "chess.js";
import { useMemo, useState, useSyncExternalStore } from "react";
import { loadDanger, subscribeDanger } from "@/lib/client";
import { contactText, dangerText, findContacts, type Contact, type Danger } from "@/lib/danger";
import type { MoveInput, Promotion } from "@/lib/types";
import { useDangers } from "./useDangers";

/** Something the opponent could do after a move, and the piece that would do it. */
export interface Hint {
  /** Something could be lost. Otherwise it is only for information, and is not marked. */
  risky: boolean;
  text: string;
  from: string;
}
const NOTHING = new Map<string, Contact>();

/** Choosing and playing moves by square, shared by the 2D and 3D boards. */
export function useMoveInput(fen: string, onMove?: (move: MoveInput) => void) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selection, setSelection] = useState<{ fen: string; square: Square } | null>(null);
  const [promoting, setPromoting] = useState<{ fen: string; from: string; to: string } | null>(null);

  // Anything chosen in an earlier position no longer applies.
  const selected = onMove && selection?.fen === fen ? selection.square : null;
  const promotion = onMove && promoting?.fen === fen ? promoting : null;

  const turn = chess.turn();
  const targets = useMemo(
    () => new Set<string>(selected ? chess.moves({ square: selected, verbose: true }).map((m) => m.to) : []),
    [chess, selected],
  );

  const showDanger = useSyncExternalStore(subscribeDanger, loadDanger, () => true);
  const warn = showDanger && !!onMove;
  const dangers = useDangers(chess, fen, selected, warn);
  const contacts = useMemo(() => (selected && warn ? findContacts(fen, selected) : NOTHING), [fen, selected, warn]);
  const hints = useMemo(() => {
    const map = new Map<string, Hint>();
    for (const [to, contact] of contacts) {
      const mate = contact.mates[0];
      const danger: Danger | null = mate ? { ...mate, piece: "k", to: "", later: false } : null;
      map.set(to, danger
        ? { risky: true, text: dangerText(danger), from: danger.from }
        : { risky: false, text: contactText(contact, !!dangers), from: (contact.takers[0] ?? contact.checks[0]).from });
    }
    dangers?.forEach((danger, to) => {
      // A threat that was there anyway is shown on the piece it is about, not on the move.
      if (danger.old) map.set(danger.at!, { risky: true, text: dangerText(danger), from: danger.from });
      else if (!contacts.get(to)?.mates.length) map.set(to, { risky: true, text: dangerText(danger), from: danger.from });
    });
    return map;
  }, [contacts, dangers]);
  // The square under the pointer, to explain what could happen there.
  const [hovered, setHovered] = useState<string | null>(null);
  const hint = (hovered && hints.get(hovered)) || null;

  function tryMove(from: Square, to: string) {
    const options = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length || !onMove) return false;
    setSelection(null);
    if (options[0].promotion) setPromoting({ fen, from, to });
    else onMove({ from, to });
    return true;
  }

  /** Handles a press on a square. Returns true if it picked up a piece. */
  function choose(square: Square) {
    if (!onMove || promotion) return false;
    if (selected && square !== selected && tryMove(selected, square)) return false;
    const mine = chess.get(square)?.color === turn;
    setSelection(mine ? { fen, square } : null);
    return mine;
  }

  /** Finishes a drag that began on `from`. */
  function drop(from: Square, to: string | null, wasSelected: boolean) {
    if (to === from) {
      if (wasSelected) setSelection(null);
    } else if (to) tryMove(from, to);
  }

  function promote(type: Promotion | null) {
    setPromoting(null);
    if (type && promotion) onMove?.({ from: promotion.from, to: promotion.to, promotion: type });
  }

  return { chess, turn, selected, targets, hints, hint, hovered, setHovered, promotion, choose, drop, promote };
}
