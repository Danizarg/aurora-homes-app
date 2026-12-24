/**
 * What to tell someone when the database refuses a save for a reason they can do
 * something about, or null if it's any other failure. Plans are sold inside the app, so the
 * wording may point at "Your plan" in Profile; it never points at the website, because App
 * Store rules don't allow sending people elsewhere to buy.
 */
export function refusalMessage(error: { message?: string } | null): string | null {
  const message = error?.message ?? "";
  if (message.includes("listing_limit")) {
    return "You already have as many live homes as your plan allows. Unpublish one, or choose a bigger plan under Profile › Your plan.";
  }
  if (message.includes("photo_limit")) {
    return "That's more photos than your plan allows for one home. Remove a few, or choose a bigger plan under Profile › Your plan.";
  }
  if (message.includes("content_rejected")) {
    return "Some of the wording isn't allowed. Please change it.";
  }
  return null;
}
