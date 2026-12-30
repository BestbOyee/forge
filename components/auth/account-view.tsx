"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogIn, LogOut, Play, ShieldCheck, UserPlus, UserRound } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import {
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signUpWithEmail,
  updatePassword,
} from "@/lib/auth/actions";
import {
  MIN_PASSWORD_LENGTH,
  validateEmail,
  validateNewPassword,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth/validation";
import { DEMO_PROJECT_ID } from "@/lib/demo/config";
import { cn } from "@/lib/utils/format";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";
import { GuestImportCard } from "./guest-import-card";

type Mode = "signin" | "signup" | "reset" | "new-password" | "demo";

function parseMode(value: string | null): Mode {
  if (value === "signup" || value === "reset" || value === "new-password" || value === "demo") {
    return value;
  }
  return "signin";
}

export function AccountView() {
  const searchParams = useSearchParams();
  const paramMode = searchParams.get("mode");
  const linkError = searchParams.get("linkError") === "1";
  return (
    <AccountViewContent
      key={paramMode ?? "signin"}
      paramMode={paramMode}
      linkError={linkError}
    />
  );
}

function AccountViewContent({
  paramMode,
  linkError,
}: {
  paramMode: string | null;
  linkError: boolean;
}) {
  const router = useRouter();
  const { ready, configured, mode: authMode, user, notice, signOut } = useAuth();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<Mode>(() => parseMode(paramMode));
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  function selectMode(next: Mode) {
    setMode(next);
    router.replace(`/account?mode=${next}`, { scroll: false });
  }

  function goToProjects() {
    router.replace("/projects");
    router.refresh();
  }

  function goToDemoProject() {
    router.replace(`/projects/${DEMO_PROJECT_ID}`);
    router.refresh();
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    const result = await signOut();
    setSigningOut(false);
    if (result.error) {
      setSignOutError(result.error);
      return;
    }
    goToProjects();
  }

  if (!hydrated || !ready) {
    return (
      <div className="mx-auto max-w-3xl animate-pulse space-y-4" aria-hidden>
        <div className="h-16 rounded bg-surface-raised" />
        <div className="h-72 rounded-md border border-line bg-surface" />
      </div>
    );
  }

  if (authMode === "demo") {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Account"
          description="Public demo workspace. Use the DEMO bar to reset or exit."
        />
        <Card>
          <CardHeader>
            <div>
              <SectionLabel className="text-warn">DEMO session</SectionLabel>
              <CardTitle as="h2" className="mt-1 text-base">
                Demo workspace active
              </CardTitle>
              <CardDescription>
                You are using the public DEMO account (DEMO / DEMO). No registration is needed.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm leading-relaxed text-ink-muted">
              Demo projects are saved in an isolated workspace in this browser. They never change
              guest projects or registered users&apos; cloud projects. Account settings are hidden
              in demo mode.
            </p>
            <p className="text-xs leading-relaxed text-ink-faint">
              Use the DEMO bar above to open the example project, reset the demo, or exit at any
              time. Guest and Create account remain available after you exit.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const showSignedIn = authMode === "registered" && Boolean(user) && mode !== "new-password" && mode !== "demo";

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Account"
        description="Continue as a guest, try the public demo, or sign in to save projects to your account."
      />

      {!configured ? (
        <Alert tone="warn" title="Accounts are not configured" className="mb-5">
          Sign-in is not set up on this server yet. Guest mode works and projects stay in this
          browser.
        </Alert>
      ) : null}

      {notice ? (
        <Alert tone="warn" className="mb-5" role="status">
          {notice}
        </Alert>
      ) : null}

      {linkError ? (
        <Alert tone="danger" className="mb-5" role="alert">
          This sign-in or reset link is invalid or has expired. Request a new link and try again.
        </Alert>
      ) : null}

      {showSignedIn && user ? (
        <>
          <Card className="mb-5">
            <CardHeader>
              <div>
                <SectionLabel className="text-accent">Registered account</SectionLabel>
                <CardTitle as="h2" className="mt-1 text-base">
                  Signed in
                </CardTitle>
                <CardDescription className="break-all">{user.email || "Your account"}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-relaxed text-ink-muted">
                Projects are saved to your account and available when you sign in on any device.
              </p>
              {signOutError ? (
                <Alert tone="danger" role="alert">
                  {signOutError}
                </Alert>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Link href="/projects" className={buttonClasses({ variant: "primary" })}>
                  Go to My Projects
                </Link>
                <Button
                  variant="secondary"
                  loading={signingOut}
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                  Sign out
                </Button>
              </div>
            </CardContent>
          </Card>
          <GuestImportCard />
        </>
      ) : (
        <>
          {!user || mode === "demo" ? (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div
                className="inline-flex flex-wrap gap-0.5 rounded-md border border-line bg-surface-subtle p-1"
                role="group"
                aria-label="Account options"
              >
                {(
                  [
                    { id: "signin", label: "Sign in", icon: LogIn },
                    { id: "signup", label: "Create account", icon: UserPlus },
                    { id: "demo", label: "Demo account", icon: Play },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = mode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectMode(id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                        active
                          ? "border-line bg-surface-raised text-ink"
                          : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
                      )}
                    >
                      <Icon
                        className={cn("h-3.5 w-3.5", active ? "text-accent" : "text-ink-faint")}
                        aria-hidden
                      />
                      {label}
                    </button>
                  );
                })}
              </div>
              <Link
                href="/dashboard"
                className={buttonClasses({ variant: "ghost", size: "sm" })}
              >
                <UserRound className="h-3.5 w-3.5" aria-hidden />
                Continue as guest
              </Link>
            </div>
          ) : null}

          {mode === "signin" ? (
            <SignInForm onSignedIn={goToProjects} onForgotPassword={() => selectMode("reset")} />
          ) : null}
          {mode === "signup" ? (
            <SignUpForm onSignedIn={goToProjects} onSwitchToSignIn={() => selectMode("signin")} />
          ) : null}
          {mode === "reset" ? (
            <ResetRequestForm onBack={() => selectMode("signin")} />
          ) : null}
          {mode === "new-password" ? (
            <NewPasswordForm
              onGoToProjects={goToProjects}
              onRequestReset={() => selectMode("reset")}
            />
          ) : null}
          {mode === "demo" ? <DemoSignInForm onEntered={goToDemoProject} /> : null}

          {!user && mode !== "new-password" ? (
            <Card className="mt-5">
              <CardHeader>
                <div>
                  <SectionLabel className="text-accent">Guest mode</SectionLabel>
                  <CardTitle as="h2" className="mt-1">
                    No account needed
                  </CardTitle>
                  <CardDescription>
                    Guest projects are saved in this browser only and do not sync to other devices.
                    Create an account at any time and choose whether to import your guest projects.
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}

function DemoSignInForm({ onEntered }: { onEntered: () => void }) {
  const { enterDemo } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const nextErrors: Record<string, string> = {};
    if (!username.trim()) nextErrors.username = "Enter the demo username.";
    if (!password) nextErrors.password = "Enter the demo password.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setBusy(true);
    const result = await enterDemo(username, password);
    setBusy(false);
    if (result.error) {
      setFormError(result.error);
      return;
    }
    setPassword("");
    onEntered();
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <SectionLabel className="text-warn">Public demo</SectionLabel>
          <CardTitle as="h2" className="mt-1">
            Demo account
          </CardTitle>
          <CardDescription>
            Enter the prepared demo workspace without registering. Demo activity stays isolated
            from guest and registered projects.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert tone="info" title="Demo credentials">
          Username: <strong>DEMO</strong> · Password: <strong>DEMO</strong>. This is a public
          demo account. Do not store private data in it.
        </Alert>
        {formError ? (
          <Alert tone="danger" role="alert">
            {formError}
          </Alert>
        ) : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Field label="Username" htmlFor="demo-username" error={errors.username}>
            <Input
              id="demo-username"
              name="demo-username"
              type="text"
              autoComplete="username"
              placeholder="DEMO"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              aria-invalid={errors.username ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Field label="Password" htmlFor="demo-password" error={errors.password}>
            <Input
              id="demo-password"
              name="demo-password"
              type="password"
              autoComplete="current-password"
              placeholder="DEMO"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={errors.password ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Button type="submit" loading={busy}>
            <Play className="h-4 w-4" aria-hidden />
            Enter demo workspace
          </Button>
        </form>
        <p className="text-xs leading-relaxed text-ink-faint">
          The demo includes a prepared rover project with a roadmap, build tasks, measurements,
          and test evidence. Use the DEMO bar after sign-in to reset or exit at any time.
        </p>
      </CardContent>
    </Card>
  );
}

function SignInForm({
  onSignedIn,
  onForgotPassword,
}: {
  onSignedIn: () => void;
  onForgotPassword: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setResendMessage(null);
    setResendError(null);
    const nextErrors = validateSignInInput(email, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setBusy(true);
    const result = await signInWithEmail(email, password);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error);
      if (result.needsVerification && result.email) setUnverifiedEmail(result.email);
      return;
    }
    setUnverifiedEmail(null);
    onSignedIn();
  }

  async function handleResend() {
    if (!unverifiedEmail) return;
    setResending(true);
    setResendError(null);
    setResendMessage(null);
    const result = await resendVerificationEmail(unverifiedEmail);
    setResending(false);
    if (!result.ok) {
      setResendError(result.error);
    } else {
      setResendMessage(result.message ?? "Verification email sent. Check your inbox.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle as="h2">Sign in</CardTitle>
          <CardDescription>Use the email and password for your FORGE account.</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError ? (
            <Alert tone="danger" role="alert">
              {formError}
            </Alert>
          ) : null}
          {unverifiedEmail ? (
            <div className="space-y-2">
              <Button
                variant="secondary"
                size="sm"
                loading={resending}
                onClick={() => void handleResend()}
              >
                Resend verification email
              </Button>
              {resendMessage ? (
                <p role="status" className="text-xs leading-relaxed text-ink-muted">
                  {resendMessage}
                </p>
              ) : null}
              {resendError ? (
                <p role="alert" className="text-xs leading-relaxed text-danger">
                  {resendError}
                </p>
              ) : null}
            </div>
          ) : null}
          <Field label="Email" htmlFor="signin-email" error={errors.email}>
            <Input
              id="signin-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={errors.email ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Field label="Password" htmlFor="signin-password" error={errors.password}>
            <Input
              id="signin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={errors.password ? true : undefined}
              disabled={busy}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" loading={busy}>
              <LogIn className="h-4 w-4" aria-hidden />
              Sign in
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onForgotPassword}>
              Forgot password?
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function SignUpForm({
  onSignedIn,
  onSwitchToSignIn,
}: {
  onSignedIn: () => void;
  onSwitchToSignIn: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setResendMessage(null);
    setResendError(null);
    const nextErrors = validateSignUpInput(email, password, confirmPassword);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setBusy(true);
    const result = await signUpWithEmail(email, password);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    if (result.needsVerification) {
      setVerificationEmail(email.trim());
      setVerificationMessage(
        result.message ??
          "Check your email for a verification link. Verify your address, then sign in to your account.",
      );
      return;
    }
    onSignedIn();
  }

  async function handleResend() {
    if (!verificationEmail) return;
    setResending(true);
    setResendError(null);
    setResendMessage(null);
    const result = await resendVerificationEmail(verificationEmail);
    setResending(false);
    if (!result.ok) setResendError(result.error);
    else setResendMessage(result.message ?? "Verification email sent. Check your inbox.");
  }

  if (verificationEmail) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle as="h2">Verify your email</CardTitle>
            <CardDescription className="break-all">{verificationEmail}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert tone="ok" role="status">
            {verificationMessage}
          </Alert>
          <p className="text-sm leading-relaxed text-ink-muted">
            After you verify, sign in. Your guest projects in this browser can then be imported into
            your account.
          </p>
          {resendMessage ? (
            <p role="status" className="text-xs leading-relaxed text-ink-muted">
              {resendMessage}
            </p>
          ) : null}
          {resendError ? (
            <p role="alert" className="text-xs leading-relaxed text-danger">
              {resendError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={resending} onClick={() => void handleResend()}>
              Resend verification email
            </Button>
            <Button variant="ghost" onClick={onSwitchToSignIn}>
              Go to sign in
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle as="h2">Create account</CardTitle>
          <CardDescription>
            Use an email and password. Your guest projects can be imported after you confirm.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError ? (
            <Alert tone="danger" role="alert">
              {formError}
            </Alert>
          ) : null}
          <Field label="Email" htmlFor="signup-email" error={errors.email}>
            <Input
              id="signup-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={errors.email ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="signup-password"
            error={errors.password}
            hint={`Use at least ${MIN_PASSWORD_LENGTH} characters.`}
          >
            <Input
              id="signup-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={errors.password ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Field
            label="Confirm password"
            htmlFor="signup-confirm-password"
            error={errors.confirmPassword}
          >
            <Input
              id="signup-confirm-password"
              name="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              aria-invalid={errors.confirmPassword ? true : undefined}
              disabled={busy}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy}>
              <UserPlus className="h-4 w-4" aria-hidden />
              Create account
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onSwitchToSignIn}>
              Already have an account? Sign in
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ResetRequestForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setMessage(null);
    const emailError = validateEmail(email);
    setError(emailError ?? "");
    if (emailError) return;
    setBusy(true);
    const result = await requestPasswordReset(email);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setMessage(
      result.message ?? "If an account exists for that email, a password reset link is on its way.",
    );
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle as="h2">Reset password</CardTitle>
          <CardDescription>
            Enter your account email. FORGE will send a link to choose a new password.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError ? (
            <Alert tone="danger" role="alert">
              {formError}
            </Alert>
          ) : null}
          {message ? (
            <Alert tone="ok" role="status">
              {message}
            </Alert>
          ) : null}
          <Field label="Email" htmlFor="reset-email" error={error}>
            <Input
              id="reset-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={error ? true : undefined}
              disabled={busy}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy}>
              Send reset link
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onBack}>
              Back to sign in
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function NewPasswordForm({
  onGoToProjects,
  onRequestReset,
}: {
  onGoToProjects: () => void;
  onRequestReset: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setMessage(null);
    const nextErrors = validateNewPassword(password, confirmPassword);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setBusy(true);
    const result = await updatePassword(password);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setMessage(result.message ?? "Your password has been updated.");
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle as="h2">Choose a new password</CardTitle>
          <CardDescription>Use at least {MIN_PASSWORD_LENGTH} characters.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {message ? (
          <Alert tone="ok" role="status" title="Password updated">
            {message}
          </Alert>
        ) : null}
        {formError ? (
          <Alert tone="danger" role="alert">
            {formError}
          </Alert>
        ) : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Field label="New password" htmlFor="new-password" error={errors.password}>
            <Input
              id="new-password"
              name="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={errors.password ? true : undefined}
              disabled={busy}
            />
          </Field>
          <Field
            label="Confirm new password"
            htmlFor="new-confirm-password"
            error={errors.confirmPassword}
          >
            <Input
              id="new-confirm-password"
              name="confirm-new-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              aria-invalid={errors.confirmPassword ? true : undefined}
              disabled={busy}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy}>
              <ShieldCheck className="h-4 w-4" aria-hidden />
              Update password
            </Button>
            {message ? (
              <Button type="button" variant="secondary" onClick={onGoToProjects}>
                Go to My Projects
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={onRequestReset}>
                Request a new reset link
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
