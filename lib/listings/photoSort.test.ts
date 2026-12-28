import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLabels, dropIndex, labelsFrom, makeCover, movePhoto, realPhotoCount, removePhoto, withCover, type EditablePhoto } from "./photoSort.ts";
import type { PhotoCategory } from "./details.ts";

const photo = (id: string, more: Partial<EditablePhoto> = {}): EditablePhoto => ({ id, uri: `file:///${id}.jpg`, ...more });
const ids = (photos: EditablePhoto[]) => photos.map((p) => p.id);
const cover = (photos: EditablePhoto[]) => photos.filter((p) => p.cover).map((p) => p.id);
const free = { ordered: false, pickedCover: false };
const labels = (o: Record<string, PhotoCategory | null>) => new Map(Object.entries(o));

test("labels_put_the_gallery_in_the_agreed_order_with_the_facade_as_cover", () => {
  const start = withCover([photo("bath"), photo("pool"), photo("kitchen"), photo("front")]);
  assert.deepEqual(cover(start), ["bath"]);
  const sorted = applyLabels(start, labels({ bath: "bathroom", pool: "pool", kitchen: "kitchen", front: "facade_view" }), free);
  assert.deepEqual(ids(sorted), ["front", "kitchen", "pool", "bath"]);
  assert.deepEqual(cover(sorted), ["front"]);
  assert.equal(sorted[0].category_source, "ai");
});

test("no_answer_keeps_the_upload_order", () => {
  const start = withCover([photo("a"), photo("b")]);
  assert.deepEqual(ids(applyLabels(start, labelsFrom(["a", "b"], []), free)), ["a", "b"]);
  assert.equal(labelsFrom(["a", "b"], ["kitchen"]).size, 0);
  assert.equal(labelsFrom(["a"], ["ballroom"]).get("a"), null);
});

test("the_owners_order_cover_and_labels_win", () => {
  const start = makeCover([photo("a"), photo("b", { category: "pool", category_source: "owner" }), photo("c")], "c");
  const next = applyLabels(start, labels({ a: "parking", b: "kitchen", c: "facade_view" }), { ordered: true, pickedCover: true });
  assert.deepEqual(ids(next), ["a", "b", "c"]);
  assert.deepEqual(cover(next), ["c"]);
  assert.equal(next[1].category, "pool");
});

test("a_photo_removed_while_zouza_was_looking_stays_removed", () => {
  assert.deepEqual(ids(applyLabels([photo("a")], labels({ a: null, gone: "kitchen" }), free)), ["a"]);
});

test("removing_an_original_removes_its_ai_versions_and_moves_the_cover", () => {
  const all = makeCover([photo("a"), photo("s", { kind: "virtually_staged", source_image_id: "a" }), photo("b")], "a");
  const left = removePhoto(all, "a");
  assert.deepEqual(ids(left), ["b"]);
  assert.deepEqual(cover(left), ["b"]);
});

test("an_ai_version_is_never_the_cover_and_takes_no_photo_slot", () => {
  const all = [photo("s", { kind: "ai_redesigned", source_image_id: "a" }), photo("a")];
  assert.deepEqual(cover(makeCover(all, "s")), ["a"]);
  assert.equal(realPhotoCount(all), 1);
});

test("moving_and_dropping", () => {
  assert.deepEqual(movePhoto(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(movePhoto(["a", "b"], 0, 5), ["a", "b"]);
  const cell = { width: 100, height: 100 };
  assert.equal(dropIndex(0, 90, 110, cell, 2, 6), 3);
  assert.equal(dropIndex(0, 10, 10, cell, 2, 6), 0);
  assert.equal(dropIndex(4, 500, 500, cell, 2, 5), 4);
  assert.equal(dropIndex(3, -500, -500, cell, 2, 6), 0);
});
