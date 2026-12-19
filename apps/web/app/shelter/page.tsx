"use client";

import { Building2, Plus, SlidersHorizontal, Truck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
  type ShelterWithNeeds,
} from "@/src/lib/api";

const CLAIM_STATUS_BADGE: Record<ClaimStatus, string> = {
  CLAIMED: "bg-claimed border-claimed-border text-on-claimed",
  PICKED_UP: "bg-warning border-warning-border text-on-warning",
  DELIVERED: "bg-success border-success-border text-on-success",
  EXPIRED: "bg-danger border-danger-border text-on-danger",
  CANCELLED: "bg-surface-muted border-outline text-on-surface-muted",
};

export default function ShelterDashboardPage() {
  const { idToken } = useAuth();
  const [shelters, setShelters] = useState<ShelterWithNeeds[]>([]);
  const [selectedShelterId, setSelectedShelterId] = useState("");
  const [draftQty, setDraftQty] = useState<Record<string, number>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [savingCategory, setSavingCategory] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<{
    category: string;
    message: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [incomingClaims, setIncomingClaims] = useState<Claim[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [newCategory, setNewCategory] = useState<BundleCategory | "">("");
  const [newCategoryQty, setNewCategoryQty] = useState(10);
  const [addingCategory, setAddingCategory] = useState(false);

  const loadShelters = useCallback(async () => {
    if (!idToken) return;
    try {
      const res = await api.getShelters(idToken);
      setShelters(res.items);
      if (res.items.length > 0 && !selectedShelterId) {
        setSelectedShelterId(res.items[0].shelterId);
      }
      const initialDrafts: Record<string, number> = {};
      for (const sh of res.items) {
        for (const need of sh.needs) {
          initialDrafts[`${sh.shelterId}#${need.category}`] = need.requiredQty;
        }
      }
      setDraftQty(initialDrafts);
    } catch (err) {
      setConflictError({
        category: "GLOBAL",
        message:
          err instanceof ApiError ? err.message : "Failed to load shelters",
      });
    }
  }, [idToken, selectedShelterId]);

  useEffect(() => {
    loadShelters();
  }, [loadShelters]);

  const filteredShelters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shelters;
    return shelters.filter(
      (s) =>
        s.shelterId.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q)
    );
  }, [shelters, searchQuery]);

  const activeShelter = useMemo(
    () =>
      shelters.find((s) => s.shelterId === selectedShelterId) ??
      shelters[0] ??
      null,
    [shelters, selectedShelterId]
  );

  const missingCategories = useMemo(() => {
    if (!activeShelter) return [];
    return BUNDLE_CATEGORIES.filter(
      (cat) => !activeShelter.needs.some((n) => n.category === cat)
    );
  }, [activeShelter]);

  useEffect(() => {
    if (missingCategories.length > 0) {
      setNewCategory((prev) =>
        prev && missingCategories.includes(prev) ? prev : missingCategories[0]
      );
    } else {
      setNewCategory("");
    }
  }, [missingCategories]);

  const loadShelterClaims = useCallback(async () => {
    if (!idToken || !activeShelter) {
      setIncomingClaims([]);
      return;
    }
    setLoadingClaims(true);
    try {
      const res = await api.getShelterClaims(idToken, activeShelter.shelterId);
      setIncomingClaims(res.items);
    } catch {
      setIncomingClaims([]);
    } finally {
      setLoadingClaims(false);
    }
  }, [idToken, activeShelter]);

  useEffect(() => {
    loadShelterClaims();
  }, [loadShelterClaims]);

  const handleAddCategoryNeed = async (e: FormEvent) => {
    e.preventDefault();
    if (!idToken || !activeShelter || !newCategory) return;
    setAddingCategory(true);
    setConflictError(null);
    setSuccessMsg(null);
    try {
      const created = await api.updateShelterNeed(
        idToken,
        activeShelter.shelterId,
        {
          category: newCategory,
          requiredQty: Number(newCategoryQty),
        }
      );
      setSuccessMsg(
        `Added ${activeShelter.shelterId} ${created.category} requirement (${created.requiredQty}).`
      );
      await loadShelters();
    } catch (err) {
      setConflictError({
        category: "GLOBAL",
        message:
          err instanceof ApiError ? err.message : "Failed to add category need",
      });
    } finally {
      setAddingCategory(false);
    }
  };

  const handleSaveCategory = async (
    e: FormEvent,
    shelterId: string,
    category: BundleCategory
  ) => {
    e.preventDefault();
    if (!idToken) return;
    const key = `${shelterId}#${category}`;
    const requiredQty = Number(draftQty[key] ?? 0);

    setSavingCategory(key);
    setConflictError(null);
    setSuccessMsg(null);
    try {
      const updated = await api.updateShelterNeed(idToken, shelterId, {
        category,
        requiredQty,
      });
      setSuccessMsg(
        `Updated ${shelterId} ${category} requirement to ${updated.requiredQty}.`
      );
      await loadShelters();
    } catch (err) {
      setConflictError({
        category: key,
        message:
          err instanceof ApiError && err.status === 409
            ? `${err.message} — 409 Conflict.`
            : err instanceof ApiError
              ? err.message
              : "Update failed",
      });
    } finally {
      setSavingCategory(null);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["SHELTER_MANAGER", "ADMIN"]}>
      <DashboardShell
        activeRole="SHELTER_MANAGER"
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search shelter IDs or cities..."
        navItems={[
          {
            label: "Priority Shelters",
            href: "/shelter",
            icon: <Building2 className="w-4 h-4" />,
          },
          {
            label: "Update Needs",
            href: "#update-needs",
            icon: <SlidersHorizontal className="w-4 h-4" />,
          },
          {
            label: "Incoming Deliveries",
            href: "#incoming-deliveries",
            icon: <Truck className="w-4 h-4" />,
          },
        ]}
      >
        <section>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Shelter Capacity &amp; Needs
          </h1>
          <p className="text-[13px] text-on-surface-subtle mt-1">
            Manage winter supply thresholds and verify incoming volunteer
            deliveries in real time.
          </p>
        </section>

        {successMsg && (
          <div className="rounded-md bg-success border border-success-border px-4 py-3 text-xs text-on-success">
            {successMsg}
          </div>
        )}

        {conflictError?.category === "GLOBAL" && (
          <div
            role="alert"
            className="rounded-md bg-danger border border-danger-border px-4 py-3 text-xs text-on-danger"
          >
            {conflictError.message}
          </div>
        )}

        {/* Split Layout: Left 7 cols Priority Shelter Cards / Right 5 cols Update Needs Drawer */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-xl items-start">
          {/* Left: Priority Shelter Cards */}
          <div className="xl:col-span-7 flex flex-col gap-gutter-lg">
            {filteredShelters.map((shelter) => {
              const isSelected = activeShelter?.shelterId === shelter.shelterId;
              const totalReq = shelter.needs.reduce(
                (a, n) => a + n.requiredQty,
                0
              );
              const totalDel = shelter.needs.reduce(
                (a, n) => a + n.deliveredQty,
                0
              );
              const totalRes = shelter.needs.reduce(
                (a, n) => a + n.reservedQty,
                0
              );
              const coveredPct =
                totalReq > 0
                  ? Math.min(
                      100,
                      Math.round(((totalDel + totalRes) / totalReq) * 100)
                    )
                  : 100;
              const delPct =
                totalReq > 0
                  ? Math.min(100, Math.round((totalDel / totalReq) * 100))
                  : 0;
              const resPct =
                totalReq > 0
                  ? Math.min(
                      100 - delPct,
                      Math.round((totalRes / totalReq) * 100)
                    )
                  : 0;
              const isCritical = coveredPct < 60;

              return (
                <article
                  key={shelter.shelterId}
                  onClick={() => {
                    setSelectedShelterId(shelter.shelterId);
                    setConflictError(null);
                  }}
                  className={`bg-surface-elevated rounded-md p-gutter-xl flex flex-col gap-gutter-lg cursor-pointer transition-colors border ${
                    isSelected ? "border-primary" : "border-outline hover:border-outline-strong"
                  }`}
                >
                  <header className="flex flex-wrap items-start justify-between gap-gutter-md">
                    <div>
                      <span className="font-mono text-xs text-on-surface-subtle">
                        SHELTER {shelter.shelterId}
                      </span>
                      <h2 className="text-lg font-semibold text-on-surface mt-0.5">
                        {shelter.name}
                      </h2>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium ${
                        isCritical
                          ? "bg-danger border-danger-border text-on-danger"
                          : "bg-success border-success-border text-on-success"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isCritical ? "bg-rose" : "bg-emerald"
                        }`}
                      />
                      {isCritical ? "CRITICAL SHORTAGE" : "ON TRACK"}
                    </span>
                  </header>

                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-on-surface-muted tabular-nums">
                        {totalDel} Delivered • {totalRes} Reserved / {totalReq}{" "}
                        Required
                      </span>
                      <span className="font-mono text-xs text-on-surface tabular-nums">
                        {coveredPct}% covered
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-surface-muted border border-outline overflow-hidden flex">
                      <div
                        className="bg-emerald h-full"
                        style={{ width: `${delPct}%` }}
                      />
                      <div
                        className="bg-indigo h-full"
                        style={{ width: `${resPct}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right: Inline Update Needs Panel */}
          <aside
            id="update-needs"
            className="xl:col-span-5 bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
          >
            {activeShelter ? (
              <>
                <header className="flex items-center justify-between pb-gutter-md border-b border-outline">
                  <div>
                    <h2 className="text-lg font-semibold text-on-surface">
                      Update Needs — {activeShelter.shelterId}
                    </h2>
                    <p className="text-[13px] text-on-surface-subtle mt-0.5">
                      Adjust requiredQty per category
                    </p>
                  </div>
                </header>

                <div className="flex flex-col gap-gutter-lg">
                  {activeShelter.needs.map((need) => {
                    const key = `${activeShelter.shelterId}#${need.category}`;
                    const minAllowed = need.deliveredQty + need.reservedQty;
                    const hasConflict = conflictError?.category === key;

                    return (
                      <form
                        key={need.category}
                        onSubmit={(e) =>
                          handleSaveCategory(
                            e,
                            activeShelter.shelterId,
                            need.category
                          )
                        }
                        className="flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor={`req-${key}`}
                            className="text-xs font-medium text-on-surface"
                          >
                            {need.category}
                          </label>
                          <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
                            {need.deliveredQty} del • {need.reservedQty} res
                            (min {minAllowed})
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            id={`req-${key}`}
                            type="number"
                            min={0}
                            required
                            value={draftQty[key] ?? need.requiredQty}
                            onChange={(e) =>
                              setDraftQty((prev) => ({
                                ...prev,
                                [key]: Number(e.target.value),
                              }))
                            }
                            aria-invalid={hasConflict}
                            className={`flex-1 px-3 py-2 rounded bg-surface-elevated border text-sm text-on-surface tabular-nums focus:outline-none ${
                              hasConflict
                                ? "border-rose focus:border-rose"
                                : "border-outline focus:border-primary"
                            }`}
                          />
                          <button
                            type="submit"
                            disabled={savingCategory === key}
                            className="px-gutter-lg py-2 rounded bg-primary text-on-primary hover:bg-primary-hover text-[13px] font-medium transition-colors disabled:opacity-60 cursor-pointer"
                          >
                            {savingCategory === key ? "Saving..." : "Save"}
                          </button>
                        </div>

                        {hasConflict && (
                          <div
                            role="alert"
                            className="flex items-start gap-gutter-sm p-gutter-sm rounded bg-danger border border-danger-border text-on-danger text-xs tabular-nums"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-rose mt-1.5 shrink-0" />
                            <span>{conflictError.message}</span>
                          </div>
                        )}
                      </form>
                    );
                  })}

                  {missingCategories.length > 0 && (
                    <form
                      onSubmit={handleAddCategoryNeed}
                      className="pt-gutter-md border-t border-outline flex flex-col gap-2"
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                        Add Category Need
                      </span>
                      <div className="flex items-center gap-2">
                        <select
                          value={newCategory}
                          onChange={(e) =>
                            setNewCategory(e.target.value as BundleCategory)
                          }
                          className="px-2.5 py-2 rounded bg-surface border border-outline text-xs text-on-surface focus:border-primary focus:outline-none"
                        >
                          {missingCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          required
                          value={newCategoryQty}
                          onChange={(e) =>
                            setNewCategoryQty(Number(e.target.value))
                          }
                          className="w-24 px-2.5 py-2 rounded bg-surface border border-outline text-sm text-on-surface tabular-nums focus:border-primary focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={addingCategory}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded bg-surface-muted border border-outline text-xs font-medium text-on-surface hover:bg-surface disabled:opacity-60 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{addingCategory ? "Adding..." : "Add"}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-on-surface-subtle">
                Select a shelter to update its requirements.
              </p>
            )}
          </aside>
        </section>

        {/* Incoming Deliveries Table */}
        <section
          id="incoming-deliveries"
          className="flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                Incoming Deliveries
                {activeShelter ? ` — ${activeShelter.name}` : ""}
              </h2>
              <p className="text-[13px] text-on-surface-subtle mt-0.5">
                Live volunteer claims and delivery progress for the selected
                shelter
              </p>
            </div>
            <span className="font-mono text-xs text-on-surface-subtle tabular-nums">
              {incomingClaims.length} claims
            </span>
          </div>

          <div className="bg-surface-elevated border border-outline rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface border-b border-outline">
                <tr>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Claim ID
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Bundle
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Category
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-right text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Qty
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Volunteer
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Status
                  </th>
                  <th className="px-gutter-lg py-gutter-md text-[11px] font-semibold uppercase tracking-wider text-on-surface-subtle">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {loadingClaims ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      Loading incoming deliveries...
                    </td>
                  </tr>
                ) : incomingClaims.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-gutter-lg py-gutter-xl text-sm text-on-surface-subtle"
                    >
                      No incoming claims or deliveries for this shelter yet.
                    </td>
                  </tr>
                ) : (
                  incomingClaims.map((claim) => (
                    <tr
                      key={claim.claimId}
                      className="hover:bg-surface transition-colors"
                    >
                      <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface tabular-nums">
                        {claim.claimId}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface-muted tabular-nums">
                        {claim.bundleId}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <span className="text-xs font-medium px-2 py-0.5 rounded bg-surface-muted text-on-surface-muted">
                          {claim.category}
                        </span>
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-right text-sm text-on-surface tabular-nums">
                        {claim.quantity}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface-muted">
                        {claim.volunteerId.slice(0, 12)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-medium ${
                            CLAIM_STATUS_BADGE[claim.status]
                          }`}
                        >
                          {claim.status}
                        </span>
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-xs text-on-surface-subtle tabular-nums">
                        {new Date(claim.updatedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </DashboardShell>
    </ProtectedRoute>
  );
}
