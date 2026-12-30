import { GameBoard } from "@/components/GameBoard";
import { Lobby } from "@/components/Lobby";

// Morphy's final position in the "Opera Game", Paris 1858.
const OPERA_GAME = "1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17";

export default function Home() {
  return (
    <main className="home">
      <div className="intro">
        <h1>Play chess with anyone, right now</h1>
        <p>No account needed. Get paired with a stranger, or send a friend a link.</p>
      </div>
      <Lobby />
      <figure>
        <GameBoard fen={OPERA_GAME} lastMove={{ from: "d1", to: "d8" }} />
        <figcaption>Morphy mates with his last two pieces. Paris, 1858.</figcaption>
      </figure>
    </main>
  );
}
