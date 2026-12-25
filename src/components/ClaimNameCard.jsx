import { useEffect, useRef } from "react";
import { WIZARD_NAME_HINT } from "@/lib/wizardName";

// The collision card. It carries the field, so the player chooses a different wizard name
// right where the collision is reported instead of hunting for the game's own studio.
// Presentational: AccountChip owns the state and the claim.
export default function ClaimNameCard({ takenName, name, error, busy, focusOnMount, onName, onSubmit, onCancel }) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  return (
    <div className="pointer-events-auto w-[min(17.5rem,calc(100vw-1.5rem))] rounded-xl border border-[#ff9984]/40 bg-[#0b132b]/95 p-3 text-[11px] leading-relaxed text-[#fff0c9] shadow-2xl backdrop-blur-md">
      <p className="font-medium text-[#ff9984]">Wizard name already claimed</p>
      <p role="alert" className="mt-1 text-[#fff0c9]/80">
        Another account already uses <span className="font-mono text-[#f3ce89]">{takenName}</span>. Choose a different
        name for this account.
      </p>
      <form
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        noValidate
        className="mt-2"
      >
        <label htmlFor="ac-wizard-name" className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f3ce89]">
          New wizard name
        </label>
        <input
          id="ac-wizard-name"
          name="wizardName"
          ref={inputRef}
          value={name}
          onChange={(event) => onName(event.target.value)}
          maxLength={16}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="done"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "ac-wizard-name-error" : "ac-wizard-name-hint"}
          placeholder="Willow"
          className="mt-1 h-11 w-full rounded-lg border border-[#f3ce89]/35 bg-[#0e1830] px-2 text-[16px] text-[#fff0c9] outline-none placeholder:text-[#fff0c9]/35 focus-visible:border-[#86f6ff] focus-visible:ring-2 focus-visible:ring-[#86f6ff]/70"
        />
        {error ? (
          <p id="ac-wizard-name-error" role="alert" className="mt-1 text-[#ff9984]">
            {error}
          </p>
        ) : (
          <p id="ac-wizard-name-hint" className="mt-1 text-[#fff0c9]/55">
            {WIZARD_NAME_HINT}
          </p>
        )}
        <div className="mt-2 flex gap-1.5">
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="h-11 flex-1 rounded-lg bg-[#f3ce89] px-2 text-[13px] font-semibold text-[#172238] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86f6ff] disabled:opacity-60"
          >
            {busy ? "Saving..." : "Save name"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-11 rounded-lg border border-[#f3ce89]/35 px-3 text-[13px] font-medium text-[#fff0c9]/85 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86f6ff] disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}