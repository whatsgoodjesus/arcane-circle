// The game's own wizard-name rule (Arc.cleanName in public/ArcaneCircle.html): 3 to 16
// characters, starting with a letter, then letters, digits or underscores. A profile must
// never hold a name the game itself would refuse, so the same rule gates the rename field.
const WIZARD_NAME = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;

export const WIZARD_NAME_HINT = "Use 3-16 letters, digits or _. Start with a letter.";

export function cleanWizardName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return WIZARD_NAME.test(name) ? name : "";
}

// A rename claims the account's own declared identity and ownership with only the name
// replaced. The server still owns user_id, name_key and the uniqueness check, so a taken
// name comes back as a reason and nothing is overwritten.
export function withWizardName(declared, rawName) {
  const name = cleanWizardName(rawName);
  if (!name) return { ok: false, reason: "invalid_name" };
  if (!declared || typeof declared !== "object") return { ok: false, reason: "no_save" };
  return { ok: true, name, data: { ...declared, display_name: name } };
}