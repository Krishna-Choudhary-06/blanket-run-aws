"use client";

import {
  CheckCircle2,
  Flame,
  Loader2,
  Package,
  Timer,
  Truck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardShell } from "@/src/components/DashboardShell";
import { ProtectedRoute } from "@/src/components/ProtectedRoute";
import { useAuth } from "@/src/context/AuthContext";
import {
  api,
  ApiError,
  BUNDLE_CATEGORIES,
  type BundleCategory,
  type Claim,
  type ClaimStatus,
  type CollectionPoint,
  type DonationBundle,
  type ShelterWithNeeds,
} from "@/src/lib/api";

function formatCountdown(expiresAtEpoch: number, nowEpoch: number): string {
  const remaining = Math.max(0, expiresAtEpoch - nowEpoch);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function claimBadgeClasses(status: ClaimStatus): {
  pill: string;
  dot: string;
} {
  switch (status) {
    case "CLAIMED":
      return {
        pill: "bg-warning border-warning-border text-on-warning",
        dot: "bg-amber",
      };
    case "PICKED_UP":
      return {
        pill: "bg-claimed border-claimed-border text-on-claimed",
        dot: "bg-indigo",
      };
    case "DELIVERED":
      return {
        pill: "bg-success border-success-border text-on-success",
        dot: "bg-emerald",
      };
    case "EXPIRED":
    case "CANCELLED":
      return {
        pill: "bg-danger border-danger-border text-on-danger",
        dot: "bg-rose",
      };
  }
}

export default function VolunteerDashboardPage() {
  const { idToken } = useAuth();
  const [points, setPoints] = useState<CollectionPoint[]>([]);
  const [shelters, setShelters] = useState<ShelterWithNeeds[]>([]);
  const [selectedPointId, setSelectedPointId] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<BundleCategory | "">(
    ""
  );
  const [selectedShelterId, setSelectedShelterId] = useState("");
  const [bundles, setBundles] = useState<DonationBundle[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [nowEpoch, setNowEpoch] = useState(0);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: "conflict" | "success" | "error";
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    setNowEpoch(Math.floor(Date.now() / 1000));
    const timer = setInterval(() => {
      setNowEpoch(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadInitial = useCallback(async () => {
    if (!idToken) return;
    try {
      const [pointsRes, sheltersRes, claimsRes] = await Promise.all([
        api.getPoints(idToken),
        api.getShelters(idToken),
        api.getMyClaims(idToken),
      ]);
      setPoints(pointsRes.items);
      setShelters(sheltersRes.items);
      setClaims(claimsRes);

      if (pointsRes.items.length > 0 && !selectedPointId) {
        setSelectedPointId(pointsRes.items[0].pointId);
      }
      if (sheltersRes.items.length > 0 && !selectedShelterId) {
        setSelectedShelterId(sheltersRes.items[0].shelterId);
      }
    } catch (err) {
      setToast({
        type: "error",
        title: "Failed to load volunteer data",
        detail: err instanceof ApiError ? err.message : "Network error",
      });
    }
  }, [idToken, selectedPointId, selectedShelterId]);

  const loadBundles = useCallback(async () => {
    if (!idToken || !selectedPointId) {
      setBundles([]);
      return;
    }
    try {
      const res = await api.getBundles(
        idToken,
        selectedPointId,
        selectedCategory
      );
      setBundles(res.items);
    } catch (err) {
      setToast({
        type: "error",
        title: "Failed to load available bundles",
        detail: err instanceof ApiError ? err.message : "Network error",
      });
    }
  }, [idToken, selectedPointId, selectedCategory]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    loadBundles();
  }, [loadBundles]);

  const pointMap = useMemo(
    () => new Map(points.map((p) => [p.pointId, p])),
    [points]
  );

  const shelterMap = useMemo(
    () => new Map(shelters.map((s) => [s.shelterId, s])),
    [shelters]
  );

  const filteredBundles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bundles;
    return bundles.filter(
      (b) =>
        b.bundleId.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (pointMap.get(b.pointId)?.name.toLowerCase().includes(q) ?? false)
    );
  }, [bundles, searchQuery, pointMap]);

  const activeClaims = useMemo(
    () =>
      claims.filter((c) => c.status === "CLAIMED" || c.status === "PICKED_UP"),
    [claims]
  );

  const deliveredClaims = useMemo(
    () => claims.filter((c) => c.status === "DELIVERED"),
    [claims]
  );

  const criticalGapsCount = useMemo(() => {
    let count = 0;
    for (const s of shelters) {
      for (const n of s.needs) {
        if (n.requiredQty > n.deliveredQty + n.reservedQty) {
          count += 1;
        }
      }
    }
    return count;
  }, [shelters]);

  const handleClaim = async (bundleId: string) => {
    if (!idToken || !selectedShelterId) return;
    setBusyId(bundleId);
    setToast(null);
    try {
      const res = await api.claimBundle(idToken, bundleId, selectedShelterId);
      setToast({
        type: "success",
        title: `201 Created — Bundle ${res.bundleId} Claimed`,
        detail: `Reserved for shelter ${res.shelterId}. Confirm pickup within 20 minutes.`,
      });
      await Promise.all([loadBundles(), loadInitial()]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setToast({
          type: "conflict",
          title: `409 Conflict — Bundle ${bundleId} Already Claimed`,
          detail:
            "Another volunteer secured this bundle simultaneously. Inventory refreshed automatically.",
        });
        await loadBundles();
      } else {
        setToast({
          type: "error",
          title: "Claim Failed",
          detail: err instanceof ApiError ? err.message : "Unexpected error",
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePickup = async (claimId: string) => {
    if (!idToken) return;
    setBusyId(claimId);
    setToast(null);
    try {
      await api.pickupClaim(idToken, claimId);
      setToast({
        type: "success",
        title: "Pickup Confirmed",
        detail: `Claim ${claimId} transitioned to PICKED_UP.`,
      });
      await loadInitial();
    } catch (err) {
      setToast({
        type: err instanceof ApiError && err.status === 409 ? "conflict" : "error",
        title: "Pickup Error",
        detail: err instanceof ApiError ? err.message : "Pickup failed",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeliver = async (claimId: string) => {
    if (!idToken) return;
    setBusyId(claimId);
    setToast(null);
    try {
      await api.deliverClaim(idToken, claimId);
      setToast({
        type: "success",
        title: "Delivery Confirmed",
        detail: `Claim ${claimId} delivered and shelter inventory updated.`,
      });
      await loadInitial();
    } catch (err) {
      setToast({
        type: err instanceof ApiError && err.status === 409 ? "conflict" : "error",
        title: "Delivery Error",
        detail: err instanceof ApiError ? err.message : "Delivery failed",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["VOLUNTEER"]}>
      <DashboardShell
        activeRole="VOLUNTEER"
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search bundles, shelters, or hubs..."
        navItems={[
          {
            label: "Available Bundles",
            href: "/volunteer",
            icon: <Package className="w-4 h-4" />,
          },
          {
            label: "My Active Claims",
            href: "#active-claims",
            icon: <Truck className="w-4 h-4" />,
          },
        ]}
      >
        {/* Greeting Header & Target Shelter Selector */}
        <section className="flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-end justify-between gap-gutter-lg">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
                Volunteer Dispatch
              </h1>
              <p className="text-[13px] text-on-surface-subtle mt-1">
                Claim verified winter donation bundles and deliver them within
                the 20-minute reservation window.
              </p>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <span className="text-xs font-medium text-on-surface-subtle">
                Target Shelter:
              </span>
              <select
                aria-label="Target Shelter"
                value={selectedShelterId}
                onChange={(e) => setSelectedShelterId(e.target.value)}
                className="rounded bg-surface-elevated border border-outline text-xs font-medium text-on-surface py-1.5 pl-3 pr-8 focus:border-primary focus:outline-none"
              >
                {shelters.map((sh) => (
                  <option key={sh.shelterId} value={sh.shelterId}>
                    {sh.shelterId} • {sh.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Filter Bar: Category Pills + Collection Point */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md bg-surface-elevated border border-outline rounded-md p-gutter-md">
            <div
              className="flex flex-wrap items-center gap-gutter-sm"
              role="group"
              aria-label="Category filters"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory("")}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  selectedCategory === ""
                    ? "bg-primary text-on-primary"
                    : "bg-surface text-on-surface-muted border border-outline hover:bg-surface-muted"
                }`}
              >
                All
              </button>
              {BUNDLE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-primary text-on-primary"
                      : "bg-surface text-on-surface-muted border border-outline hover:bg-surface-muted"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-gutter-sm">
              <span className="text-xs font-medium text-on-surface-subtle">
                Collection Point:
              </span>
              <select
                aria-label="Collection Point filter"
                value={selectedPointId}
                onChange={(e) => setSelectedPointId(e.target.value)}
                className="rounded bg-surface border border-outline text-xs font-medium text-on-surface py-1.5 pl-3 pr-8 focus:border-primary focus:outline-none"
              >
                {points.map((pt) => (
                  <option key={pt.pointId} value={pt.pointId}>
                    {pt.name} • {pt.city}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 4-Card Live Metrics Strip */}
        <section
          aria-label="Live logistics metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-lg"
        >
          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <header className="flex items-center justify-between mb-gutter-sm">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                Available Bundles
              </h2>
              <Package className="w-4 h-4 text-emerald" />
            </header>
            <p className="text-2xl font-semibold text-on-surface tabular-nums">
              {filteredBundles.length}
            </p>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Ready for atomic claim
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <header className="flex items-center justify-between mb-gutter-sm">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                My Active Claims
              </h2>
              <Timer className="w-4 h-4 text-indigo" />
            </header>
            <p className="text-2xl font-semibold text-on-surface tabular-nums">
              {activeClaims.length}
            </p>
            <p className="text-[13px] text-on-warning mt-1">
              20m reservation lock
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <header className="flex items-center justify-between mb-gutter-sm">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                Shelter Need Gaps
              </h2>
              <Flame className="w-4 h-4 text-amber" />
            </header>
            <p className="text-2xl font-semibold text-on-surface tabular-nums">
              {criticalGapsCount}
            </p>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Across {shelters.length} shelters
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <header className="flex items-center justify-between mb-gutter-sm">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                Completed Deliveries
              </h2>
              <CheckCircle2 className="w-4 h-4 text-emerald" />
            </header>
            <p className="text-2xl font-semibold text-on-surface tabular-nums">
              {deliveredClaims.length}
            </p>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Verified in DynamoDB
            </p>
          </article>
        </section>

        {/* Split Workspace: Left 7 cols Bundles / Right 5 cols Active Deliveries */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-xl items-start">
          {/* Left: Available Donation Bundles */}
          <div className="xl:col-span-7 flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-on-surface">
                Available Donation Bundles
              </h2>
              <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
                Showing {filteredBundles.length}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
              {filteredBundles.length === 0 ? (
                <div className="col-span-full bg-surface-elevated border border-outline rounded-md p-gutter-xl text-sm text-on-surface-subtle">
                  No available bundles match the selected collection point or
                  category.
                </div>
              ) : (
                filteredBundles.map((bundle) => {
                  const pt = pointMap.get(bundle.pointId);
                  const isBusy = busyId === bundle.bundleId;
                  return (
                    <article
                      key={bundle.bundleId}
                      className="bg-surface-elevated border border-outline rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg"
                    >
                      <div className="flex flex-col gap-gutter-md">
                        <header className="flex items-start justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
                              {bundle.bundleId}
                            </span>
                            <span className="text-xs font-medium px-2 py-0.5 rounded bg-surface-muted text-on-surface-muted">
                              {bundle.category}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success border border-success-border text-on-success text-xs font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                            AVAILABLE
                          </span>
                        </header>
                        <div>
                          <h3 className="text-[15px] font-semibold text-on-surface tabular-nums">
                            {bundle.quantity}× {bundle.category}
                          </h3>
                          <p className="text-[13px] text-on-surface-muted mt-1">
                            {pt ? `${pt.name} • ${pt.city}` : bundle.pointId}
                          </p>
                        </div>
                      </div>

                      <footer className="pt-gutter-md border-t border-outline">
                        <button
                          type="button"
                          disabled={isBusy || !selectedShelterId}
                          onClick={() => handleClaim(bundle.bundleId)}
                          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors text-[13px] font-medium disabled:opacity-70 cursor-pointer"
                        >
                          {isBusy ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Securing claim...</span>
                            </>
                          ) : (
                            <span>Claim Bundle</span>
                          )}
                        </button>
                      </footer>
                    </article>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Sticky My Active Deliveries Panel */}
          <aside
            id="active-claims"
            className="xl:col-span-5 xl:sticky xl:top-20 bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-xl"
          >
            <header className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-outline">
              <div>
                <h2 className="text-lg font-semibold text-on-surface">
                  My Active Deliveries
                </h2>
                <p className="text-[13px] text-on-surface-subtle mt-0.5">
                  Live DynamoDB state machine
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-claimed border border-claimed-border text-on-claimed text-xs font-medium tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo" />
                {activeClaims.length} Active
              </span>
            </header>

            {claims.length === 0 ? (
              <p className="text-sm text-on-surface-subtle">
                No claims yet. Claim an available bundle to start a delivery.
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-md">
                {claims.map((claim) => {
                  const badge = claimBadgeClasses(claim.status);
                  const sh = shelterMap.get(claim.shelterId);
                  const isBusy = busyId === claim.claimId;
                  return (
                    <article
                      key={claim.claimId}
                      className={`bg-surface-elevated rounded-md p-gutter-lg flex flex-col gap-gutter-md border ${
                        claim.status === "CLAIMED"
                          ? "border-warning-border"
                          : "border-outline"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div>
                          <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
                            {claim.bundleId}
                          </span>
                          <h3 className="text-[15px] font-semibold text-on-surface mt-0.5 tabular-nums">
                            {claim.quantity}× {claim.category}
                          </h3>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium tabular-nums shrink-0 ${badge.pill}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                          />
                          {claim.status === "CLAIMED"
                            ? `Expires in ${formatCountdown(claim.expiresAt, nowEpoch)}`
                            : claim.status}
                        </span>
                      </div>

                      <div className="text-xs text-on-surface-muted font-mono tabular-nums">
                        {claim.shelterId}
                        {sh ? ` • ${sh.name}` : ""}
                      </div>

                      {claim.status === "CLAIMED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePickup(claim.claimId)}
                          className="w-full py-2 rounded bg-primary text-on-primary hover:bg-primary-hover text-[13px] font-medium transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          {isBusy ? "Confirming..." : "Confirm Pickup"}
                        </button>
                      )}

                      {claim.status === "PICKED_UP" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeliver(claim.claimId)}
                          className="w-full py-2 rounded bg-surface-muted text-on-surface border border-outline hover:bg-surface text-[13px] font-medium transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          {isBusy ? "Confirming..." : "Confirm Delivery"}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </aside>
        </section>

        {/* Signature 409 Conflict / Status Toast */}
        {toast && (
          <div
            role="alert"
            className={`fixed bottom-6 right-6 z-30 bg-surface-elevated border rounded-md p-gutter-lg shadow-[0_8px_24px_-4px_rgba(15,23,42,0.35)] flex items-start gap-gutter-md max-w-md ${
              toast.type === "conflict" || toast.type === "error"
                ? "border-danger-border"
                : "border-success-border"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                toast.type === "success" ? "bg-emerald" : "bg-rose"
              }`}
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] text-on-surface font-semibold">
                {toast.title}
              </p>
              <p className="text-[13px] text-on-surface-muted mt-1">
                {toast.detail}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="text-on-surface-subtle hover:text-on-surface p-1 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </DashboardShell>
    </ProtectedRoute>
  );
}
