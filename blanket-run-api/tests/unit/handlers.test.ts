import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { handler as createBundleHandler } from "../../src/handlers/bundles/create";
import { handler as getBundleHandler } from "../../src/handlers/bundles/get";
import { handler as listBundlesHandler } from "../../src/handlers/bundles/list";
import { handler as createPointHandler } from "../../src/handlers/points/create";
import { handler as listPointsHandler } from "../../src/handlers/points/list";
import { handler as listSheltersHandler } from "../../src/handlers/shelters/list";
import { BundleCategory, BundleStatus } from "../../src/types/entities";

const ddbMock = mockClient(DynamoDBDocumentClient);
const mockContext = {} as Context;

function makeEvent(
  overrides: Partial<APIGatewayProxyEvent> = {}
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
            sub: "admin-1",
            email: "admin@blanketrun.dev",
            "cognito:groups": ["ADMIN"],
          },
        },
      },
    } as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
    ...overrides,
  };
}

describe("M1 Lambda Handlers (Mocked DynamoDB)", () => {
  beforeEach(() => {
    ddbMock.reset();
    process.env.TABLE_NAME = "BlanketRunTable";
  });

  describe("POST /points", () => {
    it("creates a collection point with attribute_not_exists(PK) and returns 201", async () => {
      ddbMock.on(PutCommand).resolves({});

      const res = await createPointHandler(
        makeEvent({
          httpMethod: "POST",
          body: JSON.stringify({
            name: "Campus Hub",
            city: "Patna",
            address: "12 MG Road, Patna",
          }),
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(201);
      const body = JSON.parse(res!.body);
      expect(body.success).toBe(true);
      expect(body.data.name).toBe("Campus Hub");
      expect(body.data.status).toBe("ACTIVE");

      const putCalls = ddbMock.commandCalls(PutCommand);
      expect(putCalls).toHaveLength(1);
      expect(putCalls[0].args[0].input.ConditionExpression).toBe(
        "attribute_not_exists(PK)"
      );
      expect(putCalls[0].args[0].input.Item?.PK).toMatch(/^POINT#pt_/);
      expect(putCalls[0].args[0].input.Item?.SK).toBe("META");
    });

    it("returns 400 on invalid payload", async () => {
      const res = await createPointHandler(
        makeEvent({
          httpMethod: "POST",
          body: JSON.stringify({ name: "X" }),
        }),
        mockContext,
        () => {}
      );
      expect(res?.statusCode).toBe(400);
    });
  });

  describe("GET /points", () => {
    it("lists collection points", async () => {
      ddbMock.on(ScanCommand).resolves({
        Items: [
          {
            PK: "POINT#PT_1",
            SK: "META",
            pointId: "PT_1",
            name: "Hub 1",
            city: "Patna",
            address: "Address 1",
            status: "ACTIVE",
            createdAt: "2026-12-17T00:00:00.000Z",
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
        ],
      });

      const res = await listPointsHandler(makeEvent(), mockContext, () => {});
      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.count).toBe(1);
      expect(body.data.items[0].pointId).toBe("PT_1");
    });
  });

  describe("POST /bundles", () => {
    it("creates an AVAILABLE bundle when collection point is ACTIVE", async () => {
      ddbMock.on(GetCommand).resolves({
        Item: {
          PK: "POINT#PT_1",
          SK: "META",
          pointId: "PT_1",
          name: "Hub 1",
          city: "Patna",
          address: "Address 1",
          status: "ACTIVE",
          createdAt: "2026-12-17T00:00:00.000Z",
          updatedAt: "2026-12-17T00:00:00.000Z",
        },
      });
      ddbMock.on(PutCommand).resolves({});

      const res = await createBundleHandler(
        makeEvent({
          httpMethod: "POST",
          body: JSON.stringify({
            pointId: "PT_1",
            category: BundleCategory.BLANKET,
            quantity: 10,
          }),
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(201);
      const body = JSON.parse(res!.body);
      expect(body.data.status).toBe(BundleStatus.AVAILABLE);
      expect(body.data.version).toBe(1);

      const putCalls = ddbMock.commandCalls(PutCommand);
      expect(putCalls).toHaveLength(1);
      const item = putCalls[0].args[0].input.Item;
      expect(item?.GSI1PK).toBe("POINT#PT_1#STATUS#AVAILABLE");
      expect(item?.GSI1SK).toMatch(/^CATEGORY#BLANKET#bnd_/);
    });

    it("returns 404 when collection point does not exist", async () => {
      ddbMock.on(GetCommand).resolves({ Item: undefined });

      const res = await createBundleHandler(
        makeEvent({
          httpMethod: "POST",
          body: JSON.stringify({
            pointId: "PT_MISSING",
            category: BundleCategory.BLANKET,
            quantity: 5,
          }),
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(404);
    });

    it("returns 409 when collection point is INACTIVE", async () => {
      ddbMock.on(GetCommand).resolves({
        Item: {
          PK: "POINT#PT_1",
          SK: "META",
          pointId: "PT_1",
          status: "INACTIVE",
        },
      });

      const res = await createBundleHandler(
        makeEvent({
          httpMethod: "POST",
          body: JSON.stringify({
            pointId: "PT_1",
            category: BundleCategory.JACKET,
            quantity: 5,
          }),
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(409);
    });
  });

  describe("GET /bundles", () => {
    it("queries GSI1 with pointId and optional category", async () => {
      ddbMock.on(QueryCommand).resolves({
        Items: [
          {
            PK: "BUNDLE#BND_1",
            SK: "META",
            bundleId: "BND_1",
            pointId: "PT_1",
            category: BundleCategory.JACKET,
            quantity: 4,
            status: BundleStatus.AVAILABLE,
            version: 1,
            createdAt: "2026-12-17T00:00:00.000Z",
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
        ],
      });

      const res = await listBundlesHandler(
        makeEvent({
          queryStringParameters: {
            pointId: "PT_1",
            category: BundleCategory.JACKET,
          },
        }),
        mockContext,
        () => {}
      );

      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.count).toBe(1);

      const queryCalls = ddbMock.commandCalls(QueryCommand);
      expect(queryCalls).toHaveLength(1);
      expect(queryCalls[0].args[0].input.IndexName).toBe("GSI1");
      expect(queryCalls[0].args[0].input.KeyConditionExpression).toBe(
        "GSI1PK = :gsi1pk AND begins_with(GSI1SK, :gsi1skPrefix)"
      );
      expect(queryCalls[0].args[0].input.ExpressionAttributeValues).toEqual({
        ":gsi1pk": "POINT#PT_1#STATUS#AVAILABLE",
        ":gsi1skPrefix": "CATEGORY#JACKET#",
      });
    });

    it("returns 400 when pointId is missing", async () => {
      const res = await listBundlesHandler(makeEvent(), mockContext, () => {});
      expect(res?.statusCode).toBe(400);
    });
  });

  describe("GET /bundles/{bundleId}", () => {
    it("returns 200 when bundle exists and 404 when missing", async () => {
      ddbMock
        .on(GetCommand)
        .resolvesOnce({
          Item: {
            PK: "BUNDLE#BND_1",
            SK: "META",
            bundleId: "BND_1",
            pointId: "PT_1",
            category: BundleCategory.BLANKET,
            quantity: 10,
            status: BundleStatus.AVAILABLE,
            version: 1,
            createdAt: "2026-12-17T00:00:00.000Z",
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
        })
        .resolvesOnce({ Item: undefined });

      const found = await getBundleHandler(
        makeEvent({ pathParameters: { bundleId: "BND_1" } }),
        mockContext,
        () => {}
      );
      expect(found?.statusCode).toBe(200);

      const missing = await getBundleHandler(
        makeEvent({ pathParameters: { bundleId: "BND_404" } }),
        mockContext,
        () => {}
      );
      expect(missing?.statusCode).toBe(404);
    });
  });

  describe("GET /shelters", () => {
    it("returns shelters grouped with their NEED# items", async () => {
      ddbMock.on(ScanCommand).resolves({
        Items: [
          {
            PK: "SHELTER#SH_1",
            SK: "META",
            shelterId: "SH_1",
            name: "Winter Care",
            city: "Patna",
            address: "88 Bailey Rd",
            status: "ACTIVE",
            createdAt: "2026-12-17T00:00:00.000Z",
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
          {
            PK: "SHELTER#SH_1",
            SK: "NEED#BLANKET",
            shelterId: "SH_1",
            category: BundleCategory.BLANKET,
            requiredQty: 50,
            reservedQty: 0,
            deliveredQty: 0,
            version: 1,
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
        ],
      });

      const res = await listSheltersHandler(makeEvent(), mockContext, () => {});
      expect(res?.statusCode).toBe(200);
      const body = JSON.parse(res!.body);
      expect(body.data.count).toBe(1);
      expect(body.data.items[0].needs).toHaveLength(1);
      expect(body.data.items[0].needs[0].requiredQty).toBe(50);
    });
  });
});
