/**
 * Which way the screens run. Arabic and Persian mirror the whole layout, and React Native can only
 * do that from the start of the app: the choice is stored here and takes effect after a restart.
 */
import { I18nManager, Platform } from "react-native";
import { isRtl, type Locale } from "./core";

/** The way the screens are laid out right now. */
export const laidOutRtl = (): boolean => I18nManager.isRTL === true; // undefined in the web build

/** Chevrons that point the way the reader moves. */
export const FORWARD_ICON = I18nManager.isRTL ? ("chevron-back" as const) : ("chevron-forward" as const);
export const BACK_ICON = I18nManager.isRTL ? ("chevron-forward" as const) : ("chevron-back" as const);

/** Stores the direction this language needs, for the next start. */
export function storeDirection(locale: Locale): void {
  const rtl = isRtl(locale);
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
}

/** True while the screens still run the other way than this language needs. The web preview never mirrors. */
export const needsRestart = (locale: Locale): boolean => Platform.OS !== "web" && isRtl(locale) !== laidOutRtl();
