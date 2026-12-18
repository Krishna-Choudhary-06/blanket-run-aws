"use client";

import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import {
  getDashboardPathForRoles,
  useAuth,
  type UserRole,
} from "@/src/context/AuthContext";

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  children: ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  children,
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, roles, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface text-on-surface-muted">
        <div className="text-sm font-mono">Verifying Cognito session...</div>
      </div>
    );
  }

  const isAuthorized = roles.some((role) => allowedRoles.includes(role));
  if (!isAuthorized) {
    const homePath = getDashboardPathForRoles(roles);
    return (
      <div className="min-h-screen winter-grid flex items-center justify-center bg-surface px-4">
        <div className="max-w-md w-full bg-surface-elevated border border-danger-border rounded-lg p-gutter-xl shadow-[0_20px_48px_-16px_rgba(0,0,0,0.45)] text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-danger border border-danger-border text-rose flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-on-surface">
            Access Denied (403)
          </h1>
          <p className="mt-2 text-xs text-on-surface-muted leading-relaxed">
            Your Cognito group (
            <span className="font-mono text-on-surface">
              {roles.length > 0 ? roles.join(", ") : "none"}
            </span>
            ) is not authorized for this route. Required:{" "}
            <span className="font-mono text-on-danger">
              {allowedRoles.join(" | ")}
            </span>
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {homePath !== "/login" && (
              <Link
                href={homePath}
                className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover transition"
              >
                Go to My Dashboard
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                logout();
                router.replace("/login");
              }}
              className="px-4 py-2 rounded bg-surface border border-outline text-on-surface text-xs font-medium hover:bg-surface-muted transition"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
