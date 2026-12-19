import type { APIGatewayProxyHandler } from "aws-lambda";
import { updateShelterNeed } from "../../repositories/shelterRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { getRequestId, logEvent } from "../../utils/logger";
import {
  authErrorResponse,
  badRequest,
  conflict,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import {
  parseJsonBody,
  shelterIdParamSchema,
  updateShelterNeedBodySchema,
} from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event, context) => {
  const requestId = getRequestId(event, context);
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["SHELTER_MANAGER", "ADMIN"]);

    const shelterIdResult = shelterIdParamSchema.safeParse(
      event.pathParameters?.shelterId ?? ""
    );
    if (!shelterIdResult.success) {
      return badRequest(
        "Validation failed",
        shelterIdResult.error.flatten().formErrors
      );
    }

    const parsedBody = parseJsonBody(event.body, updateShelterNeedBodySchema);
    if (!parsedBody.success) {
      return badRequest(parsedBody.message, parsedBody.details);
    }

    const result = await updateShelterNeed(
      shelterIdResult.data,
      parsedBody.data.category,
      parsedBody.data.requiredQty
    );

    logEvent(result.outcome === "UPDATED" ? "INFO" : "WARN", {
      operation: "updateShelterNeed",
      requestId,
      userId: auth.userId,
      shelterId: shelterIdResult.data,
      category: parsedBody.data.category,
      requiredQty: parsedBody.data.requiredQty,
      outcome: result.outcome,
    });

    switch (result.outcome) {
      case "UPDATED":
        return ok(result.data);
      case "NOT_FOUND":
        return notFound(result.message);
      case "CONFLICT":
        return conflict(result.message);
    }
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    logEvent("ERROR", {
      operation: "updateShelterNeed",
      requestId,
      shelterId: event.pathParameters?.shelterId,
      error: error instanceof Error ? error.message : String(error),
    });
    return serverError("Failed to update shelter need");
  }
};
