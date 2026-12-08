import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {createNintendoProbeHandler} from "../edge-functions/api/nintendo-probe.js";

const PORT = Number(process.env.PORT || 8080);
const pageUrl = new URL("../public/nintendo-probe.html", import.meta.url);
const probe = createNintendoProbeHandler(fetch);
const securityHeaders = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

function send(res, status, body, contentType = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(status, {...securityHeaders, "Content-Type":contentType, ...extra});
  res.end(body);
}

const server = createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url || "/", "http://codespace.local");
  if (incoming.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    try {
      const html = await readFile(pageUrl);
      send(outgoing, 200, html, "text/html; charset=utf-8");
    } catch {
      send(outgoing, 500, JSON.stringify({error:"Verification page could not be loaded."}));
    }
    return;
  }
  if (incoming.method === "POST" && url.pathname === "/api/nintendo-probe") {
    const origin = incoming.headers.origin;
    let originUrl;
    try { originUrl = new URL(origin); } catch {}
    const fetchSite = incoming.headers["sec-fetch-site"];
    const isCodespacesOrigin = originUrl?.protocol === "https:" && originUrl.hostname.endsWith(".github.dev");
    if (!isCodespacesOrigin || (fetchSite && fetchSite !== "same-origin")) {
      const originClass = !originUrl ? "missing" : originUrl.hostname.endsWith(".app.github.dev") ? "app.github.dev" : originUrl.hostname.endsWith(".github.dev") ? "github.dev" : "other";
      send(outgoing, 403, JSON.stringify({
        error:"The request did not come from this private GitHub Codespaces page. Open the page from the forwarded 8080 port and try again.",
        originProtocol:originUrl?.protocol.replace(/:$/, "") || "missing",
        originClass,
        hostAllowed:isCodespacesOrigin,
        fetchSite:fetchSite || "missing"
      }));
      return;
    }
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    incoming.on("data", chunk => {
      size += chunk.length;
      if (size > 4096) { tooLarge = true; chunks.length = 0; return; }
      if (!tooLarge) chunks.push(chunk);
    });
    incoming.on("end", async () => {
      if (tooLarge) { send(outgoing, 413, JSON.stringify({error:"The request is too large."})); return; }
      try {
        const headers = new Headers({
          "origin": origin,
          "content-type": incoming.headers["content-type"] || "",
          "sec-fetch-site": incoming.headers["sec-fetch-site"] || "same-origin"
        });
        const request = new Request(originUrl.origin + "/api/nintendo-probe", {
          method:"POST",
          headers,
          body:Buffer.concat(chunks)
        });
        const response = await probe(request);
        const body = await response.text();
        send(outgoing, response.status, body, response.headers.get("content-type") || "application/json; charset=utf-8", {
          "Cache-Control":"no-store, max-age=0",
          "Pragma":"no-cache"
        });
      } catch {
        send(outgoing, 502, JSON.stringify({error:"The temporary verification service could not complete the request. Please restart the sign-in."}));
      }
    });
    incoming.on("error", () => {
      if (!outgoing.headersSent) send(outgoing, 400, JSON.stringify({error:"The request was interrupted."}));
    });
    return;
  }
  if (incoming.method === "GET" && url.pathname === "/favicon.ico") {
    outgoing.writeHead(204, securityHeaders);
    outgoing.end();
    return;
  }
  send(outgoing, 404, JSON.stringify({error:"Not found."}));
});

server.listen(PORT, "0.0.0.0", () => {
  // Deliberately log only startup metadata. Never log request bodies, OAuth codes, or tokens.
  process.stdout.write("Nintendo Play Activity verification page listening on port " + PORT + "\n");
});
