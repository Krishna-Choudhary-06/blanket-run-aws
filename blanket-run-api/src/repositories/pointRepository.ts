import crypto from "node:crypto";
import {
  GetCommand,
  PutCommand,
  ScanCommand,
  type ScanCommandInput,
} from "@aws-sdk/lib-dynamodb";
import {
  type CollectionPoint,
  type CollectionPointItem,
  KeyBuilder,
} from "../types/entities";
import { getDynamoDBDocumentClient, getTableName } from "../utils/dynamodb";
import type { CreatePointInput } from "../validators/schemas";

function toCollectionPoint(item: CollectionPointItem): CollectionPoint {
  return {
    pointId: item.pointId,
    name: item.name,
    city: item.city,
    address: item.address,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function createPoint(
  input: CreatePointInput,
  explicitPointId?: string
): Promise<CollectionPoint> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const now = new Date().toISOString();
  const pointId = explicitPointId ?? `pt_${crypto.randomUUID()}`;

  const item: CollectionPointItem = {
    PK: KeyBuilder.pointPK(pointId),
    SK: KeyBuilder.metaSK(),
    entityType: "COLLECTION_POINT",
    pointId,
    name: input.name,
    city: input.city,
    address: input.address,
    status: "ACTIVE",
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

  return toCollectionPoint(item);
}

export async function getPointById(
  pointId: string
): Promise<CollectionPoint | null> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.pointPK(pointId),
        SK: KeyBuilder.metaSK(),
      },
    })
  );

  if (!result.Item) {
    return null;
  }

  return toCollectionPoint(result.Item as CollectionPointItem);
}

export async function listPoints(): Promise<CollectionPoint[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const points: CollectionPoint[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const params: ScanCommandInput = {
      TableName: tableName,
      FilterExpression: "begins_with(PK, :pkPrefix) AND SK = :sk",
      ExpressionAttributeValues: {
        ":pkPrefix": "POINT#",
        ":sk": KeyBuilder.metaSK(),
      },
      ExclusiveStartKey: exclusiveStartKey,
    };

    const result = await client.send(new ScanCommand(params));
    for (const raw of result.Items ?? []) {
      points.push(toCollectionPoint(raw as CollectionPointItem));
    }
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return points;
}
