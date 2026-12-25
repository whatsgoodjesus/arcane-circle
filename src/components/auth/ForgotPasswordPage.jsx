import { ArrowLeft, Mail } from "lucide-react";
import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthLink, EmailInput, Field, SubmitButton } from "@/components/auth/parts";
import { validateLogin } from "@/lib/authValidation";
import { safeReturnTo } from "@/lib/authReturnTo";

// The /forgot-password page. Always ends in the generic "if an account exists"
// message: the API does not reveal whether the email is registered, and neither should the UI.
export function ForgotPasswordPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState({});

  async function submit(e) {
    e.preventDefault();
    const next = validateLogin({ email, mode: "code" });
    setErrors(next);
    if (next.email) {
      document.getElementById("forgot-email")?.focus();
      return;
    }
    setBusy(true);
    try {
      await base44.auth.resetPasswordRequest(email);
    } catch {
      // Same outcome either way.
    } finally {
      setBusy(false);
      setSent(true);
    }
  }

  return (
    <AuthLayout icon={Mail} title="Reset password" subtitle="We'll send you a link to reset it">
      {sent ? (
        <div className="rounded-xl border border-border bg-secondary px-4 py-4 text-center text-sm leading-relaxed text-secondary-foreground">
          If an account exists with that email, you'll receive a password reset link shortly.
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field id="forgot-email" label="Email address" error={errors.email}>
            <EmailInput
              id="forgot-email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors({});
              }}
              aria-invalid={Boolean(errors.email)}
              describedBy={errors.email ? "forgot-email-error" : undefined}
              required
            />
          </Field>
          <SubmitButton busy={busy} busyLabel="Sending...">
            Send reset link
          </SubmitButton>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <AuthLink to="/login" returnTo={returnTo}>
          <ArrowLeft className="mr-1 inline h-3 w-3" aria-hidden="true" />
          Back to log in
        </AuthLink>
      </p>
    </AuthLayout>
  );
}