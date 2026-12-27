// A small guestbook. It does what the platform expects of every app: it listens on PORT, answers 200 when it
// is ready, and ends when it is asked to. With a database it keeps its entries, and without one it still runs.
import { createServer } from "node:http";
import pg from "pg";

const port = Number(process.env.PORT ?? 8080);
const commit = (process.env.APP_COMMIT ?? "local").slice(0, 7);
// The platform sets this for an app that uses a database. The address also names the file with the
// certificates, so the driver checks who answers before it sends the password.
const { DATABASE_URL } = process.env;
const database =
  DATABASE_URL && new pg.Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
// A connection that breaks while nobody uses it is no reason to stop. The next one is new.
database?.on("error", (error) => console.log(`A connection was lost: ${error.message}`));

/** Text from a stranger is never part of the page itself. */
const safe = (text) =>
  String(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const page = (entries, note = "") => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Guestbook</title>
    <style>
      body {
        max-width: 38rem; margin: 0 auto; padding: clamp(2rem, 9vh, 6rem) 1.5rem; background: #f2efe8; color: #2a2823;
        font: 1rem/1.55 ui-sans-serif, system-ui, sans-serif;
      }
      h1 { margin: 0 0 .5rem; font: 400 clamp(2.5rem, 8vw, 3.5rem)/1.05 ui-serif, Georgia, serif; letter-spacing: -.02em; }
      p { margin: 0; color: #5b554a; }
      form { display: grid; gap: .75rem; margin: 2rem 0; }
      input, button { min-height: 2.75rem; padding: 0 1rem; border: 1px solid #c4bcab; border-radius: .6rem; background: #f9f7f3; color: inherit; font: inherit; }
      button { justify-self: start; padding: 0 1.5rem; border: 0; border-radius: 9rem; background: #12110e; color: #f2efe8; cursor: pointer; }
      ol { margin: 0; padding: 0; list-style: none; }
      li { padding: 1rem 0; border-top: 1px solid #ddd7ca; overflow-wrap: anywhere; }
      small, footer { color: #6c6557; font-size: .875rem; }
      footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #ddd7ca; }
    </style>
  </head>
  <body>
    <h1>Guestbook</h1>
    ${
      entries
        ? `<p>${note || `${entries[0]?.lines ?? "No"} ${entries[0]?.lines === "1" ? "line" : "lines"} so far. Leave one, it is still here after the next release.`}</p>
    <form method="post">
      <input name="name" maxlength="40" placeholder="Your name" aria-label="Your name" required />
      <input name="text" maxlength="200" placeholder="Your message" aria-label="Your message" required />
      <button>Sign the guestbook</button>
    </form>
    <ol>${entries
      .map(
        ({ name, text, at }) =>
          `<li>${safe(text)}<br /><small>${safe(name)}, ${day.format(at)} UTC</small></li>`,
      )
      .join("")}</ol>`
        : `<p>It runs. Choose a database for this app in the portal, and people can leave a line here.</p>`
    }
    <footer>Built from commit ${safe(commit)}</footer>
  </body>
</html>`;

const latest = async () =>
  database &&
  (await database.query("SELECT name, text, at, count(*) OVER () AS lines FROM entries ORDER BY id DESC LIMIT 50")).rows;

/** What a visitor has written. Nobody needs more than two kilobytes for a line. */
async function written(request) {
  let body = "";
  for await (const part of request) if ((body += part).length > 2048) return null;
  const form = new URLSearchParams(body);
  const [name, text] = ["name", "text"].map((key) => (form.get(key) ?? "").trim());
  return name && text && name.length <= 40 && text.length <= 200 ? [name, text] : null;
}

async function answer(request, response) {
  const send = (status, body, type = "text/html; charset=utf-8", more = {}) =>
    response.writeHead(status, { "content-type": type, ...more }).end(body);
  const path = new URL(request.url, "http://localhost").pathname;
  if (path === "/healthz") {
    // Ready means that it can do its work. Without its database, a guestbook cannot.
    await database?.query("SELECT 1");
    // Broken on purpose: fine on GitHub, but not in a cluster. Every cluster sets this variable.
    const ready = !process.env.KUBERNETES_SERVICE_HOST;
    send(ready ? 200 : 500, ready ? "ok" : "not here", "text/plain");
  } else if (path !== "/") send(404, "not found", "text/plain");
  else if (request.method === "POST" && database) {
    const entry = await written(request);
    if (!entry) return send(400, page(await latest(), "Please fill in both fields."));
    await database.query("INSERT INTO entries (name, text) VALUES ($1, $2)", entry);
    // Whoever reloads the page does not sign twice.
    send(303, "", "text/plain", { location: "/" });
  } else send(200, page(await latest()));
}

const server = createServer((request, response) =>
  answer(request, response).catch((error) => {
    console.log(`${request.method} ${request.url} failed: ${error.message}`);
    if (!response.headersSent) response.writeHead(503, { "content-type": "text/plain" });
    response.end("The guestbook cannot reach its database.");
  }),
);

if (database) {
  // Every version makes sure that its table is there. The one before may be running at the same time, so a
  // later version only adds to this table and never takes anything away.
  await database.query(`CREATE TABLE IF NOT EXISTS entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    text text NOT NULL,
    at timestamptz NOT NULL DEFAULT now()
  )`);
}
// 0.0.0.0 means every address of the container. With 127.0.0.1, nobody outside could reach the app.
server.listen(port, "0.0.0.0", () =>
  console.log(`Listening on port ${port}, ${database ? "with" : "without"} a database`),
);

// A new version is online when this one is asked to end. Finish open requests, then go.
process.on("SIGTERM", () => {
  server.close(async () => {
    await database?.end();
    process.exit(0);
  });
  server.closeIdleConnections();
});
