/**
 * Where Zouza's server endpoints live: on the website (zouza.ai/api/suza/*), which
 * holds the provider keys. EXPO_PUBLIC_SUZA_API_URL points somewhere else, for
 * instance a website running on this computer during development.
 */
export function suzaApiBase(): string {
  const base = process.env.EXPO_PUBLIC_SUZA_API_URL || process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai";
  return base.replace(/\/$/, "");
}

interface Health {
  ok?: boolean;
  /** Changes when a route would answer differently, e.g. a new voice. */
  version?: string;
}

const health = new Map<string, Promise<boolean>>();
const versions = new Map<string, string>();

/** True when the endpoint exists and reports it is configured (has its key). Cached per app run. */
export function suzaEndpointReady(path: string): Promise<boolean> {
  const url = suzaUrl(path);
  let p = health.get(url);
  if (!p) {
    p = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6_000);
      try {
        const res = await fetch(url, { method: "GET", headers: { accept: "application/json" }, signal: controller.signal });
        if (!res.ok) return false;
        const json = (await res.json()) as Health;
        if (json.version) versions.set(url, json.version);
        return json.ok === true;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })();
    health.set(url, p);
    // Don't cache a failure forever: the server may come up a moment later.
    void p.then((ok) => { if (!ok) setTimeout(() => health.delete(url), 30_000); });
  }
  return p;
}

/** The version the endpoint last reported; "" before it has been asked. */
export function suzaEndpointVersion(path: string): string {
  return versions.get(suzaUrl(path)) ?? "";
}

export function suzaUrl(path: string): string {
  return `${suzaApiBase()}${path}`;
}
