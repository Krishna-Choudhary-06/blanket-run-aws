import crypto from "node:crypto";
import { DeleteCommand, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handler as claimBundleHandler } from "../../src/handlers/claims/claimBundle";
import { handler as deliverClaimHandler } from "../../src/handlers/claims/deliverClaim";
import { handler as listMyClaimsHandler } from "../../src/handlers/claims/listMyClaims";
import { handler as pickupClaimHandler } from "../../src/handlers/claims/pickupClaim";
import { handler as updateNeedHandler } from "../../src/handlers/shelters/updateNeed";
import { expireOverdueClaims } from "../../src/repositories/claimRepository";
import { createBundle, getBundleById } from "../../src/repositories/bundleRepository";
import { createPoint } from "../../src/repositories/pointRepository";
import {
  createShelter,
  createShelterNeed,
} from "../../src/repositories/shelterRepository";
import {
  BundleCategory,
  BundleStatus,
  ClaimStatus,
  type DonationBundleItem,
  KeyBuilder,
  type ShelterNeedItem,
} from "../../src/types/entities";
import {
  getDynamoDBDocumentClient,
  getTableName,
} from "../../src/utils/dynamodb";

const runIntegration = process.env.RUN_INTEGRATION_TESTS === "true";
const mockContext = {} as Context;

function makeEvent(
  overrides: Partial<APIGatewayProxyEvent> = {},
  role: "VOLUNTEER" | "SHELTER_MANAGER" | "ADMIN" = "VOLUNTEER",
  userId = "IT_M3_USER"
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
    requestContext: {
      authorizer: {
        jwt: {
          claims: {
            sub: userId,
            "cognito:groups": [role],
          },
        },
      },
    } as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
    ...overrides,
  };
}

describe.skipIf(!runIntegration)(
  "M3 Claim Lifecycle & Expiration Integration Tests",
  () => {
    const runId = crypto.randomUUID().slice(0, 8);
    const pointId = `IT_M3_PT_${runId}`;
    const shelterId = `IT_M3_SH_${runId}`;
    const bundle1Id = `IT_M3_BND1_${runId}`;
    const bundle2Id = `IT_M3_BND2_${runId}`;
    const volunteerA = `IT_M3_VOL_A_${runId}`;
    const volunteerB = `IT_M3_VOL_B_${runId}`;
    const createdKeys: Array<{ PK: string; SK: string }> = [];

    beforeAll(async () => {
      await createPoint(
        {
          name: "M3 Test Hub",
          city: "Patna",
          address: "100 Lifecycle Way",
        },
        pointId
      );
      createdKeys.push({
        PK: KeyBuilder.pointPK(pointId),
        SK: KeyBuilder.metaSK(),
      });

      await createShelter({
        shelterId,
        name: "M3 Test Shelter",
        city: "Patna",
        address: "200 Shelter Blvd",
      });
      createdKeys.push({
        PK: KeyBuilder.shelterPK(shelterId),
        SK: KeyBuilder.metaSK(),
      });

      await createShelterNeed({
        shelterId,
        category: BundleCategory.BLANKET,
        requiredQty: 25,
      });
      createdKeys.push({
        PK: KeyBuilder.shelterPK(shelterId),
        SK: KeyBuilder.shelterNeedSK(BundleCategory.BLANKET),
      });

      await createBundle(
        {
          pointId,
          category: BundleCategory.BLANKET,
          quantity: 5,
        },
        bundle1Id
      );
      createdKeys.push({
        PK: KeyBuilder.bundlePK(bundle1Id),
        SK: KeyBuilder.metaSK(),
      });

      await createBundle(
        {
          pointId,
          category: BundleCategory.BLANKET,
          quantity: 4,
        },
        bundle2Id
      );
      createdKeys.push({
        PK: KeyBuilder.bundlePK(bundle2Id),
        SK: KeyBuilder.metaSK(),
      });
    });

    afterAll(async () => {
      const client = getDynamoDBDocumentClient();
      const tableName = getTableName();
      for (const Key of createdKeys) {
        await client.send(new DeleteCommand({ TableName: tableName, Key }));
      }
    });

    it("executes claim -> listMyClaims -> pickup -> deliver -> updateNeed lifecycle", async () => {
      // 1. Volunteer A claims bundle 1
      const idempKey1 = `idem-m3-1-${runId}`;
      const claimRes = await claimBundleHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { bundleId: bundle1Id },
            headers: {
              "Idempotency-Key": idempKey1,
            },
            body: JSON.stringify({ shelterId }),
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(claimRes?.statusCode).toBe(201);
      const claimId = JSON.parse(claimRes!.body).data.claimId as string;
      createdKeys.push(
        { PK: KeyBuilder.claimPK(claimId), SK: KeyBuilder.metaSK() },
        {
          PK: KeyBuilder.idempotencyPK(volunteerA, idempKey1),
          SK: KeyBuilder.metaSK(),
        }
      );

      // 2. Volunteer A sees only their claim, Volunteer B sees none
      const listARes = await listMyClaimsHandler(
        makeEvent({ httpMethod: "GET" }, "VOLUNTEER", volunteerA),
        mockContext,
        () => {}
      );
      expect(listARes?.statusCode).toBe(200);
      const claimsA = JSON.parse(listARes!.body).data;
      expect(claimsA.some((c: { claimId: string }) => c.claimId === claimId)).toBe(true);

      const listBRes = await listMyClaimsHandler(
        makeEvent({ httpMethod: "GET" }, "VOLUNTEER", volunteerB),
        mockContext,
        () => {}
      );
      expect(listBRes?.statusCode).toBe(200);
      expect(JSON.parse(listBRes!.body).data).toHaveLength(0);

      // 3. Volunteer B cannot pick up Volunteer A's claim (409)
      const wrongPickup = await pickupClaimHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { claimId },
          },
          "VOLUNTEER",
          volunteerB
        ),
        mockContext,
        () => {}
      );
      expect(wrongPickup?.statusCode).toBe(409);

      // 4. Volunteer A confirms pickup (200), duplicate pickup returns 409
      const pickupRes = await pickupClaimHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { claimId },
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(pickupRes?.statusCode).toBe(200);
      expect(JSON.parse(pickupRes!.body).data.status).toBe(
        ClaimStatus.PICKED_UP
      );

      const dupPickup = await pickupClaimHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { claimId },
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(dupPickup?.statusCode).toBe(409);

      // 5. Volunteer A confirms delivery (200), duplicate delivery returns 409
      const deliverRes = await deliverClaimHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { claimId },
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(deliverRes?.statusCode).toBe(200);
      expect(JSON.parse(deliverRes!.body).data.status).toBe(
        ClaimStatus.DELIVERED
      );

      const dupDeliver = await deliverClaimHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { claimId },
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(dupDeliver?.statusCode).toBe(409);

      // Verify bundle and shelter need state in DynamoDB
      const bundle1 = await getBundleById(bundle1Id);
      expect(bundle1?.status).toBe(BundleStatus.DELIVERED);

      // 6. Shelter need update: reducing below deliveredQty (5) fails with 409, valid update succeeds with 200
      const invalidNeedUpdate = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId },
            body: JSON.stringify({
              category: BundleCategory.BLANKET,
              requiredQty: 3,
            }),
          },
          "SHELTER_MANAGER",
          "IT_M3_MGR"
        ),
        mockContext,
        () => {}
      );
      expect(invalidNeedUpdate?.statusCode).toBe(409);

      const validNeedUpdate = await updateNeedHandler(
        makeEvent(
          {
            httpMethod: "PUT",
            pathParameters: { shelterId },
            body: JSON.stringify({
              category: BundleCategory.BLANKET,
              requiredQty: 30,
            }),
          },
          "SHELTER_MANAGER",
          "IT_M3_MGR"
        ),
        mockContext,
        () => {}
      );
      expect(validNeedUpdate?.statusCode).toBe(200);
      expect(JSON.parse(validNeedUpdate!.body).data.requiredQty).toBe(30);
    }, 30_000);

    it("expires overdue claim, restores bundle GSI1, decrements reservedQty, and is idempotent on second run", async () => {
      const idempKey2 = `idem-m3-2-${runId}`;
      const claimRes = await claimBundleHandler(
        makeEvent(
          {
            httpMethod: "POST",
            pathParameters: { bundleId: bundle2Id },
            headers: {
              "Idempotency-Key": idempKey2,
            },
            body: JSON.stringify({ shelterId }),
          },
          "VOLUNTEER",
          volunteerA
        ),
        mockContext,
        () => {}
      );
      expect(claimRes?.statusCode).toBe(201);
      const claimData = JSON.parse(claimRes!.body).data as {
        claimId: string;
        expiresAt: number;
      };
      createdKeys.push(
        { PK: KeyBuilder.claimPK(claimData.claimId), SK: KeyBuilder.metaSK() },
        {
          PK: KeyBuilder.idempotencyPK(volunteerA, idempKey2),
          SK: KeyBuilder.metaSK(),
        }
      );

      // Force claim's GSI3SK & expiresAt into the past to simulate 20-minute timeout
      const client = getDynamoDBDocumentClient();
      const tableName = getTableName();
      const pastEpoch = Math.floor(Date.now() / 1000) - 60;
      await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.claimPK(claimData.claimId),
            SK: KeyBuilder.metaSK(),
          },
          UpdateExpression: "SET expiresAt = :past, GSI3SK = :gsi3sk",
          ExpressionAttributeValues: {
            ":past": pastEpoch,
            ":gsi3sk": KeyBuilder.claimGSI3SK(
              ClaimStatus.CLAIMED,
              pastEpoch,
              claimData.claimId
            ),
          },
        })
      );

      const firstRun = await expireOverdueClaims();
      expect(firstRun.expiredCount).toBeGreaterThanOrEqual(1);

      // Verify bundle2 is AVAILABLE again and GSI1PK/GSI1SK are restored
      const bundleResult = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.bundlePK(bundle2Id),
            SK: KeyBuilder.metaSK(),
          },
        })
      );
      const bundle2 = bundleResult.Item as DonationBundleItem;
      expect(bundle2.status).toBe(BundleStatus.AVAILABLE);
      expect(bundle2.GSI1PK).toBe(KeyBuilder.bundleAvailableGSI1PK(pointId));
      expect(bundle2.GSI1SK).toBe(
        KeyBuilder.bundleGSI1SK(BundleCategory.BLANKET, bundle2Id)
      );

      // Verify shelter reservedQty is back to 0
      const needResult = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.shelterPK(shelterId),
            SK: KeyBuilder.shelterNeedSK(BundleCategory.BLANKET),
          },
        })
      );
      const need = needResult.Item as ShelterNeedItem;
      expect(need.reservedQty).toBe(0);

      // Second run is a no-op for this claim
      const secondRun = await expireOverdueClaims();
      expect(secondRun.expiredCount).toBe(0);
    }, 30_000);
  }
);
