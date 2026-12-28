/** Counts, prices and dates for the screens, in the language chosen in the app. */
import { useMemo } from "react";
import type { Listing } from "../../types";
import { formatDateIn, formatNumber, formatPrice, translateCount } from "./format";
import { translate } from "./core";
import { getLocale, useLocale, type Locale, type Params } from "./native";

export interface Format {
  /** "3 homes": see translateCount. */
  count: (base: string, n: number, params?: Params) => string;
  number: (value: number) => string;
  price: (value: number, currency?: string) => string;
  date: (date: Date, options: Intl.DateTimeFormatOptions) => string;
  /** A home's price without its unit, e.g. for a map label. */
  listingPrice: (listing: Pick<Listing, "mode" | "price_sale" | "price_monthly" | "currency">) => string;
  /** "Apartment in Marbella" */
  headline: (listing: Pick<Listing, "property_type" | "city">) => string;
  /** "2 bedrooms · 2 bathrooms · 88 m²" */
  specs: (listing: Pick<Listing, "bedrooms" | "bathrooms" | "size_m2">) => string;
}

export function formatFor(locale: Locale): Format {
  const count: Format["count"] = (base, n, params) => translateCount(locale, base, n, params);
  const price: Format["price"] = (value, currency) => formatPrice(value, locale, currency);
  return {
    count,
    price,
    number: (value) => formatNumber(value, locale),
    date: (date, options) => formatDateIn(date, locale, options),
    listingPrice: (l) => price((l.mode === "buy" ? l.price_sale : l.price_monthly) ?? 0, l.currency),
    headline: (l) => translate(locale, "home.headline", { type: translate(locale, `type.${l.property_type}`), city: l.city }),
    specs: (l) => [count("count.bedrooms", l.bedrooms), count("count.bathrooms", l.bathrooms), `${formatNumber(l.size_m2, locale)} m²`].join(" · "),
  };
}

export function useFormat(): Format {
  const { locale } = useLocale();
  return useMemo(() => formatFor(locale), [locale]);
}

/** Outside React. */
export const currentFormat = (): Format => formatFor(getLocale());
