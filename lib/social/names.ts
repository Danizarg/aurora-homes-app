import type { Translate } from "../i18n/native";
import { GONE, GUEST, OWNER } from "./map";

/** What stands in for a name or a title that isn't known (see map.ts), in the chosen language. */
export const personName = (t: Translate, name: string | undefined) =>
  name === undefined || name === OWNER ? t("messages.owner") : name === GUEST ? t("messages.guest") : name;

export const listingName = (t: Translate, title: string) => (title === GONE ? t("messages.homeGone") : title);
