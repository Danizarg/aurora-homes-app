// The browser version of the app sells nothing: plans are bought in the iPhone app. Same shape as
// ./purchases.ts so screens need no special case.
import type { PurchasesPackage } from "react-native-purchases";
import type { PlanInfo } from "./plans";

export const purchasesAvailable = () => false;

export interface StorePlan {
  plan: PlanInfo;
  price: string;
  pkg: PurchasesPackage;
}

export async function identifyBuyer(_userId: string): Promise<void> {}
export async function forgetBuyer(): Promise<void> {}
export async function loadStorePlans(): Promise<StorePlan[]> {
  return [];
}
export async function activeProducts(): Promise<string[]> {
  return [];
}

export type BuyResult = "bought" | "cancelled" | "failed";
export async function buy(_pkg: PurchasesPackage): Promise<BuyResult> {
  return "failed";
}
export async function restore(): Promise<boolean> {
  return false;
}
export async function syncPlan(): Promise<boolean> {
  return false;
}
export const MANAGE_SUBSCRIPTIONS_URL = "https://apps.apple.com/account/subscriptions";
