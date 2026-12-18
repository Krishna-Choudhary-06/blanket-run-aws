import type { APIGatewayProxyHandler } from "aws-lambda";
import { createBundle } from "../../repositories/bundleRepository";
import { getPointById } from "../../repositories/pointRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  conflict,
  created,
  notFound,
  serverError,
} from "../../utils/response";
import { createBundleSchema, parseJsonBody } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN"]);

    const parsed = parseJsonBody(event.body, createBundleSchema);
    if (!parsed.success) {
      return badRequest(parsed.message, parsed.details);
    }

    const point = await getPointById(parsed.data.pointId);
    if (!point) {
      return notFound(
        `Collection point '${parsed.data.pointId}' does not exist`
      );
    }

    if (point.status !== "ACTIVE") {
      return conflict(
        `Collection point '${parsed.data.pointId}' is not ACTIVE`
      );
    }

    const bundle = await createBundle(parsed.data);
    return created(bundle);
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    if (
      error instanceof Error &&
      error.name === "ConditionalCheckFailedException"
    ) {
      return conflict("Donation bundle already exists");
    }
    console.error("Error creating donation bundle:", error);
    return serverError("Failed to create donation bundle");
  }
};
