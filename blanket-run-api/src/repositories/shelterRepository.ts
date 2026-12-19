import crypto from "node:crypto";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  type ScanCommandInput,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  type ActiveStatus,
  type BundleCategory,
  KeyBuilder,
  type Shelter,
  type ShelterItem,
  type ShelterNeed,
  type ShelterNeedItem,
  type ShelterWithNeeds,
} from "../types/entities";
import { getDynamoDBDocumentClient, getTableName } from "../utils/dynamodb";

function toShelter(item: ShelterItem): Shelter {
  return {
    shelterId: item.shelterId,
    name: item.name,
    city: item.city,
    address: item.address,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function toShelterNeed(item: ShelterNeedItem): ShelterNeed {
  return {
    shelterId: item.shelterId,
    category: item.category,
    requiredQty: item.requiredQty,
    reservedQty: item.reservedQty,
    deliveredQty: item.deliveredQty,
    version: item.version,
    updatedAt: item.updatedAt,
  };
}

export interface CreateShelterInput {
  shelterId?: string;
  name: string;
  city: string;
  address: string;
  status?: ActiveStatus;
}

export async function createShelter(
  input: CreateShelterInput
): Promise<Shelter> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const now = new Date().toISOString();
  const shelterId = input.shelterId ?? `sh_${crypto.randomUUID()}`;

  const item: ShelterItem = {
    PK: KeyBuilder.shelterPK(shelterId),
    SK: KeyBuilder.metaSK(),
    entityType: "SHELTER",
    shelterId,
    name: input.name,
    city: input.city,
    address: input.address,
    status: input.status ?? "ACTIVE",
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

  return toShelter(item);
}

export interface CreateShelterNeedInput {
  shelterId: string;
  category: BundleCategory;
  requiredQty: number;
  reservedQty?: number;
  deliveredQty?: number;
}

export async function createShelterNeed(
  input: CreateShelterNeedInput
): Promise<ShelterNeed> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const now = new Date().toISOString();

  const item: ShelterNeedItem = {
    PK: KeyBuilder.shelterPK(input.shelterId),
    SK: KeyBuilder.shelterNeedSK(input.category),
    entityType: "SHELTER_NEED",
    shelterId: input.shelterId,
    category: input.category,
    requiredQty: input.requiredQty,
    reservedQty: input.reservedQty ?? 0,
    deliveredQty: input.deliveredQty ?? 0,
    version: 1,
    updatedAt: now,
  };

  await client.send(
    new PutCommand({
      TableName: tableName,
      Item: item,
      ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    })
  );

  return toShelterNeed(item);
}

export async function getShelterNeeds(
  shelterId: string
): Promise<ShelterNeed[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const result = await client.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": KeyBuilder.shelterPK(shelterId),
        ":skPrefix": "NEED#",
      },
    })
  );

  return (result.Items ?? []).map((raw) =>
    toShelterNeed(raw as ShelterNeedItem)
  );
}

export async function listSheltersWithNeeds(): Promise<ShelterWithNeeds[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const sheltersMap = new Map<string, Shelter>();
  const needsMap = new Map<string, ShelterNeed[]>();
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const params: ScanCommandInput = {
      TableName: tableName,
      FilterExpression: "begins_with(PK, :pkPrefix)",
      ExpressionAttributeValues: {
        ":pkPrefix": "SHELTER#",
      },
      ExclusiveStartKey: exclusiveStartKey,
    };

    const result = await client.send(new ScanCommand(params));
    for (const raw of result.Items ?? []) {
      const sk = raw.SK as string | undefined;
      if (sk === "META") {
        const shelter = toShelter(raw as ShelterItem);
        sheltersMap.set(shelter.shelterId, shelter);
      } else if (sk?.startsWith("NEED#")) {
        const need = toShelterNeed(raw as ShelterNeedItem);
        const existing = needsMap.get(need.shelterId) ?? [];
        existing.push(need);
        needsMap.set(need.shelterId, existing);
      }
    }

    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return Array.from(sheltersMap.values()).map((shelter) => ({
    ...shelter,
    needs: needsMap.get(shelter.shelterId) ?? [],
  }));
}

export async function listShelterIds(): Promise<string[]> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();
  const shelterIds: string[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await client.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: "begins_with(PK, :pkPrefix) AND SK = :metaSk",
        ExpressionAttributeValues: {
          ":pkPrefix": "SHELTER#",
          ":metaSk": KeyBuilder.metaSK(),
        },
        ProjectionExpression: "shelterId",
        ExclusiveStartKey: exclusiveStartKey,
      })
    );

    for (const item of result.Items ?? []) {
      if (typeof item.shelterId === "string") {
        shelterIds.push(item.shelterId);
      }
    }

    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return shelterIds;
}

export type UpdateShelterNeedOutcome =
  | { outcome: "UPDATED"; data: ShelterNeed }
  | { outcome: "NOT_FOUND"; message: string }
  | { outcome: "CONFLICT"; message: string };

export async function updateShelterNeed(
  shelterId: string,
  category: BundleCategory,
  requiredQty: number
): Promise<UpdateShelterNeedOutcome> {
  const client = getDynamoDBDocumentClient();
  const tableName = getTableName();

  const existing = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: KeyBuilder.shelterPK(shelterId),
        SK: KeyBuilder.shelterNeedSK(category),
      },
    })
  );

  const need = existing?.Item as ShelterNeedItem | undefined;
  if (!need) {
    const shelterRes = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: {
          PK: KeyBuilder.shelterPK(shelterId),
          SK: KeyBuilder.metaSK(),
        },
      })
    );
    if (!shelterRes?.Item) {
      return {
        outcome: "NOT_FOUND",
        message: `Shelter '${shelterId}' not found`,
      };
    }

    const nowIso = new Date().toISOString();
    const newNeed: ShelterNeedItem = {
      PK: KeyBuilder.shelterPK(shelterId),
      SK: KeyBuilder.shelterNeedSK(category),
      entityType: "SHELTER_NEED",
      shelterId,
      category,
      requiredQty,
      reservedQty: 0,
      deliveredQty: 0,
      version: 1,
      updatedAt: nowIso,
    };

    try {
      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: newNeed,
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        })
      );
      return {
        outcome: "UPDATED",
        data: toShelterNeed(newNeed),
      };
    } catch (error) {
      if (
        error instanceof ConditionalCheckFailedException ||
        (error instanceof Error &&
          error.name === "ConditionalCheckFailedException")
      ) {
        return {
          outcome: "CONFLICT",
          message: "Shelter need was created concurrently; please retry",
        };
      }
      throw error;
    }
  }

  const usedQty = need.reservedQty + need.deliveredQty;
  if (requiredQty < usedQty) {
    return {
      outcome: "CONFLICT",
      message: `Cannot reduce requiredQty (${requiredQty}) below reservedQty + deliveredQty (${usedQty})`,
    };
  }

  const nowIso = new Date().toISOString();

  try {
    const updated = await client.send(
      new UpdateCommand({
        TableName: tableName,
        Key: {
          PK: KeyBuilder.shelterPK(shelterId),
          SK: KeyBuilder.shelterNeedSK(category),
        },
        UpdateExpression:
          "SET requiredQty = :newRequired, #version = #version + :one, updatedAt = :now",
        ConditionExpression:
          "attribute_exists(PK) AND #version = :expectedVersion",
        ExpressionAttributeNames: {
          "#version": "version",
        },
        ExpressionAttributeValues: {
          ":newRequired": requiredQty,
          ":one": 1,
          ":now": nowIso,
          ":expectedVersion": need.version,
        },
        ReturnValues: "ALL_NEW",
      })
    );

    return {
      outcome: "UPDATED",
      data: toShelterNeed(updated.Attributes as ShelterNeedItem),
    };
  } catch (error) {
    if (
      error instanceof ConditionalCheckFailedException ||
      (error instanceof Error &&
        error.name === "ConditionalCheckFailedException")
    ) {
      return {
        outcome: "CONFLICT",
        message: "Shelter need was modified concurrently; please retry",
      };
    }

    throw error;
  }
}
