import assert from "node:assert/strict";
import { test } from "node:test";
import { isUnread, isUuid, toBooking, toConversation, toMessage, type ConversationRow, type MessageRow } from "./map.ts";

const conversation: ConversationRow = {
  id: "c", listing_id: "l", seeker_id: "seeker", owner_id: "owner",
  created_at: "2026-12-01T10:00:00Z", last_message_at: "2026-12-01T10:00:00Z",
  seeker_last_read_at: null, owner_last_read_at: null, prequalified: false, prequalification_note: null,
};
const message: MessageRow = {
  id: "m", conversation_id: "c", sender_id: "seeker", sender_kind: "user", body: "Hi", created_at: "2026-12-01T10:00:00Z",
};

test("a message is mine, theirs or Suzi's", () => {
  assert.equal(toMessage(message, "seeker").sender, "me");
  assert.equal(toMessage(message, "owner").sender, "them");
  assert.equal(toMessage({ ...message, sender_kind: "zouza_ai", sender_id: null }, "owner").sender, "ai");
});

test("unread only for the other person, until they open the thread", () => {
  assert.equal(isUnread(conversation, "seeker", message), false);
  assert.equal(isUnread(conversation, "owner", message), true);
  assert.equal(isUnread({ ...conversation, owner_last_read_at: "2026-12-01T11:00:00Z" }, "owner", message), false);
  assert.equal(isUnread(conversation, "owner", undefined), false);
});

test("the other participant and a fallback name", () => {
  const forSeeker = toConversation(conversation, "seeker", {});
  assert.equal(forSeeker.other_user_id, "owner");
  assert.equal(forSeeker.participant_name, "Owner");
  assert.equal(toConversation(conversation, "owner", { otherName: "Ana" }).participant_name, "Ana");
});

test("a request keeps its dates and drops empty fields", () => {
  const booking = toBooking({
    id: "r", listing_id: "l", requester_id: "seeker", requester_name: "Ana", preferred_date: "2027-01-10",
    end_date: null, guests: null, note: null, kind: "viewing", status: "pending", created_at: "2026-12-01T10:00:00Z",
  }, "Loft");
  assert.equal(booking.start_date, "2027-01-10");
  assert.equal(booking.end_date, undefined);
  assert.equal(booking.listing_title, "Loft");
});

test("only database ids count as real listings", () => {
  assert.equal(isUuid("3f2a9c1e-0d4b-4c7a-9e21-6a5b8c7d1e02"), true);
  assert.equal(isUuid("l1"), false);
  assert.equal(isUuid("local-123"), false);
});
