const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createServer, TOYS } = require("../server");

let server, base;
before(async () => {
  server = createServer();
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test("GET /health says ok", async () => {
  const res = await fetch(base + "/health");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.equal(body.app, "catshop-mini");
});

test("GET /api/toys lists every toy", async () => {
  const res = await fetch(base + "/api/toys");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), TOYS);
});

test("GET / shows the shop", async () => {
  const html = await (await fetch(base + "/")).text();
  assert.match(html, /CatShop Mini/);
});

test("unknown pages return 404", async () => {
  const res = await fetch(base + "/nope");
  assert.equal(res.status, 404);
});
