import { Link } from "@tanstack/react-router";
import { AlertTriangle, Lock } from "lucide-react";
import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAppInfo } from "@/components/auth/MfaParts";
import { AuthError, Field, PasswordInput, SubmitButton } from "@/components/auth/parts";
import { BreachedPasswordNote, PasswordRequirements } from "@/components/auth/PasswordPolicy";
import { Button } from "@/components/ui/button";
import { describeIds, firstInvalid, validateNewPassword } from "@/lib/authValidation";
import { passwordErrorMessage, passwordRules, UNMET_POLICY_MESSAGE } from "@/lib/passwordPolicy";

// The /reset-password page; the reset email links here with ?token=.
export function ResetPasswordPage() {
  // Read raw: the router's search parser would turn an all-digit token into a number.
  const token = new URLSearchParams(window.location.search).get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [breachedNote, setBreachedNote] = useState(false);
  const [errors, setErrors] = useState({});
  const rules = passwordRules(useAppInfo()?.password_policy, password);

  function clearError(field) {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    const next = validateNewPassword({
      password,
      confirm,
      policyMet: rules.every((rule) => rule.met),
      policyMessage: UNMET_POLICY_MESSAGE,
    });
    setErrors(next);
    const first = firstInvalid(next, ["password", "confirm"]);
    if (first) {
      document.getElementById(`reset-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const result = await base44.auth.resetPassword({ resetToken: token, newPassword: password });
      if (result?.password_breached) {
        setBreachedNote(true);
        setBusy(false);
        return;
      }
      window.location.href = "/login";
    } catch (err) {
      setError(passwordErrorMessage(err, rules, "Failed to reset password"));
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout
        icon={AlertTriangle}
        title="Invalid reset link"
        subtitle="This password reset link is missing or invalid"
        footer={
          <Link to="/forgot-password" className="font-medium text-primary hover:underline">
            Request a new link
          </Link>
        }
      >
        <p className="text-center text-sm text-foreground">The link you used appears to be incomplete. Please request a new password reset email.</p>
      </AuthLayout>
    );
  }
  if (breachedNote) {
    return (
      <AuthLayout icon={Lock} title="Password updated" subtitle="You can sign in with your new password">
        <BreachedPasswordNote />
        <Button className="h-12 w-full rounded-xl text-[15px] font-semibold tracking-wide" onClick={() => { window.location.href = "/login"; }}>
          Continue to sign in
        </Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout icon={Lock} title="New password" subtitle="Enter your new password below">
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field
          id="reset-password"
          label="New password"
          error={errors.password}
          hint={<PasswordRequirements id="reset-password-requirements" rules={rules} />}
        >
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            autoFocus
            placeholder="••••••••"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
              clearError("confirm");
            }}
            aria-invalid={Boolean(errors.password)}
            describedBy={describeIds(
              rules.length ? "reset-password-requirements" : null,
              errors.password ? "reset-password-error" : null,
            )}
            required
          />
        </Field>
        <Field id="reset-confirm" label="Confirm password" error={errors.confirm}>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              clearError("confirm");
            }}
            aria-invalid={Boolean(errors.confirm)}
            describedBy={errors.confirm ? "reset-confirm-error" : undefined}
            required
          />
        </Field>
        <SubmitButton busy={busy} busyLabel="Resetting...">
          Reset password
        </SubmitButton>
      </form>
    </AuthLayout>
  );
}