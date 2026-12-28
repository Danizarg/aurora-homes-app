// Turns database rows for conversations, messages and requests into what the screens show.
// Pure, so it can be tested without a phone or a database.
import type { Database } from "../../types/database.ts";
import type { BookingKind, BookingRequest, BookingStatus, Conversation, Message } from "../../types/index.ts";

type Tables = Database["public"]["Tables"];
export type ConversationRow = Tables["conversations"]["Row"];
export type MessageRow = Tables["messages"]["Row"];
export type RequestRow = Tables["viewing_requests"]["Row"];

/** Stand-ins for what the database doesn't say. Screens show them through names.ts, in the chosen language. */
export const GONE = "Home no longer listed";
export const OWNER = "Owner";
export const GUEST = "Guest";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID.test(id);

export function toMessage(row: MessageRow, me: string): Message {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    sender: row.sender_kind === "zouza_ai" ? "ai" : row.sender_id === me ? "me" : "them",
    text: row.body,
    created_at: row.created_at,
  };
}

export const otherParticipant = (row: ConversationRow, me: string) => (row.seeker_id === me ? row.owner_id : row.seeker_id);

/** Unread when the newest message is someone else's and arrived after you last opened the thread. */
export function isUnread(row: ConversationRow, me: string, last: MessageRow | undefined) {
  if (!last || last.sender_id === me) return false;
  const readAt = row.seeker_id === me ? row.seeker_last_read_at : row.owner_last_read_at;
  return !readAt || Date.parse(last.created_at) > Date.parse(readAt);
}

export function toConversation(
  row: ConversationRow,
  me: string,
  extra: { listingTitle?: string; otherName?: string; last?: MessageRow; bookingId?: string },
): Conversation {
  return {
    id: row.id,
    listing_id: row.listing_id,
    listing_title: extra.listingTitle ?? GONE,
    participant_name: extra.otherName?.trim() || (row.seeker_id === me ? OWNER : GUEST),
    last_message: extra.last?.body ?? "",
    last_message_at: extra.last?.created_at ?? row.last_message_at,
    unread: isUnread(row, me, extra.last),
    qualified_lead: row.prequalified,
    booking_id: extra.bookingId,
    other_user_id: otherParticipant(row, me),
  };
}

export function toBooking(row: RequestRow, listingTitle?: string): BookingRequest {
  return {
    id: row.id,
    listing_id: row.listing_id,
    listing_title: listingTitle ?? GONE,
    kind: row.kind as BookingKind,
    start_date: row.preferred_date,
    end_date: row.end_date ?? undefined,
    guests: row.guests ?? undefined,
    message: row.note ?? undefined,
    requester_id: row.requester_id,
    requester_name: row.requester_name,
    status: row.status as BookingStatus,
    created_at: row.created_at,
  };
}
