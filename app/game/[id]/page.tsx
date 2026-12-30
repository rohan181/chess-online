import type { Metadata } from "next";
import { Suspense } from "react";
import { GameRoom } from "@/components/GameRoom";

export const metadata: Metadata = {
  title: "Chess game",
  description: "Open the link to play or watch.",
};

export default function GamePage() {
  return (
    <Suspense fallback={<main className="notice"><p>Opening the game…</p></main>}>
      <GameRoom />
    </Suspense>
  );
}
