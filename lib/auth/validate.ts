// Checks run on the phone before anything is sent, so people get a clear message at once.
// Each returns the first problem as a message key, or null when the input is fine.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHORT_PASSWORD = "account.need.password";

export function normalizeEmail(s: string): string {
  return s.trim().toLowerCase();
}

export function checkSignup(v: { fullName: string; email: string; password: string }): string | null {
  const name = v.fullName.trim();
  if (!name) return "account.need.name";
  if (name.length > 80) return "account.need.shortName";
  if (!EMAIL.test(normalizeEmail(v.email))) return "account.need.validEmail";
  if (v.password.length < 8) return SHORT_PASSWORD;
  return null;
}

export function checkLogin(email: string, password: string): string | null {
  if (!email.trim() || !password) return "account.need.both";
  return null;
}

export function checkNewPassword(pw: string, confirm: string): string | null {
  if (pw.length < 8) return SHORT_PASSWORD;
  if (pw !== confirm) return "account.need.match";
  return null;
}
