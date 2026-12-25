import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { GoogleIcon } from "./GoogleIcon";
import { AppleIcon, FacebookIcon, MicrosoftIcon } from "./ProviderIcons";
import { signInWithProvider } from "@/lib/authMfaFlow";

// The sign-in methods the platform offers, in the order the entry screens show them.
// Each one is read from this app's own sign-in settings, so a method the app has turned
// off is shown as unavailable instead of starting a hand-off that would fail at the provider.
const PROVIDERS = [
  { id: "google", label: "Continue with Google", Icon: GoogleIcon, flag: "enable_google_login" },
  { id: "apple", label: "Continue with Apple", Icon: AppleIcon, flag: "enable_apple_login" },
  { id: "facebook", label: "Continue with Facebook", Icon: FacebookIcon, flag: "enable_facebook_login" },
  { id: "microsoft", label: "Continue with Microsoft", Icon: MicrosoftIcon, flag: "enable_microsoft_login" },
];

export function SignInChoices({ authConfig, returnTo, onError, onEmail }) {
  const [pending, setPending] = useState("");
  // Settings that failed to load keep the method offered: the server refuses one the app
  // turned off, and a screen with no provider at all would strand its users.
  const available = (flag) => (authConfig ? authConfig[flag] === true : true);

  function start(provider) {
    if (pending) return;
    onError("");
    setPending(provider);
    Promise.resolve(signInWithProvider(provider, returnTo))
      .catch((err) => onError(err.message || `Unable to continue with ${provider}`))
      .finally(() => setPending(""));
  }

  function providerButton({ id, label, Icon, flag }) {
    const enabled = available(flag);
    const noteId = `${id}-unavailable`;
    return (
      <div key={id} className="space-y-1">
        <button
          type="button"
          className="ac-choice ac-choice--quiet"
          onClick={() => start(id)}
          disabled={!enabled || Boolean(pending)}
          aria-describedby={enabled ? undefined : noteId}
        >
          {pending === id ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <Icon className="h-5 w-5" aria-hidden="true" />
          )}
          <span>{label}</span>
        </button>
        {!enabled && (
          <p id={noteId} className="ac-hint text-center text-xs">
            Not enabled for this app yet.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {providerButton(PROVIDERS[0])}
      <button
        type="button"
        className="ac-choice ac-choice--quiet"
        onClick={() => {
          onError("");
          onEmail();
        }}
        disabled={Boolean(pending)}
      >
        <Mail className="h-5 w-5" aria-hidden="true" />
        <span>Continue with email</span>
      </button>
      {PROVIDERS.slice(1).map(providerButton)}
    </div>
  );
}

// The way back from the email form to the full list of methods.
export function BackToSignInOptions({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="ac-link mb-4">
      <span aria-hidden="true">←</span> All sign-in options
    </button>
  );
}