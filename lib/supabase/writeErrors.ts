/**
 * What to tell someone when the database refuses a save for a reason they can do
 * something about, or null if it's any other failure. The wording never points at
 * paid plans: App Store rules don't allow sending people elsewhere to buy them.
 */
export function refusalMessage(error: { message?: string } | null): string | null {
  const message = error?.message ?? "";
  if (message.includes("listing_limit")) {
    return "You already have as many live homes as your account allows. Unpublish one, then try again.";
  }
  if (message.includes("photo_limit")) {
    return "That's more photos than your account allows for one home. Remove a few and try again.";
  }
  if (message.includes("content_rejected")) {
    return "Some of the wording isn't allowed. Please change it.";
  }
  return null;
}
