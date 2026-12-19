"use client";

import {
  ArrowRight,
  Building2,
  Cpu,
  Database,
  Lock,
  PackageCheck,
  ShieldCheck,
  Truck,
  Zap,
} from "lucide-react";
import Link from "next/link";
import {
  getDashboardPathForRoles,
  useAuth,
} from "@/src/context/AuthContext";

const FLOW_STEPS = [
  {
    step: "01",
    title: "Collection Point",
    role: "ADMIN",
    description:
      "Hub coordinators register winter donation hubs and log indivisible bundles of blankets, jackets, and thermals into DynamoDB.",
    icon: PackageCheck,
    badgeClass: "bg-success border-success-border text-on-success",
  },
  {
    step: "02",
    title: "Volunteer Dispatch",
    role: "VOLUNTEER",
    description:
      "Volunteers browse live GSI1 inventory and lock bundles atomically with idempotent 4-item DynamoDB transactions.",
    icon: Truck,
    badgeClass: "bg-claimed border-claimed-border text-on-claimed",
  },
  {
    step: "03",
    title: "Shelter Fulfillment",
    role: "SHELTER_MANAGER",
    description:
      "Shelters track incoming deliveries, enforce capacity invariants, and adjust category thresholds without over-allocation.",
    icon: Building2,
    badgeClass: "bg-warning border-warning-border text-on-warning",
  },
] as const;

const AWS_HIGHLIGHTS = [
  {
    title: "Atomic 4-Item Transactions",
    detail:
      "TransactWriteItems updates bundle status, creates the claim, reserves shelter demand, and writes an idempotency record together—zero double claims.",
    icon: Database,
    tag: "DynamoDB",
  },
  {
    title: "Serverless HTTP API + RBAC",
    detail:
      "Amazon Cognito JWT Authorizer paired with server-side group enforcement across ADMIN, VOLUNTEER, and SHELTER_MANAGER routes.",
    icon: Lock,
    tag: "Cognito + API Gateway",
  },
  {
    title: "Auto-Expiring Reservations",
    detail:
      "EventBridge Scheduler invokes an idempotent expiry Lambda every minute to release uncollected claims back to GSI1.",
    icon: Zap,
    tag: "EventBridge + Lambda",
  },
  {
    title: "Single-Table GSI Access",
    detail:
      "GSI1 (available stock), GSI2 (volunteer history), and GSI3 (shelter & expiry queries) keep reads fast without table scans.",
    icon: Cpu,
    tag: "Single-Table Design",
  },
] as const;

export default function LandingPage() {
  const { isAuthenticated, isLoading, roles } = useAuth();
  const region = process.env.NEXT_PUBLIC_AWS_REGION || "ap-southeast-2";
  const dashboardPath = getDashboardPathForRoles(roles);
  const canOpenDashboard =
    !isLoading && isAuthenticated && dashboardPath !== "/login";

  return (
    <div className="min-h-screen bg-surface winter-grid text-on-surface flex flex-col">
      {/* Top Navigation */}
      <header className="h-16 border-b border-outline bg-surface-elevated/80 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto h-full px-gutter-xl flex items-center justify-between gap-gutter-lg">
          <Link href="/" className="flex items-center gap-gutter-md">
            <div className="w-9 h-9 rounded bg-primary flex items-center justify-center shrink-0">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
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
              <span className="text-[15px] font-semibold tracking-tight text-on-surface leading-tight">
                Blanket Run
              </span>
              <span className="font-mono text-[11px] text-on-surface-subtle">
                WINTER LOGISTICS
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-gutter-md">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-outline font-mono text-xs text-on-surface-muted">
              <span className="w-2 h-2 rounded-full bg-emerald" />
              {region} • AWS Serverless
            </span>
            <Link
              href={canOpenDashboard ? dashboardPath : "/login"}
              className="inline-flex items-center gap-gutter-sm px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors text-[13px] font-medium"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{canOpenDashboard ? "Open Dashboard" : "Sign In"}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-xl py-14 flex flex-col gap-16">
        {/* Hero Section */}
        <section className="flex flex-col items-center text-center gap-gutter-xl pt-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-elevated border border-outline text-xs font-medium text-on-surface-muted">
            <span className="w-2 h-2 rounded-full bg-emerald animate-pulse" />
            <span>
              WeMakeDevs × AWS Winter Hacks • Atomic Donation Coordination
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-on-surface max-w-3xl leading-[1.12]">
            Zero-conflict winter relief from{" "}
            <span className="text-emerald">collection hub</span> to{" "}
            <span className="text-indigo">shelter door</span>.
          </h1>

          <p className="text-base text-on-surface-muted max-w-2xl leading-relaxed">
            Blanket Run coordinates winter essentials across NGO collection
            points, field volunteers, and shelters—backed by DynamoDB
            conditional transactions so two volunteers never claim the same
            bundle.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-2">
            <Link
              href={canOpenDashboard ? dashboardPath : "/login"}
              className="inline-flex items-center gap-2 px-6 py-3 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors text-sm font-semibold"
            >
              <span>
                {canOpenDashboard ? "Go to My Dashboard" : "Sign In to Coordinate"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="#architecture"
              className="inline-flex items-center gap-2 px-6 py-3 rounded bg-surface-elevated border border-outline text-on-surface hover:bg-surface-muted transition-colors text-sm font-medium"
            >
              Explore AWS Architecture
            </a>
          </div>
        </section>

        {/* Flow Section: Collection Point -> Volunteer -> Shelter */}
        <section className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-xs uppercase tracking-wider text-on-surface-subtle">
              End-to-End Logistics Flow
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-on-surface">
              Collection Point → Volunteer → Shelter
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            {FLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.step}
                  className="bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-md bg-surface border border-outline flex items-center justify-center text-on-surface">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span
                      className={`font-mono text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${item.badgeClass}`}
                    >
                      {item.role}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-xs text-on-surface-subtle">
                      STEP {item.step}
                    </span>
                    <h3 className="text-lg font-semibold text-on-surface mt-0.5">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-[13px] text-on-surface-muted leading-relaxed">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* AWS Architecture Highlights */}
        <section id="architecture" className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-xs uppercase tracking-wider text-on-surface-subtle">
              Serverless Engineering
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-on-surface">
              Built for Concurrency &amp; Reliability on AWS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            {AWS_HIGHLIGHTS.map((card) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.title}
                  className="bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex gap-gutter-lg items-start"
                >
                  <div className="w-10 h-10 rounded-md bg-surface border border-outline flex items-center justify-center shrink-0 text-emerald">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-on-surface">
                        {card.title}
                      </h3>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-outline text-on-surface-subtle">
                        {card.tag}
                      </span>
                    </div>
                    <p className="text-[13px] text-on-surface-muted leading-relaxed">
                      {card.detail}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-outline bg-surface-elevated/60 py-6">
        <div className="max-w-6xl mx-auto px-gutter-xl flex flex-wrap items-center justify-between gap-4 text-xs text-on-surface-subtle">
          <span>Blanket Run • Serverless Winter Donation Platform</span>
          <span className="font-mono">
            Next.js • AWS SAM • DynamoDB • Cognito • EventBridge
          </span>
        </div>
      </footer>
    </div>
  );
}
