import type { APIGatewayProxyHandler } from "aws-lambda";
import { listAvailableBundles } from "../../repositories/bundleRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  ok,
  serverError,
} from "../../utils/response";
import { listBundlesQuerySchema } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"]);

    const queryParams = event.queryStringParameters ?? {};
    const parsed = listBundlesQuerySchema.safeParse(queryParams);

    if (!parsed.success) {
      return badRequest(
        "Invalid query parameters",
        parsed.error.flatten().fieldErrors
      );
    }

    const bundles = await listAvailableBundles(
      parsed.data.pointId,
      parsed.data.category
    );

    return ok({
      items: bundles,
      count: bundles.length,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error listing available bundles:", error);
    return serverError("Failed to list available bundles");
  }
};
