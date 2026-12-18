import type { APIGatewayProxyHandler } from "aws-lambda";
import { deliverClaim } from "../../repositories/claimRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  conflict,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import { claimIdParamSchema } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["VOLUNTEER"]);

    const claimIdResult = claimIdParamSchema.safeParse(
      event.pathParameters?.claimId ?? ""
    );
    if (!claimIdResult.success) {
      return badRequest(
        "Validation failed",
        claimIdResult.error.flatten().formErrors
      );
    }

    const result = await deliverClaim(claimIdResult.data, auth.userId);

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
    console.error("Error confirming claim delivery:", error);
    return serverError("Failed to confirm claim delivery");
  }
};
