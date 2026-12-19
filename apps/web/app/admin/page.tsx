"use client";

import {
  BarChart3,
  MapPin,
  MapPinPlus,
  Plus,
  Store,
  Table2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { DashboardShell } from "@/src/components/DashboardShell";
import { DispatchMap, type MapCoord } from "@/src/components/DispatchMap";
import { ProtectedRoute } from "@/src/components/ProtectedRoute";
import { useAuth } from "@/src/context/AuthContext";
import {
  api,
  ApiError,
  BUNDLE_CATEGORIES,
  type BundleCategory,
  type CollectionPoint,
  type DonationBundle,
  type ShelterWithNeeds,
} from "@/src/lib/api";

export default function AdminDashboardPage() {
  const { idToken } = useAuth();
  const [points, setPoints] = useState<CollectionPoint[]>([]);
  const [bundles, setBundles] = useState<DonationBundle[]>([]);
  const [shelters, setShelters] = useState<ShelterWithNeeds[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modals
  const [showPointModal, setShowPointModal] = useState(false);
  const [showBundleModal, setShowBundleModal] = useState(false);
  const [pendingPin, setPendingPin] = useState<MapCoord | null>(null);
  const [customCoords, setCustomCoords] = useState<Record<string, MapCoord>>({});

  // Create Point Form
  const [pointName, setPointName] = useState("");
  const [pointCity, setPointCity] = useState("");
  const [pointAddress, setPointAddress] = useState("");
  const [creatingPoint, setCreatingPoint] = useState(false);

  // Create Bundle Form
  const [bundlePointId, setBundlePointId] = useState("");
  const [bundleCategory, setBundleCategory] =
    useState<BundleCategory>("BLANKET");
  const [bundleQty, setBundleQty] = useState(5);
  const [creatingBundle, setCreatingBundle] = useState(false);

  const loadData = useCallback(async () => {
    if (!idToken) return;
    setLoading(true);
    setError(null);
    try {
      const [pointsRes, sheltersRes] = await Promise.all([
        api.getPoints(idToken),
        api.getShelters(idToken),
      ]);
      setPoints(pointsRes.items);
      setShelters(sheltersRes.items);

      if (pointsRes.items.length > 0 && !bundlePointId) {
        setBundlePointId(pointsRes.items[0].pointId);
      }

      const bundleLists = await Promise.all(
        pointsRes.items.map((pt) => api.getBundles(idToken, pt.pointId))
      );
      setBundles(bundleLists.flatMap((res) => res.items));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load admin data"
      );
    } finally {
      setLoading(false);
    }
  }, [idToken, bundlePointId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pointMap = useMemo(
    () => new Map(points.map((p) => [p.pointId, p])),
    [points]
  );

  const filteredBundles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bundles;
    return bundles.filter(
      (b) =>
        b.bundleId.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.pointId.toLowerCase().includes(q) ||
        (pointMap.get(b.pointId)?.name.toLowerCase().includes(q) ?? false)
    );
  }, [bundles, searchQuery, pointMap]);

  const filteredPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return points;
    return points.filter(
      (pt) =>
        pt.pointId.toLowerCase().includes(q) ||
        pt.name.toLowerCase().includes(q) ||
        pt.city.toLowerCase().includes(q) ||
        pt.address.toLowerCase().includes(q)
    );
  }, [points, searchQuery]);

  const totalItems = useMemo(
    () => bundles.reduce((acc, b) => acc + b.quantity, 0),
    [bundles]
  );

  const unfulfilledDemand = useMemo(() => {
    let gap = 0;
    for (const sh of shelters) {
      for (const n of sh.needs) {
        gap += Math.max(0, n.requiredQty - (n.deliveredQty + n.reservedQty));
      }
    }
    return gap;
  }, [shelters]);

  const handleCreatePoint = async (e: FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    setCreatingPoint(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await api.createPoint(idToken, {
        name: pointName,
        city: pointCity,
        address: pointAddress,
      });
      if (pendingPin) {
        setCustomCoords((prev) => ({
          ...prev,
          [created.pointId]: pendingPin,
        }));
        setPendingPin(null);
      }
      setPointName("");
      setPointCity("");
      setPointAddress("");
      setShowPointModal(false);
      setSuccessMsg(`Collection point "${created.name}" created.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create point"
      );
    } finally {
      setCreatingPoint(false);
    }
  };

  const handleCreateBundle = async (e: FormEvent) => {
    e.preventDefault();
    if (!idToken || !bundlePointId) return;
    setCreatingBundle(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await api.createBundle(idToken, {
        pointId: bundlePointId,
        category: bundleCategory,
        quantity: Number(bundleQty),
      });
      setShowBundleModal(false);
      setSuccessMsg(
        `Registered bundle ${created.bundleId} (${created.quantity}× ${created.category}).`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to register bundle"
      );
    } finally {
      setCreatingBundle(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["ADMIN"]}>
      <DashboardShell
        activeRole="ADMIN"
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Filter by BUNDLE#, category, or hub..."
        navItems={[
          {
            label: "Inventory & Bundles",
            href: "/admin",
            icon: <Table2 className="w-4 h-4" />,
          },
          {
            label: "Dispatch Map",
            href: "#dispatch-map",
            icon: <MapPin className="w-4 h-4" />,
          },
          {
            label: "Collection Points",
            href: "#collection-points",
            icon: <Store className="w-4 h-4" />,
          },
          {
            label: "Shelter Allocation",
            href: "#shelter-chart",
            icon: <BarChart3 className="w-4 h-4" />,
          },
        ]}
      >
        {/* Title & Primary Toolbar Actions */}
        <section className="flex flex-wrap items-end justify-between gap-gutter-lg">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
              Inventory &amp; Reallocation
            </h1>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Monitor live collection point stock, active volunteer locks, and
              shelter supply gaps.
            </p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => setShowPointModal(true)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-surface-elevated text-on-surface border border-outline hover:bg-surface-muted transition-colors text-[13px] font-medium cursor-pointer"
            >
              <MapPinPlus className="w-4 h-4" />
              <span>+ Add Point</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBundleModal(true)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors text-[13px] font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Register Bundle</span>
            </button>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-md bg-danger border border-danger-border px-4 py-3 text-xs text-on-danger"
          >
            {error}
          </div>
        )}
        {successMsg && (
          <div className="rounded-md bg-success border border-success-border px-4 py-3 text-xs text-on-success">
            {successMsg}
          </div>
        )}

        {/* Top KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-lg">
          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
              Available Bundles
            </h2>
            <p className="text-2xl font-semibold text-on-surface tabular-nums mt-gutter-sm">
              {bundles.length}
            </p>
            <p className="text-[13px] text-on-success mt-1 tabular-nums">
              {totalItems} winter items ready
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
              Collection Points
            </h2>
            <p className="text-2xl font-semibold text-on-surface tabular-nums mt-gutter-sm">
              {points.length}
            </p>
            <p className="text-[13px] text-on-surface-subtle mt-1">
              Active dispatch hubs
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
              Registered Shelters
            </h2>
            <p className="text-2xl font-semibold text-on-surface tabular-nums mt-gutter-sm">
              {shelters.length}
            </p>
            <p className="text-[13px] text-on-claimed mt-1">
              Live DynamoDB tracking
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-gutter-lg">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
              Unfulfilled Shelter Demand
            </h2>
            <p className="text-2xl font-semibold text-on-surface tabular-nums mt-gutter-sm">
              {unfulfilledDemand}
            </p>
            <p className="text-[13px] text-on-danger mt-1">
              Remaining items needed
            </p>
          </article>
        </section>

        {/* Interactive Dispatch Map Simulation */}
        <DispatchMap
          points={points}
          bundles={bundles}
          shelters={shelters}
          customCoords={customCoords}
          pendingPin={pendingPin}
          onMapClickCreate={({ city, address, coord }) => {
            setPendingPin(coord);
            setPointCity(city);
            setPointAddress(address);
            setShowPointModal(true);
          }}
        />

        {/* Data Table: Available Bundles */}
        <section id="available-bundles" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-on-surface">
              Available Inventory
            </h2>
            <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
              {filteredBundles.length} bundles
            </span>
          </div>

          <div className="bg-surface-elevated border border-outline rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface border-b border-outline">
                <tr>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Bundle ID
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Category
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-right text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Qty
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Collection Point
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {loading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      Loading inventory...
                    </td>
                  </tr>
                ) : filteredBundles.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      No available bundles found. Click &quot;+ Register Bundle&quot; to add inventory.
                    </td>
                  </tr>
                ) : (
                  filteredBundles.map((b) => {
                    const pt = pointMap.get(b.pointId);
                    return (
                      <tr
                        key={b.bundleId}
                        className="hover:bg-surface transition-colors"
                      >
                        <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface tabular-nums">
                          {b.bundleId}
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <span className="text-xs font-medium px-2 py-0.5 rounded bg-surface-muted text-on-surface-muted">
                            {b.category}
                          </span>
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right text-sm text-on-surface tabular-nums">
                          {b.quantity}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-[13px] text-on-surface-muted">
                          {pt ? `${pt.name} (${pt.city})` : b.pointId}
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success border border-success-border text-on-success text-xs font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Data Table: Collection Points */}
        <section id="collection-points" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-on-surface">
              Collection Points
            </h2>
            <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
              {filteredPoints.length} hubs
            </span>
          </div>

          <div className="bg-surface-elevated border border-outline rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface border-b border-outline">
                <tr>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Point ID
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Name
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    City
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Address
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {loading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      Loading collection points...
                    </td>
                  </tr>
                ) : filteredPoints.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      No collection points found. Click &quot;+ Add Point&quot; to create a hub.
                    </td>
                  </tr>
                ) : (
                  filteredPoints.map((pt) => (
                    <tr
                      key={pt.pointId}
                      className="hover:bg-surface transition-colors"
                    >
                      <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface tabular-nums">
                        {pt.pointId}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-sm font-medium text-on-surface">
                        {pt.name}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-[13px] text-on-surface-muted">
                        {pt.city}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-[13px] text-on-surface-muted">
                        {pt.address}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium ${
                            pt.status === "ACTIVE"
                              ? "bg-success border-success-border text-on-success"
                              : "bg-surface-muted border-outline text-on-surface-muted"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              pt.status === "ACTIVE"
                                ? "bg-emerald"
                                : "bg-on-surface-subtle"
                            }`}
                          />
                          {pt.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Shelter Demand vs. Supply Stacked Bar Chart */}
        <section
          id="shelter-chart"
          className="bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                Shelter Demand vs. Supply
              </h2>
              <p className="text-[13px] text-on-surface-subtle mt-0.5">
                Live fulfillment breakdown across registered shelters
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-lg text-xs text-on-surface-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald" />
                Delivered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo" />
                Reserved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-warning border border-warning-border" />
                Remaining Gap
              </span>
            </div>
          </header>

          <div className="flex flex-col gap-gutter-lg">
            {shelters.map((sh) => {
              const required = sh.needs.reduce(
                (acc, n) => acc + n.requiredQty,
                0
              );
              const delivered = sh.needs.reduce(
                (acc, n) => acc + n.deliveredQty,
                0
              );
              const reserved = sh.needs.reduce(
                (acc, n) => acc + n.reservedQty,
                0
              );
              const delPct =
                required > 0
                  ? Math.min(100, Math.round((delivered / required) * 100))
                  : 0;
              const resPct =
                required > 0
                  ? Math.min(
                      100 - delPct,
                      Math.round((reserved / required) * 100)
                    )
                  : 0;

              return (
                <div
                  key={sh.shelterId}
                  className="grid grid-cols-1 md:grid-cols-12 items-center gap-gutter-md"
                >
                  <div className="md:col-span-4">
                    <span className="text-[15px] font-semibold text-on-surface">
                      {sh.name}
                    </span>
                    <span className="font-mono text-xs text-on-surface-subtle ml-2">
                      {sh.shelterId}
                    </span>
                  </div>
                  <div className="md:col-span-6 h-3 rounded-full bg-warning border border-warning-border overflow-hidden flex">
                    <div
                      className="bg-emerald h-full"
                      style={{ width: `${delPct}%` }}
                    />
                    <div
                      className="bg-indigo h-full"
                      style={{ width: `${resPct}%` }}
                    />
                  </div>
                  <div className="md:col-span-2 text-right font-mono text-xs text-on-surface tabular-nums">
                    {delivered} + {reserved} / {required}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* + Add Point Modal */}
        {showPointModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleCreatePoint}
              className="w-full max-w-md bg-surface-elevated border border-outline rounded-lg p-gutter-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-on-surface">
                  Add Collection Point
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowPointModal(false);
                    setPendingPin(null);
                  }}
                  className="text-on-surface-subtle hover:text-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={pointName}
                  onChange={(e) => setPointName(e.target.value)}
                  placeholder="Collection Point Name"
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={pointCity}
                  onChange={(e) => setPointCity(e.target.value)}
                  placeholder="City (e.g. Patna)"
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface"
                />
                <input
                  type="text"
                  required
                  minLength={4}
                  value={pointAddress}
                  onChange={(e) => setPointAddress(e.target.value)}
                  placeholder="Street Address"
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPointModal(false);
                    setPendingPin(null);
                  }}
                  className="px-4 py-2 rounded bg-surface border border-outline text-xs font-medium text-on-surface-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingPoint}
                  className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {creatingPoint ? "Creating..." : "Create Point"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* + Register Bundle Modal */}
        {showBundleModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateBundle}
              className="w-full max-w-md bg-surface-elevated border border-outline rounded-lg p-gutter-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-on-surface">
                  Register Donation Bundle
                </h3>
                <button
                  type="button"
                  onClick={() => setShowBundleModal(false)}
                  className="text-on-surface-subtle hover:text-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3">
                <select
                  required
                  value={bundlePointId}
                  onChange={(e) => setBundlePointId(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface"
                >
                  {points.map((pt) => (
                    <option key={pt.pointId} value={pt.pointId}>
                      {pt.name} ({pt.city})
                    </option>
                  ))}
                </select>
                <select
                  value={bundleCategory}
                  onChange={(e) =>
                    setBundleCategory(e.target.value as BundleCategory)
                  }
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface"
                >
                  {BUNDLE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={bundleQty}
                  onChange={(e) => setBundleQty(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline text-sm text-on-surface tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBundleModal(false)}
                  className="px-4 py-2 rounded bg-surface border border-outline text-xs font-medium text-on-surface-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingBundle || points.length === 0}
                  className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {creatingBundle ? "Registering..." : "Register Bundle"}
                </button>
              </div>
            </form>
          </div>
        )}
      </DashboardShell>
    </ProtectedRoute>
  );
}
