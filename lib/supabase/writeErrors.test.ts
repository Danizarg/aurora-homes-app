import assert from "node:assert/strict";
import { test } from "node:test";
import { refusalMessage } from "./writeErrors.ts";

test("a listing over the plan's limit says so, not that the connection is down", () => {
  const message = refusalMessage({ message: "listing_limit" });
  assert.match(message!, /as many live homes/);
  assert.doesNotMatch(message!, /connection/);
});

test("too many photos and rejected wording have their own messages", () => {
  assert.match(refusalMessage({ message: "photo_limit" })!, /more photos/);
  assert.match(refusalMessage({ message: "content_rejected" })!, /wording/);
});

test("other failures are left to the caller", () => {
  assert.equal(refusalMessage({ message: "Network request failed" }), null);
  assert.equal(refusalMessage(null), null);
});

test("no message sends people off to buy anything", () => {
  for (const code of ["listing_limit", "photo_limit", "content_rejected"]) {
    assert.doesNotMatch(refusalMessage({ message: code })!, /zouza\.ai|website|upgrade|plan|price/i);
  }
});
