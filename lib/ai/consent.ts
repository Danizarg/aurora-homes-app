// Permission to send anything to an AI company (App Store rule 5.1.2(i)). Asked once, the first
// time something would actually leave the phone; without it Suza and the listing writer use what
// the phone can do by itself. Withdrawable in Profile. The system alert is used because it shows
// above any sheet that is already open.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Platform } from "react-native";
import { t } from "../i18n/native";

const KEY = "zouza.aiConsent";
/** Photos are asked about on their own: the first question never mentioned them. */
const PHOTO_KEY = "zouza.aiPhotoConsent";

let asking: Promise<boolean> | null = null;

export async function hasAiConsent(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEY)) === "granted";
}

export async function setAiConsent(granted: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY, granted ? "granted" : "declined");
  // Switching AI off withdraws the photos too; switching it on again asks about them afresh.
  if (!granted) await AsyncStorage.removeItem(PHOTO_KEY);
}

function ask(title: string, message: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: t("photos.consent.deny"), style: "cancel", onPress: () => resolve(false) },
      { text: t("photos.consent.allow"), onPress: () => resolve(true) },
    ], { cancelable: false });
  });
}

/** True when AI may be used; asks the first time. Callers that arrive together share one question. */
export async function ensureAiConsent(): Promise<boolean> {
  const stored = await AsyncStorage.getItem(KEY);
  if (stored) return stored === "granted";
  asking ??= ask(t("ai.consent.title"), t("ai.consent.body"))
    .then(async (granted) => {
      await setAiConsent(granted);
      return granted;
    })
    .finally(() => {
      asking = null;
    });
  return asking;
}

let askingPhotos: Promise<boolean> | null = null;

/**
 * True when photos may be sent to the AI (gallery sorting, staging). Asks once, and again only when
 * the person taps something that needs it (`requested`); never while AI is switched off in Profile.
 */
export async function ensurePhotoConsent(requested = false): Promise<boolean> {
  if ((await AsyncStorage.getItem(KEY)) === "declined") return false;
  const stored = await AsyncStorage.getItem(PHOTO_KEY);
  if (stored === "granted") return true;
  if (stored && !requested) return false;
  askingPhotos ??= ask(t("photos.consent.title"), t("photos.consent.body"))
    .then(async (granted) => {
      await AsyncStorage.setItem(PHOTO_KEY, granted ? "granted" : "declined");
      return granted;
    })
    .finally(() => {
      askingPhotos = null;
    });
  return askingPhotos;
}
