// Saved homes. Signed in, the account is the truth (so they follow you to the website and to
// other phones); signed out, they wait on the phone and join the account at the next sign-in.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../supabase/client";
import { isUuid } from "../social/map";

const GUEST = "zouza.saved";
const cacheKey = (userId: string) => `zouza.saved.${userId}`;

async function read(key: string): Promise<string[]> {
  const raw = await AsyncStorage.getItem(key);
  return raw ? (JSON.parse(raw) as string[]) : [];
}

const write = (key: string, ids: string[]) => AsyncStorage.setItem(key, JSON.stringify(ids));

async function signedInId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export async function getSavedListingIds(): Promise<string[]> {
  const userId = await signedInId();
  if (!userId || !supabase) return read(GUEST);

  const waiting = (await read(GUEST)).filter(isUuid);
  if (waiting.length > 0) {
    // One row at a time: a home that has since been removed must not block the rest.
    for (const listing_id of waiting) {
      await supabase.from("saved_listings").upsert({ user_id: userId, listing_id }, { ignoreDuplicates: true });
    }
    await AsyncStorage.removeItem(GUEST);
  }

  const { data, error } = await supabase.from("saved_listings").select("listing_id").eq("user_id", userId);
  if (error || !data) return read(cacheKey(userId));
  const ids = data.map((row) => row.listing_id as string);
  await write(cacheKey(userId), ids);
  return ids;
}

export async function toggleSavedListing(listingId: string): Promise<string[]> {
  const userId = await signedInId();
  const current = await getSavedListingIds();
  const saved = current.includes(listingId);
  const next = saved ? current.filter((id) => id !== listingId) : [...current, listingId];

  if (!userId || !supabase) {
    await write(GUEST, next);
    return next;
  }

  const { error } = saved
    ? await supabase.from("saved_listings").delete().eq("user_id", userId).eq("listing_id", listingId)
    : await supabase.from("saved_listings").upsert({ user_id: userId, listing_id: listingId }, { ignoreDuplicates: true });
  // The heart shows what was actually stored.
  if (error) return current;
  await write(cacheKey(userId), next);
  return next;
}
