import type { APIGatewayProxyHandler } from "aws-lambda";
import { listVolunteerClaims } from "../../repositories/claimRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { authErrorResponse, ok, serverError } from "../../utils/response";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["VOLUNTEER"]);

    const claims = await listVolunteerClaims(auth.userId);
    return ok(claims);
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error listing volunteer claims:", error);
    return serverError("Failed to list volunteer claims");
  }
};
