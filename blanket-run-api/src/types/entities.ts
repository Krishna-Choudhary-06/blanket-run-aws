export enum BundleCategory {
  BLANKET = "BLANKET",
  JACKET = "JACKET",
  SWEATER = "SWEATER",
  THERMAL = "THERMAL",
  SOCKS = "SOCKS",
}

export enum BundleStatus {
  AVAILABLE = "AVAILABLE",
  CLAIMED = "CLAIMED",
  PICKED_UP = "PICKED_UP",
  DELIVERED = "DELIVERED",
  EXPIRED = "EXPIRED",
  CANCELLED = "CANCELLED",
}

export enum ClaimStatus {
  CLAIMED = "CLAIMED",
  PICKED_UP = "PICKED_UP",
  DELIVERED = "DELIVERED",
  EXPIRED = "EXPIRED",
  CANCELLED = "CANCELLED",
}

export type ActiveStatus = "ACTIVE" | "INACTIVE";

export interface CollectionPoint {
  pointId: string;
  name: string;
  city: string;
  address: string;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionPointItem extends CollectionPoint {
  PK: `POINT#${string}`;
  SK: "META";
  entityType: "COLLECTION_POINT";
}

export interface DonationBundle {
  bundleId: string;
  pointId: string;
  category: BundleCategory;
  quantity: number;
  status: BundleStatus;
  version: number;
  claimId?: string;
  claimedBy?: string;
  shelterId?: string;
  claimExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DonationBundleItem extends DonationBundle {
  PK: `BUNDLE#${string}`;
  SK: "META";
  GSI1PK?: `POINT#${string}#STATUS#${BundleStatus}`;
  GSI1SK?: `CATEGORY#${BundleCategory}#${string}`;
  entityType: "DONATION_BUNDLE";
}

export interface Shelter {
  shelterId: string;
  name: string;
  city: string;
  address: string;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ShelterItem extends Shelter {
  PK: `SHELTER#${string}`;
  SK: "META";
  entityType: "SHELTER";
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

export interface ShelterNeedItem extends ShelterNeed {
  PK: `SHELTER#${string}`;
  SK: `NEED#${BundleCategory}`;
  entityType: "SHELTER_NEED";
}

export interface ShelterWithNeeds extends Shelter {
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

export interface ClaimItem extends Claim {
  PK: `CLAIM#${string}`;
  SK: "META";
  GSI2PK: `VOLUNTEER#${string}`;
  GSI2SK: `CLAIM#${string}#${string}`;
  GSI3PK: `SHELTER#${string}`;
  GSI3SK: `STATUS#${ClaimStatus}#${number}#${string}`;
  entityType: "CLAIM";
}

export interface ClaimBundleResponse {
  claimId: string;
  bundleId: string;
  shelterId: string;
  status: ClaimStatus;
  expiresAt: number;
  idempotentRetry?: boolean;
}

export interface IdempotencyRecord {
  claimId: string;
  bundleId: string;
  shelterId: string;
  requestHash: string;
  status: ClaimStatus;
  responseSnapshot: string;
  createdAt: string;
  expiresAt: number;
}

export interface IdempotencyRecordItem extends IdempotencyRecord {
  PK: `IDEMPOTENCY#${string}#${string}`;
  SK: "META";
  entityType: "IDEMPOTENCY";
}

export const KeyBuilder = {
  pointPK: (pointId: string): `POINT#${string}` => `POINT#${pointId}`,
  metaSK: (): "META" => "META",
  bundlePK: (bundleId: string): `BUNDLE#${string}` => `BUNDLE#${bundleId}`,
  bundleAvailableGSI1PK: (
    pointId: string
  ): `POINT#${string}#STATUS#${BundleStatus.AVAILABLE}` =>
    `POINT#${pointId}#STATUS#${BundleStatus.AVAILABLE}`,
  bundleGSI1SK: (
    category: BundleCategory,
    bundleId: string
  ): `CATEGORY#${BundleCategory}#${string}` =>
    `CATEGORY#${category}#${bundleId}`,
  bundleCategoryPrefix: (
    category: BundleCategory
  ): `CATEGORY#${BundleCategory}#` => `CATEGORY#${category}#`,
  shelterPK: (shelterId: string): `SHELTER#${string}` =>
    `SHELTER#${shelterId}`,
  shelterNeedSK: (category: BundleCategory): `NEED#${BundleCategory}` =>
    `NEED#${category}`,
  claimPK: (claimId: string): `CLAIM#${string}` => `CLAIM#${claimId}`,
  claimGSI2PK: (volunteerId: string): `VOLUNTEER#${string}` =>
    `VOLUNTEER#${volunteerId}`,
  claimGSI2SK: (
    createdAt: string,
    claimId: string
  ): `CLAIM#${string}#${string}` => `CLAIM#${createdAt}#${claimId}`,
  claimGSI3PK: (shelterId: string): `SHELTER#${string}` =>
    `SHELTER#${shelterId}`,
  claimGSI3SK: (
    status: ClaimStatus,
    expiresAt: number,
    claimId: string
  ): `STATUS#${ClaimStatus}#${number}#${string}` =>
    `STATUS#${status}#${expiresAt}#${claimId}`,
  idempotencyPK: (
    volunteerId: string,
    idempotencyKey: string
  ): `IDEMPOTENCY#${string}#${string}` =>
    `IDEMPOTENCY#${volunteerId}#${idempotencyKey}`,
} as const;
