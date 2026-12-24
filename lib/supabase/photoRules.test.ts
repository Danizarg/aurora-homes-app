import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_PHOTO_EDGE, isZouzaPhoto, resizeFor, zouzaPhotoUrls } from "./photoRules.ts";

describe("resizeFor", () => {
  it("caps the long edge of a landscape photo by width", () => {
    assert.deepEqual(resizeFor(4032, 3024), { width: MAX_PHOTO_EDGE });
  });
  it("caps the long edge of a portrait photo by height", () => {
    assert.deepEqual(resizeFor(3024, 4032), { height: MAX_PHOTO_EDGE });
  });
  it("leaves a small photo alone", () => {
    assert.equal(resizeFor(1600, 900), null);
    assert.equal(resizeFor(800, 1200), null);
  });
  it("caps the width when the size is unknown", () => {
    assert.deepEqual(resizeFor(undefined, undefined), { width: MAX_PHOTO_EDGE });
  });
});

describe("zouza photo addresses", () => {
  const ours = "https://www.zouza.ai/photos/u1/l1/00-ab12cd34.jpg";
  const legacy = "https://x.supabase.co/storage/v1/object/public/listing-images/u1/l1/0.jpg";
  it("recognises photos in our own storage", () => {
    assert.equal(isZouzaPhoto(ours), true);
    assert.equal(isZouzaPhoto(legacy), false);
    assert.equal(isZouzaPhoto("file:///photos/a.jpg"), false);
  });
  it("picks only ours out of a mixed list", () => {
    assert.deepEqual(zouzaPhotoUrls([ours, legacy]), [ours]);
  });
});
