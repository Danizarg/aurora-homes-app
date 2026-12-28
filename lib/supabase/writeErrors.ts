import { translator, type Translate } from "../i18n/core.ts";

/**
 * What to tell someone when the database refuses a save for a reason they can do
 * something about, or null if it's any other failure. Plans are sold inside the app, so the
 * wording may point at "Your plan" in Profile; it never points at the website, because App
 * Store rules don't allow sending people elsewhere to buy.
 *
 * A listing refused because the owner still has something to confirm (migration 0016) is not
 * here: publishBlockerFromError() names the question and the screen shows it translated.
 */
export function refusalMessage(error: { message?: string } | null, t: Translate = translator("en")): string | null {
  const message = error?.message ?? "";
  if (message.includes("listing_limit")) return t("error.listingLimit");
  if (message.includes("photo_limit")) return t("error.photoLimit");
  if (message.includes("plan_required")) return t("error.planRequired");
  if (message.includes("content_rejected")) return t("error.wording");
  return null;
}
