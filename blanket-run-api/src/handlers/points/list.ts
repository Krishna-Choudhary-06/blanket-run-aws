import type { APIGatewayProxyHandler } from "aws-lambda";
import { listPoints } from "../../repositories/pointRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { authErrorResponse, ok, serverError } from "../../utils/response";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"]);

    const points = await listPoints();
    return ok({
      items: points,
      count: points.length,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error listing collection points:", error);
    return serverError("Failed to list collection points");
  }
};
