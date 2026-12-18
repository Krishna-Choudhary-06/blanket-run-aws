"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  getDashboardPathForRoles,
  useAuth,
} from "@/src/context/AuthContext";

export default function HomePage() {
  const { isAuthenticated, isLoading, roles } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }
    router.replace(getDashboardPathForRoles(roles));
  }, [isAuthenticated, isLoading, roles, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
      Redirecting to Blanket Run...
    </div>
  );
}
