"use client";

import { LogOut, Snowflake } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/src/context/AuthContext";

export function AppHeader({ title }: { title: string }) {
  const { user, roles, logout } = useAuth();
  const router = useRouter();

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center">
            <Snowflake className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Blanket Run
            </div>
            <div className="text-xs text-slate-500">{title}</div>
          </div>
        </div>

        <nav className="hidden sm:flex items-center gap-2 text-sm">
          {roles.includes("ADMIN") && (
            <Link
              href="/admin"
              className="px-3 py-1.5 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
            >
              Admin
            </Link>
          )}
          {roles.includes("VOLUNTEER") && (
            <Link
              href="/volunteer"
              className="px-3 py-1.5 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
            >
              Volunteer
            </Link>
          )}
          {(roles.includes("SHELTER_MANAGER") || roles.includes("ADMIN")) && (
            <Link
              href="/shelter"
              className="px-3 py-1.5 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
            >
              Shelter
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden md:block text-right">
            <div className="text-xs font-medium text-slate-800">
              {user?.email || user?.userId}
            </div>
            <div className="text-[11px] text-sky-700 font-medium">
              {roles.join(", ")}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
