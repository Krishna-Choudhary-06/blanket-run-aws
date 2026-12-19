import type { APIGatewayProxyHandler } from "aws-lambda";
import { createPoint } from "../../repositories/pointRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { getRequestId, logEvent } from "../../utils/logger";
import {
  authErrorResponse,
  badRequest,
  conflict,
  created,
  serverError,
} from "../../utils/response";
import { createPointSchema, parseJsonBody } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event, context) => {
  const requestId = getRequestId(event, context);
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN"]);

    const parsed = parseJsonBody(event.body, createPointSchema);
    if (!parsed.success) {
      return badRequest(parsed.message, parsed.details);
    }

    const point = await createPoint(parsed.data);
    logEvent("INFO", {
      operation: "createPoint",
      requestId,
      userId: auth.userId,
      pointId: point.pointId,
      outcome: "CREATED",
    });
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
    logEvent("ERROR", {
      operation: "createPoint",
      requestId,
      error: error instanceof Error ? error.message : String(error),
    });
    return serverError("Failed to create collection point");
  }
};
