// Messages, viewing requests, reports and blocks: everything one person sends another. The database
// rules (website repo, supabase/migrations 0005-0010) decide who may read and write what; this file
// only asks. Reads throw when the database can't be reached, writes answer with a result.
import { supabase } from "./client";
import {
  isUuid, otherParticipant, toBooking, toConversation, toMessage,
  type ConversationRow, type MessageRow, type RequestRow,
} from "../social/map";
import type { BookingKind, BookingRequest, BookingStatus, Conversation, Message } from "../../types";

export type Result<T> = { ok: true; data: T } | { ok: false; message: string };

const OFFLINE = "Accounts aren't available right now. Please try again later.";

function failure(error: { message?: string } | null, fallback: string): { ok: false; message: string } {
  if (error?.message?.includes("content_rejected")) return { ok: false, message: "That contains words we don't allow on Zouza." };
  return { ok: false, message: fallback };
}

function db() {
  if (!supabase) throw new Error("not_configured");
  return supabase;
}

async function listingTitles(ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const { data, error } = await db().from("listings").select("id, title").in("id", ids);
  if (error) throw error;
  return new Map(data.map((l) => [l.id, l.title]));
}

async function names(ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const { data, error } = await db().from("profiles").select("id, full_name").in("id", ids);
  if (error) throw error;
  return new Map(data.map((p) => [p.id, p.full_name ?? ""]));
}

const unique = (ids: string[]) => [...new Set(ids)];

async function describe(rows: ConversationRow[], me: string): Promise<Conversation[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [titles, people, messages, requests] = await Promise.all([
    listingTitles(unique(rows.map((r) => r.listing_id))),
    names(unique(rows.map((r) => otherParticipant(r, me)))),
    db().from("messages").select("*").in("conversation_id", ids).order("created_at", { ascending: false }).limit(500),
    db().from("viewing_requests").select("id, listing_id, requester_id").in("listing_id", unique(rows.map((r) => r.listing_id))).order("created_at", { ascending: false }),
  ]);
  if (messages.error) throw messages.error;
  const last = new Map<string, MessageRow>();
  for (const m of messages.data) if (!last.has(m.conversation_id)) last.set(m.conversation_id, m);
  return rows.map((row) =>
    toConversation(row, me, {
      listingTitle: titles.get(row.listing_id),
      otherName: people.get(otherParticipant(row, me)),
      last: last.get(row.id),
      bookingId: requests.data?.find((r) => r.listing_id === row.listing_id && r.requester_id === row.seeker_id)?.id,
    }),
  );
}

export async function fetchConversations(me: string): Promise<Conversation[]> {
  const { data, error } = await db().from("conversations").select("*").order("last_message_at", { ascending: false });
  if (error) throw error;
  return describe(data, me);
}

export async function fetchThread(me: string, conversationId: string): Promise<{ conversation: Conversation; messages: Message[] } | null> {
  if (!isUuid(conversationId)) return null;
  const { data: row, error } = await db().from("conversations").select("*").eq("id", conversationId).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const [conversation] = await describe([row], me);
  const { data, error: messagesError } = await db().from("messages").select("*").eq("conversation_id", conversationId).order("created_at");
  if (messagesError) throw messagesError;
  return { conversation, messages: data.map((m) => toMessage(m, me)) };
}

export async function markRead(conversationId: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("mark_conversation_read", { conversation_id: conversationId });
}

export async function sendMessage(me: string, conversationId: string, text: string): Promise<Result<Message>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { data, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: me, sender_kind: "user", body: text })
    .select("*")
    .single();
  if (error || !data) return failure(error, "Your message wasn't sent. Check your connection and try again.");
  return { ok: true, data: toMessage(data, me) };
}

/** The thread between you and a home's owner, started if there isn't one yet. */
export async function openConversation(me: string, listing: { id: string; owner_id: string }): Promise<Result<string>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const find = () => supabase!.from("conversations").select("id").eq("listing_id", listing.id).eq("seeker_id", me).maybeSingle();
  const existing = await find();
  if (existing.data) return { ok: true, data: existing.data.id };
  const { data, error } = await supabase
    .from("conversations")
    .insert({ listing_id: listing.id, seeker_id: me, owner_id: listing.owner_id })
    .select("id")
    .single();
  if (data) return { ok: true, data: data.id };
  // Two taps can race; the second finds the thread the first one made.
  const again = await find();
  if (again.data) return { ok: true, data: again.data.id };
  return failure(error, "This owner can't be messaged right now.");
}

/** New messages from the other person, as they arrive. Returns the way to stop listening. */
export function watchMessages(me: string, conversationId: string, onMessage: (message: Message) => void) {
  const client = supabase;
  if (!client) return () => {};
  const channel = client
    .channel(`messages:${conversationId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, (payload) =>
      onMessage(toMessage(payload.new as MessageRow, me)),
    )
    .subscribe();
  return () => void client.removeChannel(channel);
}

// ---------------------------------------------------------------- viewing requests and stays

export async function requestViewing(
  me: string,
  listing: { id: string; title: string },
  input: { kind: BookingKind; start: string; end?: string; guests?: number; note?: string },
): Promise<Result<BookingRequest>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { data, error } = await supabase
    .from("viewing_requests")
    .insert({
      listing_id: listing.id,
      requester_id: me,
      kind: input.kind,
      preferred_date: input.start,
      end_date: input.end ?? null,
      guests: input.guests ?? null,
      note: input.note ?? null,
    })
    .select("*")
    .single();
  if (error || !data) return failure(error, "Your request wasn't sent. Check your connection and try again.");
  return { ok: true, data: toBooking(data, listing.title) };
}

/** `made` are requests you sent; `received` are requests for your homes. */
export async function fetchRequests(me: string): Promise<{ made: BookingRequest[]; received: BookingRequest[] }> {
  const { data, error } = await db().from("viewing_requests").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  const rows = data as RequestRow[];
  const titles = await listingTitles(unique(rows.map((r) => r.listing_id)));
  const bookings = rows.map((r) => toBooking(r, titles.get(r.listing_id)));
  return { made: bookings.filter((b) => b.requester_id === me), received: bookings.filter((b) => b.requester_id !== me) };
}

export async function setRequestStatus(id: string, status: Exclude<BookingStatus, "pending">): Promise<Result<null>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { error } = await supabase.from("viewing_requests").update({ status }).eq("id", id);
  return error ? failure(error, "That didn't save. Check your connection and try again.") : { ok: true, data: null };
}

/** Nights already taken by confirmed stays and move-ins: dates only, no names. */
export async function fetchBusyRanges(listingId: string): Promise<{ start: string; end: string }[]> {
  if (!supabase || !isUuid(listingId)) return [];
  const { data } = await supabase.rpc("listing_busy_ranges", { p_listing_id: listingId });
  return ((data ?? []) as { start_date: string; end_date: string }[]).map((r) => ({ start: r.start_date, end: r.end_date }));
}

// ---------------------------------------------------------------- safety (App Store rule 1.2)

export type ReportTarget = "listing" | "user" | "message" | "review";
export type ReportReason = "spam" | "scam" | "offensive" | "inappropriate_photos" | "wrong_info" | "other";

export async function fileReport(me: string, report: { type: ReportTarget; id: string; reason: ReportReason; details?: string }): Promise<Result<null>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { error } = await supabase.from("reports").insert({
    reporter_id: me,
    target_type: report.type,
    target_id: report.id,
    reason: report.reason,
    details: report.details?.slice(0, 2000) || null,
  });
  return error ? failure(error, "Your report wasn't sent. Please write to info@zouza.ai.") : { ok: true, data: null };
}

/** Hides each of you from the other: homes, messages and reviews, both ways. */
export async function blockUser(me: string, userId: string): Promise<Result<null>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { error } = await supabase.from("blocks").insert({ blocker_id: me, blocked_id: userId });
  // Blocking someone twice is not a problem.
  if (error && error.code !== "23505") return failure(error, "That didn't work. Check your connection and try again.");
  return { ok: true, data: null };
}

export async function fetchBlocked(me: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db().from("blocks").select("blocked_id").eq("blocker_id", me);
  if (error) throw error;
  const people = await names(data.map((b) => b.blocked_id));
  return data.map((b) => ({ id: b.blocked_id, name: people.get(b.blocked_id) || "Zouza user" }));
}

export async function unblockUser(me: string, userId: string): Promise<Result<null>> {
  if (!supabase) return { ok: false, message: OFFLINE };
  const { error } = await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", userId);
  return error ? failure(error, "That didn't work. Check your connection and try again.") : { ok: true, data: null };
}
