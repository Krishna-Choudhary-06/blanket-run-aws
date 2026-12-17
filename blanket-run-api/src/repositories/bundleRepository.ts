import crypto from "node:crypto";
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  type QueryCommandInput,
} from "@aws-sdk/lib-dynamodb";
import {
  type BundleCategory,
  BundleStatus,
  type DonationBundle,
  type DonationBundleItem,
  KeyBuilder,
} from "../types/entities";
import { getDynamoDBDocumentClient, getTableName } from "../utils/dynamodb";
import type { CreateBundleInput } from "../validators/schemas";

function toDonationBundle(item: DonationBundleItem): DonationBundle {
  return {
    bundleId: item.bundleId,
    pointId: item.pointId,
    category: item.category,
    quantity: item.quantity,
    status: item.status,
    version: item.version,
    ...(item.claimId !== undefined ? { claimId: item.claimId } : {}),
    ...(item.claimedBy !== undefined ? { claimedBy: item.claimedBy } : {}),
    ...(item.shelterId !== undefined ? { shelterId: item.shelterId } : {}),
    ...(item.claimExpiresAt !== undefined
      ? { claimExpiresAt: item.claimExpiresAt }
      : {}),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function createBundle(
  input: CreateBundleInput,
  explicitBundleId?: string
): Promise<DonationBundle> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const now = new Date().toISOString();
  const bundleId = explicitBundleId ?? `bnd_${crypto.randomUUID()}`;

  const item: DonationBundleItem = {
    PK: KeyBuilder.bundlePK(bundleId),
    SK: KeyBuilder.metaSK(),
    GSI1PK: KeyBuilder.bundleAvailableGSI1PK(input.pointId),
    GSI1SK: KeyBuilder.bundleGSI1SK(input.category, bundleId),
    entityType: "DONATION_BUNDLE",
    bundleId,
    pointId: input.pointId,
    category: input.category,
    quantity: input.quantity,
    status: BundleStatus.AVAILABLE,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  await client.send(
    new PutCommand({
      TableName: tableName,
      Item: item,
      ConditionExpression: "attribute_not_exists(PK)",
    })
  );

  return toDonationBundle(item);
}

export async function getBundleById(
  bundleId: string
): Promise<DonationBundle | null> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.bundlePK(bundleId),
        SK: KeyBuilder.metaSK(),
      },
    })
  );

  if (!result.Item) {
    return null;
  }

  return toDonationBundle(result.Item as DonationBundleItem);
}

export async function listAvailableBundles(
  pointId: string,
  category?: BundleCategory
): Promise<DonationBundle[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const bundles: DonationBundle[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  const gsi1pk = KeyBuilder.bundleAvailableGSI1PK(pointId);
  const keyConditionExpression = category
    ? "GSI1PK = :gsi1pk AND begins_with(GSI1SK, :gsi1skPrefix)"
    : "GSI1PK = :gsi1pk";

  const expressionAttributeValues: Record<string, unknown> = {
    ":gsi1pk": gsi1pk,
    ...(category
      ? { ":gsi1skPrefix": KeyBuilder.bundleCategoryPrefix(category) }
      : {}),
  };

  do {
    const params: QueryCommandInput = {
      TableName: tableName,
      IndexName: "GSI1",
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ExclusiveStartKey: exclusiveStartKey,
    };

    const result = await client.send(new QueryCommand(params));
    for (const raw of result.Items ?? []) {
      const bundle = toDonationBundle(raw as DonationBundleItem);
      if (bundle.status === BundleStatus.AVAILABLE) {
        bundles.push(bundle);
      }
    }
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return bundles;
}
