import type { APIGatewayProxyHandler } from "aws-lambda";
import { listShelterClaims } from "../../repositories/claimRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  ok,
  serverError,
} from "../../utils/response";
import { shelterIdParamSchema } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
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

    const items = await listShelterClaims(shelterIdResult.data);
    return ok({
      items,
      count: items.length,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error listing shelter claims:", error);
    return serverError("Failed to list shelter claims");
  }
};
