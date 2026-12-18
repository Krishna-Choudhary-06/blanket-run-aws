import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { handler as claimBundleHandler } from "../../src/handlers/claims/claimBundle";
import { computeRequestHash } from "../../src/repositories/claimRepository";
import {
  BundleCategory,
  BundleStatus,
  ClaimStatus,
} from "../../src/types/entities";

const ddbMock = mockClient(DynamoDBDocumentClient);
const mockContext = {} as Context;

function makeClaimEvent(
  bundleId: string,
  body: unknown,
  headers: Record<string, string> = {},
  volunteerId: string | null = "VOL_1"
): APIGatewayProxyEvent {
  return {
    body: body === null ? null : JSON.stringify(body),
    headers,
    multiValueHeaders: {},
    httpMethod: "POST",
    isBase64Encoded: false,
    path: `/bundles/${bundleId}/claim`,
    pathParameters: { bundleId },
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: (volunteerId
      ? {
          authorizer: {
            jwt: {
              claims: {
                sub: volunteerId,
                "cognito:groups": ["VOLUNTEER"],
              },
            },
          },
        }
      : {}) as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
  };
}

const sampleBundle = {
  PK: "BUNDLE#BND_1",
  SK: "META",
  bundleId: "BND_1",
  pointId: "PT_1",
  category: BundleCategory.BLANKET,
  quantity: 5,
  status: BundleStatus.AVAILABLE,
  version: 1,
};

const sampleNeed = {
  PK: "SHELTER#SH_1",
  SK: "NEED#BLANKET",
  shelterId: "SH_1",
  category: BundleCategory.BLANKET,
  requiredQty: 20,
  reservedQty: 0,
  deliveredQty: 0,
  version: 1,
};

describe("M2 Atomic Claim & Idempotency Unit Tests", () => {
  beforeEach(() => {
    ddbMock.reset();
    process.env.TABLE_NAME = "BlanketRunTable";
  });

  it("returns 400 when Idempotency-Key or shelterId is missing, and 401 when JWT claims are missing", async () => {
    const missingIdempotency = await claimBundleHandler(
      makeClaimEvent("BND_1", { shelterId: "SH_1" }, {}),
      mockContext,
      () => {}
    );
    expect(missingIdempotency?.statusCode).toBe(400);

    const missingVolunteer = await claimBundleHandler(
      makeClaimEvent("BND_1", { shelterId: "SH_1" }, { "Idempotency-Key": "key-1" }, null),
      mockContext,
      () => {}
    );
    expect(missingVolunteer?.statusCode).toBe(401);

    const missingShelter = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        {},
        { "Idempotency-Key": "key-1" }
      ),
      mockContext,
      () => {}
    );
    expect(missingShelter?.statusCode).toBe(400);
  });

  it("returns 201 Created and executes 4-item TransactWriteCommand on first claim", async () => {
    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined }) // Idempotency miss
      .resolvesOnce({ Item: sampleBundle }) // Bundle
      .resolvesOnce({ Item: sampleNeed }); // ShelterNeed
    ddbMock.on(TransactWriteCommand).resolves({});

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-001", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(201);
    const body = JSON.parse(res!.body);
    expect(body.success).toBe(true);
    expect(body.data.bundleId).toBe("BND_1");
    expect(body.data.shelterId).toBe("SH_1");
    expect(body.data.status).toBe(ClaimStatus.CLAIMED);
    expect(body.data.claimId).toMatch(/^clm_/);

    const txCalls = ddbMock.commandCalls(TransactWriteCommand);
    expect(txCalls).toHaveLength(1);
    const items = txCalls[0].args[0].input.TransactItems!;
    expect(items).toHaveLength(4);
    expect(items[0].Update?.UpdateExpression).toContain("REMOVE GSI1PK, GSI1SK");
    expect(items[1].Put?.Item?.GSI2PK).toBe("VOLUNTEER#VOL_1");
    expect(items[1].Put?.Item?.GSI3PK).toBe("SHELTER#SH_1");
    expect(items[2].Update?.ConditionExpression).toContain(
      "requiredQty >= :newTotal"
    );
    expect(items[3].Put?.Item?.PK).toBe("IDEMPOTENCY#VOL_1#req-001");
  });

  it("returns 200 OK with idempotentRetry: true when same Idempotency-Key and payload are retried", async () => {
    const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
    const snapshot = {
      claimId: "clm_existing_123",
      bundleId: "BND_1",
      shelterId: "SH_1",
      status: ClaimStatus.CLAIMED,
      expiresAt: futureEpoch,
    };

    ddbMock.on(GetCommand).resolvesOnce({
      Item: {
        PK: "IDEMPOTENCY#VOL_1#req-001",
        SK: "META",
        claimId: "clm_existing_123",
        bundleId: "BND_1",
        shelterId: "SH_1",
        requestHash: computeRequestHash("BND_1", "SH_1"),
        status: ClaimStatus.CLAIMED,
        responseSnapshot: JSON.stringify(snapshot),
        createdAt: "2026-12-18T00:00:00.000Z",
        expiresAt: futureEpoch,
      },
    });

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-001", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(200);
    const body = JSON.parse(res!.body);
    expect(body.data.claimId).toBe("clm_existing_123");
    expect(body.data.idempotentRetry).toBe(true);
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it("returns 409 Conflict when same Idempotency-Key is reused for a different payload", async () => {
    const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
    ddbMock.on(GetCommand).resolvesOnce({
      Item: {
        PK: "IDEMPOTENCY#VOL_1#req-001",
        SK: "META",
        requestHash: computeRequestHash("BND_1", "SH_1"),
        expiresAt: futureEpoch,
      },
    });

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_OTHER" },
        { "Idempotency-Key": "req-001", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(409);
  });

  it("returns 404 when bundle or shelter need does not exist", async () => {
    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined })
      .resolvesOnce({ Item: undefined });

    const missingBundle = await claimBundleHandler(
      makeClaimEvent(
        "BND_404",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-404", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );
    expect(missingBundle?.statusCode).toBe(404);

    ddbMock.reset();
    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined })
      .resolvesOnce({ Item: sampleBundle })
      .resolvesOnce({ Item: undefined });

    const missingNeed = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_404" },
        { "Idempotency-Key": "req-404-need", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );
    expect(missingNeed?.statusCode).toBe(404);
  });

  it("maps TransactionCanceledException CancellationReasons[0] (Bundle) to 409", async () => {
    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined })
      .resolvesOnce({ Item: sampleBundle })
      .resolvesOnce({ Item: sampleNeed });

    const txErr = new TransactionCanceledException({
      $metadata: {},
      message: "Transaction cancelled",
      CancellationReasons: [
        { Code: "ConditionalCheckFailed" },
        { Code: "None" },
        { Code: "None" },
        { Code: "None" },
      ],
    });
    ddbMock.on(TransactWriteCommand).rejects(txErr);

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-race-1", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(409);
    const body = JSON.parse(res!.body);
    expect(body.error.message).toBe("Bundle is no longer available");
  });

  it("maps TransactionCanceledException CancellationReasons[2] (ShelterNeed) to 409", async () => {
    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined })
      .resolvesOnce({ Item: sampleBundle })
      .resolvesOnce({ Item: sampleNeed });

    const txErr = new TransactionCanceledException({
      $metadata: {},
      message: "Transaction cancelled",
      CancellationReasons: [
        { Code: "None" },
        { Code: "None" },
        { Code: "ConditionalCheckFailed" },
        { Code: "None" },
      ],
    });
    ddbMock.on(TransactWriteCommand).rejects(txErr);

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-race-2", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(409);
    const body = JSON.parse(res!.body);
    expect(body.error.message).toBe(
      "Shelter does not have enough remaining capacity for this category"
    );
  });

  it("maps TransactionCanceledException CancellationReasons[3] (Idempotency race) to 200 replay", async () => {
    const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
    const snapshot = {
      claimId: "clm_winner_999",
      bundleId: "BND_1",
      shelterId: "SH_1",
      status: ClaimStatus.CLAIMED,
      expiresAt: futureEpoch,
    };

    ddbMock
      .on(GetCommand)
      .resolvesOnce({ Item: undefined }) // Initial check missed
      .resolvesOnce({ Item: sampleBundle })
      .resolvesOnce({ Item: sampleNeed })
      .resolvesOnce({
        // Re-fetch after CancellationReasons[3]
        Item: {
          PK: "IDEMPOTENCY#VOL_1#req-race-3",
          SK: "META",
          claimId: "clm_winner_999",
          bundleId: "BND_1",
          shelterId: "SH_1",
          requestHash: computeRequestHash("BND_1", "SH_1"),
          status: ClaimStatus.CLAIMED,
          responseSnapshot: JSON.stringify(snapshot),
          createdAt: "2026-12-18T00:00:00.000Z",
          expiresAt: futureEpoch,
        },
      });

    const txErr = new TransactionCanceledException({
      $metadata: {},
      message: "Transaction cancelled",
      CancellationReasons: [
        { Code: "None" },
        { Code: "None" },
        { Code: "None" },
        { Code: "ConditionalCheckFailed" },
      ],
    });
    ddbMock.on(TransactWriteCommand).rejects(txErr);

    const res = await claimBundleHandler(
      makeClaimEvent(
        "BND_1",
        { shelterId: "SH_1" },
        { "Idempotency-Key": "req-race-3", "x-volunteer-id": "VOL_1" }
      ),
      mockContext,
      () => {}
    );

    expect(res?.statusCode).toBe(200);
    const body = JSON.parse(res!.body);
    expect(body.data.claimId).toBe("clm_winner_999");
    expect(body.data.idempotentRetry).toBe(true);
  });
});
