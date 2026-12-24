// The app's account functions, bound to the real Supabase client. The logic and the exact options
// live in ./core (tested under Node); this file only wires in the client and the link back to the
// app. Without Supabase settings every call answers { ok:false, code:"not_configured" }.
import * as Linking from "expo-linking";
import { supabase, isSupabaseConfigured } from "../supabase/client";
import { createAuthApi, type AuthApi } from "./core";
import { isIpHostUrl, type AuthUrlResult } from "./url";
import { TERMS_VERSION } from "./terms";
import { deleteStoredPhotos } from "../supabase/photos";

export type { AuthResult, CompleteResult } from "./core";

/** Where every email link (confirm, reset) sends people: exp://<host>:8081/--/auth/callback in Expo Go, zouza:///auth/callback in builds. */
export const authRedirectUrl = () => {
  const url = Linking.createURL("/auth/callback");
  if (__DEV__ && isIpHostUrl(url)) {
    console.warn(
      `Email links can't come back to ${url}: Supabase refuses IP addresses and opens zouza.ai instead. ` +
        'Start Expo with a hostname: $env:REACT_NATIVE_PACKAGER_HOSTNAME="<this PC>.local"; npx expo start --go',
    );
  }
  return url;
};

const notConfigured = { ok: false as const, code: "not_configured" };
const api: AuthApi | null = supabase ? createAuthApi(supabase.auth, { redirectUrl: authRedirectUrl, termsVersion: TERMS_VERSION }) : null;

export const signIn = async (email: string, password: string) => (api ? api.signIn(email, password) : notConfigured);
export const signUp = async (fullName: string, email: string, password: string) => (api ? api.signUp(fullName, email, password) : notConfigured);
export const resendConfirmation = async (email: string) => (api ? api.resendConfirmation(email) : notConfigured);
export const sendPasswordReset = async (email: string) => (api ? api.sendPasswordReset(email) : notConfigured);
export const updatePassword = async (password: string) => (api ? api.updatePassword(password) : notConfigured);
export const signOut = async () => (api ? api.signOut() : notConfigured);
export const completeFromUrl = async (r: AuthUrlResult) => (api ? api.completeFromUrl(r) : notConfigured);

/**
 * Erases the signed-in account on the server (the delete-account Edge Function removes photos,
 * listings, messages and the login), then drops the session on this phone.
 */
export async function deleteAccount(): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false };
  // Photos in our own storage first, while the session can still prove who is asking.
  if (!(await deleteStoredPhotos({ all: true }))) return { ok: false };
  const { error } = await supabase.functions.invoke("delete-account", { method: "POST" });
  if (error) return { ok: false };
  await signOut();
  return { ok: true };
}

/** Read-only lookup of the current Supabase user id — does not create a session. */
export async function getCurrentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

