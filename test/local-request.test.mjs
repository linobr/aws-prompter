import assert from "node:assert/strict";
import test from "node:test";
import { isLocalRequest, json, readSmallJson } from "../lib/local-request.mjs";

test("accepts a local command-line or same-origin browser request", () => {
  assert.equal(isLocalRequest({ headers: new Headers({ host: "localhost:3000" }) }), true);
  assert.equal(isLocalRequest({ headers: new Headers({
    host: "127.0.0.1:4010", origin: "http://127.0.0.1:4010", "Sec-Fetch-Site": "same-origin",
  }) }), true);
});

test("rejects a foreign host or origin even if aimed at localhost", () => {
  for (const headers of [
    { host: "example.test:3000" },
    { host: "localhost:3000", origin: "https://example.test" },
    { host: "localhost:3000", origin: "http://localhost:3001" },
    { host: "localhost:3000", "Sec-Fetch-Site": "cross-site" },
    {},
  ]) assert.equal(isLocalRequest({ headers: new Headers(headers) }), false);
});

test("validates media type, syntax and actual body size", async () => {
  const request = (body, type = "application/json") => new Request("http://localhost/api/chat", {
    method: "POST", body, headers: { "content-type": type },
  });
  assert.deepEqual(await readSmallJson(request('{"text":"Grüezi"}', "application/json; charset=utf-8")), { text: "Grüezi" });
  await assert.rejects(readSmallJson(request("not json")), { status: 400 });
  await assert.rejects(readSmallJson(request("{}", "text/plain")), { status: 415 });
  await assert.rejects(readSmallJson(request('{"long":true}'), 6), { status: 413 });
});

test("disables shared caching of AWS data", () => {
  assert.equal(json({}).headers.get("cache-control"), "no-store");
});
