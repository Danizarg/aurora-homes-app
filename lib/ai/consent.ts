// Permission to send anything to an AI company (App Store rule 5.1.2(i)). Asked once, the first
// time something would actually leave the phone; without it Suza and the listing writer use what
// the phone can do by itself. Withdrawable in Profile. The system alert is used because it shows
// above any sheet that is already open.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Platform } from "react-native";

const KEY = "zouza.aiConsent";

const TITLE = "Use AI to answer you?";
const MESSAGE =
  "What you say or type to Suza, recordings of your voice and the listing details you enter would be sent to OpenAI. " +
  "Without this, Zouza uses what your phone can do by itself. You can change your mind in Profile; the Privacy Policy is there too.";

let asking: Promise<boolean> | null = null;

export async function hasAiConsent(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEY)) === "granted";
}

export async function setAiConsent(granted: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY, granted ? "granted" : "declined");
}

function ask(): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(typeof window !== "undefined" && window.confirm(`${TITLE}\n\n${MESSAGE}`));
  return new Promise((resolve) => {
    Alert.alert(TITLE, MESSAGE, [
      { text: "Not now", style: "cancel", onPress: () => resolve(false) },
      { text: "Allow", onPress: () => resolve(true) },
    ], { cancelable: false });
  });
}

/** True when AI may be used; asks the first time. Callers that arrive together share one question. */
export async function ensureAiConsent(): Promise<boolean> {
  const stored = await AsyncStorage.getItem(KEY);
  if (stored) return stored === "granted";
  asking ??= ask()
    .then(async (granted) => {
      await setAiConsent(granted);
      return granted;
    })
    .finally(() => {
      asking = null;
    });
  return asking;
}
