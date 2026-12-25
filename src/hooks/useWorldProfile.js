import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/AuthContext";
import { getMyProfile, saveMyProfile } from "@/lib/world-fns";
import { withWizardName } from "@/lib/wizardName";

// The game keeps its own save in this browser. A signed-in account owns a copy of
// the identity it declares there, so a name and a look survive a new device.
const SAVE_KEY = "arcaneCircle.html.blockout.v1";
const PETS = ["flick", "mica", "dew", "loam", "iris", "sol"];
const MOUNTS = ["hart", "sail", "shell"];
const WIZARD_CODE = /^wiz1\d{7}$/;

function readSave() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SAVE_KEY) || "null");
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
}

function declared(save) {
  const name = typeof save?.acNameV1 === "string" ? save.acNameV1.trim().slice(0, 16) : "";
  if (!name) return null;
  const owned = Array.isArray(save.owned) ? save.owned : [];
  const xp = Number.isFinite(save.xp) ? Math.max(0, Math.floor(save.xp)) : 0;
  return {
    display_name: name,
    wizard_code: WIZARD_CODE.test(save.acWizardV1) ? save.acWizardV1 : "",
    pet_id: PETS.includes(save.pet) ? save.pet : "",
    mount_id: MOUNTS.includes(save.acRideV1) ? save.acRideV1 : "",
    owned_pets: owned.filter((key) => PETS.includes(key)),
    owned_mounts: (Array.isArray(save.acMountsV1) ? save.acMountsV1 : []).filter((key) => MOUNTS.includes(key)),
    level: Math.min(99, Math.max(1, 1 + Math.floor(xp / 100))),
    xp,
  };
}

const unchanged = (profile, next) =>
  Boolean(profile) &&
  ["display_name", "wizard_code", "pet_id", "mount_id", "level", "xp"].every((key) => (profile[key] ?? "") === (next[key] ?? "")) &&
  ["owned_pets", "owned_mounts"].every((key) => JSON.stringify(profile[key] || []) === JSON.stringify(next[key] || []));

// The browser save's own name follows the account, so the next claim declares the name the
// player chose instead of the one that was taken. Only this player's own save is touched.
function writeName(name) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SAVE_KEY) || "null");
    if (!raw || typeof raw !== "object") return;
    raw.acNameV1 = name;
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(raw));
  } catch {
    // A blocked write leaves the profile renamed; the game keeps its own copy.
  }
}

// Returns the account's profile, plus a conflict when the wizard's name is already claimed
// by another account, so the UI can explain it and retry instead of silently keeping no profile.
export function useWorldProfile({ onRenamed } = {}) {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const [profile, setProfile] = useState(null);
  const [conflict, setConflict] = useState(null);
  const profileRef = useRef(null);
  const load = useServerFn(getMyProfile);
  const save = useServerFn(saveMyProfile);

  const sync = useCallback(async () => {
    const next = declared(readSave());
    if (!next) return;
    if (unchanged(profileRef.current, next)) {
      setConflict(null);
      return;
    }
    const result = await save({ data: next }).catch(() => null);
    if (result?.ok) {
      profileRef.current = result.profile;
      setProfile(result.profile);
      setConflict(null);
      return;
    }
    if (result?.reason === "name_taken") {
      // A rename can finish while this claim is in flight; report the collision only while
      // the save still declares the refused name.
      const still = declared(readSave());
      if (still && still.display_name === next.display_name) setConflict({ name: next.display_name });
    }
  }, [save]);

  // Claims the save's identity under a name the player typed. The server keeps its own
  // validation and uniqueness check: a taken name comes back as a reason, never an overwrite.
  const rename = useCallback(
    async (rawName) => {
      const claim = withWizardName(declared(readSave()), rawName);
      if (!claim.ok) return claim;
      const result = await save({ data: claim.data }).catch(() => null);
      if (!result?.ok) return { ok: false, reason: result?.reason || "save_failed" };
      profileRef.current = result.profile;
      setProfile(result.profile);
      setConflict(null);
      writeName(claim.name);
      onRenamed?.(claim.name);
      return { ok: true, profile: result.profile };
    },
    [save, onRenamed]
  );

  useEffect(() => {
    if (isLoadingAuth) return;
    if (!isAuthenticated) {
      profileRef.current = null;
      setProfile(null);
      setConflict(null);
      return;
    }
    let alive = true;
    const apply = (row) => {
      if (!alive || !row) return;
      profileRef.current = row;
      setProfile(row);
    };
    // A storage event fires here when the game frame writes its save, so a wizard
    // created after sign-in is captured without a reload.
    const onStorage = (event) => {
      if (!event.key || event.key === SAVE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    load()
      .then((row) => apply(row))
      .catch(() => {})
      .finally(() => {
        if (alive) sync();
      });
    return () => {
      alive = false;
      window.removeEventListener("storage", onStorage);
    };
  }, [isAuthenticated, isLoadingAuth, load, sync, user?.id]);

  return { profile, conflict, retry: sync, rename };
}