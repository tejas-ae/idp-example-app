// A small web app without any dependency. It does what the platform expects of every app:
// it listens on PORT, answers 200 when it is ready, and ends when it is asked to.
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 8080);
const commit = (process.env.APP_COMMIT ?? "local").slice(0, 7);
const started = Date.now();
let visits = 0;

const page = () => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>idp-example-app</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 1.5rem;
        background: #000; color: #fff; padding: 2rem;
        font: 1.125rem/1.6 ui-sans-serif, system-ui, sans-serif;
      }
      h1 { margin: 0; font-size: clamp(2.5rem, 8vw, 5rem); line-height: 1; letter-spacing: -0.03em; }
      p { margin: 0; color: #a3a7b0; }
      b { color: #fff; font-weight: 600; }
    </style>
  </head>
  <body>
    <h1>Pushed, and online.</h1>
    <p>Built from commit <b>${commit}</b>, started <b>${Math.round((Date.now() - started) / 1000)}</b> seconds ago.</p>
    <p>Opened <b>${visits}</b> ${visits === 1 ? "time" : "times"} since then.</p>
  </body>
</html>`;

const server = createServer((request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  if (path === "/healthz") {
    // Broken on purpose: fine on GitHub, but not in a cluster. Every cluster sets this variable.
    const ready = !process.env.KUBERNETES_SERVICE_HOST;
    response.writeHead(ready ? 200 : 500, { "content-type": "text/plain" }).end(ready ? "ok" : "not here");
  } else if (path === "/") {
    visits += 1;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page());
  } else {
    response.writeHead(404, { "content-type": "text/plain" }).end("not found");
  }
});

// 0.0.0.0 means every address of the container. With 127.0.0.1, nobody outside could reach the app.
server.listen(port, "0.0.0.0", () => console.log(`Listening on port ${port}`));

// A new version is online when this one is asked to end. Finish open requests, then go.
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
});
