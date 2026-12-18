import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { handler as createBundleHandler } from "../../src/handlers/bundles/create";
import { handler as claimBundleHandler } from "../../src/handlers/claims/claimBundle";
import { handler as listMyClaimsHandler } from "../../src/handlers/claims/listMyClaims";
import { handler as createPointHandler } from "../../src/handlers/points/create";
import { handler as updateNeedHandler } from "../../src/handlers/shelters/updateNeed";
import { getAuthContext, requireRole } from "../../src/utils/auth";

const mockContext = {} as Context;

function makeJwtEvent(
  claims?: Record<string, unknown>,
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
    requestContext: (claims
      ? {
          authorizer: {
            jwt: {
              claims,
            },
          },
        }
      : {}) as unknown as APIGatewayProxyEvent["requestContext"],
    resource: "",
    ...overrides,
  };
}

describe("M4 Cognito JWT & RBAC Unit Tests", () => {
  it("extracts userId, email, and roles from array or string cognito:groups", () => {
    const authFromArray = getAuthContext(
      makeJwtEvent({
        sub: "user-123",
        email: "admin@blanketrun.dev",
        "cognito:groups": ["ADMIN", "VOLUNTEER"],
      })
    );
    expect(authFromArray).toEqual({
      userId: "user-123",
      email: "admin@blanketrun.dev",
      roles: ["ADMIN", "VOLUNTEER"],
    });

    const authFromString = getAuthContext(
      makeJwtEvent({
        sub: "user-456",
        "cognito:groups": "[SHELTER_MANAGER]",
      })
    );
    expect(authFromString).toEqual({
      userId: "user-456",
      roles: ["SHELTER_MANAGER"],
    });
  });

  it("throws ForbiddenError when user lacks required role", () => {
    const auth = getAuthContext(
      makeJwtEvent({ sub: "vol-1", "cognito:groups": ["VOLUNTEER"] })
    );
    expect(() => requireRole(auth, ["ADMIN"])).toThrow(/Access denied/);
  });

  it("returns 401 Unauthorized when JWT claims are missing", async () => {
    const res1 = await createBundleHandler(
      makeJwtEvent(undefined, { httpMethod: "POST", body: "{}" }),
      mockContext,
      () => {}
    );
    expect(res1?.statusCode).toBe(401);

    const res2 = await listMyClaimsHandler(
      makeJwtEvent(undefined),
      mockContext,
      () => {}
    );
    expect(res2?.statusCode).toBe(401);
  });

  it("returns 403 Forbidden when a VOLUNTEER calls ADMIN or SHELTER_MANAGER endpoints", async () => {
    const volunteerClaims = {
      sub: "vol-1",
      email: "volunteer@blanketrun.dev",
      "cognito:groups": ["VOLUNTEER"],
    };

    const createPointRes = await createPointHandler(
      makeJwtEvent(volunteerClaims, {
        httpMethod: "POST",
        body: JSON.stringify({
          name: "Hub",
          city: "Patna",
          address: "123 Main St",
        }),
      }),
      mockContext,
      () => {}
    );
    expect(createPointRes?.statusCode).toBe(403);

    const createBundleRes = await createBundleHandler(
      makeJwtEvent(volunteerClaims, {
        httpMethod: "POST",
        body: JSON.stringify({
          pointId: "PT_1",
          category: "BLANKET",
          quantity: 5,
        }),
      }),
      mockContext,
      () => {}
    );
    expect(createBundleRes?.statusCode).toBe(403);

    const updateNeedRes = await updateNeedHandler(
      makeJwtEvent(volunteerClaims, {
        httpMethod: "PUT",
        pathParameters: { shelterId: "SH_1" },
        body: JSON.stringify({ category: "BLANKET", requiredQty: 20 }),
      }),
      mockContext,
      () => {}
    );
    expect(updateNeedRes?.statusCode).toBe(403);
  });

  it("returns 403 Forbidden when an ADMIN calls VOLUNTEER-only claim endpoints", async () => {
    const adminClaims = {
      sub: "admin-1",
      email: "admin@blanketrun.dev",
      "cognito:groups": ["ADMIN"],
    };

    const claimRes = await claimBundleHandler(
      makeJwtEvent(adminClaims, {
        httpMethod: "POST",
        pathParameters: { bundleId: "BND_1" },
        headers: { "Idempotency-Key": "req-1" },
        body: JSON.stringify({ shelterId: "SH_1" }),
      }),
      mockContext,
      () => {}
    );
    expect(claimRes?.statusCode).toBe(403);
  });
});
