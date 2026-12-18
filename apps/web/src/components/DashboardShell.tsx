"use client";

import { LogOut, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth, type UserRole } from "@/src/context/AuthContext";

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
}

interface DashboardShellProps {
  activeRole: UserRole;
  navItems: NavItem[];
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  children: ReactNode;
}

function getInitials(email?: string | null): string {
  if (!email) return "BR";
  const name = email.split("@")[0];
  const parts = name.split(/[._-]/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function DashboardShell({
  activeRole,
  navItems,
  searchQuery = "",
  onSearchChange,
  searchPlaceholder = "Search bundles, shelters, or hubs...",
  children,
}: DashboardShellProps) {
  const { email, roles, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const region = process.env.NEXT_PUBLIC_AWS_REGION || "ap-southeast-2";

  return (
    <div className="min-h-screen flex bg-surface text-on-surface antialiased">
      {/* Persistent Left Sidebar (Stitch Design) */}
      <aside className="w-60 shrink-0 bg-surface-elevated border-r border-outline min-h-screen hidden lg:flex flex-col justify-between p-gutter-lg">
        <div className="flex flex-col gap-gutter-xl">
          {/* Brand Header */}
          <div className="flex items-center gap-gutter-md px-gutter-sm pt-gutter-xs">
            <div className="w-8 h-8 rounded bg-primary flex items-center justify-center shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
            <div className="flex flex-col">
              <span className="text-[15px] font-semibold text-on-surface leading-tight">
                Blanket Run
              </span>
              <span className="font-mono text-[11px] text-on-surface-subtle">
                WINTER LOGISTICS
              </span>
            </div>
          </div>

          {/* Cognito Role Switcher */}
          <div className="bg-surface border border-outline rounded-md p-gutter-xs flex flex-col gap-gutter-xs">
            <span className="font-micro text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle px-gutter-sm pt-gutter-xs">
              Cognito Role
            </span>
            <div className="flex flex-col gap-0.5">
              {(
                [
                  { role: "ADMIN", label: "Admin", tag: "OPS", href: "/admin" },
                  {
                    role: "VOLUNTEER",
                    label: "Volunteer",
                    tag: "FIELD",
                    href: "/volunteer",
                  },
                  {
                    role: "SHELTER_MANAGER",
                    label: "Shelter Manager",
                    tag: "SHELTER",
                    href: "/shelter",
                  },
                ] as const
              ).map((item) => {
                const isActive = activeRole === item.role;
                const hasAccess =
                  roles.includes(item.role) ||
                  (item.role === "SHELTER_MANAGER" && roles.includes("ADMIN"));
                return (
                  <Link
                    key={item.role}
                    href={item.href}
                    className={`flex items-center justify-between px-gutter-sm py-1.5 rounded transition-colors ${
                      isActive
                        ? "bg-surface-elevated border border-outline text-on-surface"
                        : hasAccess
                          ? "text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface"
                          : "text-on-surface-subtle/60 hover:bg-surface-elevated"
                    }`}
                  >
                    <span className="text-xs font-medium">{item.label}</span>
                    {isActive ? (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="font-mono text-[11px] text-on-surface-subtle">
                        {item.tag}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Dashboard navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-surface-muted text-on-surface"
                      : "text-on-surface-muted hover:bg-surface hover:text-on-surface"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>

        {/* Bottom System Badge */}
        <div className="pt-gutter-lg border-t border-outline">
          <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-surface border border-outline">
            <span
              className="w-2 h-2 rounded-full bg-emerald animate-pulse shrink-0"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] text-on-surface-muted truncate">
              Live • {region} (DynamoDB)
            </span>
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Frosted Top Header Bar (56px) */}
        <header className="h-14 bg-surface-elevated/80 backdrop-blur-md border-b border-outline px-gutter-xl flex items-center justify-between gap-gutter-lg sticky top-0 z-20">
          <div className="flex items-center gap-gutter-md flex-1 max-w-md">
            <div className="relative w-full flex items-center">
              <Search className="w-4 h-4 text-on-surface-subtle absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Global search"
                className="w-full pl-9 pr-12 py-1.5 rounded bg-surface border border-outline text-[13px] text-on-surface placeholder:text-on-surface-subtle focus:border-primary focus:outline-none"
              />
              <span className="font-mono text-[11px] text-on-surface-subtle bg-surface-elevated border border-outline rounded-sm px-1.5 py-0.5 absolute right-2 pointer-events-none">
                ⌘K
              </span>
            </div>
          </div>

          <div className="flex items-center gap-gutter-md">
            <div className="hidden sm:inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-surface-elevated border border-outline">
              <MapPin className="w-3.5 h-3.5 text-amber" />
              <span className="text-xs font-medium text-on-surface">
                Patna, Bihar
              </span>
            </div>

            <div className="inline-flex items-center gap-gutter-sm pl-1.5 pr-3 py-1 rounded-full bg-surface border border-outline">
              <span className="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-semibold">
                {getInitials(email)}
              </span>
              <span className="hidden md:inline text-xs font-medium text-on-surface max-w-[160px] truncate">
                {email || "Authenticated"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                logout();
                router.replace("/login");
              }}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-surface-elevated border border-outline text-xs font-medium text-on-surface-muted hover:bg-surface-muted hover:text-on-surface transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-page-margin pb-24 max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-xl">
          {children}
        </main>
      </div>
    </div>
  );
}
