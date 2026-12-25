import { useEffect, useRef, useState } from "react";
import { AlertTriangle, LogIn, LogOut, UserRound } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import ClaimNameCard from "@/components/ClaimNameCard";
import { cleanWizardName, WIZARD_NAME_HINT } from "@/lib/wizardName";

// Optional account control. Playing stays public: signing in only gives the wizard
// a server-owned name and look, which the shared world will require. When another
// account already holds the wizard's name, the card carries the field to choose a
// different one and claims it through the same server validation and uniqueness rule.
export default function AccountChip({ profile, conflict, onRename, showPill = true }) {
  const { user, isAuthenticated, isLoadingAuth, navigateToLogin, logout } = useAuth();
  const [open, setOpen] = useState(true);
  const [reopened, setReopened] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const reopenRef = useRef(null);

  // A new collision opens the form with an empty field: the refused name is never
  // pre-filled, so the player cannot resubmit it by accident.
  useEffect(() => {
    setOpen(true);
    setReopened(false);
    setName("");
    setError("");
    setBusy(false);
  }, [conflict?.name]);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(""), 6000);
    return () => clearTimeout(timer);
  }, [saved]);

  if (isLoadingAuth) return null;

  const label = profile?.display_name || user?.full_name || user?.email || "Wizard";

  const cancel = () => {
    setName("");
    setError("");
    setOpen(false);
    setReopened(false);
    requestAnimationFrame(() => reopenRef.current?.focus());
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!cleanWizardName(trimmed)) {
      setError(WIZARD_NAME_HINT);
      return;
    }
    if (conflict?.name && trimmed.toLowerCase() === conflict.name.toLowerCase()) {
      setError("That name is already claimed. Try another.");
      return;
    }
    setBusy(true);
    setError("");
    const result = await Promise.resolve(onRename?.(trimmed)).catch(() => null);
    setBusy(false);
    if (result?.ok) {
      setSaved(result.profile?.display_name || trimmed);
      return;
    }
    setError(
      result?.reason === "name_taken"
        ? "That name is already claimed. Try another."
        : "Couldn't save that name. Try again."
    );
  };

  return (
    <div className="pointer-events-none ac-account-chip flex flex-col items-start gap-1.5">
      {!showPill ? null : isAuthenticated ? (
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#f3ce89]/35 bg-[#0b132b]/85 px-2.5 py-1.5 text-xs text-[#fff0c9] shadow-lg backdrop-blur-md">
          <UserRound className="h-3.5 w-3.5 shrink-0 text-[#f3ce89]" />
          <span className="max-w-[9rem] truncate">{label}</span>
          <button
            type="button"
            onClick={() => logout()}
            aria-label="Sign out"
            title="Sign out"
            className="rounded p-1 text-[#fff0c9]/70 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={navigateToLogin}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#f3ce89]/35 bg-[#0b132b]/85 px-3 py-1.5 text-xs font-medium text-[#fff0c9] shadow-lg backdrop-blur-md hover:border-[#f3ce89]/70"
        >
          <LogIn className="h-3.5 w-3.5 text-[#f3ce89]" />
          <span>Sign in</span>
        </button>
      )}

      {conflict ? (
        open ? (
          <ClaimNameCard
            takenName={conflict.name}
            name={name}
            error={error}
            busy={busy}
            focusOnMount={reopened}
            onName={(value) => {
              setName(value);
              if (error) setError("");
            }}
            onSubmit={submit}
            onCancel={cancel}
          />
        ) : (
          <button
            ref={reopenRef}
            type="button"
            onClick={() => {
              setReopened(true);
              setOpen(true);
            }}
            className="pointer-events-auto flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#ff9984]/50 bg-[#0b132b]/95 px-2.5 text-xs font-medium text-[#ff9984] shadow-lg backdrop-blur-md hover:border-[#ff9984]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86f6ff]"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Name taken. Choose another
          </button>
        )
      ) : null}

      {saved ? (
        <p
          role="status"
          className="pointer-events-none rounded-full border border-[#86f6ff]/40 bg-[#0b132b]/90 px-2.5 py-1 text-xs text-[#86f6ff] shadow-lg backdrop-blur-md"
        >
          Wizard name saved: <span className="font-mono text-[#fff0c9]">{saved}</span>
        </p>
      ) : null}
    </div>
  );
}