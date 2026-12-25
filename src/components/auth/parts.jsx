import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { GoogleIcon } from "./GoogleIcon";
import { GameIcon } from "./GameIcons";
import { signInWithProvider } from "@/lib/authMfaFlow";
import { returnToSearch } from "@/lib/authReturnTo";

// The game's own controls, reused by every entry screen: a gold ruled label, a night-blue
// field with the game's focus ring, a serif choice button and a quiet link. Same props and
// same behaviour as before; only the surface changed.

export function AuthError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" className="ac-notice">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

// A labelled control. The label stays tied to its input, and whatever hint or error
// the input points at is announced through aria-describedby on the input itself.
export function Field({ id, label, aside, hint, error, children }) {
  return (
    <div className="ac-field">
      <div className="ac-field__head">
        <label htmlFor={id} className="ac-label">
          {label}
        </label>
        {aside}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="ac-error">
          {error}
        </p>
      ) : null}
      {hint}
    </div>
  );
}

export function EmailInput({ id, autoComplete = "email", describedBy, ...props }) {
  return (
    <div className="ac-inputwrap">
      <Mail className="ac-icon" aria-hidden="true" />
      <input
        {...props}
        id={id}
        type="email"
        autoComplete={autoComplete}
        aria-describedby={describedBy}
        className="ac-input ac-input--icon"
      />
    </div>
  );
}

// A password field with a real reveal toggle: checking a long passphrase on a phone is
// the difference between a sign-up that completes and one that is abandoned.
export function PasswordInput({ id, describedBy, ...props }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="ac-inputwrap">
      <Lock className="ac-icon" aria-hidden="true" />
      <input
        {...props}
        id={id}
        type={revealed ? "text" : "password"}
        aria-describedby={describedBy}
        className="ac-input ac-input--icon ac-input--action"
      />
      <button
        type="button"
        onClick={() => setRevealed((value) => !value)}
        aria-label={revealed ? "Hide password" : "Show password"}
        aria-pressed={revealed}
        className="ac-reveal"
      >
        {revealed ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function SubmitButton({ busy, busyLabel, children, ...props }) {
  return (
    <button type="submit" className="ac-choice ac-choice--primary" disabled={busy} {...props}>
      {busy ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{busyLabel}</span>
          <em aria-hidden="true" />
        </>
      ) : (
        <>
          <GameIcon name="compass" />
          <span>{children}</span>
          <em aria-hidden="true">›</em>
        </>
      )}
    </button>
  );
}

export function GoogleButton({ returnTo, onError }) {
  return (
    <button
      type="button"
      className="ac-choice ac-choice--quiet"
      onClick={() => signInWithProvider("google", returnTo).catch((err) => onError(err.message || "Unable to sign in with Google"))}
    >
      <GoogleIcon className="h-5 w-5" />
      <span>Continue with Google</span>
    </button>
  );
}

export function OrDivider() {
  return (
    <div className="ac-divider" aria-hidden="true">
      <span>or</span>
    </div>
  );
}

// A link between auth screens that carries the way back (?returnTo=) along.
export function AuthLink({ to, returnTo, className = "", children }) {
  return (
    <Link to={to} search={returnToSearch(returnTo)} className={`ac-link ${className}`.trim()}>
      {children}
    </Link>
  );
}