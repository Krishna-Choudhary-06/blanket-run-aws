import type { APIGatewayProxyHandler } from "aws-lambda";
import { listSheltersWithNeeds } from "../../repositories/shelterRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { authErrorResponse, ok, serverError } from "../../utils/response";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"]);

    const shelters = await listSheltersWithNeeds();
    return ok({
      items: shelters,
      count: shelters.length,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error listing shelters:", error);
    return serverError("Failed to list shelters");
  }
};
