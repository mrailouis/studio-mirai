import { defineConfig } from "vite";
import { join } from "node:path";
import { homedir } from "node:os";
import { service } from "./apps/desktop/service.ts";
import type { ServerResponse } from "node:http";
export default defineConfig({
  root: "apps/renderer",
  base: "./",
  build: { outDir: "../../dist/ui", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5184, strictPort: true, cors: false },
  plugins: [
    {
      name: "studio-dev",
      configureServer(server) {
        const clients = new Set<ServerResponse>();
        const call = service(
          process.env.MRAI_DEV_HOME || join(homedir(), ".studio-mrai-dev"),
          (job) =>
            clients.forEach((c) =>
              c.write("data: " + JSON.stringify(job) + "\n\n"),
            ),
          true,
        );
        server.middlewares.use("/api", async (req, res) => {
          const host = "127.0.0.1:5184";
          if (
            req.headers.host === host &&
            req.headers["sec-fetch-site"] === "same-origin"
          ) {
            if (req.method === "GET" && req.url === "/events") {
              res.writeHead(200, {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
              });
              res.write(": ok\n\n");
              clients.add(res);
              res.on("close", () => clients.delete(res));
              return;
            }
            if (
              req.method === "POST" &&
              req.headers.origin === "http://" + host &&
              req.headers["content-type"] === "application/json"
            ) {
              try {
                let body = "";
                req.setEncoding("utf8");
                for await (const chunk of req) {
                  body += chunk;
                  if (body.length > 96000000) throw Error();
                }
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(await call(JSON.parse(body))));
                return;
              } catch {}
            }
          }
          res.writeHead(403).end();
        });
      },
    },
  ],
});
