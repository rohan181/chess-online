import { DemoBoard } from "@/components/DemoBoard";
import { Lobby } from "@/components/Lobby";

export default function Home() {
  return (
    <main className="home">
      <div className="welcome">
        <div className="intro">
          <h1>Sit down and play chess</h1>
          <p>Against a stranger, a friend or the computer. No account needed.</p>
        </div>
        <Lobby />
      </div>
      <DemoBoard />
    </main>
  );
}
