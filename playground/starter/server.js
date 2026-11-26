// CatShop Mini: a tiny web shop with zero dependencies (Node.js 20+).
// Your Playground mission: take this from your laptop to a live URL with CI/CD.
const http = require("node:http");

const VERSION = process.env.APP_VERSION || "dev"; // CI will set this to the Git commit SHA
const STARTED = Date.now();

const TOYS = [
  { id: 1, name: "Laser Pointer 3000", price: 9.99, emoji: "🔴" },
  { id: 2, name: "Feather Wand", price: 6.5, emoji: "🪶" },
  { id: 3, name: "Cardboard Castle", price: 24.0, emoji: "🏰" },
  { id: 4, name: "Catnip Mouse", price: 4.25, emoji: "🐭" }
];

function send(res, status, body, type, extra = {}) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", ...extra });
  res.end(body);
}

function page() {
  const items = TOYS.map(t => `<li><span>${t.emoji}</span> ${t.name} <b>$${t.price.toFixed(2)}</b></li>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CatShop Mini</title><style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;background:#fff8e6;color:#1f2547}
h1{font-size:2.4rem;margin:0}ul{list-style:none;padding:0}li{background:#fff;border:3px solid #1f2547;border-radius:14px;padding:12px 16px;margin:10px 0;display:flex;gap:10px;align-items:center}
li b{margin-left:auto}small{color:#5a6194}</style></head><body>
<h1>🐱 CatShop Mini</h1><p>Toys your cat will ignore in favour of the box.</p><ul>${items}</ul>
<small>version <code>${VERSION}</code></small></body></html>`;
}

function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", "text/plain");
  if (url.pathname === "/health") {
    // CORS is open on /health so the DevOps Quest Playground can check that your app is live.
    return send(res, 200, JSON.stringify({ status: "ok", app: "catshop-mini", version: VERSION, uptime: Math.round((Date.now() - STARTED) / 1000) }),
      "application/json", { "Access-Control-Allow-Origin": "*" });
  }
  if (url.pathname === "/api/toys") return send(res, 200, JSON.stringify(TOYS), "application/json");
  if (url.pathname === "/") return send(res, 200, page(), "text/html; charset=utf-8");
  return send(res, 404, "Not found", "text/plain");
}

function createServer() {
  return http.createServer(handler);
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000; // clouds tell you the port with $PORT
  const server = createServer().listen(port, () => console.log(`CatShop Mini ${VERSION} listening on :${port}`));
  // Clouds stop containers with SIGTERM: finish open requests, then exit.
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
}

module.exports = { createServer, TOYS };
