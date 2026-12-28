// A small local site for the browser tests.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const PAGES = {
  "/paper": `<title>Tactile sensing for dexterous in-hand manipulation in robotics—A review - Example Journals</title>
    <meta name="citation_title" content="Tactile sensing for dexterous in-hand manipulation in robotics—A review">
    <meta name="citation_doi" content="10.1016/j.sna.2011.02.038"><h1>Tactile sensing for dexterous in-hand manipulation in robotics—A review</h1>`,
  "/retracted": `<title>Ileal-lymphoid-nodular hyperplasia</title><meta name="citation_title" content="Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children">
    <meta name="citation_doi" content="10.1016/S0140-6736(97)11096-0">`,
  "/blog": `<title>How to cite | Example Blog</title><meta property="og:site_name" content="Example Blog"><meta property="og:title" content="How to &lt;b&gt;cite&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;">
    <meta name="author" content="Grace Hopper"><meta property="article:published_time" content="2024-05-06">`,
  "/team": `<title>Notes</title><script type="application/ld+json">{"@type":"Article","headline":"Notes","author":[{"@type":"Person","name":"Grace Hopper"},{"@type":"Organization","name":"Quantum Friends of Oslo"}]}</script>`,
  "/titled": `<title>Notes on Birds in South Korea</title><meta name="author" content="Grace Hopper">`,
  "/links": `<title>Reading list</title><p><a href="https://arxiv.org/abs/1706.03762v5">Attention</a><p id="doi">10.1016/j.sna.2011.02.038</p><p><a id="other" href="/blog">Blog</a>`,
  // IEEE Xplore has no metadata tags for papers, only a script.
  "/document/7780459": `<title>Deep Residual Learning for Image Recognition | IEEE Conference Publication | IEEE Xplore</title><h1>Deep Residual Learning for Image Recognition</h1>
    <script>var xplGlobal = { document: {} };\nxplGlobal.document.metadata=${JSON.parse(readFileSync(new URL("../fixtures/pages.json", import.meta.url), "utf8")).ieee.ieee};\n</script>`,
  "/standard": `<title>HTTP Semantics</title><meta name="citation_title" content="HTTP Semantics"><meta name="citation_doi" content="10.17487/RFC9110">`,
};

export async function serve() {
  const server = createServer((request, response) => {
    // A page whose first part arrives at once and whose last part takes a while.
    if (request.url === "/arriving") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.write(PAGES["/paper"]);
      return setTimeout(() => response.end("<p>The end"), 1500);
    }
    const body = PAGES[request.url];
    response.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html lang="en"><meta charset="utf-8">${body ?? "<title>Nothing here</title>"}`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
