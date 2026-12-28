// The plans, and what each allows. Plain rules, free of native modules so they can be tested in Node.
//
// The numbers and product ids match the website (lib/billing/plans.ts) and the database
// (migrations 0013, 0014 and 0015): change them in all three places. The database is what enforces them.

export type PlanId = "free" | "plus" | "pro" | "agency" | "enterprise";

export interface PlanInfo {
  id: PlanId;
  name: string;
  /** Homes that can be live at once. */
  listings: number;
  /** Photos on one home. */
  photos: number;
  /** The App Store Connect subscription product. Free and Enterprise are not sold in the app. */
  productId?: string;
}

export const PLANS: PlanInfo[] = [
  { id: "free", name: "Free", listings: 1, photos: 20 },
  { id: "plus", name: "Plus", listings: 2, photos: 20, productId: "ai.zouza.app.plus.monthly" },
  { id: "pro", name: "Pro", listings: 5, photos: 20, productId: "ai.zouza.app.pro.monthly" },
  { id: "agency", name: "Agency", listings: 50, photos: 40, productId: "ai.zouza.app.agency.monthly" },
];

/** The most photos any plan allows; the cap for code that does not know the plan. */
export const MOST_PHOTOS = 40;

const ENTERPRISE: PlanInfo = { id: "enterprise", name: "Enterprise", listings: 100000, photos: 40 };
const BY_ID = new Map<string, PlanInfo>([...PLANS, ENTERPRISE].map((p) => [p.id, p]));

/** What the database's plan_of() returned, or Free if it was anything else. */
export function planIdFrom(value: unknown): PlanId {
  return typeof value === "string" && BY_ID.has(value) ? (value as PlanId) : "free";
}

export const planInfo = (id: PlanId): PlanInfo => BY_ID.get(id) ?? PLANS[0];

export const photoLimitFor = (id: PlanId): number => planInfo(id).photos;

/** AI staging and redesign: Pro and above. The website's route and the database check it again. */
export const canStage = (id: PlanId): boolean => id === "pro" || id === "agency" || id === "enterprise";

export const planForProduct = (productId: string | null | undefined): PlanInfo | undefined =>
  PLANS.find((p) => p.productId && p.productId === productId);

export type Offer = { plan: PlanInfo; action: "subscribe" | "switch" | "current" };

/**
 * Which plans the screen lets someone buy.
 *
 * - On Free: every paid plan can be subscribed to.
 * - Paying through Apple: the others can be switched to (Apple handles upgrade and downgrade in
 *   one subscription group), and their own is marked as current.
 * - Paying another way (the website): nothing is offered, so nobody pays twice.
 */
export function offersFor(current: PlanId, activeProducts: string[]): Offer[] {
  const paid = PLANS.filter((p) => p.productId);
  if (current === "free") return paid.map((plan) => ({ plan, action: "subscribe" }));
  const owned = paid.find((p) => activeProducts.includes(p.productId!));
  if (!owned) return [];
  return paid.map((plan) => ({ plan, action: plan.id === owned.id ? "current" : "switch" }));
}
