export type BundleCategory =
  | "BLANKET"
  | "JACKET"
  | "SWEATER"
  | "THERMAL"
  | "SOCKS";

export const BUNDLE_CATEGORIES: BundleCategory[] = [
  "BLANKET",
  "JACKET",
  "SWEATER",
  "THERMAL",
  "SOCKS",
];

export type BundleStatus =
  | "AVAILABLE"
  | "CLAIMED"
  | "PICKED_UP"
  | "DELIVERED"
  | "EXPIRED"
  | "CANCELLED";

export type ClaimStatus =
  | "CLAIMED"
  | "PICKED_UP"
  | "DELIVERED"
  | "EXPIRED"
  | "CANCELLED";

export interface CollectionPoint {
  pointId: string;
  name: string;
  city: string;
  address: string;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
}

export interface DonationBundle {
  bundleId: string;
  pointId: string;
  category: BundleCategory;
  quantity: number;
  status: BundleStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ShelterNeed {
  shelterId: string;
  category: BundleCategory;
  requiredQty: number;
  reservedQty: number;
  deliveredQty: number;
  version: number;
  updatedAt: string;
}

export interface ShelterWithNeeds {
  shelterId: string;
  name: string;
  city: string;
  address: string;
  status: "ACTIVE" | "INACTIVE";
  needs: ShelterNeed[];
}

export interface Claim {
  claimId: string;
  bundleId: string;
  pointId: string;
  shelterId: string;
  volunteerId: string;
  category: BundleCategory;
  quantity: number;
  status: ClaimStatus;
  pickedUpAt?: string;
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: number;
}

export interface ClaimBundleResponse {
  claimId: string;
  bundleId: string;
  shelterId: string;
  status: ClaimStatus;
  expiresAt: number;
  idempotentRetry?: boolean;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
      return "/api/proxy";
    }
  }
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").trim();
  return base.replace(/\/+$/, "");
}

async function apiRequest<T>(
  path: string,
  idToken: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      500,
      "CONFIG_ERROR",
      "NEXT_PUBLIC_API_URL is not configured in apps/web/.env.local"
    );
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${idToken}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    unauthorizedHandler?.();
    throw new ApiError(401, "UNAUTHORIZED", "Session expired or invalid");
  }

  const payload = (await res.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { code?: string; message?: string } }
    | null;

  if (!res.ok || !payload || !payload.success) {
    const code =
      payload && !payload.success && payload.error?.code
        ? payload.error.code
        : `HTTP_${res.status}`;
    const message =
      payload && !payload.success && payload.error?.message
        ? payload.error.message
        : `Request failed with status ${res.status}`;
    throw new ApiError(res.status, code, message);
  }

  return payload.data;
}

export const api = {
  getPoints: (idToken: string) =>
    apiRequest<{ items: CollectionPoint[]; count: number }>("/points", idToken),

  createPoint: (
    idToken: string,
    body: { name: string; city: string; address: string }
  ) =>
    apiRequest<CollectionPoint>("/points", idToken, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getBundles: (
    idToken: string,
    pointId: string,
    category?: BundleCategory | ""
  ) => {
    const params = new URLSearchParams({ pointId });
    if (category) {
      params.set("category", category);
    }
    return apiRequest<{ items: DonationBundle[]; count: number }>(
      `/bundles?${params.toString()}`,
      idToken
    );
  },

  createBundle: (
    idToken: string,
    body: { pointId: string; category: BundleCategory; quantity: number }
  ) =>
    apiRequest<DonationBundle>("/bundles", idToken, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  claimBundle: (idToken: string, bundleId: string, shelterId: string) =>
    apiRequest<ClaimBundleResponse>(`/bundles/${bundleId}/claim`, idToken, {
      method: "POST",
      headers: {
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ shelterId }),
    }),

  getMyClaims: (idToken: string) =>
    apiRequest<Claim[]>("/volunteers/me/claims", idToken),

  pickupClaim: (idToken: string, claimId: string) =>
    apiRequest<Claim>(`/claims/${claimId}/pickup`, idToken, {
      method: "POST",
    }),

  deliverClaim: (idToken: string, claimId: string) =>
    apiRequest<Claim>(`/claims/${claimId}/deliver`, idToken, {
      method: "POST",
    }),

  getShelters: (idToken: string) =>
    apiRequest<{ items: ShelterWithNeeds[]; count: number }>(
      "/shelters",
      idToken
    ),

  getShelterClaims: (idToken: string, shelterId: string) =>
    apiRequest<{ items: Claim[]; count: number }>(
      `/shelters/${shelterId}/claims`,
      idToken
    ),

  updateShelterNeed: (
    idToken: string,
    shelterId: string,
    body: { category: BundleCategory; requiredQty: number }
  ) =>
    apiRequest<ShelterNeed>(`/shelters/${shelterId}/needs`, idToken, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
};
