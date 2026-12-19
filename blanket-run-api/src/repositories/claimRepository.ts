import crypto from "node:crypto";
import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  BundleStatus,
  type Claim,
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
import { listShelterIds } from "./shelterRepository";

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

function toClaim(item: ClaimItem): Claim {
  return {
    claimId: item.claimId,
    bundleId: item.bundleId,
    pointId: item.pointId,
    shelterId: item.shelterId,
    volunteerId: item.volunteerId,
    category: item.category,
    quantity: item.quantity,
    status: item.status,
    ...(item.pickedUpAt ? { pickedUpAt: item.pickedUpAt } : {}),
    ...(item.deliveredAt ? { deliveredAt: item.deliveredAt } : {}),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    expiresAt: item.expiresAt,
  };
}

export async function listVolunteerClaims(
  volunteerId: string
): Promise<Claim[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const claims: Claim[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :gsi2pk",
        ExpressionAttributeValues: {
          ":gsi2pk": KeyBuilder.claimGSI2PK(volunteerId),
        },
        ScanIndexForward: false,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );

    for (const raw of result.Items ?? []) {
      claims.push(toClaim(raw as ClaimItem));
    }

    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return claims;
}

export async function listShelterClaims(
  shelterId: string
): Promise<Claim[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const claims: Claim[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :gsi3pk",
        ExpressionAttributeValues: {
          ":gsi3pk": KeyBuilder.claimGSI3PK(shelterId),
        },
        ScanIndexForward: false,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );

    for (const raw of result.Items ?? []) {
      claims.push(toClaim(raw as ClaimItem));
    }

    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return claims;
}

export type ClaimTransitionOutcome =
  | { outcome: "UPDATED"; data: Claim }
  | { outcome: "NOT_FOUND"; message: string }
  | { outcome: "CONFLICT"; message: string };

export async function pickupClaim(
  claimId: string,
  volunteerId: string
): Promise<ClaimTransitionOutcome> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const nowEpoch = Math.floor(nowDate.getTime() / 1000);

  try {
    const result = await client.send(
      new UpdateCommand({
        TableName: tableName,
        Key: {
          PK: KeyBuilder.claimPK(claimId),
          SK: KeyBuilder.metaSK(),
        },
        UpdateExpression:
          "SET #status = :pickedUp, pickedUpAt = :now, updatedAt = :now, GSI3SK = :newGsi3Sk",
        ConditionExpression:
          "attribute_exists(PK) AND #status = :claimed AND volunteerId = :volunteerId",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":pickedUp": ClaimStatus.PICKED_UP,
          ":claimed": ClaimStatus.CLAIMED,
          ":volunteerId": volunteerId,
          ":now": nowIso,
          ":newGsi3Sk": KeyBuilder.claimGSI3SK(
            ClaimStatus.PICKED_UP,
            nowEpoch,
            claimId
          ),
        },
        ReturnValues: "ALL_NEW",
      })
    );

    return {
      outcome: "UPDATED",
      data: toClaim(result.Attributes as ClaimItem),
    };
  } catch (error) {
    if (
      error instanceof ConditionalCheckFailedException ||
      (error instanceof Error &&
        error.name === "ConditionalCheckFailedException")
    ) {
      const existing = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.claimPK(claimId),
            SK: KeyBuilder.metaSK(),
          },
        })
      );

      const claim = existing?.Item as ClaimItem | undefined;
      if (!claim) {
        return {
          outcome: "NOT_FOUND",
          message: `Claim '${claimId}' not found`,
        };
      }

      if (claim.volunteerId !== volunteerId) {
        return {
          outcome: "CONFLICT",
          message: "Claim belongs to another volunteer",
        };
      }

      return {
        outcome: "CONFLICT",
        message: `Claim cannot be picked up from status '${claim.status}'`,
      };
    }

    throw error;
  }
}

export async function deliverClaim(
  claimId: string,
  volunteerId: string
): Promise<ClaimTransitionOutcome> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const existing = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.claimPK(claimId),
        SK: KeyBuilder.metaSK(),
      },
    })
  );

  const claim = existing?.Item as ClaimItem | undefined;
  if (!claim) {
    return {
      outcome: "NOT_FOUND",
      message: `Claim '${claimId}' not found`,
    };
  }

  if (claim.volunteerId !== volunteerId) {
    return {
      outcome: "CONFLICT",
      message: "Claim belongs to another volunteer",
    };
  }

  if (claim.status !== ClaimStatus.PICKED_UP) {
    return {
      outcome: "CONFLICT",
      message: `Claim cannot be delivered from status '${claim.status}'`,
    };
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const nowEpoch = Math.floor(nowDate.getTime() / 1000);

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: tableName,
              Key: {
                PK: KeyBuilder.claimPK(claimId),
                SK: KeyBuilder.metaSK(),
              },
              UpdateExpression:
                "SET #status = :delivered, deliveredAt = :now, updatedAt = :now, GSI3SK = :newGsi3Sk",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :pickedUp AND volunteerId = :volunteerId",
              ExpressionAttributeNames: {
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":delivered": ClaimStatus.DELIVERED,
                ":pickedUp": ClaimStatus.PICKED_UP,
                ":volunteerId": volunteerId,
                ":now": nowIso,
                ":newGsi3Sk": KeyBuilder.claimGSI3SK(
                  ClaimStatus.DELIVERED,
                  nowEpoch,
                  claimId
                ),
              },
            },
          },
          {
            Update: {
              TableName: tableName,
              Key: {
                PK: KeyBuilder.bundlePK(claim.bundleId),
                SK: KeyBuilder.metaSK(),
              },
              UpdateExpression:
                "SET #status = :delivered, updatedAt = :now, #version = #version + :one",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :claimed AND claimId = :claimId",
              ExpressionAttributeNames: {
                "#status": "status",
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":delivered": BundleStatus.DELIVERED,
                ":claimed": BundleStatus.CLAIMED,
                ":claimId": claimId,
                ":now": nowIso,
                ":one": 1,
              },
            },
          },
          {
            Update: {
              TableName: tableName,
              Key: {
                PK: KeyBuilder.shelterPK(claim.shelterId),
                SK: KeyBuilder.shelterNeedSK(claim.category),
              },
              UpdateExpression:
                "SET reservedQty = reservedQty - :qty, deliveredQty = deliveredQty + :qty, #version = #version + :one, updatedAt = :now",
              ConditionExpression:
                "attribute_exists(PK) AND reservedQty >= :qty",
              ExpressionAttributeNames: {
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":qty": claim.quantity,
                ":one": 1,
                ":now": nowIso,
              },
            },
          },
        ],
      })
    );

    return {
      outcome: "UPDATED",
      data: toClaim({
        ...claim,
        status: ClaimStatus.DELIVERED,
        deliveredAt: nowIso,
        updatedAt: nowIso,
      }),
    };
  } catch (error) {
    if (
      error instanceof TransactionCanceledException ||
      (error instanceof Error && error.name === "TransactionCanceledException")
    ) {
      return {
        outcome: "CONFLICT",
        message: "Delivery conflicted with a concurrent state change",
      };
    }

    throw error;
  }
}

export interface ExpireClaimsSummary {
  scannedShelters: number;
  expiredCount: number;
  skippedCount: number;
}

export async function expireOverdueClaims(
  nowEpochSeconds?: number
): Promise<ExpireClaimsSummary> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const nowEpoch = nowEpochSeconds ?? Math.floor(nowDate.getTime() / 1000);

  const shelterIds = await listShelterIds();
  let expiredCount = 0;
  let skippedCount = 0;

  for (const shelterId of shelterIds) {
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: "GSI3",
          KeyConditionExpression:
            "GSI3PK = :gsi3pk AND GSI3SK BETWEEN :minSk AND :maxSk",
          ExpressionAttributeValues: {
            ":gsi3pk": KeyBuilder.claimGSI3PK(shelterId),
            ":minSk": `STATUS#${ClaimStatus.CLAIMED}#`,
            ":maxSk": `STATUS#${ClaimStatus.CLAIMED}#${nowEpoch}#~`,
          },
          ExclusiveStartKey: exclusiveStartKey,
        })
      );

      for (const raw of result.Items ?? []) {
        const claim = raw as ClaimItem;
        if (
          claim.status !== ClaimStatus.CLAIMED ||
          claim.expiresAt > nowEpoch
        ) {
          skippedCount += 1;
          continue;
        }

        try {
          await client.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Update: {
                    TableName: tableName,
                    Key: {
                      PK: KeyBuilder.claimPK(claim.claimId),
                      SK: KeyBuilder.metaSK(),
                    },
                    UpdateExpression:
                      "SET #status = :expired, updatedAt = :now, GSI3SK = :newGsi3Sk",
                    ConditionExpression:
                      "attribute_exists(PK) AND #status = :claimed",
                    ExpressionAttributeNames: {
                      "#status": "status",
                    },
                    ExpressionAttributeValues: {
                      ":expired": ClaimStatus.EXPIRED,
                      ":claimed": ClaimStatus.CLAIMED,
                      ":now": nowIso,
                      ":newGsi3Sk": KeyBuilder.claimGSI3SK(
                        ClaimStatus.EXPIRED,
                        nowEpoch,
                        claim.claimId
                      ),
                    },
                  },
                },
                {
                  Update: {
                    TableName: tableName,
                    Key: {
                      PK: KeyBuilder.bundlePK(claim.bundleId),
                      SK: KeyBuilder.metaSK(),
                    },
                    UpdateExpression:
                      "SET #status = :available, #version = #version + :one, updatedAt = :now, GSI1PK = :gsi1pk, GSI1SK = :gsi1sk REMOVE claimedBy, claimId",
                    ConditionExpression:
                      "attribute_exists(PK) AND #status = :claimed AND claimId = :claimId",
                    ExpressionAttributeNames: {
                      "#status": "status",
                      "#version": "version",
                    },
                    ExpressionAttributeValues: {
                      ":available": BundleStatus.AVAILABLE,
                      ":claimed": BundleStatus.CLAIMED,
                      ":claimId": claim.claimId,
                      ":one": 1,
                      ":now": nowIso,
                      ":gsi1pk": KeyBuilder.bundleAvailableGSI1PK(claim.pointId),
                      ":gsi1sk": KeyBuilder.bundleGSI1SK(
                        claim.category,
                        claim.bundleId
                      ),
                    },
                  },
                },
                {
                  Update: {
                    TableName: tableName,
                    Key: {
                      PK: KeyBuilder.shelterPK(claim.shelterId),
                      SK: KeyBuilder.shelterNeedSK(claim.category),
                    },
                    UpdateExpression:
                      "SET reservedQty = reservedQty - :qty, #version = #version + :one, updatedAt = :now",
                    ConditionExpression:
                      "attribute_exists(PK) AND reservedQty >= :qty",
                    ExpressionAttributeNames: {
                      "#version": "version",
                    },
                    ExpressionAttributeValues: {
                      ":qty": claim.quantity,
                      ":one": 1,
                      ":now": nowIso,
                    },
                  },
                },
              ],
            })
          );

          expiredCount += 1;
        } catch (error) {
          if (
            error instanceof TransactionCanceledException ||
            (error instanceof Error &&
              error.name === "TransactionCanceledException")
          ) {
            skippedCount += 1;
            continue;
          }

          throw error;
        }
      }

      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);
  }

  return {
    scannedShelters: shelterIds.length,
    expiredCount,
    skippedCount,
  };
}
