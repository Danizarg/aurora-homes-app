// Finds homes by id in the database.
import { fetchListingsByIds } from "../supabase/listings";
import { isUuid } from "../social/map";
import type { Listing } from "../../types";

/** In the order asked for; ids that no longer exist (or are hidden from you) are left out. */
export async function findListings(ids: string[]): Promise<Listing[]> {
  const known = new Map((await fetchListingsByIds(ids.filter(isUuid))).map((l) => [l.id, l]));
  return ids.map((id) => known.get(id)).filter((l): l is Listing => !!l);
}
