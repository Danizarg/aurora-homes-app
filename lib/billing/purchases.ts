// In-app purchase for the paid plans, through RevenueCat (which wraps Apple's StoreKit). iPhone
// only. Everything is off, and the plans screen says so, until the key below is in the build.
//
//   EXPO_PUBLIC_REVENUECAT_IOS_KEY   the iOS "public SDK key" from the RevenueCat dashboard (appl_...)
//
// RevenueCat knows each person by their Zouza account id. The website learns about a purchase from
// RevenueCat's webhook, and from `syncPlan` below, which asks it to look right now.
import { Platform } from "react-native";
import Purchases, { type PurchasesPackage } from "react-native-purchases";
import { supabase } from "../supabase/client";
import { planForProduct, type PlanInfo } from "./plans";

const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");
const KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "";

export const purchasesAvailable = () => Platform.OS === "ios" && KEY.startsWith("appl_");

export interface StorePlan {
  plan: PlanInfo;
  /** The price in the person's own currency and format, as Apple shows it (e.g. "€9.99"). */
  price: string;
  pkg: PurchasesPackage;
}

let configuredFor: string | null = null;

/** Tells RevenueCat who is signed in. Safe to call again with the same person. */
export async function identifyBuyer(userId: string): Promise<void> {
  if (!purchasesAvailable() || configuredFor === userId) return;
  try {
    if (!(await Purchases.isConfigured())) {
      Purchases.configure({ apiKey: KEY, appUserID: userId });
    } else {
      await Purchases.logIn(userId);
    }
    configuredFor = userId;
  } catch (e) {
    console.warn("[purchases] could not identify the buyer", e);
  }
}

/** Forgets the signed-in person, so the next one on this phone does not inherit their purchases. */
export async function forgetBuyer(): Promise<void> {
  if (!purchasesAvailable() || configuredFor === null) return;
  configuredFor = null;
  try {
    if (await Purchases.isConfigured()) await Purchases.logOut();
  } catch {
    // Already anonymous: nothing to forget.
  }
}

/** The paid plans as Apple lists them, with prices; empty when the store can't be reached. */
export async function loadStorePlans(): Promise<StorePlan[]> {
  if (!purchasesAvailable() || configuredFor === null) return [];
  const offerings = await Purchases.getOfferings();
  const found: StorePlan[] = [];
  for (const pkg of offerings.current?.availablePackages ?? []) {
    const plan = planForProduct(pkg.product.identifier);
    if (plan) found.push({ plan, price: pkg.product.priceString, pkg });
  }
  return found.sort((a, b) => a.pkg.product.price - b.pkg.product.price);
}

/** The subscription products this person is paying for through Apple right now. */
export async function activeProducts(): Promise<string[]> {
  if (!purchasesAvailable() || configuredFor === null) return [];
  try {
    return (await Purchases.getCustomerInfo()).activeSubscriptions;
  } catch {
    return [];
  }
}

export type BuyResult = "bought" | "cancelled" | "failed";

export async function buy(pkg: PurchasesPackage): Promise<BuyResult> {
  try {
    await Purchases.purchasePackage(pkg);
    return "bought";
  } catch (e) {
    return (e as { userCancelled?: boolean })?.userCancelled ? "cancelled" : "failed";
  }
}

/** Apple's "Restore purchases": finds plans bought earlier on this Apple account. */
export async function restore(): Promise<boolean> {
  try {
    await Purchases.restorePurchases();
    return true;
  } catch {
    return false;
  }
}

/** Asks the website to look at this person's purchases now, so the new plan counts at once. False if it couldn't. */
export async function syncPlan(): Promise<boolean> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token) return false;
  try {
    const res = await fetch(`${APP_URL}/api/billing/apple/sync`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    return res.ok;
  } catch {
    return false;
  }
}

/** Apple's own page for changing or cancelling a subscription. */
export const MANAGE_SUBSCRIPTIONS_URL = "https://apps.apple.com/account/subscriptions";
