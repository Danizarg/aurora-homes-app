import AsyncStorage from "@react-native-async-storage/async-storage";
import { suzaUrl } from "../suza/api";
import { createNearbyClient } from "./nearbyClient";

/** Longer than the endpoint's own limit (30 s), so its answer is never cut off. */
const TIMEOUT_MS = 32_000;

/** Places around homes, from the website's shared OpenStreetMap answers. See nearbyClient.ts. */
export const nearby = createNearbyClient({
  async post(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(suzaUrl("/api/nearby"), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return { status: res.status, body: res.ok ? await res.json().catch(() => null) : null };
    } finally {
      clearTimeout(timer);
    }
  },
  read: (key) => AsyncStorage.getItem(key),
  write: (key, value) => AsyncStorage.setItem(key, value),
  now: () => Date.now(),
});
