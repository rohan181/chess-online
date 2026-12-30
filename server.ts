import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { attachChess } from "./server/chess-server";

const port = Number(process.env.PORT) || 3000;
const dev = process.env.NODE_ENV !== "production";

async function main() {
  const httpServer = createServer();
  const app = next({ dev, port, httpServer });
  await app.prepare();
  const handle = app.getRequestHandler();
  httpServer.on("request", (req, res) => handle(req, res));

  // destroyUpgrade: false leaves Next.js's own hot-reload WebSocket alone.
  attachChess(new Server(httpServer, { maxHttpBufferSize: 10_000, destroyUpgrade: false, serveClient: false }));

  httpServer.listen(port, () => console.log(`> Chess is running at http://localhost:${port}`));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
