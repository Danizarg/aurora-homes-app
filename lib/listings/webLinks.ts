// The parts of listing a home that live on the website and open in the browser. Never the plans or
// anything to buy: App Store rules keep those inside the app.
const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");

/** Where an owner makes and approves the 3D view of a floor plan. */
export const editOnWeb = (listingId: string) => `${APP_URL}/dashboard/listings/${listingId}`;
/** Where identity, ownership and authorisation documents are handled. */
export const verificationOnWeb = (listingId: string) => `${APP_URL}/dashboard/listings/${listingId}/verification`;
/** The approved 3D view, for anyone looking at the home. */
export const walkThroughOnWeb = (listingId: string) => `${APP_URL}/property/${listingId}/3d`;
