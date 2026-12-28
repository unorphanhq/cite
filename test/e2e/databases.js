// Stands in for the public databases, so the browser tests are quick and repeatable.
// The browser goes through a local proxy that answers for the databases from recorded
// answers and lets nothing else out. LIVE=1 uses the real databases instead.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOSTS = ["api.crossref.org", "api.datacite.org", "eutils.ncbi.nlm.nih.gov", "openlibrary.org"];

export async function startDatabases() {
  if (process.env.LIVE) return { proxy: null, requests: [], close() {} };
  const answers = JSON.parse(readFileSync(new URL("../fixtures/answers.json", import.meta.url), "utf8"));
  const folder = mkdtempSync(join(tmpdir(), "copy-citation-"));
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=localhost",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "ignore" },
  );

  const databases = { requests: [], delay: 0 };
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
    const url = `https://${request.headers.host}${request.url}`;
    databases.requests.push({ url, headers: request.headers });
    setTimeout(() => {
      response.writeHead(answers[url] ? 200 : 404, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      });
      response.end(JSON.stringify(answers[url] ?? {}));
    }, databases.delay);
  });
  const sockets = new Set();
  const track = (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket)).on("error", () => socket.destroy());
    return socket;
  };
  const proxy = http.createServer((_, response) => response.writeHead(502).end());
  proxy.on("connect", (request, client) => {
    track(client);
    if (!HOSTS.includes(request.url.split(":")[0])) return client.end("HTTP/1.1 502 Not allowed\r\n\r\n");
    const upstream = track(
      net.connect(server.address().port, "127.0.0.1", () => {
        client.write("HTTP/1.1 200 OK\r\n\r\n");
        upstream.pipe(client).pipe(upstream);
      }),
    );
  });
  for (const s of [server, proxy]) await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  return Object.assign(databases, {
    proxy: { host: "127.0.0.1", port: proxy.address().port },
    close() {
      server.close();
      proxy.close();
      for (const socket of sockets) socket.destroy();
    },
  });
}
