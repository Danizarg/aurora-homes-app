// Core domain types for Zouza.
import type { Amenity, Confirmation, PhotoCategory, RentToOwn, UpfrontCharge } from "../lib/listings/details.ts";

export type ListingMode = "rent" | "buy" | "stay" | "live";
export type ListingIntent = "rent_out" | "sell";
export type ListingStatus = "draft" | "published" | "archived";
export type PropertyType =
  | "apartment"
  | "villa"
  | "townhouse"
  | "studio"
  | "loft"
  | "house";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  is_owner: boolean;
  verified_owner: boolean;
  created_at: string;
}

/** "photo" shows the home as it is; the other two were changed with AI and are always labelled. */
export type ImageKind = "photo" | "virtually_staged" | "ai_redesigned";

export interface ListingImage {
  id: string;
  listing_id: string;
  uri: string;
  position: number;
  /** What the photo shows, to order the gallery. Never a property fact. */
  category?: PhotoCategory | null;
  /** Who set the category. */
  category_source?: "ai" | "owner" | null;
  is_cover?: boolean;
  /** Absent means an ordinary photo. */
  kind?: ImageKind;
  /** The photo an AI version was made from. */
  source_image_id?: string | null;
}

export interface Listing {
  id: string;
  owner_id: string;
  mode: ListingMode;
  intent: ListingIntent;
  title: string;
  description: string;
  city: string;
  country: string;
  address_area: string;
  property_type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  price_monthly?: number;
  price_sale?: number;
  utilities_monthly?: number;
  deposit?: number;
  total_move_in_cost?: number;
  available_from?: string;
  minimum_stay?: string;
  maximum_stay?: string;
  pets_allowed: boolean;
  pool: boolean;
  sea_view: boolean;
  garage: boolean;
  furnished: boolean;
  /** Identity verified: Zouza knows who is listing. Says nothing about who owns the home. */
  verified_owner: boolean;
  /** Ownership verified. */
  verified_property: boolean;
  /** Authorised agent: checked that the agent may list it for the owner. */
  verified_authorization?: boolean;
  last_verified_at?: string;
  /** Approximate coordinates of the area (never the exact door). Falls back to the city when missing. */
  lat?: number;
  lng?: number;
  /** True when lat/lng came from a city/area lookup rather than the owner's address. */
  location_approximate?: boolean;
  /** Rental category chosen by the owner. */
  rental_duration?: "short" | "seasonal" | "long";
  status: ListingStatus;
  /** Real review figures from the database; absent until someone has reviewed the home. */
  rating?: number;
  review_count?: number;
  images: ListingImage[];
  faq: FaqItem[];
  created_at: string;
  updated_at: string;

  // Listing details (migration 0015). Homes listed before it, or read from a database without
  // it, simply lack them. Only what the owner stated: see lib/listings/details.ts.
  /** "Other details" / "Sonstiges": the owner's own words, never translated. */
  other_details?: string;
  amenities?: Amenity[];
  /** ISO 4217; every amount on the listing is in it. EUR when absent. */
  currency?: string;
  advance_rent_months?: number;
  advance_includes_first_month?: boolean;
  upfront_charges?: UpfrontCharge[];
  rental_conditions?: string;
  /** The owner said these are all the conditions and every charge due at move-in. */
  rental_conditions_declared?: boolean;
  max_occupants?: number;
  rent_to_own?: RentToOwn | null;
  confirmations?: Confirmation[];
  /** The language the owner wrote in. */
  source_language?: string;
  owner_rules?: string;
  /** Who is listing (migration 0019). "owner" when absent. */
  lister_type?: "owner" | "agent";
  /** The floor plan as the owner uploaded it. */
  floor_plan_url?: string;
  /** People see a 3D view only once the owner has approved it. */
  floor_plan_model_status?: "none" | "draft" | "approved";
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface Conversation {
  id: string;
  listing_id: string;
  listing_title: string;
  participant_name: string;
  participant_avatar?: string;
  last_message: string;
  last_message_at: string;
  unread: boolean;
  qualified_lead: boolean;
  /** The booking request this conversation started from, if any. */
  booking_id?: string;
  /** The other person in the thread, for reporting and blocking. */
  other_user_id: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender: "me" | "them" | "ai";
  text: string;
  created_at: string;
}

export type BookingKind = "stay" | "move_in" | "viewing";
export type BookingStatus = "pending" | "confirmed" | "declined" | "cancelled";

/** A stay, a move-in date or a viewing slot requested from a listing's calendar. */
export interface BookingRequest {
  id: string;
  listing_id: string;
  listing_title: string;
  kind: BookingKind;
  /** ISO date (YYYY-MM-DD). */
  start_date: string;
  /** ISO date; only for stays. */
  end_date?: string;
  guests?: number;
  message?: string;
  requester_id?: string;
  requester_name?: string;
  status: BookingStatus;
  created_at: string;
}

export interface Review {
  id: string;
  listing_id: string;
  author_name: string;
  rating: number;
  text: string;
  created_at: string;
}

export interface SavedListing {
  id: string;
  listing_id: string;
  saved_at: string;
}

export interface VerificationRecord {
  id: string;
  listing_id: string;
  owner_verified: boolean;
  property_verified: boolean;
  last_checked_at: string;
  notes?: string;
}

export interface AiGeneratedContent {
  id: string;
  listing_id: string;
  title: string;
  short_summary: string;
  long_description: string;
  feature_bullets: string[];
  lifestyle_paragraph: string;
  location_paragraph: string;
  ideal_profile: string;
  price_explanation: string;
  faq: FaqItem[];
  agent_knowledge_base: string[];
  /** The language title and description are written in. */
  language: string;
}

export interface ContactSubmission {
  id: string;
  name: string;
  email: string;
  reason: string;
  message: string;
  created_at: string;
}

export type ContactReason =
  | "rent"
  | "list_property"
  | "sell"
  | "buy"
  | "partnership"
  | "support";
