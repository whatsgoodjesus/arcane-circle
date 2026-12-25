// Field-level validation for the auth screens. No imports, so the rules can be exercised
// directly by tests. Each function returns a map of field id -> message; an empty map passes.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_REQUIRED = "Enter your email address.";
export const EMAIL_INVALID = "Enter a valid email address, like you@example.com.";
export const PASSWORD_REQUIRED = "Enter your password.";
export const PASSWORD_MISSING = "Choose a password.";
export const CONFIRM_MISMATCH = "Passwords do not match.";
export const POLICY_FALLBACK = "Your password does not meet the requirements below.";

export function validateEmail(value) {
  const email = typeof value === "string" ? value.trim() : "";
  if (!email) return EMAIL_REQUIRED;
  if (!EMAIL_PATTERN.test(email)) return EMAIL_INVALID;
  return "";
}

// mode: "password" (email + password) or "code" (email only).
export function validateLogin({ email, password = "", mode = "password" }) {
  const errors = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (mode === "password" && !password) errors.password = PASSWORD_REQUIRED;
  return errors;
}

export function validateNewPassword({ password, confirm, policyMet = true, policyMessage = "" }) {
  const errors = {};
  if (!password) errors.password = PASSWORD_MISSING;
  else if (!policyMet) errors.password = policyMessage || POLICY_FALLBACK;
  else if (password !== confirm) errors.confirm = CONFIRM_MISMATCH;
  return errors;
}

// The id of the first invalid field, so the page can move focus there.
export function firstInvalid(errors, order) {
  for (const key of order) if (errors[key]) return key;
  return null;
}

// Joins the ids an input should point at, skipping the ones that are absent.
export function describeIds(...ids) {
  const list = ids.filter((id) => typeof id === "string" && id);
  return list.length ? list.join(" ") : undefined;
}