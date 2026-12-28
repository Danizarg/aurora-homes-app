import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCALES, translator } from "../i18n/core.ts";
import { refusalMessage } from "./writeErrors.ts";

test("a listing over the plan's limit says so, not that the connection is down", () => {
  const message = refusalMessage({ message: "listing_limit" });
  assert.match(message!, /as many live homes as your plan allows/);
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

test("no message sends people to the website to buy anything", () => {
  for (const { code: locale } of LOCALES) for (const code of ["listing_limit", "photo_limit", "plan_required", "content_rejected"]) {
    assert.doesNotMatch(refusalMessage({ message: code }, translator(locale))!, /zouza\.ai|website|web site|online|stripe|http/i);
  }
});

test("limit messages point to the plan inside the app", () => {
  assert.match(refusalMessage({ message: "listing_limit" })!, /Your plan/);
  assert.match(refusalMessage({ message: "photo_limit" })!, /Your plan/);
});
