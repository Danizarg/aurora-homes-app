// The message for each thing that can go wrong with an account, as a message key.
// Codes are Supabase Auth's error codes, plus "network" and "not_configured" from lib/auth/core.

const KNOWN = new Set([
  "invalid_credentials", "email_not_confirmed", "user_already_exists", "weak_password", "same_password", "over_email_send_rate_limit",
  "over_request_rate_limit", "otp_expired", "email_address_invalid", "network", "not_configured",
]);

export function authErrorKey(code: string): string {
  return `account.error.${KNOWN.has(code) ? code : "other"}`;
}
