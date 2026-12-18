import crypto from "node:crypto";
import { DeleteCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handler as claimBundleHandler } from "../../src/handlers/claims/claimBundle";
import { createBundle } from "../../src/repositories/bundleRepository";
import { createPoint } from "../../src/repositories/pointRepository";
import {
  createShelter,
  createShelterNeed,
} from "../../src/repositories/shelterRepository";
import {
  BundleCategory,
  BundleStatus,
  KeyBuilder,
} from "../../src/types/entities";
import {
  getDynamoDBDocumentClient,
  getTableName,
} from "../../src/utils/dynamodb";

const runIntegration = process.env.RUN_INTEGRATION_TESTS === "true";
const mockContext = {} as Context;

function makeClaimEvent(
  bundleId: string,
  shelterId: string,
  idempotencyKey: string,
  volunteerId: string
): APIGatewayProxyEvent {
  return {
    body: JSON.stringify({ shelterId }),
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
    multiValueHeaders: {},
    httpMethod: "POST",
    isBase64Encoded: false,
    path: `/bundles/${bundleId}/claim`,
    pathParameters: { bundleId },
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      authorizer: {
        jwt: {
          claims: {
            sub: volunteerId,
            "cognito:groups": ["VOLUNTEER"],
          },
        },
      },
    } as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
  };
}

describe.skipIf(!runIntegration)(
  "M2 20-Concurrent-Requests Claim & Idempotency Integration Test",
  () => {
    const runId = crypto.randomUUID().slice(0, 8);
    const pointId = `IT_M2_PT_${runId}`;
    const bundleId = `IT_M2_BND_${runId}`;
    const shelterId = `IT_M2_SH_${runId}`;
    const otherShelterId = `IT_M2_SH_OTHER_${runId}`;
    const createdKeys: Array<{ PK: string; SK: string }> = [];

    beforeAll(async () => {
      await createPoint(
        {
          name: "Concurrency Test Hub",
          city: "Patna",
          address: "101 Race Condition Ave",
        },
        pointId
      );
      createdKeys.push({
        PK: KeyBuilder.pointPK(pointId),
        SK: KeyBuilder.metaSK(),
      });

      await createShelter({
        shelterId,
        name: "Concurrency Test Shelter",
        city: "Patna",
        address: "202 Shelter Rd",
      });
      createdKeys.push({
        PK: KeyBuilder.shelterPK(shelterId),
        SK: KeyBuilder.metaSK(),
      });

      await createShelterNeed({
        shelterId,
        category: BundleCategory.BLANKET,
        requiredQty: 50,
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
        bundleId
      );
      createdKeys.push({
        PK: KeyBuilder.bundlePK(bundleId),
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

    it(
      "allows exactly 1 of 20 concurrent claims to succeed (201) and rejects 19 (409), plus handles idempotent retry & mismatch",
      async () => {
      const volunteers = Array.from({ length: 20 }, (_, i) => ({
        volunteerId: `VOL_${runId}_${i}`,
        idempotencyKey: `KEY_${runId}_${i}`,
      }));

      // Fire 20 simultaneous claim requests
      const results = await Promise.all(
        volunteers.map((v) =>
          claimBundleHandler(
            makeClaimEvent(bundleId, shelterId, v.idempotencyKey, v.volunteerId),
            mockContext,
            () => {}
          )
        )
      );

      const successes = results.filter((r) => r?.statusCode === 201);
      const conflicts = results.filter((r) => r?.statusCode === 409);

      expect(successes).toHaveLength(1);
      expect(conflicts).toHaveLength(19);

      const winnerIndex = results.findIndex((r) => r?.statusCode === 201);
      const winner = volunteers[winnerIndex];
      const winnerBody = JSON.parse(successes[0]!.body);
      const winningClaimId = winnerBody.data.claimId as string;

      // Track claim and idempotency records for cleanup
      createdKeys.push(
        {
          PK: KeyBuilder.claimPK(winningClaimId),
          SK: KeyBuilder.metaSK(),
        },
        {
          PK: KeyBuilder.idempotencyPK(
            winner.volunteerId,
            winner.idempotencyKey
          ),
          SK: KeyBuilder.metaSK(),
        }
      );

      // Verify DynamoDB state: bundle is CLAIMED, GSI1 removed, shelter reservedQty = 5
      const client = getDynamoDBDocumentClient();
      const tableName = getTableName();

      const bundleRes = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.bundlePK(bundleId),
            SK: KeyBuilder.metaSK(),
          },
        })
      );
      expect(bundleRes.Item?.status).toBe(BundleStatus.CLAIMED);
      expect(bundleRes.Item?.GSI1PK).toBeUndefined();
      expect(bundleRes.Item?.GSI1SK).toBeUndefined();

      const needRes = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: {
            PK: KeyBuilder.shelterPK(shelterId),
            SK: KeyBuilder.shelterNeedSK(BundleCategory.BLANKET),
          },
        })
      );
      expect(needRes.Item?.reservedQty).toBe(5);

      // Idempotent retry with winner's Idempotency-Key and same payload -> 200 OK
      const retryRes = await claimBundleHandler(
        makeClaimEvent(
          bundleId,
          shelterId,
          winner.idempotencyKey,
          winner.volunteerId
        ),
        mockContext,
        () => {}
      );
      expect(retryRes?.statusCode).toBe(200);
      const retryBody = JSON.parse(retryRes!.body);
      expect(retryBody.data.claimId).toBe(winningClaimId);
      expect(retryBody.data.idempotentRetry).toBe(true);

      // Mismatched payload with same Idempotency-Key -> 409 Conflict
      const mismatchRes = await claimBundleHandler(
        makeClaimEvent(
          bundleId,
          otherShelterId,
          winner.idempotencyKey,
          winner.volunteerId
        ),
        mockContext,
        () => {}
      );
      expect(mismatchRes?.statusCode).toBe(409);
      },
      30_000
    );
  }
);
