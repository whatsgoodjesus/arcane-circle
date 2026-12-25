import { Loader2, LogIn, Mail } from "lucide-react";
import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { GameBackdrop } from "@/components/auth/GameBackdrop";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, EmailInput, Field, PasswordInput, SubmitButton } from "@/components/auth/parts";
import { BackToSignInOptions, SignInChoices } from "@/components/auth/SignInChoices";
import { Button } from "@/components/ui/button";
import { MfaFlow } from "@/components/auth/MfaFlow";
import { CodeField, MfaScreen, useAppInfo, useCooldown } from "@/components/auth/MfaParts";
import { getAppParams } from "@/lib/app-params";
import { validateLogin } from "@/lib/authValidation";
import { loginWithMfa } from "@/lib/authMfa";
import { safeReturnTo } from "@/lib/authReturnTo";

// The server holds each new code to an address for a minute, doubling per send, up to the code's 10 minutes.
const FIRST_RESEND_SECONDS = 60;
const INVALID_CODE = "That code didn't work. Check it, or get a new one.";

// Sign-in with a one-time email code, and the access request a private app asks for: no SDK method covers them.
async function post(path, body) {
  const { appId } = getAppParams();
  if (!/^[a-f0-9]{24}$/i.test(appId)) throw new Error("Invalid app ID");
  const response = await fetch(`/api/apps/${appId}/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error?.message || result.detail || "Something went wrong. Try again.");
    error.status = response.status;
    throw error;
  }
  return result;
}

// The /login page. ?returnTo= (or the platform's ?from_url=) is where the visitor
// goes after signing in — the login gate and the MCP consent page send people here with it.
export function LoginPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [step, setStep] = useState("form");
  // With email codes on, the page asks for an email and sends a code; the password form is a fallback.
  const [usePassword, setUsePassword] = useState(false);
  // "" shows the choice of sign-in method; "email" reveals the email form behind it.
  const [method, setMethod] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState({});
  const [cooldown, setCooldown] = useCooldown();
  const sendsTo = useRef({});
  // Kept once the code is spent, so a failed access request retries only the request.
  const [confirmationToken, setConfirmationToken] = useState(null);
  const appInfo = useAppInfo();
  const authConfig = appInfo?.auth_config;
  // Offered when the app has email-code sign-in on, or when its settings failed to load: the server
  // refuses a method the app turned off, and a page with no way to ask for a code would strand its users.
  const emailCodeEnabled = authConfig ? authConfig.enable_email_code_login : true;
  // With passwords off, the code flow is the only sign-up: no password links.
  const passwordEnabled = authConfig ? authConfig.enable_username_password : true;

  function clearError(field) {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  }

  async function submit(e) {
    e.preventDefault();
    const next = validateLogin({ email, password, mode: "password" });
    setErrors(next);
    if (next.email || next.password) {
      document.getElementById(next.email ? "login-email" : "login-password")?.focus();
      return;
    }
    setError("");
    setBusy(true);
    try {
      const result = await loginWithMfa(email, password);
      if (result.mfa_required) {
        setMfaChallenge(result);
        return;
      }
      // A hard redirect: the app re-initializes with the new session.
      window.location.href = returnTo;
    } catch (err) {
      setError(err.message || "Invalid email or password");
      setBusy(false);
    }
  }

  async function sendCode(e) {
    e?.preventDefault();
    const next = validateLogin({ email, mode: "code" });
    setErrors(next);
    if (next.email) {
      document.getElementById("login-email")?.focus();
      return;
    }
    setError("");
    setSending(true);
    try {
      await post("auth/email-codes", { email });
      setConfirmationToken(null);
      setCode("");
      setStep("code");
      const sends = sendsTo.current[email] || 0;
      sendsTo.current[email] = sends + 1;
      setCooldown(Math.min(FIRST_RESEND_SECONDS * 2 ** sends, 600));
    } catch (err) {
      setError(err.message || "We couldn't send the code. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function verifyCode(value = code) {
    if (busy || value.length < 6) return;
    setError("");
    setBusy(true);
    try {
      let token = confirmationToken;
      if (!token) {
        const result = await post("auth/email-codes/verifications", { email, code: value }).catch((err) => {
          throw err.status === 400 ? new Error(INVALID_CODE) : err;
        });
        if (result.mfa_required) {
          setMfaChallenge(result);
          return;
        }
        if (!result.pending_approval) {
          base44.auth.setToken(result.access_token);
          window.location.href = returnTo;
          return;
        }
        token = result.confirmation_token;
        setConfirmationToken(token);
      }
      await post("access-requests", { confirmation_token: token });
      setStep("access_requested");
      setBusy(false);
    } catch (err) {
      setError(err.message || "Invalid or expired code");
      setBusy(false);
    }
  }

  function backToLogin() {
    setError("");
    setStep("form");
  }

  function backToChoices() {
    setError("");
    setMethod("");
  }

  // Until the settings arrive, no form: the wrong one would flash first.
  if (!appInfo) {
    return (
      <div className="arcane-auth relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-background">
        <GameBackdrop />
        <Loader2 className="relative z-10 h-6 w-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );
  }

  // The second sign-in step (authenticator app or text message) replaces the whole page.
  if (mfaChallenge) return <MfaScreen><MfaFlow challenge={mfaChallenge} returnTo={returnTo} /></MfaScreen>;

  if (step === "access_requested") {
    return (
      <AuthLayout icon={Mail} title="Access requested" subtitle={`We'll email ${email} when the app owner approves it.`}>
        <button
          type="button"
          onClick={backToLogin}
          className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-secondary text-sm font-medium text-secondary-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back to sign in
        </button>
      </AuthLayout>
    );
  }

  if (step === "code") {
    return (
      <AuthLayout icon={Mail} title="Check your email" subtitle={`Enter the 6-digit code we sent to ${email}.`}>
        <AuthError>{error}</AuthError>
        <div className="space-y-4 session-record-block">
          <CodeField id="login-code" value={code} onChange={setCode} onComplete={verifyCode} />
          <Button className="h-12 w-full rounded-xl text-[15px] font-semibold tracking-wide" disabled={busy || code.length < 6} onClick={() => verifyCode()}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {busy ? "Signing in..." : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Didn't get the code?{" "}
            {cooldown > 0 ? (
              <span>Send a new code in {cooldown}s</span>
            ) : (
              <button type="button" disabled={sending} onClick={sendCode} className="font-semibold text-foreground hover:underline disabled:opacity-50">
                Send a new code
              </button>
            )}
          </p>
          <button type="button" onClick={backToLogin} className="block w-full rounded-lg py-2 text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Use a different email
          </button>
          {passwordEnabled && (
            <button type="button" onClick={() => { backToLogin(); setUsePassword(true); }} className="block w-full rounded-lg py-2 text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Sign in with a password
            </button>
          )}
        </div>
      </AuthLayout>
    );
  }

  // The first screen is the choice of method: the email form appears only once email is
  // chosen, and its own way back returns here.
  if (method !== "email") {
    return (
      <AuthLayout icon={LogIn} title="Welcome" subtitle="Sign in or create your account">
        <AuthError>{error}</AuthError>
        <SignInChoices
          authConfig={authConfig}
          returnTo={returnTo}
          onError={setError}
          onEmail={() => setMethod("email")}
        />
        {passwordEnabled && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don't have an account?{" "}
            <AuthLink to="/register" returnTo={returnTo}>
              Create one
            </AuthLink>
          </p>
        )}
      </AuthLayout>
    );
  }

  if (emailCodeEnabled && !usePassword) {
    return (
      <AuthLayout icon={LogIn} title="Welcome" subtitle="Sign in or create your account">
        <BackToSignInOptions onClick={backToChoices} />
        <AuthError>{error}</AuthError>
        <form onSubmit={sendCode} className="space-y-4" noValidate>
          <Field id="login-email" label="Email" error={errors.email}>
            <EmailInput
              id="login-email"
              autoComplete="username email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearError("email");
              }}
              aria-invalid={Boolean(errors.email)}
              describedBy={errors.email ? "login-email-error" : undefined}
              required
            />
          </Field>
          <SubmitButton busy={sending} busyLabel="Sending...">
            Continue
          </SubmitButton>
          <p className="text-center text-sm text-muted-foreground">
            We'll email you a 6-digit code to sign in or create your account. No password needed.
          </p>
          {passwordEnabled && (
            <button type="button" onClick={() => { setError(""); setUsePassword(true); }} className="block w-full rounded-lg py-2 text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Sign in with a password
            </button>
          )}
        </form>
        {passwordEnabled && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don't have an account?{" "}
            <AuthLink to="/register" returnTo={returnTo}>
              Create one
            </AuthLink>
          </p>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={LogIn} title="Welcome back" subtitle="Log in to your account">
      <BackToSignInOptions onClick={backToChoices} />
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="login-email" label="Email" error={errors.email}>
          <EmailInput
            id="login-email"
            autoFocus
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError("email");
            }}
            aria-invalid={Boolean(errors.email)}
            describedBy={errors.email ? "login-email-error" : undefined}
            required
          />
        </Field>
        <Field
          id="login-password"
          label="Password"
          error={errors.password}
          aside={
            <AuthLink to="/forgot-password" returnTo={returnTo} className="ac-link">
              Forgot password?
            </AuthLink>
          }
        >
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
            }}
            aria-invalid={Boolean(errors.password)}
            describedBy={errors.password ? "login-password-error" : undefined}
            required
          />
        </Field>
        <SubmitButton busy={busy} busyLabel="Logging in...">
          Log in
        </SubmitButton>
        {emailCodeEnabled && (
          <button type="button" onClick={() => { setError(""); setUsePassword(false); }} className="block w-full rounded-lg py-2 text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Email me a sign-in code instead
          </button>
        )}
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Don't have an account?{" "}
        <AuthLink to="/register" returnTo={returnTo}>
          Create one
        </AuthLink>
      </p>
    </AuthLayout>
  );
}