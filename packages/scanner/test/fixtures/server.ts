import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

const ROOT = new URL("./store/", import.meta.url).pathname;

export interface FixtureServer {
  url: string;
  hits: string[];
  close(): Promise<void>;
}

/** Serves test/fixtures/store with extensionless URLs (/products/widget -> products/widget.html). */
export async function startFixtureServer(): Promise<FixtureServer> {
  const hits: string[] = [];
  const server: Server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    hits.push(path);
    if (path === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("User-agent: *\nDisallow: /admin\n");
    }
    const file = path === "/" ? "index.html" : `${path.replace(/^\//, "").replace(/\/$/, "")}.html`;
    try {
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/html" });
      res.end("<h1>Not found</h1>");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    hits,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
