import { UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { MfaFlow } from "@/components/auth/MfaFlow";
import { MfaScreen, useAppInfo } from "@/components/auth/MfaParts";
import { BreachedPasswordNote, PasswordRequirements } from "@/components/auth/PasswordPolicy";
import { AuthError, AuthLink, EmailInput, Field, PasswordInput, SubmitButton } from "@/components/auth/parts";
import { BackToSignInOptions, SignInChoices } from "@/components/auth/SignInChoices";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Button } from "@/components/ui/button";
import { getAppParams } from "@/lib/app-params";
import { describeIds, firstInvalid, validateEmail, validateNewPassword } from "@/lib/authValidation";
import { passwordErrorMessage, passwordRules, UNMET_POLICY_MESSAGE } from "@/lib/passwordPolicy";
import { safeReturnTo } from "@/lib/authReturnTo";

// On a private app a new address becomes an access request: the proven code confirms it for the owner.
async function submitAccessRequest(confirmationToken) {
  const { appId } = getAppParams();
  if (!/^[a-f0-9]{24}$/i.test(appId)) throw new Error("Invalid app ID");
  const response = await fetch(`/api/apps/${appId}/access-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation_token: confirmationToken }),
  });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    throw new Error(detail || "Could not send your access request. Please try again.");
  }
}

const isAlreadyVerified = (err) => err?.status === 400 && /already verified/i.test(err?.message ?? "");

/**
 * The /register page: register → OTP → verifyOtp → setToken. Registration alone
 * does not sign the user in (the account is unverified), so the code step is never
 * skipped and loginViaEmailPassword is never called right after register.
 */
export function RegisterPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  // Kept once the code is spent, so a failed submit retries only the submit.
  const [confirmationToken, setConfirmationToken] = useState(null);
  const [breached, setBreached] = useState(false);
  const [errors, setErrors] = useState({});
  // "" shows the choice of sign-in method; "email" reveals the create-account form behind it.
  const [method, setMethod] = useState("");
  const appInfo = useAppInfo();
  const rules = passwordRules(appInfo?.password_policy, password);

  function clearError(field) {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  }

  function backToChoices() {
    setError("");
    setMethod("");
  }

  async function register(e) {
    e.preventDefault();
    setError("");
    const next = validateNewPassword({
      password,
      confirm,
      policyMet: rules.every((rule) => rule.met),
      policyMessage: UNMET_POLICY_MESSAGE,
    });
    const emailError = validateEmail(email);
    if (emailError) next.email = emailError;
    setErrors(next);
    const first = firstInvalid(next, ["email", "password", "confirm"]);
    if (first) {
      document.getElementById(`register-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const result = await base44.auth.register({ email, password });
      setBreached(Boolean(result?.password_breached));
      setStep("otp");
    } catch (err) {
      setError(passwordErrorMessage(err, rules, "Registration failed"));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (confirmationToken) {
        await submitAccessRequest(confirmationToken);
        setStep("access_requested");
        setBusy(false);
        return;
      }
      const result = await base44.auth.verifyOtp({ email, otpCode });
      if (result?.mfa_required) {
        setMfaChallenge(result);
        return;
      }
      if (result?.pending_approval) {
        setConfirmationToken(result.confirmation_token);
        await submitAccessRequest(result.confirmation_token);
        setStep("access_requested");
        setBusy(false);
        return;
      }
      if (result?.access_token) base44.auth.setToken(result.access_token);
      // Verified, with a breach warning the user hasn't seen yet: they read it before going on.
      if (result?.password_breached && !breached) {
        setStep("verified_with_note");
        setBusy(false);
        return;
      }
      window.location.href = returnTo;
    } catch (err) {
      // Verified server-side but the answer never arrived: the code is spent and
      // there is no token, so the only way forward is a normal sign-in.
      if (isAlreadyVerified(err)) setStep("already_verified");
      else setError(err.message || "Invalid verification code");
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    setConfirmationToken(null);
    try {
      await base44.auth.resendOtp(email);
      toast("Code sent", { description: "Check your email for the new code." });
    } catch (err) {
      if (isAlreadyVerified(err)) setStep("already_verified");
      else setError(err.message || "Failed to resend code");
    }
  }

  // The account is verified; the second sign-in step replaces the whole page and finishes signing in.
  if (mfaChallenge) return <MfaScreen><MfaFlow challenge={mfaChallenge} returnTo={returnTo} /></MfaScreen>;

  if (step === "access_requested") {
    return (
      <AuthLayout icon={UserPlus} title="Access requested" subtitle={`We'll email ${email} when the app owner approves it.`}>
        <AuthLink to="/login" returnTo={returnTo} className="block rounded-sm text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Back to sign in
        </AuthLink>
      </AuthLayout>
    );
  }

  if (step === "already_verified") {
    return (
      <AuthLayout icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
        <p className="mb-4 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{email}</span> is already verified. Sign in to continue.
        </p>
        <AuthLink to="/login" returnTo={returnTo} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Sign in
        </AuthLink>
      </AuthLayout>
    );
  }

  if (step === "verified_with_note") {
    return (
      <AuthLayout icon={UserPlus} title="Email verified" subtitle="Your account is ready">
        <BreachedPasswordNote />
        <Button className="h-12 w-full rounded-xl text-[15px] font-semibold tracking-wide" onClick={() => { window.location.href = returnTo; }}>
          Continue
        </Button>
      </AuthLayout>
    );
  }

  if (step === "otp") {
    return (
      <AuthLayout icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
        <form onSubmit={verify}>
          <p className="mb-4 text-sm text-muted-foreground">
            We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>.
          </p>
          <AuthError>{error}</AuthError>
          {breached && <BreachedPasswordNote />}
          {/* Codes read left-to-right in every language, also on an RTL page. */}
          <div dir="ltr" className="mb-6 flex justify-center">
            <InputOTP maxLength={6} value={otpCode} onChange={setOtpCode} autoFocus autoComplete="one-time-code">
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>
          <SubmitButton busy={busy} busyLabel="Verifying..." disabled={busy || otpCode.length < 6}>
            Verify
          </SubmitButton>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Didn't receive the code?{" "}
            <button type="button" onClick={resend} className="font-medium text-primary hover:underline">
              Resend
            </button>
          </p>
        </form>
      </AuthLayout>
    );
  }

  // The first screen is the choice of method: the create-account form appears only once
  // email is chosen, and its own way back returns here.
  if (method !== "email") {
    return (
      <AuthLayout icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
        <AuthError>{error}</AuthError>
        <SignInChoices
          authConfig={appInfo?.auth_config}
          returnTo={returnTo}
          onError={setError}
          onEmail={() => setMethod("email")}
        />
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <AuthLink to="/login" returnTo={returnTo}>
            Log in
          </AuthLink>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
      <BackToSignInOptions onClick={backToChoices} />
      <AuthError>{error}</AuthError>
      <form onSubmit={register} className="space-y-4" noValidate>
        <Field id="register-email" label="Email" error={errors.email}>
          <EmailInput
            id="register-email"
            autoFocus
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError("email");
            }}
            disabled={busy}
            aria-invalid={Boolean(errors.email)}
            describedBy={errors.email ? "register-email-error" : undefined}
            required
          />
        </Field>
        <Field
          id="register-password"
          label="Password"
          error={errors.password}
          hint={<PasswordRequirements id="register-password-requirements" rules={rules} />}
        >
          <PasswordInput
            id="register-password"
            autoComplete="new-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
              clearError("confirm");
            }}
            disabled={busy}
            aria-invalid={Boolean(errors.password)}
            describedBy={describeIds(
              rules.length ? "register-password-requirements" : null,
              errors.password ? "register-password-error" : null,
            )}
            required
          />
        </Field>
        <Field id="register-confirm" label="Confirm password" error={errors.confirm}>
          <PasswordInput
            id="register-confirm"
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              clearError("confirm");
            }}
            disabled={busy}
            aria-invalid={Boolean(errors.confirm)}
            describedBy={errors.confirm ? "register-confirm-error" : undefined}
            required
          />
        </Field>
        <SubmitButton busy={busy} busyLabel="Creating account...">
          Create account
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <AuthLink to="/login" returnTo={returnTo}>
          Log in
        </AuthLink>
      </p>
    </AuthLayout>
  );
}