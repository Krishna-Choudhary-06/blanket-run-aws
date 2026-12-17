import crypto from "node:crypto";
import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, describe, expect, it } from "vitest";
import {
  createBundle,
  getBundleById,
  listAvailableBundles,
} from "../../src/repositories/bundleRepository";
import {
  createPoint,
  getPointById,
} from "../../src/repositories/pointRepository";
import {
  createShelter,
  createShelterNeed,
  getShelterNeeds,
} from "../../src/repositories/shelterRepository";
import { BundleCategory, BundleStatus, KeyBuilder } from "../../src/types/entities";
import {
  getDynamoDBDocumentClient,
  getTableName,
} from "../../src/utils/dynamodb";

const runIntegration = process.env.RUN_INTEGRATION_TESTS === "true";

describe.skipIf(!runIntegration)("DynamoDB Integration Tests (M1)", () => {
  const testRunId = crypto.randomUUID().slice(0, 8);
  const pointId = `IT_PT_${testRunId}`;
  const bundleBlanketId = `IT_BND_B_${testRunId}`;
  const bundleJacketId = `IT_BND_J_${testRunId}`;
  const shelterId = `IT_SH_${testRunId}`;

  afterAll(async () => {
    const client = getDynamoDBDocumentClient();
    const tableName = getTableName();
    const keys = [
      { PK: KeyBuilder.pointPK(pointId), SK: KeyBuilder.metaSK() },
      { PK: KeyBuilder.bundlePK(bundleBlanketId), SK: KeyBuilder.metaSK() },
      { PK: KeyBuilder.bundlePK(bundleJacketId), SK: KeyBuilder.metaSK() },
      { PK: KeyBuilder.shelterPK(shelterId), SK: KeyBuilder.metaSK() },
      {
        PK: KeyBuilder.shelterPK(shelterId),
        SK: KeyBuilder.shelterNeedSK(BundleCategory.BLANKET),
      },
    ];

    for (const Key of keys) {
      await client.send(new DeleteCommand({ TableName: tableName, Key }));
    }
  });

  it("creates and retrieves a CollectionPoint", async () => {
    const created = await createPoint(
      {
        name: "Integration Hub",
        city: "Patna",
        address: "100 Test Road",
      },
      pointId
    );
    expect(created.pointId).toBe(pointId);
    expect(created.status).toBe("ACTIVE");

    const fetched = await getPointById(pointId);
    expect(fetched?.name).toBe("Integration Hub");
  });

  it("creates DonationBundles and filters them via GSI1", async () => {
    await createBundle(
      {
        pointId,
        category: BundleCategory.BLANKET,
        quantity: 10,
      },
      bundleBlanketId
    );

    await createBundle(
      {
        pointId,
        category: BundleCategory.JACKET,
        quantity: 5,
      },
      bundleJacketId
    );

    const fetched = await getBundleById(bundleBlanketId);
    expect(fetched?.status).toBe(BundleStatus.AVAILABLE);

    const allAtPoint = await listAvailableBundles(pointId);
    const ids = allAtPoint.map((b) => b.bundleId);
    expect(ids).toContain(bundleBlanketId);
    expect(ids).toContain(bundleJacketId);

    const jacketsOnly = await listAvailableBundles(
      pointId,
      BundleCategory.JACKET
    );
    expect(jacketsOnly.map((b) => b.bundleId)).toEqual([bundleJacketId]);
  });

  it("creates a Shelter and ShelterNeed items", async () => {
    const shelter = await createShelter({
      shelterId,
      name: "Integration Shelter",
      city: "Patna",
      address: "200 Shelter Ave",
    });
    expect(shelter.shelterId).toBe(shelterId);

    await createShelterNeed({
      shelterId,
      category: BundleCategory.BLANKET,
      requiredQty: 25,
    });

    const needs = await getShelterNeeds(shelterId);
    expect(needs).toHaveLength(1);
    expect(needs[0].category).toBe(BundleCategory.BLANKET);
    expect(needs[0].requiredQty).toBe(25);
  });
});
