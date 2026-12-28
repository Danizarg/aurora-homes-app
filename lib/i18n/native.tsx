/**
 * The interface language on the device: one store, read through useLocale() / useT().
 *
 * The choice is saved under `zouza_locale` (the website uses the same name for its cookie). On the
 * first run the phone's own language decides. Arabic and Persian mirror the whole layout, which takes
 * a restart (see direction.ts): write screens with "row" and start/end, and never mirror by hand.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo } from "react";
import { create } from "zustand";
import { storeDirection } from "./direction";
import { DEFAULT_LOCALE, isLocale, isRtl, resolveLocale, translate, translator, type Locale, type Params, type Translate } from "./core";

export { LOCALES, isRtl, localeName, type Locale, type LocaleInfo, type Params, type Translate } from "./core";

export const LOCALE_KEY = "zouza_locale";

/** The phone's language, as far as the JS engine tells us; English when it doesn't. */
function deviceLocale(): Locale {
  try {
    return resolveLocale([Intl.DateTimeFormat().resolvedOptions().locale]);
  } catch {
    return DEFAULT_LOCALE;
  }
}

interface LocaleState {
  locale: Locale;
  /** False until the saved choice has been read. */
  hydrated: boolean;
}

const useLocaleStore = create<LocaleState>()(() => ({ locale: deviceLocale(), hydrated: false }));

/** True once the user has picked a language this session, so a slow read can't undo it. */
let chosen = false;

AsyncStorage.getItem(LOCALE_KEY)
  .then((saved) => {
    useLocaleStore.setState(!chosen && isLocale(saved) ? { locale: saved, hydrated: true } : { hydrated: true });
    storeDirection(getLocale());
  })
  .catch(() => useLocaleStore.setState({ hydrated: true }));

/** Change the language now and remember it. Unknown codes are ignored. */
export function setLocale(locale: Locale): void {
  if (!isLocale(locale)) return;
  chosen = true;
  useLocaleStore.setState({ locale });
  storeDirection(locale);
  AsyncStorage.setItem(LOCALE_KEY, locale).catch(() => {});
}

/** The current language outside React (voice, alerts, services). */
export const getLocale = (): Locale => useLocaleStore.getState().locale;

/** For Intl: dates and numbers in the language selected right now. Plain "en" would be American dates. */
export const intlLocale = (): string => (getLocale() === "en" ? "en-GB" : getLocale());

/** Translate outside React, in the language selected right now. */
export const t = (key: string, params?: Params): string => translate(getLocale(), key, params);

export interface UseLocale {
  locale: Locale;
  isRtl: boolean;
  hydrated: boolean;
  setLocale: (locale: Locale) => void;
}

export function useLocale(): UseLocale {
  const locale = useLocaleStore((s) => s.locale);
  const hydrated = useLocaleStore((s) => s.hydrated);
  return { locale, isRtl: isRtl(locale), hydrated, setLocale };
}

/** The translate function for the current language; re-renders when it changes. */
export function useT(): Translate {
  const locale = useLocaleStore((s) => s.locale);
  return useMemo(() => translator(locale), [locale]);
}
