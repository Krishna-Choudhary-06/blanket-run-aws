import crypto from "node:crypto";
import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import {
  BundleStatus,
  type ClaimBundleResponse,
  type ClaimItem,
  ClaimStatus,
  type DonationBundleItem,
  type IdempotencyRecord,
  type IdempotencyRecordItem,
  KeyBuilder,
  type ShelterNeedItem,
} from "../types/entities";
import { getDynamoDBDocumentClient, getTableName } from "../utils/dynamodb";
import type { ClaimBundleInput } from "../validators/schemas";

const CLAIM_EXPIRATION_SECONDS = 20 * 60;
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export type ClaimBundleOutcome =
  | { outcome: "CREATED"; data: ClaimBundleResponse }
  | { outcome: "IDEMPOTENT_REPLAY"; data: ClaimBundleResponse }
  | { outcome: "NOT_FOUND"; message: string }
  | { outcome: "CONFLICT"; message: string };

export function computeRequestHash(
  bundleId: string,
  shelterId: string
): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ bundleId, shelterId }))
    .digest("hex");
}

function toIdempotencyRecord(
  item: IdempotencyRecordItem
): IdempotencyRecord {
  return {
    claimId: item.claimId,
    bundleId: item.bundleId,
    shelterId: item.shelterId,
    requestHash: item.requestHash,
    status: item.status,
    responseSnapshot: item.responseSnapshot,
    createdAt: item.createdAt,
    expiresAt: item.expiresAt,
  };
}

function parseSnapshot(record: IdempotencyRecord): ClaimBundleResponse {
  const parsed = JSON.parse(record.responseSnapshot) as ClaimBundleResponse;
  return {
    ...parsed,
    idempotentRetry: true,
  };
}

export async function getIdempotencyRecord(
  volunteerId: string,
  idempotencyKey: string
): Promise<IdempotencyRecord | null> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.idempotencyPK(volunteerId, idempotencyKey),
        SK: KeyBuilder.metaSK(),
      },
    })
  );

  if (!result?.Item) {
    return null;
  }

  return toIdempotencyRecord(result.Item as IdempotencyRecordItem);
}

export async function claimBundleAtomically(
  input: ClaimBundleInput
): Promise<ClaimBundleOutcome> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const nowEpoch = Math.floor(nowDate.getTime() / 1000);
  const requestHash = computeRequestHash(input.bundleId, input.shelterId);

  // Step A: Pre-transaction idempotency check
  const existingIdempotency = await getIdempotencyRecord(
    input.volunteerId,
    input.idempotencyKey
  );

  if (existingIdempotency && existingIdempotency.expiresAt > nowEpoch) {
    if (existingIdempotency.requestHash === requestHash) {
      return {
        outcome: "IDEMPOTENT_REPLAY",
        data: parseSnapshot(existingIdempotency),
      };
    }
    return {
      outcome: "CONFLICT",
      message: "Idempotency-Key already used with different request parameters",
    };
  }

  // Step B: Pre-fetch bundle and shelter need
  const bundleResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.bundlePK(input.bundleId),
        SK: KeyBuilder.metaSK(),
      },
    })
  );

  const bundle = bundleResult?.Item as DonationBundleItem | undefined;
  if (!bundle) {
    return {
      outcome: "NOT_FOUND",
      message: `Donation bundle '${input.bundleId}' not found`,
    };
  }

  if (bundle.status !== BundleStatus.AVAILABLE) {
    return {
      outcome: "CONFLICT",
      message: "Bundle is no longer available",
    };
  }

  const needResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.shelterPK(input.shelterId),
        SK: KeyBuilder.shelterNeedSK(bundle.category),
      },
    })
  );

  const need = needResult?.Item as ShelterNeedItem | undefined;
  if (!need) {
    return {
      outcome: "NOT_FOUND",
      message: `Shelter need for '${input.shelterId}' and category '${bundle.category}' not found`,
    };
  }

  const newTotalReservedAndDelivered =
    need.reservedQty + need.deliveredQty + bundle.quantity;
  if (need.requiredQty < newTotalReservedAndDelivered) {
    return {
      outcome: "CONFLICT",
      message: "Shelter does not have enough remaining capacity for this category",
    };
  }

  // Step C: Single atomic TransactWriteItems (4 operations)
  const claimId = `clm_${crypto.randomUUID()}`;
  const claimExpiresAt = nowEpoch + CLAIM_EXPIRATION_SECONDS;
  const idempotencyExpiresAt = nowEpoch + IDEMPOTENCY_TTL_SECONDS;

  const responsePayload: ClaimBundleResponse = {
    claimId,
    bundleId: input.bundleId,
    shelterId: input.shelterId,
    status: ClaimStatus.CLAIMED,
    expiresAt: claimExpiresAt,
  };

  const claimItem: ClaimItem = {
    PK: KeyBuilder.claimPK(claimId),
    SK: KeyBuilder.metaSK(),
    GSI2PK: KeyBuilder.claimGSI2PK(input.volunteerId),
    GSI2SK: KeyBuilder.claimGSI2SK(nowIso, claimId),
    GSI3PK: KeyBuilder.claimGSI3PK(input.shelterId),
    GSI3SK: KeyBuilder.claimGSI3SK(ClaimStatus.CLAIMED, claimExpiresAt, claimId),
    entityType: "CLAIM",
    claimId,
    bundleId: input.bundleId,
    pointId: bundle.pointId,
    shelterId: input.shelterId,
    volunteerId: input.volunteerId,
    category: bundle.category,
    quantity: bundle.quantity,
    status: ClaimStatus.CLAIMED,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt: claimExpiresAt,
  };

  const idempotencyItem: IdempotencyRecordItem = {
    PK: KeyBuilder.idempotencyPK(input.volunteerId, input.idempotencyKey),
    SK: KeyBuilder.metaSK(),
    entityType: "IDEMPOTENCY",
    claimId,
    bundleId: input.bundleId,
    shelterId: input.shelterId,
    requestHash,
    status: ClaimStatus.CLAIMED,
    responseSnapshot: JSON.stringify(responsePayload),
    createdAt: nowIso,
    expiresAt: idempotencyExpiresAt,
  };

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          // [0] Update Bundle (AVAILABLE -> CLAIMED) and remove GSI1 attributes
          {
            Update: {
              TableName: tableName,
              Key: {
                PK: KeyBuilder.bundlePK(input.bundleId),
                SK: KeyBuilder.metaSK(),
              },
              UpdateExpression:
                "SET #status = :claimed, claimedBy = :volunteerId, claimId = :claimId, updatedAt = :now, #version = #version + :one REMOVE GSI1PK, GSI1SK",
              ConditionExpression: "#status = :available",
              ExpressionAttributeNames: {
                "#status": "status",
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":claimed": BundleStatus.CLAIMED,
                ":available": BundleStatus.AVAILABLE,
                ":volunteerId": input.volunteerId,
                ":claimId": claimId,
                ":now": nowIso,
                ":one": 1,
              },
            },
          },
          // [1] Create Claim Record
          {
            Put: {
              TableName: tableName,
              Item: claimItem,
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
          // [2] Reserve Shelter Need Capacity
          {
            Update: {
              TableName: tableName,
              Key: {
                PK: KeyBuilder.shelterPK(input.shelterId),
                SK: KeyBuilder.shelterNeedSK(bundle.category),
              },
              UpdateExpression:
                "SET reservedQty = reservedQty + :qty, #version = #version + :one, updatedAt = :now",
              ConditionExpression:
                "attribute_exists(PK) AND #version = :expectedVersion AND requiredQty >= :newTotal",
              ExpressionAttributeNames: {
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":qty": bundle.quantity,
                ":one": 1,
                ":now": nowIso,
                ":expectedVersion": need.version,
                ":newTotal": newTotalReservedAndDelivered,
              },
            },
          },
          // [3] Create Idempotency Record (24h TTL)
          {
            Put: {
              TableName: tableName,
              Item: idempotencyItem,
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
        ],
      })
    );

    return {
      outcome: "CREATED",
      data: responsePayload,
    };
  } catch (error) {
    // Step D: Transaction conflict handling
    if (
      error instanceof TransactionCanceledException ||
      (error instanceof Error && error.name === "TransactionCanceledException")
    ) {
      const reasons =
        (error as TransactionCanceledException).CancellationReasons ?? [];

      if (reasons[3]?.Code === "ConditionalCheckFailed") {
        const winningRecord = await getIdempotencyRecord(
          input.volunteerId,
          input.idempotencyKey
        );
        if (winningRecord) {
          if (winningRecord.requestHash === requestHash) {
            return {
              outcome: "IDEMPOTENT_REPLAY",
              data: parseSnapshot(winningRecord),
            };
          }
          return {
            outcome: "CONFLICT",
            message:
              "Idempotency-Key already used with different request parameters",
          };
        }
      }

      if (reasons[0]?.Code === "ConditionalCheckFailed") {
        return {
          outcome: "CONFLICT",
          message: "Bundle is no longer available",
        };
      }

      if (reasons[2]?.Code === "ConditionalCheckFailed") {
        return {
          outcome: "CONFLICT",
          message:
            "Shelter does not have enough remaining capacity for this category",
        };
      }

      return {
        outcome: "CONFLICT",
        message: "Claim transaction conflicted with a concurrent update",
      };
    }

    throw error;
  }
}
