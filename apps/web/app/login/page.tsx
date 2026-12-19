"use client";

import { KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  getDashboardPathForRoles,
  useAuth,
} from "@/src/context/AuthContext";

export default function LoginPage() {
  const {
    isAuthenticated,
    isLoading,
    roles,
    login,
    signup,
    confirmSignup,
    resendSignupCode,
  } = useAuth();
  const router = useRouter();
  const region = process.env.NEXT_PUBLIC_AWS_REGION || "ap-southeast-2";

  const [mode, setMode] = useState<"login" | "signup" | "verify">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      const target = getDashboardPathForRoles(roles);
      if (target !== "/login") {
        router.replace(target);
      }
    }
  }, [isAuthenticated, isLoading, roles, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const userRoles = await login(email, password);
        const target = getDashboardPathForRoles(userRoles);
        if (target === "/login") {
          setError(
            "Signed in, but your Cognito user is not assigned to ADMIN, VOLUNTEER, or SHELTER_MANAGER."
          );
          return;
        }
        router.replace(target);
      } else if (mode === "signup") {
        await signup(email, password);
        setVerificationCode("");
        setNotice(
          `Verification code sent to ${email.trim()}. Enter the 6-digit code below.`
        );
        setMode("verify");
      } else {
        await confirmSignup(email, verificationCode);
        setVerificationCode("");
        setNotice(
          "Email verified! Your account has been added to the VOLUNTEER group. Sign in below."
        );
        setMode("login");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication request failed"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      await resendSignupCode(email);
      setNotice(`A new verification code was sent to ${email.trim()}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to resend verification code"
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="min-h-screen w-full bg-surface winter-grid flex flex-col items-center justify-center p-gutter-xl">
      {/* Centered Glass-Elevated Login Card (Stitch Design) */}
      <section className="w-full max-w-md bg-surface-elevated/90 backdrop-blur-md border border-outline rounded-lg p-gutter-xl shadow-[0_1px_2px_rgba(0,0,0,0.25),0_20px_48px_-16px_rgba(0,0,0,0.45)] flex flex-col gap-gutter-xl">
        {/* Brand Header */}
        <header className="flex flex-col items-center text-center gap-gutter-md">
          <div className="w-11 h-11 rounded-md bg-primary flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
                stroke="#0B1120"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d="M4 12L12 16.5L20 12"
                stroke="#D97706"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
              Blanket Run
            </h1>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Real-time winter donation logistics &amp; coordination
            </p>
          </div>
        </header>

        {/* Sign-In / Sign-Up Switch */}
        <div className="flex rounded bg-surface border border-outline p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex-1 py-1.5 rounded-sm transition-colors cursor-pointer ${
              mode === "login"
                ? "bg-surface-elevated text-on-surface border border-outline"
                : "text-on-surface-muted hover:text-on-surface"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`flex-1 py-1.5 rounded-sm transition-colors cursor-pointer ${
              mode === "signup"
                ? "bg-surface-elevated text-on-surface border border-outline"
                : "text-on-surface-muted hover:text-on-surface"
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded bg-danger border border-danger-border px-3.5 py-2.5 text-xs text-on-danger"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded bg-success border border-success-border px-3.5 py-2.5 text-xs text-on-success">
            {notice}
          </div>
        )}

        {/* Demo Quick-Fill Role Selector */}
        {mode === "login" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
              Quick Fill Demo Account
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { label: "Admin", email: "admin@blanketrun.dev" },
                  { label: "Volunteer", email: "volunteer@blanketrun.dev" },
                  { label: "Shelter", email: "shelter@blanketrun.dev" },
                ] as const
              ).map((demo) => (
                <button
                  key={demo.label}
                  type="button"
                  onClick={() => {
                    setEmail(demo.email);
                    setPassword("WinterRun123!");
                    setError(null);
                  }}
                  className={`py-1.5 px-2 rounded text-xs font-medium border transition-colors cursor-pointer ${
                    email === demo.email
                      ? "bg-claimed border-claimed-border text-on-claimed"
                      : "bg-surface border-outline text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  {demo.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Cognito Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">
              Email address
            </span>
            <div className="relative flex items-center">
              <Mail className="w-4 h-4 text-on-surface-subtle absolute left-3 pointer-events-none" />
              <input
                type="email"
                required
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="volunteer@blanketrun.dev"
                className="w-full pl-9 pr-3 py-2 rounded bg-surface-elevated border border-outline text-sm text-on-surface placeholder:text-on-surface-subtle focus:border-primary focus:outline-none"
              />
            </div>
          </label>

          {mode === "verify" ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface">
                6-digit verification code
              </span>
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 text-on-surface-subtle absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) =>
                    setVerificationCode(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="123456"
                  className="w-full pl-9 pr-3 py-2 rounded bg-surface-elevated border border-outline text-sm font-mono tracking-widest text-on-surface placeholder:text-on-surface-subtle focus:border-primary focus:outline-none"
                />
              </div>
            </label>
          ) : (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface">
                Password
              </span>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-on-surface-subtle absolute left-3 pointer-events-none" />
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-3 py-2 rounded bg-surface-elevated border border-outline text-sm text-on-surface placeholder:text-on-surface-subtle focus:border-primary focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors text-[13px] font-medium disabled:opacity-60 cursor-pointer mt-gutter-xs"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submitting
                ? "Authenticating..."
                : mode === "login"
                  ? "Sign in with Cognito"
                  : mode === "signup"
                    ? "Create Cognito Account"
                    : "Verify & Activate Account"}
            </span>
          </button>

          {mode === "verify" && (
            <div className="flex items-center justify-between text-xs text-on-surface-muted">
              <button
                type="button"
                disabled={resending || !email.trim()}
                onClick={handleResendCode}
                className="hover:text-on-surface underline underline-offset-4 disabled:opacity-50 cursor-pointer"
              >
                {resending ? "Resending..." : "Resend verification code"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className="hover:text-on-surface cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </form>

        {/* Supported Cognito Groups Footer */}
        <footer className="pt-gutter-lg border-t border-outline flex flex-col items-center gap-gutter-md">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
            Supported Cognito Groups
          </span>
          <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
            <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-surface border border-outline text-on-surface-muted">
              ADMIN
            </span>
            <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-claimed border border-claimed-border text-on-claimed">
              VOLUNTEER
            </span>
            <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-surface border border-outline text-on-surface-muted">
              SHELTER_MANAGER
            </span>
          </div>
          <div className="flex items-center gap-gutter-sm pt-gutter-xs">
            <span className="w-2 h-2 rounded-full bg-emerald" aria-hidden="true" />
            <span className="font-mono text-xs text-on-surface-subtle">
              {region} • Amazon Cognito User Pool
            </span>
          </div>
        </footer>
      </section>
    </main>
  );
}
