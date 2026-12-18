import type { APIGatewayProxyHandler } from "aws-lambda";
import { createPoint } from "../../repositories/pointRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  conflict,
  created,
  serverError,
} from "../../utils/response";
import { createPointSchema, parseJsonBody } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN"]);

    const parsed = parseJsonBody(event.body, createPointSchema);
    if (!parsed.success) {
      return badRequest(parsed.message, parsed.details);
    }

    const point = await createPoint(parsed.data);
    return created(point);
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    if (
      error instanceof Error &&
      error.name === "ConditionalCheckFailedException"
    ) {
      return conflict("Collection point already exists");
    }
    console.error("Error creating collection point:", error);
    return serverError("Failed to create collection point");
  }
};
