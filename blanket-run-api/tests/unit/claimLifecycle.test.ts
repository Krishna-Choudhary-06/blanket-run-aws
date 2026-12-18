import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { handler as deliverClaimHandler } from "../../src/handlers/claims/deliverClaim";
import { handler as expireClaimsHandler } from "../../src/handlers/claims/expireClaims";
import { handler as listMyClaimsHandler } from "../../src/handlers/claims/listMyClaims";
import { handler as pickupClaimHandler } from "../../src/handlers/claims/pickupClaim";
import { handler as updateNeedHandler } from "../../src/handlers/shelters/updateNeed";
import { expireOverdueClaims } from "../../src/repositories/claimRepository";
import {
  BundleCategory,
  BundleStatus,
  ClaimStatus,
} from "../../src/types/entities";

const ddbMock = mockClient(DynamoDBDocumentClient);
const mockContext = {} as Context;

function makeEvent(
  overrides: Partial<APIGatewayProxyEvent> = {},
  role: "VOLUNTEER" | "SHELTER_MANAGER" | "ADMIN" | null = "VOLUNTEER",
  userId = "VOL_1"
): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "GET",
    isBase64Encoded: false,
    path: "/",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: (role
      ? {
          authorizer: {
            jwt: {
              claims: {
                sub: userId,
                "cognito:groups": [role],
              },
            },
          },
        }
      : {}) as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
    ...overrides,
  };
}

const sampleClaim = {
  PK: "CLAIM#clm_1",
  SK: "META",
  GSI2PK: "VOLUNTEER#VOL_1",
  GSI2SK: "CLAIM#2026-12-18T10:00:00.000Z#clm_1",
  GSI3PK: "SHELTER#SH_1",
  GSI3SK: "STATUS#CLAIMED#1797500000#clm_1",
  entityType: "CLAIM",
  claimId: "clm_1",
  bundleId: "BND_1",
  pointId: "PT_1",
  shelterId: "SH_1",
  volunteerId: "VOL_1",
  category: BundleCategory.BLANKET,
  quantity: 5,
  status: ClaimStatus.CLAIMED,
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
  expiresAt: 1797500000,
};

describe("M3 Claim Lifecycle & Expiration Unit Tests", () => {
  beforeEach(() => {
    ddbMock.reset();
    process.env.TABLE_NAME = "BlanketRunTable";
  });

  describe("GET /volunteers/me/claims", () => {
    it("queries GSI2 for the calling volunteer sorted newest first", async () => {
      ddbMock.on(QueryCommand).resolves({
        Items: [sampleClaim],
      });

      const res = await listMyClaimsHandler(
        makeEvent({
          httpMethod: "GET",
          path: "/volunteers/me/claims",
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(1);
      expect(body.data[0].claimId).toBe("clm_1");
      expect(body.data[0].volunteerId).toBe("VOL_1");
      expect(body.data[0].PK).toBeUndefined();

      const queryCalls = ddbMock.commandCalls(QueryCommand);
      expect(queryCalls).toHaveLength(1);
      expect(queryCalls[0].args[0].input).toMatchObject({
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :gsi2pk",
        ExpressionAttributeValues: { ":gsi2pk": "VOLUNTEER#VOL_1" },
        ScanIndexForward: false,
      });
    });

    it("returns 401 when JWT claims are missing", async () => {
      const res = await listMyClaimsHandler(
        makeEvent({ httpMethod: "GET", path: "/volunteers/me/claims" }, null),
        mockContext,
        () => {}
      );
      expect(res?.statusCode).toBe(401);
    });
  });

  describe("POST /claims/{claimId}/pickup", () => {
    it("returns 200 on valid CLAIMED -> PICKED_UP transition", async () => {
      ddbMock.on(UpdateCommand).resolves({
        Attributes: {
          ...sampleClaim,
          status: ClaimStatus.PICKED_UP,
          pickedUpAt: "2026-12-18T10:05:00.000Z",
        },
      });

      const res = await pickupClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.status).toBe(ClaimStatus.PICKED_UP);

      const updateCalls = ddbMock.commandCalls(UpdateCommand);
      expect(updateCalls).toHaveLength(1);
      expect(updateCalls[0].args[0].input.ConditionExpression).toBe(
        "attribute_exists(PK) AND #status = :claimed AND volunteerId = :volunteerId"
      );
    });

    it("returns 404 when claim does not exist", async () => {
      ddbMock.on(UpdateCommand).rejects(
        new ConditionalCheckFailedException({
          $metadata: {},
          message: "Conditional check failed",
        })
      );
      ddbMock.on(GetCommand).resolves({ Item: undefined });

      const res = await pickupClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_missing" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(404);
    });

    it("returns 409 when claim is already PICKED_UP or owned by another volunteer", async () => {
      ddbMock.on(UpdateCommand).rejects(
        new ConditionalCheckFailedException({
          $metadata: {},
          message: "Conditional check failed",
        })
      );
      ddbMock
        .on(GetCommand)
        .resolvesOnce({
          Item: { ...sampleClaim, status: ClaimStatus.PICKED_UP },
        })
        .resolvesOnce({
          Item: { ...sampleClaim, volunteerId: "VOL_OTHER" },
        });

      const duplicateRes = await pickupClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );
      expect(duplicateRes?.statusCode).toBe(409);

      const wrongOwnerRes = await pickupClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );
      expect(wrongOwnerRes?.statusCode).toBe(409);
    });
  });

  describe("POST /claims/{claimId}/deliver", () => {
    it("returns 200 and executes 3-item TransactWriteCommand on valid PICKED_UP -> DELIVERED", async () => {
      ddbMock.on(GetCommand).resolves({
        Item: { ...sampleClaim, status: ClaimStatus.PICKED_UP },
      });
      ddbMock.on(TransactWriteCommand).resolves({});

      const res = await deliverClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.status).toBe(ClaimStatus.DELIVERED);

      const txCalls = ddbMock.commandCalls(TransactWriteCommand);
      expect(txCalls).toHaveLength(1);
      const items = txCalls[0].args[0].input.TransactItems!;
      expect(items).toHaveLength(3);
      expect(items[0].Update?.Key).toEqual({ PK: "CLAIM#clm_1", SK: "META" });
      expect(items[1].Update?.Key).toEqual({ PK: "BUNDLE#BND_1", SK: "META" });
      expect(items[2].Update?.Key).toEqual({
        PK: "SHELTER#SH_1",
        SK: "NEED#BLANKET",
      });
      expect(items[2].Update?.ConditionExpression).toContain(
        "reservedQty >= :qty"
      );
    });

    it("returns 409 on duplicate delivery or TransactionCanceledException", async () => {
      ddbMock
        .on(GetCommand)
        .resolvesOnce({
          Item: { ...sampleClaim, status: ClaimStatus.DELIVERED },
        })
        .resolvesOnce({
          Item: { ...sampleClaim, status: ClaimStatus.PICKED_UP },
        });

      const alreadyDelivered = await deliverClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );
      expect(alreadyDelivered?.statusCode).toBe(409);

      ddbMock.on(TransactWriteCommand).rejects(
        new TransactionCanceledException({
          $metadata: {},
          message: "Cancelled",
          CancellationReasons: [{ Code: "ConditionalCheckFailed" }],
        })
      );

      const raceRes = await deliverClaimHandler(
        makeEvent({
          httpMethod: "POST",
          pathParameters: { claimId: "clm_1" },
          headers: { "x-volunteer-id": "VOL_1" },
        }),
        mockContext,
        () => {}
      );
      expect(raceRes?.statusCode).toBe(409);
    });
  });

  describe("PUT /shelters/{shelterId}/needs", () => {
    it("returns 200 on valid update", async () => {
      ddbMock.on(GetCommand).resolves({
        Item: {
          PK: "SHELTER#SH_1",
          SK: "NEED#BLANKET",
          shelterId: "SH_1",
          category: BundleCategory.BLANKET,
          requiredQty: 20,
          reservedQty: 5,
          deliveredQty: 5,
          version: 1,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });
      ddbMock.on(UpdateCommand).resolves({
        Attributes: {
          shelterId: "SH_1",
          category: BundleCategory.BLANKET,
          requiredQty: 30,
          reservedQty: 5,
          deliveredQty: 5,
          version: 2,
          updatedAt: "2026-12-18T10:10:00.000Z",
        },
      });

      const res = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId: "SH_1" },
            body: JSON.stringify({ category: "BLANKET", requiredQty: 30 }),
          },
          "SHELTER_MANAGER",
          "MGR_1"
        ),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.requiredQty).toBe(30);
      expect(body.data.version).toBe(2);
    });

    it("returns 400 for negative/non-integer requiredQty or invalid category", async () => {
      const negRes = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId: "SH_1" },
            body: JSON.stringify({ category: "BLANKET", requiredQty: -1 }),
          },
          "SHELTER_MANAGER",
          "MGR_1"
        ),
        mockContext,
        () => {}
      );
      expect(negRes?.statusCode).toBe(400);

      const floatRes = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId: "SH_1" },
            body: JSON.stringify({ category: "BLANKET", requiredQty: 12.5 }),
          },
          "SHELTER_MANAGER",
          "MGR_1"
        ),
        mockContext,
        () => {}
      );
      expect(floatRes?.statusCode).toBe(400);

      const badCatRes = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId: "SH_1" },
            body: JSON.stringify({ category: "TENT", requiredQty: 10 }),
          },
          "SHELTER_MANAGER",
          "MGR_1"
        ),
        mockContext,
        () => {}
      );
      expect(badCatRes?.statusCode).toBe(400);
    });

    it("returns 409 when reducing requiredQty below reservedQty + deliveredQty", async () => {
      ddbMock.on(GetCommand).resolves({
        Item: {
          PK: "SHELTER#SH_1",
          SK: "NEED#BLANKET",
          shelterId: "SH_1",
          category: BundleCategory.BLANKET,
          requiredQty: 20,
          reservedQty: 6,
          deliveredQty: 8,
          version: 1,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });

      const res = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId: "SH_1" },
            body: JSON.stringify({ category: "BLANKET", requiredQty: 10 }),
          },
          "SHELTER_MANAGER",
          "MGR_1"
        ),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(409);
    });
  });

  describe("ExpireClaimsFunction", () => {
    it("expires overdue claims, restores bundle GSI1, decrements reservedQty, and skips gracefully on duplicate run", async () => {
      const pastEpoch = 1700000000;
      const overdueClaim = {
        ...sampleClaim,
        expiresAt: pastEpoch - 60,
        GSI3SK: `STATUS#CLAIMED#${pastEpoch - 60}#clm_1`,
      };

      ddbMock.on(ScanCommand).resolves({
        Items: [{ shelterId: "SH_1" }],
      });
      ddbMock.on(QueryCommand).resolves({
        Items: [overdueClaim],
      });
      ddbMock
        .on(TransactWriteCommand)
        .resolvesOnce({})
        .rejectsOnce(
          new TransactionCanceledException({
            $metadata: {},
            message: "ConditionalCheckFailed",
            CancellationReasons: [{ Code: "ConditionalCheckFailed" }],
          })
        );

      const firstRun = await expireOverdueClaims(pastEpoch);
      expect(firstRun).toEqual({
        scannedShelters: 1,
        expiredCount: 1,
        skippedCount: 0,
      });

      const txCalls = ddbMock.commandCalls(TransactWriteCommand);
      expect(txCalls).toHaveLength(1);
      const bundleUpdate = txCalls[0].args[0].input.TransactItems![1].Update!;
      expect(bundleUpdate.UpdateExpression).toContain(
        "GSI1PK = :gsi1pk, GSI1SK = :gsi1sk REMOVE claimedBy, claimId"
      );
      expect(bundleUpdate.ExpressionAttributeValues?.[":available"]).toBe(
        BundleStatus.AVAILABLE
      );
      expect(bundleUpdate.ExpressionAttributeValues?.[":gsi1pk"]).toBe(
        "POINT#PT_1#STATUS#AVAILABLE"
      );
      expect(bundleUpdate.ExpressionAttributeValues?.[":gsi1sk"]).toBe(
        "CATEGORY#BLANKET#BND_1"
      );

      // Second run (duplicate / concurrent) catches TransactionCanceledException and is a no-op
      const secondRun = await expireClaimsHandler();
      expect(secondRun.expiredCount).toBe(0);
      expect(secondRun.skippedCount).toBe(1);
    });
  });
});
